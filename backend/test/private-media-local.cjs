const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const fixture = require('./local-fixture.cjs');

test('Private chat storage: signed upload, replay, access and 25 MiB boundary', async t => {
  const {admin,member}=await fixture(t);
  const a=await member('Sagar','male'), b=await member('Maya'), outsider=await member('Priya');
  const cid=(await b.respond(await a.send(b),'accept')).chat.id;
  const post=(path,body,status=201)=>a.api('/media/'+path,body,status,'POST');
  const bucket='kalya-chat';
  const ffmpeg=process.env.FFMPEG_PATH || 'ffmpeg';
  function generate(format){
    return execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=size=320x240:rate=24',
      '-t','2','-c:v','libx264','-movflags','frag_keyframe+empty_moov','-f',format,'pipe:1']);
  }
  const size=25*1048576;
  const jpg=await require('sharp')({create:{width:32,height:32,channels:3,background:'blue'}}).jpeg().toBuffer();
  const voice=execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','anullsrc','-t','0.5','-c:a','libopus','-f','webm','pipe:1']);
  const pdf=Buffer.from('%PDF-1.4\n%%EOF');
  const mp4=generate('mp4');
  const padding=Buffer.alloc(size-mp4.length);
  padding.writeUInt32BE(padding.length);
  padding.write('free',4);
  const large=Buffer.concat([mp4,padding]);
  await post('upload-init',{conversation_id:cid,mime:'video/mp4',size:size+1,direct:true},400);
  for(const [mime,input] of [['video/quicktime',generate('mov')],['video/mp4',large],['image/jpeg',jpg],['audio/webm',voice],['application/pdf',pdf]]) {
    const ticket=await post('upload-init',{conversation_id:cid,mime,size:input.length,direct:true});
    const path='incoming/'+ticket.asset_id;
    const upload=await a.client.storage.from(bucket).uploadToSignedUrl(path,ticket.upload_token,input,{contentType:mime});
    assert.ifError(upload.error);
    const body={asset_id:ticket.asset_id,checksum:createHash('sha256').update(input).digest('hex')};
    const sent=await post('commit',body);
    const key='files/'+sent.id;
    t.after(()=>admin.storage.from(bucket).remove([key,path]));
    assert.equal((await post('commit',body)).message_id,sent.message_id);
    assert.ok((await outsider.client.storage.from(bucket).download(key)).error);
    await outsider.api('/media/'+sent.message_id,undefined,403);
    const file=await b.api('/media/'+sent.message_id);
    assert.equal(file.mime,mime==='video/quicktime'?'video/mp4':mime);
    assert.equal(file.payload,undefined);
    assert.equal(new URL(file.url).origin,process.env.SUPABASE_URL);
    const res=await fetch(file.url);
    assert.equal(res.status,200);
    const output=Buffer.from(await res.arrayBuffer());
    if(mime==='video/mp4'||mime==='application/pdf'||mime==='audio/webm') assert.ok(output.equals(input));
    if(mime!=='application/pdf') execFileSync(ffmpeg,['-v','error','-xerror','-i','pipe:0','-f','null','-'],{input:output});
    assert.equal((await admin.storage.from(bucket).download(path)).data,null);
    await admin.from('messages').update({is_deleted:true}).eq('id',sent.message_id).throwOnError();
    await b.api('/media/'+sent.message_id,undefined,403);
    t.diagnostic(mime+' '+input.length+' bytes delivered and access checked');
  }
  assert.ifError((await admin.rpc('stale_chat_files')).error);
});
