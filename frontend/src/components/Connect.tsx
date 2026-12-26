'use client';
import { Banner } from '@/components/Pearl';
import { Jewel } from '@/components/Pearl';
import { Report } from '@/components/Report';
import { Portrait } from '@/components/Portrait';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { apiAuthed, supabase } from '@/lib/supabase';
import css from './Connections.module.css';

type Card = {
  id: string; display_name: string; broad_region: string; age: number | null;
  is_age_verified: boolean; avatar_url: string; bio: string; languages: string[];
  relationship_intent: string; interests: string[];
};
type Summary = { slots: number | null; incoming: unknown[]; outgoing: unknown[] };
type Dashboard = { person: { display_name: string; is_discoverable: boolean }; inbox: Summary; remaining: number | null };

export default function Connect({ id }: { id?: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [card, setCard] = useState<Card>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      setCard(undefined);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const token = session.access_token;
      if (id) {
        const item = await apiAuthed<Card>('/discovery/profiles/' + id, token);
        if (active) setCard(item);
      } else {
        const [person, inbox, quota, data] = await Promise.all([
          apiAuthed<Dashboard['person']>('/profiles/me', token),
          apiAuthed<Summary>('/chat/inbox', token),
          apiAuthed<{ messagesRemaining: number | null }>('/chat/quota', token),
          apiAuthed<{ matches: Card[] }>('/discovery/matches?limit=1', token),
        ]);
        if (active) {
          setDashboard({ person, inbox, remaining: quota.messagesRemaining });
          setCard(data.matches[0]);
        }
      }
    }
    load().catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, revision]);

  async function act(action: 'send' | 'skip', intro?: string) {
    if (!card || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const token = session.access_token;
      if (action === 'send') {
        await apiAuthed('/chat/requests', token, { method: 'POST',
          body: JSON.stringify({ recipientId: card.id, introMessage: intro }) });
        dialog.current?.close();
        sessionStorage.setItem('kalya-request-sent',session.user.id + ':' + card.id);
        router.push('/chats');
      } else {
        await apiAuthed('/discovery/profiles/' + card.id + '/skip', token, { method: 'PUT' });
        if (id) router.replace('/connect');
        else setRevision(value => value + 1);
      }
    } catch (e) {
      dialog.current?.close();
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally { setBusy(false); }
  }

  if (loading) return <section className="state pearl" role="status"><Jewel art="hearts"/><span className="eyebrow">Connect</span><h1>Finding matches…</h1><p>Looking for people who fit your preferences.</p><div className="dots" aria-hidden>●　●　●</div><Link href="/profile">Discovery preferences</Link></section>;
  return <div className={css.page}>
    {id ? <Link href="/connect">← Back to discovery</Link> : dashboard && <>
      <Banner art="hearts" label="Discover">
      <h1>Welcome, {dashboard.person.display_name}</h1>
      <div className={css.row}>
        <span>{dashboard.inbox.slots ?? 'Unlimited'} chat slots left</span>
        <span>{dashboard.remaining ?? 'Unlimited'} {dashboard.remaining === 1 ? 'message' : 'messages'} left</span>
        <Link href="/chats">{dashboard.inbox.incoming.length} incoming · {dashboard.inbox.outgoing.length} sent</Link>
        <Link href="/notifications">Notifications</Link>
        <Link href="/ai">AI assistant</Link>
      </div></Banner>
    </>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error} {/limit|slot/i.test(error)&&<Link href="/subscription">View plans</Link>} <button onClick={() => setRevision(v => v + 1)}>Retry</button></p>}
    {card ? <article className={css.profile}>
      {card.avatar_url ? <Portrait src={card.avatar_url} alt="" /> : <div className="portrait-art"><Jewel art="hearts"/></div>}
      <div>
        <h2>{card.display_name}{card.age !== null && ', ' + card.age}</h2>
        <p>{[card.broad_region, ...card.languages.map(l => l.toUpperCase())].filter(Boolean).join(' · ')}</p>
        <p>{card.relationship_intent?.replaceAll('_', ' ')}</p>
        <p>{card.bio}</p>
        <div className={css.row}>{card.interests.map(item => <span key={item}>{item}</span>)}</div>
        {!id && <Link href={'/discover/' + card.id}>View profile</Link>}
        <div className={css.row}>
          <button disabled={busy} className={css.primary} onClick={() => dialog.current?.showModal()}>Connect</button>
          <button disabled={busy} onClick={() => act('skip')}>Skip</button>
          <button disabled={busy} onClick={async () => {
            if (!confirm('Block this person and prevent future contact?')) return;
            setBusy(true);
            try {
              const { data: { session } } = await supabase.auth.getSession();
              if (!session) throw new Error();
              await apiAuthed('/moderation/block',session.access_token,{method:'POST',body:JSON.stringify({blockedUserId:card.id})});
              if (id) router.replace('/connect'); else setRevision(x=>x+1);
            } catch { setError('Could not block this person. Try again.'); }
            finally { setBusy(false); }
          }}>Block</button>
          <Report target={card.id} done={blocked=>{if(!blocked)act('skip');else if(id)router.replace('/connect');else setRevision(x=>x+1);}}/>
        </div>
      </div>
      <dialog className={css.dialog} ref={dialog} aria-labelledby="intro-title">
        <form onSubmit={e => { e.preventDefault(); act('send', String(new FormData(e.currentTarget).get('intro') || '')); }}>
          <h2 id="intro-title">Connect with {card.display_name}</h2>
          <label>Introduction (optional)<textarea name="intro" rows={4} maxLength={200} placeholder="What caught your attention?" /></label>
          <p>Keep it respectful and leave out contact details. Chat opens only after acceptance. Requests expire in 14 days.</p>
          <div className={css.row}>
            <button className={css.primary} disabled={busy}>Send request</button>
            <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          </div>
        </form>
      </dialog>
    </article> : !error && <section>
      <Jewel art="hearts"/><h2>{dashboard?.person.is_discoverable ? 'No suitable matches right now' : 'Your profile is hidden'}</h2>
      <Link href="/profile">Review visibility and preferences</Link> · <button onClick={()=>setRevision(x=>x+1)}>Try again</button>
    </section>}
    <p>Stay safe. Keep your address and financial information private.</p>
  </div>;
}
