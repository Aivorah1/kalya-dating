'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/supabase';
import { Icon } from './Icon';
import styles from '@/app/Home.module.css';

type Plan = {
  plan:string; display_name:string; monthly_price_paise:number; available:boolean; demoAvailable:boolean;
  concurrent_chat_slots:number|null; messages_per_day:number|null; ai_personal:boolean;
  ai_conversation_draft:boolean; video_calls:boolean;
};

export function Plans(){
  const [plans,setPlans]=useState<Plan[]>();
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const ctrl=new AbortController();
    const timeout=setTimeout(()=>ctrl.abort(),60000);
    let active=true;
    api<Plan[]>('/billing/plans',{signal:ctrl.signal}).then(rows=>{
      if(active)setPlans(rows.filter(p=>['free','elite','premium'].includes(p.plan)));
    }).catch(()=>{if(active)setPlans([]);}).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;clearTimeout(timeout);ctrl.abort();};
  },[attempt]);
  return <section id="plans" className={styles.plans}>
    <span className={styles.label}>Memberships</span>
    <h2>Start free. <em>Choose your pace.</em></h2>
    <p>Elite and Premium last 30 days with no automatic renewal.</p>
    {!plans ? <p role="status">Loading current plans…</p> : !plans.length ?
      <p role="status">Plans couldn’t load. <button onClick={()=>{setPlans(undefined);retry(n=>n+1);}}>Try again</button> or <Link href="/subscription">open Subscription</Link>.</p> :
      <div className={styles.tiers}>{plans.map(p=>{
        const free=p.plan==='free', premium=p.plan==='premium';
        const art=free?'flower':premium?'crown':'rings';
        const features=[
          p.concurrent_chat_slots===null?'Unlimited active chats':p.concurrent_chat_slots+' active chats',
          p.messages_per_day===null?'Unlimited messages':p.messages_per_day+' messages per day',
          ...(p.video_calls?['Voice and video calls']:['Profile discovery and requests']),
          ...(p.ai_conversation_draft?['AI reply drafts']:[]),
          ...(p.ai_personal?['Personal AI assistant']:[]),
        ];
        return <article key={p.plan} className={premium?styles.premium:undefined}>
          <span className="jewel" aria-hidden style={{backgroundImage:'url(/ruby/'+art+'.webp)'}}/>
          <h3>{p.display_name}</h3>
          <div><strong>₹{(p.monthly_price_paise/100).toLocaleString('en-IN')}</strong> {free?'to join':'/ 30 days'}</div>
          {p.demoAvailable && <small>₹0 with payment bypass during testing</small>}
          <ul>{features.map(item=><li key={item}>{item}</li>)}</ul>
          <Link className={premium?'ruby':'outline'} href={free?'/signup':'/subscription?plan='+p.plan}>
            {free?'Join for free':'Explore '+p.display_name}
          </Link>
        </article>;
      })}</div>}
    <Link href="/subscription">Compare all plan features →</Link>
  </section>;
}

const examples=[
  ['Coffee','I’m always looking for a good filter coffee.','I know a tiny place with great dosa too. What’s your favourite spot?'],
  ['Music','I’ve had the same playlist on repeat for a week.','Let’s trade songs. Which one should I listen to first?'],
  ['Travel','My favourite trips are the ones I don’t plan.','What’s the best place you’ve found by accident?'],
];

export function Conversation(){
  const [index,setIndex]=useState(0);
  const [,message,reply]=examples[index];
  return <section className={styles.conversation}>
    <div>
      <span className={styles.label}>Optional AI reply drafts</span>
      <h2>Stuck on <em>what to say?</em></h2>
      <p>With Elite or Premium, ask for a suggestion and make it your own. You decide what to send.</p>
      <div className={styles.topics} role="group" aria-label="Choose an example topic">
        {examples.map(([topic],i)=><button key={topic} aria-pressed={i===index} onClick={()=>setIndex(i)}>{topic}</button>)}
      </div>
    </div>
    <div className={styles.chat} aria-live="polite">
      <small>Example conversation</small>
      <p>{message}</p>
      <div><strong><Icon name="AI"/> Suggested reply</strong><p>{reply}</p></div>
    </div>
  </section>;
}
