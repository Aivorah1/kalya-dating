'use client';
import Image from 'next/image';
import { useModalDialog } from '@/components/useModalDialog';

import { Icon } from '@/components/Icon';
import { useState, useRef, useEffect } from 'react';
import { VoiceNote } from './VoiceNote';
import { apiAuthed } from '@/lib/supabase';

interface AttachmentPickerProps {
  chatId: string;
  session: any;
  onClose: () => void;
  onUpload: (attachment: any) => void;
}

export function AttachmentPicker({ chatId, session, onClose, onUpload }: AttachmentPickerProps) {
  const dialog = useModalDialog();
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

  async function handleFile(file:File){
    setError('');setCandidate(undefined);staged.current=undefined;setStage(0);
    const allowed=['image/png','image/webp','image/jpeg','application/pdf','video/webm','video/mp4','audio/mp4','audio/webm','audio/ogg'];
    const mb=file.type.startsWith('video/')?25:file.type==='application/pdf'?10:5;
    if(!allowed.includes(file.type)||!file.size||file.size>mb*1048576){
      setError('Choose a supported file within the size limit.');return;
    }
    setCandidate(file);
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
        const ticket=await apiAuthed<{asset_id:string;upload_url:string}>('/media/upload-init',token,
          {method:'POST',body:JSON.stringify({mime:candidate.type,size:candidate.size,conversation_id:chatId})});
        setStage(1);
        const form=new FormData();form.append('file',candidate);
        await apiAuthed(ticket.upload_url,token,{method:'PUT',body:form});
        staged.current={file:candidate,id:ticket.asset_id,checksum};
      }
      setStage(2);
      const {id,checksum}=staged.current;
      const result=await apiAuthed('/media/commit',token,{method:'POST',body:JSON.stringify({asset_id:id,checksum})});
      setStage(3);onUpload(result);onClose();
    }catch(err:any){setError(err.message||'Could not submit. Please retry.');}
    finally{setUploading(false);}
  }

  const triggerUpload = (type: 'photo' | 'video' | 'audio' | 'pdf') => {
    if (fileInputRef.current) {
      fileInputRef.current.accept =
        type === 'photo'
          ? 'image/*'
          : type === 'video'
          ? 'video/*'
          : type === 'audio'
          ? 'audio/*'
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
          Attach
        </h3>

        <p>JPEG, PNG, WebP or voice up to 5 MB · MP4 or WebM video up to 25 MB · PDF up to 10 MB</p>
        <p>Free includes 10 lifetime attachments. Elite includes 20 daily. Premium is subject to fair use.</p>
        {candidate?<section>
          <p style={{overflowWrap:'anywhere'}}>{candidate.name} · {Math.ceil(candidate.size/1024)} KB</p>
          {candidate.type.startsWith('image/')?(url&&<Image unoptimized width={640} height={480} alt="Image preview" style={{width:'auto',height:'auto',maxHeight:'28vh',maxWidth:'100%'}} src={url}/>):
           candidate.type.startsWith('video/')?<video style={{maxWidth:'100%',maxHeight:'28vh'}} controls src={url}/>:
           candidate.type.startsWith('audio/')?<audio style={{maxWidth:'100%'}} controls src={url}/>:null}
          <p>Files stay private until scanning approves them.</p>
          <button disabled={uploading} onClick={submit}>Submit for scanning</button>
          <button disabled={uploading} onClick={()=>setCandidate(undefined)}>Choose another</button>
          {uploading&&<progress aria-label="Upload steps" value={stage} max={3}/>}
        </section>:<>
          <label>Take a photo<input type="file" accept="image/*" capture="environment" style={{maxWidth:'100%'}}
            onChange={e=>{const file=e.target.files?.[0];if(file)handleFile(file);}}/></label>
          <VoiceNote submit={handleFile}/>
        </>}
        {/limit reached/i.test(error)&&<p>You can still send text within your plan limits. <a href="/subscription">View plans</a></p>}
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

        <button
          onClick={uploading?undefined:onClose}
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
        </button>

        {uploading && (
          <div style={{ textAlign: 'center', marginTop: '12px', color: 'var(--text-secondary)', fontSize: '14px' }}>
            Uploading…
          </div>
        )}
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
