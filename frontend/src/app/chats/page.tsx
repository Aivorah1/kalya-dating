'use client';
import { Banner } from '@/components/Pearl';
import { Jewel } from '@/components/Pearl';
import { Report } from '@/components/Report';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState,useEffect } from 'react';
import { useRequests } from '@/hooks/useRequests';
import { apiAuthed } from '@/lib/supabase';
import css from '@/components/Connections.module.css';

export default function ChatsPage() {
  const router = useRouter();
  const { incoming, outgoing, chats, loading, error, session, refresh } = useRequests();
  const [filter, setFilter] = useState('');
  const [unread, setUnread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [waitingFor,setWaitingFor] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(()=>{
    if (!session) return;
    const [owner,recipient] = (sessionStorage.getItem('kalya-request-sent') || '').split(':');
    if (owner === session.user.id && recipient) {
      setWaitingFor(recipient);
      sessionStorage.removeItem('kalya-request-sent');
      setNotice('Request sent. Chat opens when they accept.');
    }
  },[session]);

  useEffect(()=>{
    if (!session || !waitingFor || busy) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      if (!active) return;
      if (!document.hidden) {
        try {
          const inbox = await apiAuthed<{chats:{id:string;other:{id:string}}[];outgoing:{recipient:{id:string}}[]}>('/chat/inbox',session.access_token);
          if (!active) return;
          const chat = inbox.chats.find(c=>c.other.id===waitingFor);
          if (chat && !document.hidden) {
            setWaitingFor('');
            router.replace('/chats/'+chat.id);
            return;
          }
          if (!chat && !inbox.outgoing.some(r=>r.recipient.id===waitingFor)) {
            setWaitingFor('');
            setNotice('This request is no longer pending.');
            void refresh();
            return;
          }
        } catch { /* A temporary connection loss should not clear the pending request. */ }
      }
      if (active) timer = setTimeout(check, 3500);
    }
    timer = setTimeout(check, 1500);
    return ()=>{ active=false; clearTimeout(timer); };
  },[session,waitingFor,busy,refresh,router]);

  async function respond(id: string, action: string) {
    if (busy || !session) return;
    if (action === 'close' && !confirm('Close this chat for both people? Its slot becomes available after 24 hours.')) return;
    if (action === 'block' && !confirm('Block this person and decline the request?')) return;
    const reason = action === 'report' ? prompt('Report and decline this request. What happened?') : '';
    if (reason === null) return;
    setBusy(true);
    setNotice('');
    try {
      const path = action === 'close' ? '/chat/conversations/' + id + '/close' : '/chat/requests/' + id + '/respond';
      const result = await apiAuthed<{ chat?: { id: string } }>(path, session.access_token, {
        method: 'PUT', body: JSON.stringify({ action, reason }),
      });
      if (result.chat?.id) { setWaitingFor(''); return router.push('/chats/' + result.chat.id); }
      setNotice(action === 'block' ? 'Account blocked. They can no longer contact you.' : action === 'report' ? 'Report submitted.' : action === 'close' ? 'Chat closed. Slot releases in 24 hours.' : 'Request updated.');
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Please try again.'); }
    finally { await refresh(); setBusy(false); }
  }

  const results = chats.filter(c => (!unread || c.unread > 0) &&
    c.other.display_name.toLowerCase().includes(filter.toLowerCase()));
  return <div className={css.page}>
    <Banner art="chat" label="Your connections">
    <h1>Chats</h1>
    <div className={css.row}><Link href="/connect">Discover profiles</Link>
      <Link href="/safety">Safety</Link>
      <button disabled={loading} onClick={refresh}>Refresh</button></div></Banner>
    {notice && <aside role="status">{notice}
      {/slot|limit/i.test(notice)&&<><a href="#active">Manage chats</a> · <Link href="/subscription">View plans</Link></>}
      <button onClick={()=>setNotice('')}>Done</button></aside>}
    {error && <p role="alert">{error}</p>}
    {loading ? <p className="checking" role="status">Loading inbox…</p> : <div className={css.split}>
      <section>
        <h2>Incoming requests</h2>
        {!incoming.length && <p><Jewel art="mail"/>No incoming requests</p>}
        {incoming.map(r => <article key={r.id}>
          <h3>{r.sender.display_name}</h3>
          <p>{r.sender.broad_region}</p><p>{r.intro_message}</p>
          <div className={css.row}>{['Accept','Decline','Block'].map(action =>
            <button className={action === 'Accept' ? css.primary : ''} key={action} disabled={busy}
              onClick={() => respond(r.id, action.toLowerCase())}>{action}</button>)}
            <Report target={r.sender.id} done={blocked=>{if(blocked)refresh();else respond(r.id,'decline');}}/></div>
        </article>)}
        <h2>Outgoing requests</h2>
        {!outgoing.length && <p>No outgoing requests</p>}
        {outgoing.map(r => <article key={r.id}>
          <h3>{r.recipient.display_name}</h3><p>{r.intro_message}</p>
          <button disabled={busy} onClick={() => respond(r.id, 'withdraw')}>Withdraw</button>
        </article>)}
      </section>
      <section id="active">
        <h2>Conversations</h2>
        <input type="search" aria-label="Search conversations" placeholder="Search by name" value={filter} onChange={e => setFilter(e.target.value)} />
        <label><input type="checkbox" checked={unread} onChange={e => setUnread(e.target.checked)} /> Unread only</label>
        {!results.length && <p><Jewel art="chat"/>{chats.length ? 'No matching chats' : 'Accepted requests will appear here.'}</p>}
        {results.map(c => <article key={c.id} className={css.row}>
          <Link href={'/chats/' + c.id}>{c.other.display_name}{c.unread > 0 && ' · ' + c.unread + ' unread'}</Link>
          <button disabled={busy} onClick={() => respond(c.id, 'close')}>Close chat</button>
        </article>)}
      </section>
    </div>}
  </div>;
}
