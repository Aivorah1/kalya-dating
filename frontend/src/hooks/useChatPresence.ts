'use client';
import {useEffect,useState} from 'react';
import {apiAuthed} from '@/lib/supabase';

type Peer={online:boolean;lastSeen:string};
type Visit={active:boolean;peer:Peer|null};

export function useChatPresence(chatId:string, token?:string) {
  const [peer,setPeer]=useState<Peer|null>(null);
  useEffect(()=>{
    setPeer(null);
    if(!token) return;
    const path='/chat/conversations/'+chatId+'/presence';
    let visit='',entered=false,pending=false,stopped=false;
    const send=(id:string,operation:string)=>apiAuthed<Visit>(path,token,{
      method:'PUT',keepalive:operation==='leave',body:JSON.stringify({visit:id,operation})
    });
    function leave(){
      const previous=visit;
      visit='';
      entered=false;
      setPeer(null);
      if(previous) void send(previous,'leave').catch(()=>{});
    }
    async function sync(){
      if(stopped||pending||!visit||document.hidden) return;
      const id=visit;
      pending=true;
      try {
        const result=await send(id,entered?'pulse':'enter');
        if(id!==visit || stopped){
          if(result.active) void send(id,'leave').catch(()=>{});
          return;
        }
        entered=true;
        setPeer(result.peer);
      } catch { if(id===visit) setPeer(null); }
      finally { pending=false; }
    }
    function open(){
      if(document.hidden) return;
      if(!visit) visit=crypto.randomUUID();
      void sync();
    }
    function visibility(){ if(document.hidden) leave(); else open(); }
    function focus(){entered=false; open();}
    open();
    const timer=setInterval(sync,4000);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('focus',focus);
    window.addEventListener('pagehide',leave);
    window.addEventListener('pageshow',open);
    return ()=>{
      stopped=true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('focus',focus);
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('pageshow',open);
      leave();
    };
  },[chatId,token]);
  return peer;
}
