'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Banner, Jewel } from '@/components/Pearl';
import { api, apiAuthed, supabase } from '@/lib/supabase';
import css from '@/components/Connections.module.css';

type Summary = { slots: number | null; incoming: unknown[]; outgoing: unknown[] };
type Dashboard = { person: { display_name: string; is_discoverable: boolean }; inbox: Summary; remaining: number | null };

export default function OverviewPage() {
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [membership, setMembership] = useState<{plan:string;price?:string}>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setError(false);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const token = session.access_token;
      // Membership outages should never block access to chats or discovery.
      Promise.all([
        apiAuthed<{plan:string}>('/billing/entitlements',token),
        api<{plan:string;monthly_price_inr:string}[]>('/billing/plans'),
      ]).then(([ent,plans])=>{
        if(active)setMembership({plan:ent.plan,price:plans.find(p=>p.plan==='premium')?.monthly_price_inr});
      }).catch(()=>{ if(active)setMembership(undefined); });
      const [person, inbox, quota] = await Promise.all([
        apiAuthed<Dashboard['person']>('/profiles/me', token),
        apiAuthed<Summary>('/chat/inbox', token),
        apiAuthed<{messagesRemaining: number | null}>('/chat/quota', token),
      ]);
      if (active) setDashboard({person, inbox, remaining: quota.messagesRemaining});
    }
    load().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [revision]);

  if (error) return <section className="state pearl" role="alert">
    <p>Couldn’t load your overview.</p>
    <button onClick={() => setRevision(v => v + 1)}>Try again</button>
    <Link href="/onboarding">Check profile setup</Link>
  </section>;
  if (!dashboard) return <p className="checking" role="status">Loading your overview…</p>;

  const {person, inbox, remaining} = dashboard;
  return <div className={css.page}>
    <Banner art="hearts" label="Overview">
      <h1>Welcome, {person.display_name}</h1>
      <div className={css.row}>
        <span>{inbox.slots ?? 'Unlimited'} chat {inbox.slots === 1 ? 'slot' : 'slots'} left</span>
        <span>{remaining ?? 'Unlimited'} {remaining === 1 ? 'message' : 'messages'} left</span>
      </div>
      <Link className={css.connectButton} href="/connect">Connect <span aria-hidden>→</span></Link>
    </Banner>
    {!person.is_discoverable && <p>Your profile is hidden. <Link href="/profile">Manage visibility</Link></p>}
    <section className={css.membership} aria-label="Subscription">
      <Jewel art="crown"/>
      <div>
        <Link href="/subscription">Subscription{membership && ' · '+membership.plan[0].toUpperCase()+membership.plan.slice(1)}</Link>
        {membership && membership.plan!=='premium' ?
          <p>Premium includes unlimited messages and chat slots.{membership.price && ' ₹'+membership.price+' for 30 days.'}</p> :
          <p>View plans, manage access and find receipts.</p>}
      </div>
      {membership && membership.plan!=='premium' ?
        <Link className={css.connectButton} href="/subscription?plan=premium">Upgrade to Premium</Link> :
        <Link href="/subscription">Manage subscription →</Link>}
    </section>
    <nav className={css.shortcuts} aria-label="Overview shortcuts">
      <Link href="/chats"><Jewel art="request"/><div>Requests<p>{inbox.incoming.length} incoming · {inbox.outgoing.length} sent</p></div></Link>
      <Link href="/notifications"><Jewel art="bell"/><div>Notifications<p>See recent updates</p></div></Link>
      <Link href="/ai"><Jewel art="spark"/><div>AI assistant<p>Get help with a reply</p></div></Link>
    </nav>
  </div>;
}
