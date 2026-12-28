'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { HeartScene } from '@/components/HeartScene';
import { Jewel } from '@/components/Pearl';
import { RequestProfile } from '@/components/RequestProfile';
import { Portrait } from '@/components/Portrait';
import { Icon } from '@/components/Icon';
import type { IncomingRequest, OutgoingRequest, AcceptedChat } from '@/hooks/useRequests';
import { apiAuthed, supabase } from '@/lib/supabase';
import css from './Overview.module.css';

type Person = { display_name:string; is_discoverable:boolean };
type Card = { id:string; display_name:string; avatar_url:string|null; age:number|null; broad_region:string|null; isNew:boolean };
type Inbox = { slots:number|null; incoming:IncomingRequest[]; outgoing:OutgoingRequest[]; chats:AcceptedChat[] };
type Subscription = { plan:string; current_period_end:string; status:string; provider:string };
type Data = {
  person:Person; inbox:Inbox; discovery:{profiles:Card[]}; quota:{messagesRemaining:number|null};
  membership:{plan:string}; subscription:Subscription|null;
};

const paths = {
  person:'/profiles/me', inbox:'/chat/inbox', discovery:'/discovery/overview',
  quota:'/chat/quota', membership:'/billing/entitlements', subscription:'/billing/subscription',
};
const keys = Object.keys(paths) as (keyof Data)[];
const title = (name:string)=>name.charAt(0).toUpperCase()+name.slice(1);
const date = (value:string)=>new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});

function Avatar({name,src}:{name:string;src?:string|null}) {
  return <span className={css.avatar} aria-hidden>{src ? <Portrait src={src} width={54} height={54}/> : Array.from(name)[0]?.toUpperCase()}</span>;
}

