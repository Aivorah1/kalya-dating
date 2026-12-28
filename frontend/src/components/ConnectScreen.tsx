'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect, useState} from 'react';
import {useRequests} from '@/hooks/useRequests';
import {apiAuthed} from '@/lib/supabase';
import {RequestProfile} from './RequestProfile';
import Connect from './Connect';
import {Jewel} from './Pearl';
import {Report} from './Report';
import css from './Connections.module.css';

type Tab = 'discover' | 'incoming' | 'outgoing';
type Action = 'accept' | 'decline' | 'block' | 'withdraw';

export default function ConnectScreen({tab}:{tab:Tab}) {
  const router=useRouter();
  const {incoming,outgoing,chats,loading,error,session,refresh}=useRequests();
  const [waitingFor,setWaitingFor]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');

  useEffect(()=>{
    if(tab!=='outgoing'||!session) return;
    const [owner,recipient]=(sessionStorage.getItem('kalya-request-sent')||'').split(':');
    if(owner===session.user.id&&recipient){
      sessionStorage.removeItem('kalya-request-sent');
      setWaitingFor(recipient);
      setNotice('Request sent. Chat opens when they accept.');
    }
  },[tab,session]);

  useEffect(()=>{
    if(!waitingFor||busy||loading||error||document.hidden) return;
    const chat=chats.find(c=>c.other.id===waitingFor);
    if(chat) {
      setWaitingFor('');
      router.replace('/chats/'+chat.id);
    } else if(!outgoing.some(r=>r.recipient.id===waitingFor)){
      setWaitingFor('');
      setNotice('This request is no longer pending.');
    }
  },[waitingFor,busy,loading,error,chats,outgoing,router]);

  async function respond(id:string,action:Action) {
    if(!session||busy) return;
    if(action==='block'&&!confirm('Block this person and decline the request?')) return;
    setBusy(true);
    setNotice('');
    try {
      const result=await apiAuthed<{chat?:{id:string}}>('/chat/requests/'+id+'/respond',session.access_token,{
        method:'PUT',body:JSON.stringify({action}),
      });
      if(result.chat?.id) {
        router.push('/chats/'+result.chat.id);
        return;
      }
      if(action==='withdraw'&&outgoing.find(r=>r.id===id)?.recipient.id===waitingFor) setWaitingFor('');
      setNotice(action==='block'?'Account blocked.':action==='withdraw'?'Request withdrawn.':'Request declined.');
    } catch(e) {
      setNotice(e instanceof Error?e.message:'Please try again.');
    } finally {await refresh();setBusy(false);}
  }

  const received=tab==='incoming';
  const requests=received?incoming:outgoing;
  return <div className={css.page}>
    <div className={css.discoveryTitle}>
      <h1>Connect</h1><Link href="/profile">Discovery preferences</Link>
    </div>
    <nav className={css.connectTabs} aria-label="Connect sections">
      <Link href="/connect" aria-current={tab==='discover'?'page':undefined}>Discover</Link>
      <Link href="/connect?tab=incoming" aria-current={received?'page':undefined}>Incoming
        {incoming.length>0&&<span>{incoming.length}</span>}</Link>
      <Link href="/connect?tab=outgoing" aria-current={tab==='outgoing'?'page':undefined}>Outgoing
        {outgoing.length>0&&<span>{outgoing.length}</span>}</Link>
    </nav>
    {tab==='discover'?<Connect/>:<section>
      <div className={css.discoveryTitle}>
        <h2>{received?'Incoming requests':'Outgoing requests'}</h2>
        <button disabled={loading||busy} onClick={refresh}>Refresh</button>
      </div>
      {notice&&<aside role="status">{notice}
        {/slot|limit/i.test(notice)&&<> <Link href="/chats">Manage chats</Link> · <Link href="/subscription">View plans</Link></>}
      </aside>}
      {error&&<p role="alert">{error}</p>}
      {loading?<p role="status">Loading requests…</p>:!error&&!requests.length?
        <p><Jewel art="mail"/>{received?'No incoming requests right now.':'No pending requests sent.'}</p>:
        requests.map(r=>{
          const person='sender' in r?r.sender:r.recipient;
          return <article key={r.id}>
            <RequestProfile person={person} busy={busy} accept={received?()=>respond(r.id,'accept'):undefined}
              date={new Date(r.created_at).toLocaleDateString([],{month:'short',day:'numeric'})}/>
            {r.intro_message&&<p>{r.intro_message}</p>}
            <div className={css.row}>
              {received?<><button disabled={busy} className={css.primary} onClick={()=>respond(r.id,'accept')}>Accept</button>
                <button disabled={busy} onClick={()=>respond(r.id,'decline')}>Decline</button>
                <button disabled={busy} onClick={()=>respond(r.id,'block')}>Block</button>
                <Report target={person.id} done={blocked=>{if(blocked)void refresh();else void respond(r.id,'decline');}}/>
              </>:<><span>Pending</span><button disabled={busy} onClick={()=>respond(r.id,'withdraw')}>Withdraw</button></>}
            </div>
          </article>;
        })}
    </section>}
  </div>;
}
