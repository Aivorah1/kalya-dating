'use client';
import { useModalDialog } from '@/components/useModalDialog';
import { Icon } from '@/components/Icon';
import {Report} from '@/components/Report';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiAuthed, supabase } from '@/lib/supabase';

interface Props {
  onBlock:()=>Promise<void>; chatId:string; partnerId:string; partnerName:string; callType:'voice'|'video'; incoming?:string; onEnd:()=>void;
}

export function CallScreen({onBlock,partnerId,partnerName,callType,incoming,onEnd}: Props) {
  const [status,setStatus] = useState(incoming ? 'Incoming call' : 'Ready to call');
  const [running,setRunning] = useState(false);
  const [finished,setFinished] = useState(false);
  const [muted,setMuted] = useState(false);
  const [camera,setCamera] = useState(true);
  const [deviceError,setDeviceError]=useState('');
  const [rear,setRear]=useState(false);
  const [seconds,setSeconds] = useState(0);
  const id = useRef(incoming);
  const local = useRef<HTMLVideoElement>(null);
  const remote = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream>();
  const pc = useRef<RTCPeerConnection>();
  const stopped = useRef(false);
  const timer = useRef<number>();
  const duration = useRef<number>();

  const call=useCallback(async(path:string,body:object={},method='PUT')=>{
    const {data:{session}} = await supabase.auth.getSession();
    if (!session) throw new Error('Sign in again');
    return apiAuthed<{id:string}>('/calls/'+path,session.access_token,{method,body:JSON.stringify(body)});
  },[]);

  const close=useCallback((reason:string,notify=true)=>{
    if (stopped.current) return;
    stopped.current=true;
    window.clearTimeout(timer.current);
    window.clearInterval(duration.current);
    stream.current?.getTracks().forEach(track=>track.stop());
    pc.current?.close();
    if (notify && id.current) call(id.current+'/end',{reason:'hangup'}).catch(()=>{});
    setFinished(true);
    setStatus(reason);
  },[call]);

  useEffect(()=>()=>{ if (stream.current) close('Ended'); },[close]);

  async function switchCamera(){
    const current=stream.current;
    const sender=pc.current?.getSenders().find(s=>s.track?.kind==='video');
    if(!sender||!current)return;
    let track:MediaStreamTrack|undefined;
    try{
      track=(await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:rear?'user':'environment'}}})).getVideoTracks()[0];
      if(stopped.current){track.stop();return;}
      track.enabled=camera;
      await sender.replaceTrack(track);
      current.getVideoTracks().forEach(t=>{current.removeTrack(t);t.stop();});
      current.addTrack(track);setRear(!rear);setDeviceError('');
      track.onended=()=>close('Camera disconnected');
    }catch{track?.stop();setDeviceError('No other camera is available.');}
  }
  async function speaker(){
    try{
      const devices=navigator.mediaDevices as MediaDevices & {selectAudioOutput:()=>Promise<MediaDeviceInfo>};
      const output=await devices.selectAudioOutput();
      await (remote.current as HTMLVideoElement & {setSinkId:(id:string)=>Promise<void>}).setSinkId(output.deviceId);
      setDeviceError('');
    }catch{setDeviceError('Use your system sound settings to choose the speaker.');}
  }

  async function start() {
    setRunning(true);
    setStatus('Waiting for device permission');
    try {
      const media=await navigator.mediaDevices.getUserMedia({audio:true,video:callType==='video'});
      if (stopped.current) { media.getTracks().forEach(t=>t.stop()); return; }
      stream.current=media;
      media.getTracks().forEach(t=>t.onended=()=>close('Device access ended'));
      if (local.current) local.current.srcObject=media;
      const {data:{session}}=await supabase.auth.getSession();
      if(!session) throw Error('Sign in again');
      if (stopped.current) return;
      setStatus('Preparing secure call');
      if (!incoming) id.current=(await call('start',{calleeId:partnerId,callType},'POST')).id;
      const sid=id.current!;
      if (stopped.current) {
        if (!incoming) await call(sid + '/end', {reason:'hangup'});
        return;
      }
      const iceServers=await apiAuthed<RTCIceServer[]>('/calls/relay?sessionId='+encodeURIComponent(sid),session.access_token);
      if(stopped.current)return;
      const peer=new RTCPeerConnection({iceServers,iceTransportPolicy:iceServers.length?'relay':'all'});
      pc.current=peer;
      media.getTracks().forEach(t=>peer.addTrack(t,media));
      peer.ontrack=e=>{if(remote.current) remote.current.srcObject=e.streams[0];};
      peer.onconnectionstatechange=async()=>{
        if(stopped.current)return;
        if(peer.connectionState==='disconnected') setStatus('Connection interrupted. Reconnecting…');
        if(peer.connectionState==='connected'&&duration.current)setStatus('Connected');
        if (peer.connectionState==='connected' && !duration.current) {
          try {
            await call(id.current+'/connected');
            if (stopped.current) return;
            setStatus('Connected');
            duration.current=window.setInterval(()=>setSeconds(n=>n+1),1000);
          } catch { close('Connection unavailable'); }
        } else if (peer.connectionState==='failed') close('Connection failed');
      };
      const state=async()=>{
        const {data,error}=await supabase.from('call_sessions').select('status,offer_sdp,answer_sdp').eq('id',sid).single();
        if (error || !data) throw new Error('Call unavailable');
        return data;
      };
      if (incoming) {
        await call(sid+'/answer');
        await peer.setRemoteDescription(JSON.parse((await state()).offer_sdp));
      }
      await peer.setLocalDescription(incoming ? await peer.createAnswer() : await peer.createOffer());
      if (peer.iceGatheringState!=='complete') await new Promise<void>(resolve=>{
        peer.onicegatheringstatechange=()=>{if(peer.iceGatheringState==='complete')resolve();};
        window.setTimeout(resolve,iceServers.length?10000:4000);
      });
      if (stopped.current) return;
      // Signaling sends a single SDP, so a relay-only offer without a candidate cannot connect.
      if(iceServers.length&&!/^a=candidate:.* typ relay\b/m.test(peer.localDescription?.sdp||'')){
        return close('Call relay unavailable. Check your connection and try again.');
      }
      if (incoming) await call(sid+'/answer-sdp',{answer:peer.localDescription});
      else await call(sid+'/offer',{offer:peer.localDescription});
      setStatus(incoming?'Connecting':'Calling…');
      const began=Date.now();
      const poll=async()=>{
        try {
          const row=await state();
          if (stopped.current) return;
          if (!['ringing','accepted','connected'].includes(row.status)) return close(row.status==='declined'?'Call declined':row.status==='missed'?'Missed call':'Call ended',false);
          if (!incoming && row.answer_sdp && !peer.remoteDescription) await peer.setRemoteDescription(JSON.parse(row.answer_sdp));
          if (!duration.current && Date.now()-began>45000) return close('No answer');
          timer.current=window.setTimeout(poll,1500);
        } catch { close('Connection unavailable'); }
      };
      poll();
    } catch (e) {
      close(e instanceof DOMException ? 'Check microphone and camera permissions in browser settings.' :
        e instanceof Error ? e.message : 'Unable to call');
    }
  }

  useEffect(()=>{
    if(!incoming||running||finished)return;
    let active=true;
    const watch=async()=>{
      const {data,error}=await supabase.from('call_sessions').select('status,created_at').eq('id',incoming).maybeSingle();
      if(!active||error)return;
      if(!data||data.status!=='ringing')close('Call no longer ringing',false);
      else if(Date.now()-Date.parse(data.created_at)>45000)close('Missed call');
    };
    const timer=setInterval(watch,2500);
    return ()=>{active=false;clearInterval(timer);};
  },[incoming,running,finished,close]);

  const dialog = useModalDialog();

  function dismiss() {
    if (!finished && incoming && !running) call(incoming + '/decline').catch(() => {});
    if (running && !finished) {
      close('Ended');
    } else {
      close('Ended', false);
      onEnd();
    }
  }

  return <dialog ref={dialog} aria-label="Call" className="call-panel" onCancel={event => {
    event.preventDefault();
    if (event.target === event.currentTarget) dismiss();
  }}>
    <div className="eyebrow"><Icon name={callType==='video'?'video':'phone'}/> {callType} call</div>
    <h2 tabIndex={-1} autoFocus>{partnerName}</h2><p role="status">{status} · {seconds}s</p>
    {deviceError&&<p role="alert">{deviceError}</p>}
    {!running&&!finished&&<p>Starting or answering requests microphone{callType==='video'?' and camera':''} permission.</p>}
    {finished&&<><p>{seconds?'Connected for '+seconds+' seconds.':'No connected time recorded here.'}</p>
      <Report target={partnerId} label="Report call" done={()=>onEnd()}/>
      {status.includes('permissions')&&<details><summary>Device settings</summary>Open site permissions beside the address bar. Allow microphone and camera, then try again.</details>}</>}
    {!finished&&<button className="destructive" onClick={onBlock}>Block caller</button>}
    <video autoPlay playsInline ref={remote} hidden={callType==='voice'} />
    <video autoPlay playsInline muted ref={local} hidden={callType==='voice'} />
    {!finished && !running && <button className="ruby" onClick={start}>{incoming?'Answer':'Start'} {callType} call</button>}
    {running && !finished && <>
      <button onClick={speaker}>Choose speaker</button>
      {callType==='video'&&<button onClick={switchCamera}>Switch camera</button>}
      <button onClick={()=>{stream.current?.getAudioTracks().forEach(t=>t.enabled=muted);setMuted(!muted);}}>{muted?'Unmute':'Mute'}</button>
      {callType==='video' && <button onClick={()=>{stream.current?.getVideoTracks().forEach(t=>t.enabled=!camera);setCamera(!camera);}}>{camera?'Camera off':'Camera on'}</button>}
    </>}
    <button onClick={dismiss}>{finished?'Done':running?'End call':incoming?'Decline':'Cancel'}</button>
  </dialog>;
}
