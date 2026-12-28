'use client';
import { Banner, Jewel } from '@/components/Pearl';
import { Portrait } from '@/components/Portrait';
import Link from 'next/link';
import { useState } from 'react';
import { useRequests } from '@/hooks/useRequests';
import { apiAuthed } from '@/lib/supabase';
import css from '@/components/Connections.module.css';

export default function ChatsPage() {
  const { chats, loading, error, session, refresh } = useRequests();
  const [filter, setFilter] = useState('');
  const [unread, setUnread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function closeChat(id: string) {
    if (busy || !session || !confirm('Close this chat for both people? Its slot becomes available after 24 hours.')) return;
    setBusy(true);
    setNotice('');
    try {
      await apiAuthed('/chat/conversations/' + id + '/close', session.access_token, {method:'PUT'});
      setNotice('Chat closed. Slot releases in 24 hours.');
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
      <button onClick={()=>setNotice('')}>Done</button></aside>}
    {error && <p role="alert">{error}</p>}
    {loading ? <p className="checking" role="status">Loading inbox…</p> : (
      <section id="active" className={css.threads}>
        <h2>Conversations</h2>
        <input type="search" aria-label="Search conversations" placeholder="Search by name" value={filter} onChange={e => setFilter(e.target.value)} />
        <label><input type="checkbox" checked={unread} onChange={e => setUnread(e.target.checked)} /> Unread only</label>
        {!results.length && <p><Jewel art="chat"/>{chats.length ? 'No matching chats' : 'Your conversations will appear here.'}</p>}
        {results.map(c => <article key={c.id} className={css.thread}>
          <Link href={'/chats/'+c.id}>
            <span className={css.face}>{c.other.avatar_url?
              <Portrait src={c.other.avatar_url} width={50} height={50} alt=""/>:
              c.other.display_name.slice(0,1).toUpperCase()}</span>
            <div className={css.summary}>
              <strong>{c.other.display_name}</strong>
              <p data-unread={c.unread>0}>{c.latest?
                (c.latest.mine&&!c.latest.deleted?'You: ':'')+c.latest.text:'Start a conversation'}</p>
            </div>
            <div className={css.activity}>
              {c.latest&&<time dateTime={c.latest.at}>{new Date(c.latest.at).toLocaleDateString()===new Date().toLocaleDateString()
                ? new Date(c.latest.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
                : new Date(c.latest.at).toLocaleDateString([],{day:'numeric',month:'short'})}</time>}
              {c.unread>0&&<b aria-label={c.unread+' unread'}>{c.unread}</b>}
            </div>
          </Link>
          <details><summary aria-label={'Manage chat with '+c.other.display_name}>⋯</summary>
            <button disabled={busy} onClick={()=>closeChat(c.id)}>Close chat</button>
          </details>
        </article>)}
      </section>
    )}
  </div>;
}
