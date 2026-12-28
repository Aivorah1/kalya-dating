'use client';
import {useState,useEffect,useRef} from 'react';
import {useModalDialog} from './useModalDialog';
import type {Message} from '@/hooks/useConversation';
import css from './MessageActions.module.css';

export function Receipt({status}:{status:string}){
  const seen=status==='read';
  const label=seen?'Seen':status==='delivered'?'Delivered':'Sent';
  return <span title={label} aria-label={label} role="img" className={css.receipt} data-seen={seen}>
    <svg width="21" height="16" viewBox="0 0 21 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M1 8l4 4 9-10"/>{status!=='sent'&&<path d="M9 10l2 2 9-10"/>}
    </svg>
  </span>;
}

type Action='edit'|'hide'|'delete';
export function MessageActions({message,mine,close,change}:{
  message:Message;mine:boolean;close:()=>void;change:(id:string,action:Action,content?:string)=>Promise<void>
}){
  const dialog=useModalDialog();
  const editor=useRef<HTMLTextAreaElement>(null);
  const [mode,setMode]=useState<'menu'|'edit'|'delete'>('menu');
  const [draft,setDraft]=useState(message.content);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const remaining=Date.parse(message.created_at)+900000-Date.now();
  const [expired,setExpired]=useState(remaining<=0);
  useEffect(()=>{
    const timer=setTimeout(()=>setExpired(true),Math.max(0,remaining));
    return ()=>clearTimeout(timer);
  },[remaining]);
  useEffect(()=>{
    if(mode==='edit') editor.current?.focus();
  },[mode]);
  const editable=mine&&!message.is_deleted&&!message.attachment_kind&&!expired;
  async function apply(action:Action){
    if(busy)return;
    setBusy(true);setError('');
    try {await change(message.id,action,draft.trim());close();}
    catch(e){setError(e instanceof Error?e.message:'Please try again.');setBusy(false);}
  }
  return <dialog className={css.sheet} ref={dialog} aria-label="Message options"
    onCancel={e=>{e.preventDefault();if(!busy)close();}}
    onClick={e=>{if(e.target===dialog.current&&!busy)close();}}>
    <div>
      <h3>{mode==='edit'?'Edit message':mode==='delete'?'Delete message?':'Message options'}</h3>
      <blockquote>{message.is_deleted?'Message deleted':message.content}</blockquote>
      {mode==='menu'&&<>
        {editable&&<button onClick={()=>setMode('edit')}>Edit</button>}
        <button onClick={()=>setMode('delete')}>Delete</button>
      </>}
      {mode==='edit'&&(editable?<form onSubmit={e=>{e.preventDefault();void apply('edit');}}>
        <textarea aria-label="Edit message" ref={editor} value={draft} rows={3} maxLength={10000}
          onChange={e=>setDraft(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/>
        <button aria-label="Save edit" title="Save edit" disabled={busy||!draft.trim()||draft.trim()===message.content}>&#10003;</button>
      </form>:<p>This message can no longer be edited.</p>)}
      {mode==='delete'&&<>
        {mine&&!message.is_deleted&&<button disabled={busy} className={css.danger} onClick={()=>apply('delete')}>Delete for everyone</button>}
        <button disabled={busy} onClick={()=>apply('hide')}>Delete for me</button>
      </>}
      {error&&<p role="alert">{error}</p>}
      <button disabled={busy} onClick={close}>Cancel</button>
    </div>
  </dialog>;
}
