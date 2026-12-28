'use client';

import { useEffect, useRef, useState } from 'react';

type Props = { choose: (file: File) => void; back: () => void };

export function ChatCamera({ choose, back }: Props) {
  const preview = useRef<HTMLVideoElement>(null);
  const recorder = useRef<MediaRecorder>();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState('');
  const [ready, setReady] = useState(false);
  const [sound, setSound] = useState(true);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState<number>();
  const [error, setError] = useState('');
  const generation = useRef(0);

  useEffect(() => {
    const version = ++generation.current;
    const video = preview.current!;
    let stream: MediaStream | undefined;
    setReady(false);
    setError('');
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: device ? { deviceId: { exact: device } } : { facingMode: { ideal: 'environment' } },
        });
        if (version !== generation.current) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        video.srcObject = stream;
        void video.play().catch(() => {});
        const cameras = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (version === generation.current) setDevices(cameras.filter(d => d.kind === 'videoinput'));
      } catch {
        if (version === generation.current) setError('Allow camera access or connect a webcam. You can also go back and choose a file.');
      }
    }
    void open();
    return () => {
      generation.current = version + 1;
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    };
  }, [device]);

  function photo() {
    const video = preview.current!;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = video.videoWidth * scale;
    canvas.height = video.videoHeight * scale;
    const version = generation.current;
    setBusy(true);
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (version !== generation.current) return;
      setBusy(false);
      if (blob) choose(new File([blob], 'Photo.jpg', {type:'image/jpeg'}));
      else setError('Could not capture photo. Try again.');
    }, 'image/jpeg', 0.9);
  }

  async function record() {
    const version = generation.current;
    const camera = preview.current!.srcObject as MediaStream;
    setBusy(true);
    setError('');
    let mic: MediaStream | undefined;
    try {
      const mime = ['video/mp4','video/webm'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mime) throw Error();
      if (sound) mic = await navigator.mediaDevices.getUserMedia({audio:true});
      if (version !== generation.current) {
        mic?.getTracks().forEach(t => t.stop());
        return;
      }
      const tracks = [...camera.getVideoTracks(), ...(mic?.getAudioTracks() ?? [])];
      const rec = new MediaRecorder(new MediaStream(tracks), {mimeType:mime, videoBitsPerSecond:1800000});
      recorder.current = rec;
      const chunks: Blob[] = [];
      let size = 0;
      let failed = false;
      let elapsed = 0;
      rec.ondataavailable = event => {
        chunks.push(event.data);
        size += event.data.size;
        if (size >= 23 * 1048576 && rec.state === 'recording') rec.stop();
      };
      rec.onerror = () => { failed = true; };
      rec.onstop = () => {
        clearInterval(timer);
        mic?.getTracks().forEach(t => t.stop());
        if (version !== generation.current) return;
        setSeconds(undefined);
        setBusy(false);
        if (failed || !size || size > 25 * 1048576) {
          setError('Could not save this clip. Try a shorter recording.');
          return;
        }
        choose(new File(chunks, 'Video.' + mime.split('/')[1], {type:mime}));
      };
      rec.start(500);
      setSeconds(0);
      const timer = window.setInterval(() => {
        if (rec.state !== 'recording') return;
        setSeconds(++elapsed);
        if (elapsed >= 60) rec.stop();
      }, 1000);
    } catch {
      mic?.getTracks().forEach(t => t.stop());
      if (version !== generation.current) return;
      setBusy(false);
      setError('Try turning off sound, allowing microphone access or choosing a saved video.');
    }
  }

  return <section style={{display:'grid',gap:12,textAlign:'center'}}>
    <video ref={preview} muted autoPlay playsInline onLoadedData={() => setReady(true)} onPlaying={() => setReady(true)}
      style={{width:'100%',maxHeight:'45dvh',background:'#161315',borderRadius:16}}/>
    {devices.length > 1 && <select aria-label="Camera" disabled={busy}
      value={device || (preview.current?.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings().deviceId || ''}
      onChange={e => setDevice(e.target.value)} style={{width:'100%',padding:10}}>
      {devices.map((d,i) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Camera '+(i+1)}</option>)}
    </select>}
    {error && <span role="alert">{error}</span>}
    {seconds === undefined ? <>
      <button disabled={!ready || busy} onClick={photo}>Take photo</button>
      <label><input type="checkbox" checked={sound} disabled={busy} onChange={event => setSound(event.target.checked)}/> Record sound</label>
      <button disabled={!ready || busy} onClick={record}>Record video · up to 60 seconds</button>
    </> : <button onClick={() => {if (recorder.current?.state === 'recording') recorder.current.stop();}}>
      Stop recording · {seconds}s
    </button>}
    <button onClick={back}>Back to attachments</button>
  </section>;
}
