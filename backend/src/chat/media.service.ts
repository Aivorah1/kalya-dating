import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';
import { randomUUID,createHash,createHmac,timingSafeEqual } from 'node:crypto';
import { isUUID } from 'class-validator';
import { convertMov } from './convert-mov';
import sharp from 'sharp';
import { inspectMp4, inspectWebm } from './media-container';

@Injectable()
export class MediaService {
  private db: SupabaseClient;
  constructor(private config: ConfigService) {
    this.db = createClient(config.getOrThrow('supabase.url'), config.getOrThrow('supabase.serviceRoleKey'));
  }

  private get bucket(){ return this.db.storage.from('kalya-chat'); }

  private timer?: NodeJS.Timeout;
  onModuleInit(){
    this.timer=setInterval(async()=>{
      try {
        const {data,error}=await this.db.rpc('stale_chat_files');
        if(error) throw error;
        if(data?.length){
          const result=await this.bucket.remove(data.map((row:{path:string})=>row.path));
          if(result.error) throw result.error;
        }
      } catch { console.warn('Private chat storage cleanup failed'); }
    }, 10*60*1000);
    this.timer.unref();
  }
  onModuleDestroy(){ clearInterval(this.timer); }

  private signature(actor:string,id:string) {
    return createHmac('sha256',this.config.getOrThrow<string>('supabase.serviceRoleKey'))
      .update('stage:'+actor+':'+id).digest('hex');
  }

  async init(actor:string,cid:string,mime:string,bytes:number,direct=false){
    const cap=mime==='application/pdf'?10:mime?.startsWith?.('video/')?25:5;
    if(!isUUID(cid)||!['image/jpeg','image/png','image/webp','application/pdf','video/webm','video/mp4','video/quicktime','audio/mp4','audio/webm','audio/ogg'].includes(mime)
      ||!Number.isInteger(bytes)||bytes<1||bytes>cap*1048576)throw new BadRequestException('Check the file type and size.');
    const {data:id,error}=await this.db.rpc('begin_upload',{person:actor,room:cid,format:mime,size_bytes:bytes});
    if(error) throw new BadRequestException(error.code==='P0001'?error.message:'Upload unavailable.');
    if(direct){
      const {data,error}=await this.bucket.createSignedUploadUrl('incoming/'+id);
      if(error || !data) {
        await this.db.from('upload_tickets').delete().eq('id',id).eq('actor',actor);
        throw new BadRequestException('Could not prepare private upload.');
      }
      return {asset_id:id,upload_token:data.token,expires_in:600};
    }
    return {asset_id:id,upload_url:'/media/stage/'+id+'?signature='+this.signature(actor,id),expires_in:600};
  }

  async stage(actor:string,id:string,signature:string,file?:{buffer:Buffer;mimetype:string}){
    if(!file||!isUUID(id)||typeof signature!=='string'||!/^[a-f0-9]{64}$/.test(signature)||
       !timingSafeEqual(Buffer.from(signature),Buffer.from(this.signature(actor,id)))) throw new ForbiddenException('Invalid upload target.');
    const checksum=createHash('sha256').update(file.buffer).digest('hex');
    const {data}=await this.db.from('upload_tickets').select('id')
      .eq('actor',actor).eq('id',id).eq('bytes',file.buffer.length).eq('mime',file.mimetype)
      .is('checksum',null).gt('expires',new Date().toISOString()).maybeSingle();
    if(!data) throw new BadRequestException('File mismatch or expired target.');
    const {error}=await this.bucket.upload('incoming/'+id,file.buffer,{contentType:file.mimetype});
    if(error) throw new BadRequestException('Upload unavailable or already staged.');
    return {checksum};
  }

