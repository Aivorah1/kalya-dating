'use client';
import Image from 'next/image';
import {useEffect,useRef,useState} from 'react';

import { chatFile } from '@/lib/chatFile';

export function MediaPlayback({messageId,token,label}:{messageId:string;token:string;label:string}) {
  const [url,setUrl]=useState('');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const request=useRef<AbortController>();
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
  async function load(){
    if(loading)return;
    const pending=new AbortController();
    request.current=pending;
    setLoading(true);
    setError(false);
    try{
      const file=await chatFile(messageId,token,pending.signal);
      if(pending.signal.aborted)return;
      const allowed = label==='Shared photo'?['image/jpeg']:label==='Shared video'?['video/mp4','video/webm']:['audio/webm','audio/ogg','audio/mp4'];
      if(!allowed.includes(file.mime))throw Error();
      setUrl(URL.createObjectURL(file.blob));
    }catch{if(!pending.signal.aborted)setError(true);}
    finally{if(!pending.signal.aborted)setLoading(false);}
  }
  const style = {display:'block',width:'min(320px,60vw)',maxWidth:'100%',maxHeight:'45vh',borderRadius:12};
  if(url && label==='Shared photo') return <Image unoptimized width={320} height={240} style={{...style,height:'auto',objectFit:'contain'}} src={url} alt="Shared photo"/>;
  if(url && label==='Shared video') return <video style={style} src={url} playsInline controls/>;
  return url?<audio aria-label="Voice note" autoPlay controls src={url}
    style={{display:'block',width:'min(240px,55vw)',maxWidth:'100%'}}
    onError={()=>{setUrl('');setError(true);}}/>:
    <button style={{color:'inherit'}} disabled={loading} onClick={load}>
      {loading?'Loading…':error?'Playback unavailable. Retry':label==='Shared photo'?'View photo':label==='Shared video'?'View video':'Play voice note'}
    </button>;
}

export function VoiceNote({submit}:{submit:(file:File)=>Promise<void>}) {
  const recorder=useRef<MediaRecorder|null>(null);
  const [recording,setRecording]=useState(false);
  const [preview,setPreview]=useState<File>();
  const [url,setUrl]=useState('');
  const [error,setError]=useState('');
  const mounted=useRef(true);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;recorder.current?.stream.getTracks().forEach(t=>t.stop());};
  },[]);
  useEffect(()=>{
    if(!preview)return;
    const src=URL.createObjectURL(preview);
    setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[preview]);
  async function begin(){
    setError('');
    let stream:MediaStream|undefined;
    try {
      const mime=['audio/webm','audio/mp4','audio/ogg'].find(type=>MediaRecorder.isTypeSupported(type));
      if(!mime)throw Error();
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return;}
      const rec=new MediaRecorder(stream,{mimeType:mime});
      recorder.current=rec;
      const parts:Blob[]=[];
      rec.ondataavailable=e=>parts.push(e.data);
      rec.onstop=()=>{
        rec.stream.getTracks().forEach(t=>t.stop());
        if(!mounted.current)return;
        setRecording(false);
        setPreview(new File(parts,'voice.'+mime.split('/')[1],{type:mime}));
      };
      rec.start();setRecording(true);
      setTimeout(()=>{if(rec.state==='recording')rec.stop();},60000);
    }catch{stream?.getTracks().forEach(t=>t.stop());setError('Recording unavailable. Check your microphone permissions.');}
  }
  return <section>
    {preview?<><audio controls src={url} style={{maxWidth:'100%'}}/>
      <button onClick={()=>submit(preview)}>Submit recording</button> · <button onClick={()=>setPreview(undefined)}>Discard</button></>:
      <button onClick={()=>recording?recorder.current?.stop():begin()}>{recording?'Stop recording':'Record voice note · 60 seconds max'}</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
