'use client';
import Image from 'next/image';
import { Jewel } from '@/components/Pearl';
import { useEffect,useState } from 'react';
import {apiAuthed,supabase} from '@/lib/supabase';
import css from '@/components/ProfileSetup.module.css';

const dollars=(micro:number)=>'$'+(micro/1e6).toFixed(6);
type Ops={
  spend:{scope:'day'|'month';amount:number;budget:number;level:number}[]|null;
  providers:Record<string,boolean>;
  suspensions:{id:string;target:string;reason:string;hours:number|null}[];
  photos:{revision:string;jpeg_base64:string}[];
  metrics:Record<string,number>;
  appeals:{report_id:string;statement:string}[];
  suspensionAppeals:{id:string;reason:string;statement:string}[];
  suspensionAppealsUnavailable?:boolean;
  refunds:{requested_at:string;checkout_orders:{amount:number;refunded_paise:number;payment_id:string;plan:string;state:string};order_id:string;reason:string;state:string}[];
  reviews:{user_id:string;status:string}[];
};
export default function Operations() {
  const [data,setData]=useState<Ops>();
  const [error,setError]=useState('');
  async function run(path?:string,body?:object) {
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)return;
    try{
      setError('');
      if(path)await apiAuthed('/moderation/'+path,session.access_token,{method:'PUT',body:JSON.stringify(body)});
      setData(await apiAuthed<Ops>('/moderation/operations',session.access_token));
    }catch{setError('Administrator access required or action unavailable.');}
  }
  useEffect(()=>{run();},[]);
  return <section className={css.card}><Jewel art="gear"/><small>OPERATIONS</small><h1>{error && !data ? "Queues unavailable" : "Operations"}</h1>
    {error && <p role="alert">{error}</p>}
    <button className={css.save} onClick={()=>run()}>Refresh queues</button>
    {data && <>
      {Object.entries(data.metrics).map(([name,count])=><div key={name}><strong>{count}</strong> · {name}</div>)}
      <h2>AI spending</h2>
      <p>Estimated charges and reservations in USD. Periods reset at midnight UTC.</p>
      {!data.spend&&<p role="alert">Spending monitor unavailable. Check migration 023 and budget settings.</p>}
      {data.spend?.map(w=><div key={w.scope} role={w.level?'alert':undefined} style={{marginBlock:16,overflowWrap:'anywhere'}}>
        <strong>{w.scope==='day'?'Today':'This month'} · {Math.floor(100*w.amount/w.budget)}%</strong>
        <progress aria-label={'AI spend per '+w.scope} value={Math.min(w.amount,w.budget)} max={w.budget} style={{width:'100%',accentColor:w.level?'var(--danger)':'var(--primary)'}}/>
        {dollars(w.amount)} of {dollars(w.budget)}
        {w.level>0&&<p style={{color:'var(--danger)'}}>{w.level===100?'Budget reached. Paid generation paused.':w.level+'% warning. Review usage and remaining capacity.'}</p>}
      </div>)}
      <h2>API configuration</h2>
      {Object.entries(data.providers).map(([name,configured])=><p key={name}>{name} · {configured?'Configured, connectivity unverified':'Missing configuration'}</p>)}
      <h2>Suspension appeals</h2>
      {data.suspensionAppealsUnavailable && <p role="alert">This queue requires database migration 020. Other queues remain available.</p>}
      {data.suspensionAppeals.map(x=><aside key={x.id}>
        <p>Suspension reason</p><p>{x.reason}</p>
        <p>Member statement</p><p>{x.statement}</p>
        <button onClick={()=>confirm('Restore this account?')&&run('suspension-appeals/'+x.id,{restore:true})}>Restore account</button>
        <button onClick={()=>confirm('Close this appeal and keep the suspension?')&&run('suspension-appeals/'+x.id,{restore:false})}>Keep suspension</button>
      </aside>)}
      <h2>Independent suspension reviews</h2>
      {data.suspensions.map(x=><aside key={x.id}>{x.target} · {x.hours?x.hours+' hours':'Permanent'}<p>{x.reason}</p>
        <button onClick={()=>run('suspensions/'+x.id,{approved:true})}>Approve suspension</button>
        <button onClick={()=>run('suspensions/'+x.id,{approved:false})}>Reject</button>
      </aside>)}
      <h2>Scanned portraits</h2>
      {data.photos.map(photo=><aside key={photo.revision}>
        <Image unoptimized width={180} height={180} alt="Photo awaiting moderation" src={'data:image/jpeg;base64,'+photo.jpeg_base64}/>
        <button onClick={()=>run('photos/'+photo.revision,{approved:true})}>Approve photo</button>
        <button onClick={()=>run('photos/'+photo.revision,{approved:false})}>Reject photo</button>
      </aside>)}
      <h2>Appeals</h2>
      {data.appeals.map(a=><aside key={a.report_id}>{a.report_id}<p>{a.statement}</p>
        {['reopen','uphold'].map(decision=><button key={decision} onClick={()=>run('appeals/'+a.report_id,{decision})}>{decision}</button>)}
      </aside>)}
      <h2>Refund requests</h2>
      <p>Review the payment in Razorpay. Only a confirmed provider refund changes access.</p>
      {data.refunds.map(r=><aside key={r.order_id}><strong>{r.checkout_orders.plan} · {r.checkout_orders.state==='refunded'?'processed':r.state}</strong>
        <p>{new Date(r.requested_at).toLocaleString()} · {r.order_id} · {r.checkout_orders.payment_id}</p>
        <p>Paid ₹{r.checkout_orders.amount/100} · Refunded ₹{r.checkout_orders.refunded_paise/100} · Remaining ₹{(r.checkout_orders.amount-r.checkout_orders.refunded_paise)/100}</p>
        <p>{r.reason}</p>
        {r.checkout_orders.state==='captured' && ['requested','reviewing'].includes(r.state) && <>
        <button onClick={()=>run('refunds/'+r.order_id,{state:'reviewing'})}>Start review</button>
        <button onClick={()=>run('refunds/'+r.order_id,{state:'declined'})}>Decline request</button></>}
      </aside>)}
      {data.reviews.length > 0 && <><h2>Age reviews</h2>
      <p>Use only an approved external check. Record a reference, never identity documents.</p>
      {data.reviews.map(r=><aside key={r.user_id}>{r.user_id} · {r.status}
        {[true,false].map(approved=><button key={String(approved)} onClick={()=>{
          const reference=prompt('External verification reference');
          if(reference) run('age-reviews/'+r.user_id,{approved,reference});
        }}>{approved?'Confirm adult':'Decline'}</button>)}
      </aside>)}
      </>}
    </>}
  </section>;
}
