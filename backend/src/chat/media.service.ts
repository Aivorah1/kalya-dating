import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';
import { createHash,createHmac,timingSafeEqual } from 'node:crypto';
import { isUUID } from 'class-validator';
import sharp from 'sharp';

@Injectable()
export class MediaService {
  private db: SupabaseClient;
  constructor(private config: ConfigService) {
    this.db = createClient(config.getOrThrow('supabase.url'), config.getOrThrow('supabase.serviceRoleKey'));
  }

  private signature(actor:string,id:string) {
    return createHmac('sha256',this.config.getOrThrow<string>('supabase.serviceRoleKey'))
      .update('stage:'+actor+':'+id).digest('hex');
  }

  async init(actor:string,cid:string,mime:string,bytes:number){
    const cap=mime==='application/pdf'?10:mime?.startsWith?.('video/')?25:5;
    if(!isUUID(cid)||!['image/jpeg','image/png','image/webp','application/pdf','video/webm','video/mp4','audio/mp4','audio/webm','audio/ogg'].includes(mime)
      ||!Number.isInteger(bytes)||bytes<1||bytes>cap*1048576)throw new BadRequestException('Check the file type and size.');
    const {data:id,error}=await this.db.rpc('begin_upload',{person:actor,room:cid,format:mime,size_bytes:bytes});
    if(error) throw new BadRequestException(error.code==='P0001'?error.message:'Upload unavailable.');
    return {asset_id:id,upload_url:'/media/stage/'+id+'?signature='+this.signature(actor,id),expires_in:600};
  }

  async stage(actor:string,id:string,signature:string,file?:{buffer:Buffer;mimetype:string}){
    if(!file||!isUUID(id)||typeof signature!=='string'||!/^[a-f0-9]{64}$/.test(signature)||
       !timingSafeEqual(Buffer.from(signature),Buffer.from(this.signature(actor,id)))) throw new ForbiddenException('Invalid upload target.');
    const checksum=createHash('sha256').update(file.buffer).digest('hex');
    const {error}=await this.db.from('upload_tickets').update({checksum,payload:file.buffer.toString('base64')})
      .eq('actor',actor).eq('id',id).eq('bytes',file.buffer.length).eq('mime',file.mimetype)
      .is('checksum',null).gt('expires',new Date().toISOString()).select('id').single();
    if(error) throw new BadRequestException('File mismatch or expired target. Select the file again.');
    return {checksum};
  }

  async commit(actor:string,id:string,digest:string){
    if(!isUUID(id)||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)) throw new BadRequestException('Invalid checksum.');
    const {data:t}=await this.db.from('upload_tickets').select('*').eq('actor',actor).eq('id',id)
      .eq('checksum',digest).gt('expires',new Date().toISOString()).maybeSingle();
    if(!t) throw new BadRequestException('Checksum mismatch or upload expired.');
    if(t.result) return {id:t.result,status:'scan_pending'};
    const bytes=Buffer.from(t.payload,'base64');
    if(createHash('sha256').update(bytes).digest('hex')!==digest)throw new BadRequestException('Checksum mismatch.');
    const file=await this.normalize({buffer:bytes,mimetype:t.mime});
    const {data,error}=await this.db.rpc('commit_upload',{person:actor,ticket:id,digest,kind:file.kind,format:file.mime,normalized:file.payload});
    if(error) throw new BadRequestException(error.code==='P0001'?error.message:'Cannot commit upload.');
    return {id:data,status:'scan_pending'};
  }

  async hold(actor: string, cid: string, file?: {buffer: Buffer; mimetype: string}) {
    const normalized=await this.normalize(file);
    const {data,error}=await this.db.rpc('hold_upload',{actor,cid,...normalized});
    if (error) throw new BadRequestException(error.code==='P0001'?error.message:'Cannot submit attachment.');
    return { id:data, status:'pending' };
  }

  private async normalize(file?:{buffer:Buffer;mimetype:string}){
    if (!file?.buffer.length) throw new BadRequestException('Select a file.');
    let bytes = file.buffer;
    const mime = file.mimetype;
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
    } else {
      const signature = bytes.subarray(0,12).toString('latin1');
      if (!(mime === 'application/pdf' && signature.startsWith('%PDF-') ||
          ['video/mp4','audio/mp4'].includes(mime) && signature.slice(4,8)==='ftyp' ||
          ['audio/webm','video/webm'].includes(mime) && bytes.subarray(0,4).toString('hex')==='1a45dfa3' ||
          mime === 'audio/ogg' && signature.startsWith('OggS'))) throw new BadRequestException('Unsupported or invalid file.');
    }
    if(bytes.length>limit*1048576) throw new BadRequestException('Normalized file too large.');
    return {kind,mime:kind==='photo'?'image/jpeg':mime,bytes:bytes.length,payload:bytes.toString('base64')};
  }

  async read(actor: string, mid: string) {
    const {data,error} = await this.db.rpc('read_upload',{actor,mid});
    if (error || !data) throw new ForbiddenException('Attachment unavailable.');
    return data;
  }
}
