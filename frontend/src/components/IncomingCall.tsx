'use client';
import {useEffect,useState} from 'react';
import {apiAuthed,supabase} from '@/lib/supabase';
import {CallScreen} from './calls/CallScreen';

type Ring={id:string;chat_id:string;caller_id:string;call_type:'voice'|'video';name:string};
export function IncomingCall({owner}:{owner:string}){
  const [ring,setRing]=useState<Ring>();
  useEffect(()=>{
    if(ring)return;
    let alive=true,pending=false;
    async function check(){
      if(document.hidden||pending)return;
      pending=true;
      try{
        const {data}=await supabase.from('call_sessions').select('id,chat_id,caller_id,call_type')
          .eq('callee_id',owner).eq('status','ringing').not('offer_sdp','is',null)
          .gt('created_at',new Date(Date.now()-45000).toISOString()).order('created_at',{ascending:false}).limit(1);
        const row=data?.[0];
        if(!row||!alive)return;
        const {data:{session}}=await supabase.auth.getSession();
        if(!session||session.user.id!==owner)return;
        const inbox=await apiAuthed<{chats:{id:string;other:{id:string;display_name:string}}[]}>('/chat/conversations',session.access_token);
        const person=inbox.chats.find(c=>c.id===row.chat_id&&c.other.id===row.caller_id)?.other;
        if(person&&alive)setRing({...row,name:person.display_name});
      }catch{/* A later poll can recover a transient failure. */}finally{pending=false;}
    }
    check();
    const timer=setInterval(check,6000);
    document.addEventListener('visibilitychange',check);
    return ()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',check);};
  },[owner,ring]);
  if(!ring)return null;
  return <CallScreen partnerName={ring.name} partnerId={ring.caller_id} chatId={ring.chat_id} callType={ring.call_type}
    incoming={ring.id} onEnd={()=>setRing(undefined)} onBlock={async()=>{
      if(!confirm('Block this caller and end contact?'))return;
      try{
        const {data:{session}}=await supabase.auth.getSession();
        if(!session)throw Error();
        await apiAuthed('/moderation/block',session.access_token,{method:'POST',body:JSON.stringify({blockedUserId:ring.caller_id})});
        setRing(undefined);alert('Caller blocked.');
      }catch{alert('Unable to block. Try again.');}
    }}/>;
}
