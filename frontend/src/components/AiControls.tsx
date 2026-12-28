'use client';
import {useEffect,useRef,useState} from 'react';
import {apiAuthed} from '@/lib/supabase';
import Link from 'next/link';

export type Answer={text:string;kind?:string;feedback?:string;provider?:string;tip?:string;unsaved?:boolean;cards?:{id:string;name:string;region?:string}[]};
const row={display:'flex',flexWrap:'wrap' as const,gap:8,alignItems:'center',marginBlock:6};
export function problem(e:any){
  if(e.code==='limit'){
    const date=new Date();date.setUTCHours(24,0,0,0);
    return 'More replies at '+date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'.';
  }
  if(e.code==='rate_limited')return 'Please wait one minute before trying again.';
  if(e.status===401)return 'Please sign in again.';
  if(e.status===500||!e.status)return 'Couldn’t connect. Please try again.';
  return e.message||'Please try again.';
}
const reactions = [
  ['topic', '🤔', 'Wrong topic'], ['fact', '❌', 'Incorrect'], ['long', '🥱', 'Too long'],
  ['language', '🌐', 'Wrong language'], ['tone', '😟', 'Harsh tone'],
  ['repeat', '🔁', 'Repetitive'], ['unsafe', '🚩', 'Unsafe'],
];

export function Feedback({token,id}:{token:string;id?:string}){
  const [vote,setVote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(false);
  if(!id)return null;
  async function rate(reason:string){
    setBusy(true);setError(false);
    try{
      await apiAuthed('/ai/feedback',token,{method:'POST',body:JSON.stringify({feedback:id,reason})});
      setVote(reason==='undo'?'':reason);
    }catch{setError(true);}finally{setBusy(false);}
  }
  return <div className="answer-feedback" role="group" aria-label="Rate this answer">
    {vote ? <><span role="status">Thanks for the feedback</span>
      <button type="button" disabled={busy} onClick={()=>rate('undo')}>Undo</button></> : <>
      <button type="button" disabled={busy} onClick={()=>rate('helpful')}>Helpful</button>
      {reactions.map(([reason, emoji, label]) =>
        <button type="button" key={reason} title={label} aria-label={label} disabled={busy}
          onClick={()=>rate(reason)}>{emoji}</button>)}
    </>}
    {error&&<span role="alert">Couldn’t save feedback.</span>}
  </div>;
}
export function Cards({token,answer,choose}:{token:string;answer:Answer;choose:(s:string)=>void}){
  const box=useRef<HTMLDivElement>(null);
  const {kind,cards}=answer;
  useEffect(()=>{
    if(!cards?.length||kind!=='profiles'||!box.current)return;
    const observer=new IntersectionObserver(entries=>{
      const ids=entries.filter(x=>x.isIntersecting).map(x=>{observer.unobserve(x.target);return x.target.getAttribute('data-person');});
      if(ids.length)void apiAuthed('/ai/viewed',token,{method:'POST',body:JSON.stringify({ids})}).catch(()=>{});
    });
    box.current.querySelectorAll('[data-person]').forEach(x=>observer.observe(x));
    return ()=>observer.disconnect();
  },[cards,kind,token]);
  if(kind==='choose')return <div style={row}>{['Profiles','Requests','Matches'].map(q=><button key={q} onClick={()=>choose(q)}>{q}</button>)}</div>;
  if(!cards?.length)return null;
  return <div ref={box} style={{display:'grid',gap:6}}>
    {cards.map(c=><Link key={c.id} data-person={c.id} style={{padding:12,border:'1px solid var(--border)',borderRadius:14,overflowWrap:'anywhere'}}
      href={kind==='profiles'?'/discover/'+c.id:kind==='incoming'?'/connect?tab=incoming':'/chats/'+c.id}>
      <b>{c.name}</b> {c.region} {kind==='incoming'?'· Request':kind==='coach'?'· Choose messages':''} →</Link>)}
    <Link href={kind==='profiles'?'/connect':kind==='incoming'?'/connect?tab=incoming':'/chats'}>View all</Link>
  </div>;
}
const fields={length:['short','normal'],tone:['friendly','casual','formal'],language:['English','Telugu','Hindi','Romanized Telugu','Romanized Hindi'],emoji:['none','occasional']};
export function Preferences({token}:{token:string}){
  const [prefs,setPrefs]=useState<Record<string,string>>({}),[notice,setNotice]=useState(''),[busy,setBusy]=useState(true);
  useEffect(()=>{apiAuthed<Record<string,string>>('/ai/preferences',token).then(setPrefs).catch(()=>setNotice('Preferences unavailable.')).finally(()=>setBusy(false));},[token]);
  async function save(style:Record<string,string>){
    setBusy(true);
    try{
      setPrefs(await apiAuthed<Record<string,string>>('/ai/preferences',token,{method:'POST',body:JSON.stringify({style})}));
      setNotice('Preferences saved.');
    }catch{setNotice('Couldn’t save preferences.');}finally{setBusy(false);}
  }
  return <><div style={row}>{Object.entries(fields).map(([k,list])=><label key={k}>{k}
    <select disabled={busy} value={prefs[k]||''} onChange={e=>{
      const next={...prefs};if(e.target.value)next[k]=e.target.value;else delete next[k];void save(next);
    }}><option value="">Automatic</option>{list.map(v=><option key={v}>{v}</option>)}</select>
  </label>)}<button disabled={busy} onClick={()=>save({})}>Reset preferences</button></div>
  <small role="status">{notice} Only your selected preferences are saved. Ratings are optional and exclude chat text.</small></>;
}
