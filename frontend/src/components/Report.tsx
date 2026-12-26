'use client';
import {useRef,useState} from 'react';
import {apiAuthed,supabase} from '@/lib/supabase';

export function Report({target,message,chat,done,label='Report'}:{
  target:string;message?:string;chat?:string;done:(blocked:boolean)=>void;label?:string;
}){
  const modal=useRef<HTMLDialogElement>(null);
  const key=useRef('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [received,setReceived]=useState(false);
  const [blocked,setBlocked]=useState(false);
  async function send(form?:FormData){
    if(busy)return;
    setBusy(true);setError('');
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session)throw Error();
      const evidence=form?.has('evidence');
      if(form&&!received){
        await apiAuthed('/moderation/report',session.access_token,{method:'POST',body:JSON.stringify({
          reportedUserId:target,category:form.get('category'),details:form.get('details'),clientKey:key.current,
          relatedChatId:evidence?chat:undefined,relatedMessageId:evidence?message:undefined
        })});
        setReceived(true);
      }
      if(!form||form.has('block')){
        await apiAuthed('/moderation/block',session.access_token,{method:'POST',body:JSON.stringify({blockedUserId:target})});
        setBlocked(true);
      }
    }catch{setError('Could not complete this step. Please retry.');}finally{setBusy(false);}
  }
  return <>
    <button type="button" onClick={()=>{key.current=crypto.randomUUID();setReceived(false);setBlocked(false);setError('');modal.current?.showModal();}}>{label}</button>
    <dialog ref={modal} aria-label="Report a member" className="report-sheet" onCancel={e=>{if(busy)e.preventDefault();}}
      onClose={()=>{if(received)done(blocked);}}>
      {received?<><h2>Report received</h2>
        <p>{blocked?'This person can no longer contact you here.':'You can follow the review in Safety.'}</p>
        {!blocked&&<button disabled={busy} onClick={()=>send()}>Block this person</button>}
      </>:<form onSubmit={e=>{e.preventDefault();send(new FormData(e.currentTarget));}}>
        <h2>Report a member</h2><p>We keep your identity private from this member.</p>
        <label>Reason<select name="category" required defaultValue="">
          <option value="" disabled>Choose a reason</option>
          {['harassment','spam','inappropriate_content','fake_profile','underage','other'].map(k=>
            <option key={k} value={k}>{k.replaceAll('_',' ')}</option>)}
        </select></label>
        <label>Details (optional)<textarea name="details" maxLength={2000}/></label>
        {message&&<label><input name="evidence" type="checkbox"/> Share this message with the assigned reviewer</label>}
        <label><input name="block" type="checkbox"/> Also block this person</label>
        <button disabled={busy}>Submit report</button>
      </form>}
      {error&&<p role="alert">{error}</p>}
      <button disabled={busy} onClick={()=>modal.current?.close()}>{received?'Done':'Cancel'}</button>
    </dialog>
  </>;
}