  async commit(actor:string,id:string,digest:string){
    if(!isUUID(id)||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)) throw new BadRequestException('Invalid checksum.');
    const {data:t}=await this.db.from('upload_tickets').select('*').eq('actor',actor).eq('id',id)
      .gt('expires',new Date().toISOString()).maybeSingle();
    if(!t || (t.checksum && digest!==t.checksum)) throw new BadRequestException('Checksum mismatch or upload expired.');
    if(t.result) return this.delivery(actor,t.result);
    const key='incoming/'+id;
    const blob=t.payload ? null : (await this.bucket.download(key)).data;
    const bytes=blob ? Buffer.from(await blob.arrayBuffer()) : Buffer.from(t.payload||'','base64');
    if(bytes.length!==t.bytes || createHash('sha256').update(bytes).digest('hex')!==digest)
      throw new BadRequestException('File mismatch. Choose the file again.');
    const file=await this.normalize({buffer:bytes,mimetype:t.mime}).catch(async error=>{
      if(error instanceof BadRequestException){
        await this.db.from('upload_tickets').delete().eq('id',id).eq('actor',actor).is('result',null);
        await this.bucket.remove([key]).catch(()=>undefined);
      }
      throw error;
    });
    const objectId=randomUUID();
    const path='files/'+objectId;
    const stored=await this.bucket.upload(path,file.bytes,{contentType:file.mime,cacheControl:'0'});
    if(stored.error) throw new BadRequestException('Could not save attachment. Retry.');
    const {data,error}=await this.db.rpc('publish_chat_file',{person:actor,ticket:id,digest,kind:file.kind,
      format:file.mime,object_id:objectId,byte_count:file.bytes.length});
    // An ambiguous network failure may have committed. Only the sweeper can safely remove orphans.
    if(error) throw new BadRequestException(error.code==='P0001'?error.message:'Cannot confirm delivery. Retry.');
    await this.bucket.remove(data===objectId?[key]:[key,path]).catch(()=>undefined);
    return this.delivery(actor,data);
  }

  async hold(actor:string,cid:string,file?:{buffer:Buffer;mimetype:string}){
    if(!file) throw new BadRequestException('Select a file.');
    const {asset_id:id}=await this.init(actor,cid,file.mimetype,file.buffer.length);
    try {
      const {checksum}=await this.stage(actor,id,this.signature(actor,id),file);
      return await this.commit(actor,id,checksum);
    } catch(error) {
      await this.db.from('upload_tickets').delete().eq('id',id).is('result',null);
      throw error;
    }
  }

  private async delivery(actor:string,id:string){
    const {data,error}=await this.db.from('media_attachments').select('message_id')
      .eq('id',id).eq('sender_id',actor).single();
    if(error || !data?.message_id) throw new BadRequestException('Delivery could not be confirmed. Check the chat before retrying.');
    return {id,message_id:data.message_id,status:'sent'};
  }

  private async normalize(file?:{buffer:Buffer;mimetype:string}){
    if (!file?.buffer.length) throw new BadRequestException('Select a file.');
    let bytes = file.buffer;
    let mime = file.mimetype;
    if (mime === 'video/quicktime' || (mime==='video/mp4' && bytes.toString('ascii',8,12)==='qt  ')) {
      if(inspectMp4(bytes)!=='video/mp4') throw new BadRequestException('Invalid MOV video.');
      bytes=await convertMov(bytes);
      mime='video/mp4';
    }
    if (mime === 'video/webm' || mime === 'audio/webm') {
      const detected = inspectWebm(bytes);
      if (!detected) throw new BadRequestException('Unsupported or invalid file.');
      mime = detected;
    } else if (mime === 'video/mp4' || mime === 'audio/mp4') {
      const detected = inspectMp4(bytes);
      if (!detected) throw new BadRequestException('Unsupported or invalid file.');
      mime = detected;
    }
    const kind = mime === 'application/pdf' ? 'pdf' : mime.startsWith('image/') ? 'photo' :
      mime.startsWith('audio/') ? 'voice_note' : 'video';
    const limit = kind === 'pdf' ? 10 : kind === 'video' ? 25 : 5;
    if (bytes.length > limit * 1048576) throw new BadRequestException('File too large.');
    if (kind === 'photo') {
      try {
        const image = sharp(bytes,{ limitInputPixels:25000000 });
        const meta = await image.metadata();
        if (!['jpeg','png','webp'].includes(meta.format) || 'image/' + meta.format !== mime) throw new Error();
        bytes = await image.rotate().resize({ width:1600,height:1600,fit:'inside',withoutEnlargement:true }).jpeg().toBuffer();
      } catch { throw new BadRequestException('Invalid photo.'); }
    } else if (mime === 'application/pdf' || mime === 'audio/ogg') {
      const signature = bytes.subarray(0,12).toString('latin1');
      if (!(mime === 'application/pdf' && signature.startsWith('%PDF-') ||
          mime === 'audio/ogg' && signature.startsWith('OggS'))) throw new BadRequestException('Unsupported or invalid file.');
    }
    else if(!['video/mp4','video/webm','audio/mp4','audio/webm'].includes(mime)) throw new BadRequestException('Unsupported file.');
    if(bytes.length>limit*1048576) throw new BadRequestException('Normalized file too large.');
    return {kind,mime:kind==='photo'?'image/jpeg':mime,bytes};
  }

  async read(actor: string, mid: string) {
    const {data,error} = await this.db.rpc('read_upload',{actor,mid});
    if (error || !data) throw new ForbiddenException('Attachment unavailable.');
    if(!data.path) return data;
    const signed=await this.bucket.createSignedUrl(data.path,60);
    if(signed.error) throw new ForbiddenException('Attachment unavailable.');
    return {mime:data.mime,url:signed.data.signedUrl};
  }
}
