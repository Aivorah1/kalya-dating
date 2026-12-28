'use client';
import { Banner } from '@/components/Pearl';
import { Jewel } from '@/components/Pearl';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiAuthed,supabase } from '@/lib/supabase';
import DeviceAlerts from '@/components/DeviceAlerts';
import css from '@/components/ProfileSetup.module.css';

const types:Record<string,string>={unavailable:'This connection is no longer available. Discover other profiles',upload_rejected:'Upload rejected. Choose a supported file within the size limit',photo_review:'Photo scanned and awaiting review',message:'New message',request:'Connection request',accepted:'Request accepted',call:'Incoming call',safety:'Report updated',billing:'Billing activity'};
type Inbox={ social:boolean; notices:{id:string;kind:string;created_at:string;read_at:string|null}[] };
export default function Notifications(){
  const router=useRouter();
  const [data,setData]=useState<Inbox>();
  const [reminder,setReminder]=useState('');
  useEffect(()=>{
    let active=true;
    supabase.auth.getSession().then(async ({data:{session}})=>{
      if(!session)return;
      const sub=await apiAuthed<{status:string;plan:string;current_period_end:string}|null>('/billing/subscription',session.access_token);
      if(!active||!sub||!['active','member_paused'].includes(sub.status))return;
      const end=new Date(sub.current_period_end);
      const days=(end.getTime()-Date.now())/86400000;
      if(days<=3 && days>=-7)setReminder(sub.plan+' '+(days>0?'ends ':'ended ')+end.toLocaleString()+'. No automatic charge.');
      else if(days>3)setReminder(sub.plan+' membership · Access '+(sub.status==='active'?'active':'paused')+' until '+end.toLocaleDateString());
    }).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  async function toggle(social:boolean) {
    if (!data || saving) return;
    const previous=data;
    setData({...data,social});
    setSaving(true);
    setError('');
    try {
      const {data:{session}}=await supabase.auth.getSession();
      if(!session)throw new Error();
      setData(await apiAuthed<Inbox>('/profiles/notices',session.access_token,{
        method:'PUT',body:JSON.stringify({social}),
      }));
    } catch {
      setData(previous);
      setError('Unable to change alerts. Your previous setting has been restored.');
    } finally { setSaving(false); }
  }
  const load=useCallback(async(body?:{social?:boolean;id?:string},path?:string)=>{
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)return;
    try{
      setError('');
      setData(await apiAuthed<Inbox>('/profiles/notices',session.access_token,body?{method:'PUT',body:JSON.stringify(body)}:{}));
      if(path)router.push(path);
    }catch {setError('Notifications unavailable. Try again.');}
  },[router]);
  useEffect(()=>{void load();},[load]);
  return <section className={css.card}><Banner art="bell" label="Preferences"><h1>Notifications</h1></Banner>
    {reminder && <p className="notice">{reminder} <button onClick={()=>router.push('/subscription')}>Manage plan</button></p>}
    <div className="columns"><div className="pearl"><h2>Alert settings</h2><DeviceAlerts />
    <p>Alerts are private. Billing and safety updates stay available even if you pause social alerts.</p>
    {error && <p role="alert">{error}</p>}
    {data &&
      <label><input type="checkbox" checked={data.social} disabled={saving} onChange={e=>toggle(e.target.checked)}/>Social alerts</label>}
    </div><div className="pearl activity"><h2>Activity</h2>
    {data && <>
      <button disabled={saving} onClick={()=>load({id:'all'})}>Mark all as read</button>
      {!data.notices.length && <p><Jewel art="bell"/>No updates yet.</p>}
      {data.notices.map(item=><button key={item.id} disabled={saving} onClick={()=>load({id:item.id},item.kind==='request'?'/connect?tab=incoming':item.kind==='unavailable'?'/connect':item.kind==='photo_review'?'/profile':item.kind==='billing'?'/subscription':item.kind==='safety'?'/safety':'/chats')}>
        {!item.read_at && <strong>New · </strong>}{types[item.kind]} · {new Date(item.created_at).toLocaleString()}
      </button>)}
    </>}
    <button disabled={saving} onClick={()=>load()}>Refresh</button></div></div>
  </section>;
}
