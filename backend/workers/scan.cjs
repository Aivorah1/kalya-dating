// Run in an isolated worker with an approved malware scanning and sanitizing gateway.
const {createClient}=require('@supabase/supabase-js');
// The bundled sanitizer has no public port or access to the database.
function localScan(path, {headers,body}) {
  return new Promise((resolve,reject)=>{
    const req=require('node:http').request({
      socketPath:path, path:'/scan', method:'POST', signal:AbortSignal.timeout(90000),
      headers:{'Content-Type':headers['Content-Type'],'X-Asset-ID':headers['X-Asset-ID'],
        'Content-Length':body.length}
    },res=>{
      const chunks=[];
      let size=0;
      res.on('data',chunk=>{
        size+=chunk.length;
        if(size>36*1048576) res.destroy(Error('Oversized sanitizer response'));
        else chunks.push(chunk);
      });
      res.on('error',reject);
      res.on('end',()=>resolve({ok:res.statusCode===200,json:async()=>JSON.parse(Buffer.concat(chunks).toString())}));
    });
    req.on('error',reject);
    req.end(body);
  });
}
async function drain(db,endpoint,secret,request=fetch){
  const local=endpoint==='/run/kalya/scan.sock';
  if (local) request=localScan;
  if (!local && (!secret || new URL(endpoint).protocol!=='https:')) throw Error('Authenticated HTTPS scanner required');
  for(let i=0;i<20;i++){
    const {data}=await db.rpc('pending_scan').throwOnError();
    const photo=!data.length && (await db.from('pending_profile_photos').select('revision,jpeg_base64')
      .eq('scanned',false).order('submitted_at').limit(1).throwOnError()).data[0];
    if(!data.length && !photo) break;
    const {aid,mime,body}=photo?{aid:photo.revision,mime:'image/jpeg',body:photo.jpeg_base64}:data[0];
    const result=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
      headers:{Authorization:'Bearer '+secret,'Content-Type':mime,'X-Asset-ID':aid},body:Buffer.from(body,'base64')});
    if(!result.ok) throw Error('Scan unavailable. Upload remains private.');
    const verdict=await result.json();
    let normalized=null;
    if(verdict.status==='clean' && verdict.sanitized===true && verdict.mime===mime && verdict.id===aid){
      const limit=mime==='application/pdf'?10:mime.startsWith('video/')?25:5;
      if(typeof verdict.base64!=='string'||verdict.base64.length>4*Math.ceil(limit*1048576/3))
        throw Error('Invalid scan output');
      const bytes=Buffer.from(verdict.base64,'base64');
      if(!bytes.length || bytes.length>limit*1048576 || bytes.toString('base64')!==verdict.base64)
        throw Error('Invalid sanitized content');
      const header=bytes.subarray(0,12).toString('latin1');
      const valid=mime==='image/jpeg' && bytes.subarray(0,3).toString('hex')==='ffd8ff' ||
        mime==='application/pdf' && header.startsWith('%PDF-') ||
        ['audio/mp4','video/mp4'].includes(mime) && header.slice(4,8)==='ftyp' ||
        ['audio/webm','video/webm'].includes(mime) && bytes.subarray(0,4).toString('hex')==='1a45dfa3' ||
        mime==='audio/ogg' && header.startsWith('OggS');
      if(!valid)throw Error('Sanitized type mismatch');
      normalized=bytes.toString('base64');
    } else if(verdict.status!=='rejected' || verdict.id!==aid) throw Error('No trusted decision');
    if(photo){
      if(normalized){
        const jpeg=await require('sharp')(Buffer.from(normalized,'base64'),{limitInputPixels:25000000})
          .rotate().resize(720,720,{fit:'cover'}).jpeg({quality:82}).toBuffer();
        await db.from('pending_profile_photos').update({scanned:true,jpeg_base64:jpeg.toString('base64')})
          .eq('revision',aid).eq('scanned',false).throwOnError();
      }else await db.from('pending_profile_photos').delete().eq('revision',aid).eq('scanned',false).throwOnError();
      continue;
    }
    await db.rpc('scan_result',{aid,normalized,mime}).throwOnError();
  }
}
module.exports=drain;
if(require.main===module){
  const env=process.env;
  drain(createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY),env.SCANNER_SOCKET || env.SCANNER_URL,env.SCANNER_TOKEN)
    .catch(()=>{console.error('Scanner worker failed. Check the gateway and quarantine queue.');process.exitCode=1;});
}
