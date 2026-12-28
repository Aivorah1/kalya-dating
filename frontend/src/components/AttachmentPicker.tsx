'use client';
import Image from 'next/image';
import { useModalDialog } from '@/components/useModalDialog';

import { Icon } from '@/components/Icon';
import { useState, useRef, useEffect } from 'react';
import { ChatCamera } from './ChatCamera';
import { VoiceNote } from './VoiceNote';
import { apiAuthed, supabase } from '@/lib/supabase';
import { detectContainerMime } from '@/lib/mediaContainer';

interface AttachmentPickerProps {
  chatId: string;
  session: any;
  onClose: () => void;
  onUpload: (attachment: any) => void;
}

export function AttachmentPicker({ chatId, session, onClose, onUpload }: AttachmentPickerProps) {
  const dialog = useModalDialog();
  const [preparing,setPreparing]=useState(false);
  const [camera,setCamera] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [candidate,setCandidate]=useState<File>();
  const [url,setUrl]=useState('');
  const [stage,setStage]=useState(0);
  const staged=useRef<{file:File;id:string;checksum:string}>();
  useEffect(()=>{
    if(!candidate)return;
    const src=URL.createObjectURL(candidate);
    setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[candidate]);

  async function handleFile(rawFile:File){
    setCamera(false);setError('');setCandidate(undefined);staged.current=undefined;setStage(0);
    if(!rawFile.size || rawFile.size>25*1048576){setError('Choose a non-empty file up to 25 MB.');return;}
    setPreparing(true);
    try {
    if (/^image\/hei[cf]$/.test(rawFile.type) || /\.hei[cf]$/i.test(rawFile.name)) {
      if(rawFile.size>5*1048576){setError('Choose a photo up to 5 MB.');return;}
      const {heicTo}=await import('heic-to');
      const jpeg=await heicTo({blob:rawFile,type:'image/jpeg',quality:0.82});
      rawFile=new File([jpeg],'Photo.jpg',{type:'image/jpeg'});
    }
    if (/\.mov$/i.test(rawFile.name)) rawFile=new File([rawFile],rawFile.name,{type:'video/quicktime'});
    let resolvedType = rawFile.type === 'audio/x-m4a' ? 'audio/mp4' : rawFile.type;
    if (!resolvedType || ['video/webm','audio/webm','video/mp4','audio/mp4'].includes(resolvedType)) {
      const detected = await detectContainerMime(rawFile);
      if (detected) {
        resolvedType = detected;
      } else if (['video/webm','audio/webm','video/mp4','audio/mp4'].includes(resolvedType)) {
        setError('Unsupported or invalid media file.');
        return;
      }
    }
    const file = resolvedType !== rawFile.type ? new File([rawFile], rawFile.name, { type: resolvedType, lastModified: rawFile.lastModified }) : rawFile;
    const allowed=['image/png','image/webp','image/jpeg','application/pdf','video/quicktime','video/webm','video/mp4','audio/mp4','audio/webm','audio/ogg'];
    const mb=file.type.startsWith('video/')?25:file.type==='application/pdf'?10:5;
    if(!allowed.includes(file.type)||!file.size||file.size>mb*1048576){
      setError('Choose a supported file within the size limit.');return;
    }
    setCandidate(file);
    } catch {setError('Could not prepare this file. Try exporting it as JPEG or MP4.');}
    finally {setPreparing(false);}
  }
  async function submit(){
    if(!session||!candidate||uploading)return;
    const token=session.access_token;
    setUploading(true);setError('');setStage(0);
    try{
      // Reuse the idempotent commit if its response was lost after the upload.
      if(staged.current?.file!==candidate){
        const hash=await crypto.subtle.digest('SHA-256',await candidate.arrayBuffer());
        const checksum=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
        const ticket=await apiAuthed<{asset_id:string;upload_token:string}>('/media/upload-init',token,
          {method:'POST',body:JSON.stringify({direct:true,mime:candidate.type,size:candidate.size,conversation_id:chatId})});
        setStage(1);
        const upload=await supabase.storage.from('kalya-chat').uploadToSignedUrl(
          'incoming/'+ticket.asset_id,ticket.upload_token,candidate,{contentType:candidate.type});
        if(upload.error) throw Error('Upload interrupted. Check your connection and try again.');
        staged.current={file:candidate,id:ticket.asset_id,checksum};
      }
      setStage(2);
      const {id,checksum}=staged.current;
      const result=await apiAuthed<{status:string}>('/media/commit',token,{method:'POST',body:JSON.stringify({asset_id:id,checksum})});
      if(result.status!=='sent') throw Error('Delivery unconfirmed. Check the conversation before retrying.');
      setStage(3);onUpload(result);onClose();
    }catch(err:any){setError(err.message||'Could not submit. Please retry.');}
    finally{setUploading(false);}
  }

  const triggerUpload = (type: 'photo' | 'video' | 'audio' | 'pdf') => {
    if (fileInputRef.current) {
      fileInputRef.current.accept =
        type === 'photo'
          ? 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif'
          : type === 'video'
          ? 'video/mp4,video/webm,video/quicktime,.mov'
          : type === 'audio'
          ? 'audio/mp4,audio/x-m4a,.m4a,audio/webm,audio/ogg'
          : 'application/pdf';
      fileInputRef.current.click();
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Attach"
      style={{
        position: 'fixed', inset: 0, margin: 'auto auto 0', padding: 0,
        width: 'min(100%, 480px)', maxWidth: '100%', color: 'var(--text-primary)',
        border: 0, borderRadius: '24px 24px 0 0',
      }}
      onCancel={event => {
        event.preventDefault();
        if (!uploading) onClose();
      }}
      onClick={uploading ? undefined : onClose}
    >
      <div
        style={{
          background: 'var(--panel)',
          borderTopLeftRadius: '24px',
          borderTopRightRadius: '24px',
          padding: '24px 20px max(24px,env(safe-area-inset-bottom))',
          width: '100%',
          maxWidth: '480px',maxHeight:'90dvh',overflowY:'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '20px',
            marginBottom: '20px',
            textAlign: 'center',
          }}
        >
          {camera?'Camera':candidate?'Preview':'Attach'}
        </h3>

        {preparing?<p role="status">Preparing preview…</p>:camera?<ChatCamera choose={handleFile} back={()=>setCamera(false)}/>:<>
        {!candidate&&<p>JPEG, HEIC, HEIF, PNG, WebP or voice up to 5 MB · MP4, MOV or WebM video up to 25 MB · PDF up to 10 MB</p>}

        {candidate?<section>
          <p style={{overflowWrap:'anywhere'}}>{candidate.name} · {Math.ceil(candidate.size/1024)} KB</p>
          {candidate.type.startsWith('image/')?(url&&<Image unoptimized width={640} height={480} alt="Image preview" style={{width:'auto',height:'auto',maxHeight:'28vh',maxWidth:'100%'}} src={url}/>):
           candidate.type.startsWith('video/')?<video style={{maxWidth:'100%',maxHeight:'28vh'}} controls playsInline src={url}/>:
           candidate.type.startsWith('audio/')?<audio style={{maxWidth:'100%'}} controls src={url}/>:null}

          {candidate.type==='video/quicktime'&&<p>Converted to MP4 when sent. Preview depends on your browser.</p>}
          <button style={{...optionBtn,width:'100%',background:'var(--primary, #99082d)',color:'white',padding:14,marginTop:12}} disabled={uploading} onClick={submit}>{uploading?'Sending…':'Send'}</button>
          <button disabled={uploading} onClick={()=>{setCandidate(undefined);setError('');}}>Choose another</button>
          {uploading&&<progress aria-label="Upload steps" value={stage} max={3}/>}
        </section>:<>
          <button style={{...optionBtn,width:'100%',flexDirection:'row',justifyContent:'center'}} onClick={()=>{setError('');setCamera(true);}}><Icon name="camera"/> Open camera</button>
          <VoiceNote submit={handleFile}/>
        </>}

        {error && (
          <div
            style={{
              background: 'var(--danger)',
              color: 'var(--surface)',
              padding: '10px 14px',
              borderRadius: '10px',
              marginBottom: '16px',
              fontSize: '13px',
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            display: candidate?'none':'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <button
            onClick={() => triggerUpload('photo')}
            style={optionBtn}
          >
            <Icon name="camera"/> Photo
          </button>
          <button
            onClick={() => triggerUpload('video')}
            style={optionBtn}
          >
            <Icon name="video"/> Video
          </button>
          <button
            onClick={() => triggerUpload('audio')}
            style={optionBtn}
          >
            <Icon name="mic"/> Voice note
          </button>
          <button
            onClick={() => triggerUpload('pdf')}
            style={optionBtn}
          >
            <Icon name="file"/> PDF
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = '';
          }}
        />

        {!uploading && <button
          onClick={onClose}
          style={{
            width: '100%',
            padding: '14px',
            borderRadius: '999px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--text-secondary)',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Cancel
        </button>}

        </>}
      </div>
    </dialog>
  );
}

const optionBtn: React.CSSProperties = {
  padding: '20px 16px',
  borderRadius: '16px',
  border: '1px solid var(--border)',
  background: 'var(--surface)',
  color: 'var(--text-primary)',
  fontSize: '15px',
  fontWeight: 500,
  cursor: 'pointer',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: '8px',
};