export default function OverviewPage(){
  const [data,setData]=useState<Partial<Data>>({});
  const [failed,setFailed]=useState<(keyof Data)[]>([]);
  const [loading,setLoading]=useState(true);
  const [revision,refresh]=useState(0);
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const reload=()=>refresh(n=>n+1);

  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),60000);
    async function load(){
      setLoading(true);
      setFailed([]);
      const {data:{session}}=await supabase.auth.getSession();
      if(!session) throw Error('Session unavailable');
      if(!active)return;
      await Promise.all(keys.map(async key=>{
        try{
          const result=await apiAuthed<Data[typeof key]>(paths[key],session.access_token,{signal:controller.signal});
          if(active)setData(previous=>({...previous,[key]:result}));
        }catch{
          if(active){
            setFailed(previous=>[...previous,key]);
            setData(previous=>({...previous,[key]:undefined}));
          }
        }
      }));
    }
    load().catch(()=>{if(active){setData({});setFailed(keys);}}).finally(()=>{
      clearTimeout(timeout);
      if(active)setLoading(false);
    });
    return ()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[revision]);

  useEffect(()=>{
    const since=Date.now();
    function resume(){
      if(!document.hidden && !loading && !busy && Date.now()-since>15000)refresh(n=>n+1);
    }
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    return ()=>{document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);};
  },[loading,busy,revision]);

  async function respond(request:IncomingRequest,action:'accept'|'decline'){
    if(busy || (action==='decline'&&!confirm('Decline the request from '+request.sender.display_name+'?')))return;
    setBusy(request.id);
    setNotice('');
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session)throw Error('No session');
      await apiAuthed('/chat/requests/'+request.id+'/respond',session.access_token,{
        method:'PUT',body:JSON.stringify({action}),
      });
      setNotice(action==='accept'?'Request accepted. Your chat is ready.':'Request declined.');
    }catch{
      setNotice('Couldn’t confirm the change. Check your requests and available chat slots.');
    }finally{setBusy('');reload();}
  }

  const {person,inbox,discovery,quota,membership,subscription}=data;
  const unavailable=(key:keyof Data)=>failed.includes(key)?'Unavailable':'Loading…';
  const unread=inbox?.chats.reduce((total,c)=>total+c.unread,0);
  const chats=inbox?.chats.slice().sort((a,b)=>Number(b.unread>0)-Number(a.unread>0));
  const profiles=person?.is_discoverable?discovery?.profiles:undefined;
  const requests=inbox&&(sent?inbox.outgoing:inbox.incoming);
  const plan=membership?.plan;
  const end=subscription?.current_period_end;
  const expired=end && Date.parse(end)<=Date.now();
  const paused=subscription?.status==='member_paused'&&!expired;
  const profileCount=profiles?.filter(p=>p.isNew).length;
  return <div className={css.page}>
    <header className={css.welcome}>
      <div className={css.greeting}>
        <span className="eyebrow">Your overview</span>
        <h1>Welcome{person && <>, <em>{person.display_name}</em></>}</h1>
        <p>{person?.is_discoverable===false?'Your profile is hidden from discovery.':
          inbox?.incoming.length?inbox.incoming.length+(inbox.incoming.length===1?' person wants':' people want')+' to connect with you.':
          unread?'You have '+unread+' unread '+(unread===1?'message.':'messages.'):'Meet people who share your interests.'}</p>
        <div className={css.buttons}>
          {person?.is_discoverable===false?<Link className="ruby" href="/profile">Manage visibility →</Link>:<Link className="ruby" href="/connect">Connect <span aria-hidden>→</span></Link>}
          <button onClick={reload} disabled={loading||!!busy}>{loading?'Updating…':'Refresh'}</button>
        </div>
      </div>
      <div className={css.hearts}><HeartScene/></div>
    </header>
    {failed.length>0 && <div role="alert" className={css.alert}>Some details couldn’t load. <button onClick={reload}>Try again</button></div>}
    <nav className={css.metrics} aria-label="Your activity">
      {([
        ['#people','person','New profiles',person?.is_discoverable===false?'Hidden':profileCount],
        ['/connect?tab=incoming','request','Requests',inbox?.incoming.length],
        ['#chats','chat','Unread messages',unread],
        ['#membership','crown','Current plan',plan&&title(plan)],
      ] as const).map(([href,art,label,value])=><a key={href} href={href}>
        <Jewel art={art}/><div><strong>{value??'—'}</strong><span>{label}</span></div>
      </a>)}
    </nav>

    <div className={css.grid}>
      <section id="people" className={css.panel}>
        <div className={css.heading}><h2>People for you</h2><Link href="/connect">Connect →</Link></div>
        {!person ? <p>{unavailable('person')}</p> : !person.is_discoverable ?
          <p>Turn on discovery in <Link href="/profile">your profile</Link> to see people here.</p> :
          !profiles ? <p>{unavailable('discovery')}</p> : !profiles.length ?
          <div className={css.empty}><Jewel art="flower"/><p>No profiles match your preferences right now.</p><Link href="/profile">Edit preferences →</Link></div> :
          <>
            <p>New profiles in this selection joined in the last 7 days.</p>
            <div className={css.gallery}>
              {profiles.map(p=><Link href={'/discover/'+p.id} key={p.id}>
                <div className={css.photo}>
                  {p.avatar_url?<Portrait src={p.avatar_url}/>:<Jewel art="person"/>}
                  {p.isNew&&<small>New</small>}
                </div>
                <strong>{p.display_name}{p.age!=null && ', '+p.age}</strong>
                <span>{p.broad_region||'View profile →'}</span>
              </Link>)}
            </div>
          </>}
      </section>

      <section id="membership" className={css.plan}>
        <Jewel art="crown"/>
        <span className="eyebrow">Subscription</span>
        <h2>{plan?title(plan):unavailable('membership')}</h2>
        {subscription && end && (expired||paused||subscription.status==='refunded'||subscription.plan===plan) &&
          <p>{subscription.status==='refunded'?'Refunded':expired?title(subscription.plan)+' ended '+date(end):
            paused?title(subscription.plan)+' paused · Restore by '+date(end):
            (subscription.provider==='demo'?'Test access':'Active')+' until '+date(end)}</p>}
        {failed.includes('subscription')&&<p>Expiry details unavailable</p>}
        <dl>
          <div><dt>Chat slots left</dt><dd>{inbox?inbox.slots??'Unlimited':'—'}</dd></div>
          <div><dt>Messages left today</dt><dd>{quota?quota.messagesRemaining??'Unlimited':'—'}</dd></div>
        </dl>
        {plan&&plan!=='premium'&&!paused&&<Link className="ruby" href="/subscription?plan=premium">Upgrade to Premium →</Link>}
        <Link href="/subscription">{paused?'Restore access':'Manage plan and invoices'} →</Link>
      </section>

      <section className={css.panel} id="requests">
        <div className={css.heading}><h2>Connection requests</h2><Link href={sent?'/connect?tab=outgoing':'/connect?tab=incoming'}>View all →</Link></div>
        <div className={css.switch}>
          <button onClick={()=>setSent(false)} aria-pressed={!sent}>Received · {inbox?.incoming.length??'—'}</button>
          <button onClick={()=>setSent(true)} aria-pressed={sent}>Sent · {inbox?.outgoing.length??'—'}</button>
        </div>
        <p role="status">{notice}</p>
        {!requests?<p>{unavailable('inbox')}</p>:!requests.length?
          <div className={css.empty}><Jewel art="mail"/><p>{sent?'No pending requests sent.':'No incoming requests right now.'}</p></div>:
          requests.slice(0,4).map(r=>{
            const other='sender' in r?r.sender:r.recipient;
            return <div className={css.row} key={r.id}>
              <div><RequestProfile person={other} date={date(r.created_at)} busy={!!busy||loading}
                accept={'sender' in r?()=>respond(r,'accept'):undefined}/>
                {r.intro_message&&<p className={css.intro}>{r.intro_message}</p>}</div>
              {'sender' in r?<div className={css.respond}>
                <button disabled={!!busy||loading} onClick={()=>respond(r,'accept')}>Accept</button>
                <button disabled={!!busy||loading} onClick={()=>respond(r,'decline')}>Decline</button>
              </div>:<span>Pending</span>}
            </div>;
          })}
      </section>

      <section id="chats" className={css.panel}>
        <div className={css.heading}><h2>Chats {chats&&'· '+chats.length}</h2><Link href="/chats#active">Open all →</Link></div>
        {!chats?<p>{unavailable('inbox')}</p>:!chats.length?
          <div className={css.empty}><Jewel art="chat"/><p>Chats appear here after a request is accepted.</p><Link href="/connect">Find people →</Link></div>:
          chats.slice(0,5).map(c=><Link className={css.row} key={c.id} href={'/chats/'+c.id}>
            <Avatar name={c.other.display_name} src={c.other.avatar_url}/>
            <div style={{minWidth:0}}><strong>{c.other.display_name}</strong><p style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{c.latest?((c.latest.mine&&!c.latest.deleted?'You: ':'')+c.latest.text):'Open conversation'}</p></div>
            <span aria-hidden>{c.unread||'→'}</span>
          </Link>)}
      </section>
    </div>
    <nav className={css.tools} aria-label="Overview shortcuts">
      <Link href="/ai"><Icon name="AI"/> AI assistant</Link>
      <Link href="/notifications"><Icon name="bell"/> Notifications</Link>
      <Link href="/profile"><Icon name="Profile"/> Edit profile</Link>
    </nav>
  </div>;
}
