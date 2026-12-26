'use client';

import { Banner } from '@/components/Pearl';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, apiAuthed, api } from '@/lib/supabase';
import { RazorpayCheckout } from '@/components/billing/RazorpayCheckout';

interface Plan {
  available:boolean;
  demoAvailable?:boolean;
  plan: string;
  display_name: string;
  monthly_price_paise: number;
  monthly_price_inr: string;
  concurrent_chat_slots: number | null;
  messages_per_day: number | null;
  voice_calls_per_partner_per_day: number;
  video_calls: boolean;
  ai_conversation_draft: boolean;
  ai_personal: boolean;
  discovery_priority: boolean;
}

const FEATURES = [
  { key: 'concurrent_chat_slots', label: 'Concurrent chat slots', free: '2', elite: '50', premium: 'Unlimited' },
  { key: 'messages_per_day', label: 'Messages per day', free: '30', elite: '500', premium: 'Unlimited' },
  { key: 'voice_calls', label: 'Calls / partner / day', free: '0', elite: '2', premium: 'Unlimited' },
  { key: 'video_calls', label: 'Video calls', free: '—', elite: 'Shared quota', premium: '✓' },
  { key: 'ai_conversation_draft', label: 'AI reply drafts', free: '—', elite: '✓', premium: '✓' },
  { key: 'ai_personal', label: 'Personal AI assistant', free: '—', elite: '—', premium: '✓' },
  { key: 'attachments', label: 'Attachments', free: '10 lifetime', elite: '20 daily', premium: 'Fair use' },
];

export default function SubscriptionPage() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activating,setActivating]=useState('');
  const [notice,setNotice]=useState('');
  const [review, setReview] = useState('');
  const [verifyPending, setVerifyPending] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<Plan | null>(null);
  const [history,setHistory] = useState<{orders:{id:string;state:string;plan:string;amount:number;refunded_paise:number;refund_requests:{state:string}|null}[];subscription: {current_period_end:string;provider_subscription_id:string;plan:string;status:string;provider:string}|null; receipts: {id:string;type:string;created_at:string;amount_micros:number;provider_payment_id:string;metadata?:{plan?:string;order_id?:string;list_price_paise?:number}}[]}>();
  const [currentPlan, setCurrentPlan] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [planError, setPlanError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadMembership() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!active) return;
        if (error) throw error;
        setSession(data.session);
        if (!data.session) { setCheckingSession(false); return; }
        const token = data.session.access_token;
        const [records, ent] = await Promise.all([
          apiAuthed<NonNullable<typeof history>>('/billing/history', token),
          apiAuthed<{plan: string}>('/billing/entitlements', token),
        ]);
        if (!active) return;
        setHistory(records);
        setCheckingSession(false);
        if (!['free', 'elite', 'premium'].includes(ent.plan)) throw Error('Unknown plan');
        if (active) setCurrentPlan(ent.plan);
      } catch {
        if (active) {
          setCheckingSession(false);
          setPlanError(true);
        }
      }
    }
    loadMembership();
    return () => { active = false; };
  }, [attempt]);

  const awaitingPlan = planError || (!!session && currentPlan === null);
  const sub = history?.subscription;
  const end = sub?.current_period_end ? new Date(sub.current_period_end) : null;
  const unexpired = !!end && end.getTime() > Date.now();
  const restorable = sub?.status === 'member_paused' && unexpired;
  const canCancel = sub?.status === 'active' && unexpired && sub.plan === currentPlan && ['demo','razorpay'].includes(sub.provider);
  const selected = plans.find(p=>p.plan===review && p.plan!=='free');
  const locked = awaitingPlan || !!activating || !!checkoutPlan || verifyPending || restorable;
  const expiry = end?.toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});

  useEffect(()=>{
    const plan = new URLSearchParams(window.location.search).get('plan');
    if(plan==='premium'||plan==='elite')setReview(plan);
  },[]);

  function refreshMembership(){
    setHistory(undefined);
    setCheckingSession(true);
    setPlanError(false);
    setAttempt(n=>n+1);
  }

  async function changeAccess(action:'cancel'|'restore'){
    if (!session || !sub || activating || awaitingPlan || checkoutPlan || verifyPending) return;
    const cancel = action==='cancel';
    if(!confirm(cancel
      ? 'Switch to Free now? Paid features will stop. You can restore access until '+expiry+' IST. This does not issue a refund.'
      : 'Restore '+sub.plan+' until '+expiry+' IST at no charge?'))return;
    setActivating(action);
    setNotice('');
    setError('');
    try {
      await apiAuthed('/billing/membership-access',session.access_token,{method:'POST',
        body:JSON.stringify({order:sub.provider_subscription_id,action})});
      setNotice(cancel?'Switched to Free. You can restore your remaining time below.':'Access restored. No payment was taken.');
      setReview('');
    }catch{
      setError('Couldn’t confirm the change. Check your membership below.');
    }finally{
      setActivating('');
      refreshMembership();
    }
  }

  useEffect(() => {
    api<Plan[]>('/billing/plans')
      .then(setPlans)
      .catch(() => setPlans([]))
      .finally(() => setLoading(false));
  }, []);

  async function activateDemo(plan:Plan){
    if(!session||!plan.demoAvailable||!currentPlan||awaitingPlan||activating||checkoutPlan)return;
    if(!confirm('Activate '+plan.display_name+' for 30 days? This replaces your current demo plan. No money will be charged.'))return;
    setActivating(plan.plan);
    setError('');
    setNotice('');
    try{
      const result=await apiAuthed<{plan:string}>('/billing/demo-checkout',session.access_token,{
        method:'POST',body:JSON.stringify({plan:plan.plan,expected:currentPlan})
      });
      setCurrentPlan(result.plan);
      setReview('');
      setNotice(plan.display_name+' activated for testing. ₹0 paid. See Plan and receipts below.');
      setAttempt(n=>n+1);
    }catch{
      setError('Couldn’t confirm test activation. Refresh your plan and receipts before retrying.');
      setAttempt(n=>n+1);
    }finally{setActivating('');}
  }

  function handleUpgrade(plan:Plan) {
    if (locked || currentPlan===plan.plan || currentPlan==='premium') return;
    if (!session) return router.push('/signup');
    if (plan.plan==='free') return;
    setError('');
    setNotice('');
    setReview(plan.plan);
    requestAnimationFrame(()=>document.getElementById('payment-review')?.scrollIntoView({block:'center'}));
  }

  const onCheckoutSuccess = async (result: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    plan: string;
  }) => {
    setVerifyPending(true);
    try {
      await apiAuthed('/billing/confirm-payment', session.access_token, {
        method: 'POST',
        body: JSON.stringify(result),
      });
      setCheckoutPlan(null);
      setReview('');
      setError('');
      setNotice('Payment confirmed. Check your current plan and receipt below.');
      setVerifyPending(false);
      refreshMembership();
    } catch {
      setCheckoutPlan(null);
      setError('Payment verification pending. Refresh payment status before trying again.');
      refreshMembership();
    }
  };

  if (loading || checkingSession) {
    return (
      <div style={{ minHeight: 'calc(100dvh - var(--top))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p className="checking" role="status">Loading plans…</p>
      </div>
    );
  }

  return (
    <div data-plan-view={session?'member':'public'} style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 16px 96px' }}>
      <Banner art="crown" label="Membership">
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '36px', color: 'var(--primary)', marginBottom: '8px' }}>
          {session ? 'Your plan and receipts' : 'Choose your KALYA plan'}
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '16px' }}>
          One payment for 30 days. No automatic renewal. Safety features are always free.
        </p>
      </Banner>

      {notice && <p className="notice" role="status">{notice}</p>}
      {session && currentPlan && !planError && <section className="membership-summary pearl">
        <div>
          <h2>Current plan · {currentPlan[0].toUpperCase()+currentPlan.slice(1)}</h2>
          {canCancel && <p>Ends {expiry} IST. You’ll return to Free automatically. No further charges.</p>}
          {restorable && <p>Your {sub?.plan} access is off. Restore it for free before {expiry} IST.</p>}
          {currentPlan==='free' && end && !unexpired && <p>Previous membership ended {expiry} IST. Choose a plan to renew.</p>}
          {currentPlan==='free' && !restorable && !end && <p>Compare plans below. You can keep using Free.</p>}
          <a href="#receipts">Payments, refunds and receipts ↓</a>
        </div>
        {canCancel && <button type="button" className="outline" disabled={locked} onClick={()=>changeAccess('cancel')}>Cancel membership</button>}
        {restorable && <button type="button" className="ruby" disabled={!!activating || verifyPending || awaitingPlan} onClick={()=>changeAccess('restore')}>Restore access</button>}
      </section>}
      {selected && session && !awaitingPlan && !restorable && currentPlan!=='premium' && currentPlan!==selected.plan &&
        <section id="payment-review" className="membership-summary pearl" aria-label="Review payment">
          <div>
            <span className="eyebrow">Review payment</span>
            <h2>{selected.display_name} · ₹{selected.monthly_price_inr}</h2>
            <p>One payment for 30 days. No automatic renewal.</p>
            {currentPlan==='elite' && <p><strong>Upgrading replaces Elite immediately.</strong> Unused days won’t carry over or reduce the price.</p>}
            {!selected.available && <p role="status">Razorpay checkout is currently unavailable. Your plan won’t change.</p>}
          </div>
          <div className="membership-actions">
            {selected.available && <button type="button" className="ruby" disabled={locked}
              onClick={()=>{setError('');setCheckoutPlan(selected);}}>Pay ₹{selected.monthly_price_inr} with Razorpay</button>}
            {selected.demoAvailable && <button type="button" className="outline" disabled={locked} onClick={()=>activateDemo(selected)}>Test activation · ₹0</button>}
            <button type="button" className="outline" disabled={!!checkoutPlan || !!activating} onClick={()=>{setReview('');router.replace('/subscription',{scroll:false});}}>Cancel</button>
          </div>
        </section>}
      {error && (
        <div role="alert"
          style={{
            background: 'var(--danger)',
            color: 'var(--surface)',
            padding: '12px 16px',
            borderRadius: '12px',
            marginBottom: '24px',
            fontSize: '14px',
          }}
        >
          {error}
        </div>
      )}

      {planError ? (
        <div className="notice" role="alert">
          We couldn&apos;t verify your current plan. Purchases are paused.{' '}
          <button onClick={() => {
            setPlanError(false);
            setCheckingSession(true);
            setError('');
            setHistory(undefined);
            setAttempt(value => value + 1);
          }}>Retry plan check</button>
        </div>
      ) : awaitingPlan && <p role="status">Checking your current plan...</p>}
      {!plans.length && <div className="notice" role="status">Plans are unavailable right now. <button onClick={()=>window.location.reload()}>Try again</button></div>}
      {/* Plan cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
          gap: '24px',
          marginBottom: '48px',
        }}
      >
        {plans.map((plan) => {
          const isCurrent = !!session && currentPlan === plan.plan;
          const isPopular = plan.plan === 'premium';
          return (
            <div
              className="pearl plan" key={plan.plan}
              style={{
                background: 'var(--surface)',
                border: `2px solid ${isCurrent ? 'var(--primary)' : 'var(--border)'}`,
                borderRadius: '24px',
                padding: '28px 24px',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
                boxShadow: isPopular ? '0 8px 32px rgba(106,32,53,0.12)' : 'none',
              }}
            >
              {isPopular && (
                <div
                  style={{
                    position: 'absolute',
                    top: '-12px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    background: 'var(--primary)',
                    color: 'var(--surface)',
                    padding: '4px 16px',
                    borderRadius: '12px',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                >
                  PREMIUM
                </div>
              )}
              {isCurrent && (
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '12px',
                    color: 'var(--primary)',
                    fontWeight: 600,
                    marginBottom: '8px',
                  }}
                >
                  CURRENT PLAN
                </div>
              )}

              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', margin: '0 0 4px' }}>
                {plan.display_name}
              </h2>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', marginBottom: '16px' }}>
                <span style={{ fontSize: '32px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {plan.plan === 'free' ? 'Free' : `₹${plan.monthly_price_inr}`}
                </span>
                {plan.plan !== 'free' && (
                  <span style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>/ 30 days</span>
                )}
              </div>

              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 24px', flex: 1 }}>
                {FEATURES.map((f) => {
                  const raw =
                    f.key === 'voice_calls'
                      ? plan.voice_calls_per_partner_per_day
                      : (plan as any)[f.key];
                  const fallback = (f as Record<string, string>)[plan.plan] ?? '—';
                  const display =
                    typeof raw === 'boolean'
                      ? raw
                        ? '✓'
                        : '—'
                      : raw === null
                        ? 'Unlimited'
                        : raw === 0
                          ? f.key === 'voice_calls'
                            ? '0'
                            : '—'
                          : raw !== undefined
                            ? String(raw)
                            : fallback;
                  const isIncluded = display !== '—' && display !== '0';
                  return (
                    <li
                      key={f.key}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '8px 0',
                        fontSize: '14px',
                        color: isIncluded ? 'var(--text-primary)' : 'var(--text-secondary)',
                        borderBottom: '1px solid var(--border)',
                      }}
                    >
                      <span>{f.label}</span>
                      <span style={{ fontWeight: 600 }}>{display}</span>
                    </li>
                  );
                })}
              </ul>

              {session && plan.demoAvailable && !isCurrent && currentPlan!=='premium' && !restorable && (
                <button type="button" className="ruby" style={{width:'100%',minHeight:48,marginBottom:8}}
                  disabled={locked} onClick={()=>activateDemo(plan)}>
                  {activating===plan.plan?'Activating…':'Bypass payment · Test '+plan.display_name}
                </button>
              )}
              {(plan.available||!plan.demoAvailable||!session||isCurrent)&&<button
                onClick={() => handleUpgrade(plan)}
                disabled={locked || isCurrent || (!!session && (plan.plan==='free' || currentPlan==='premium'))}
                style={{
                  background: isCurrent ? 'var(--secondary-surface)' : 'var(--primary)',
                  color: isCurrent ? 'var(--text-secondary)' : 'var(--surface)',
                  border: 'none',
                  padding: '14px 20px',
                  borderRadius: '16px',
                  fontWeight: 600,
                  fontSize: '15px',
                  cursor: isCurrent ? 'default' : 'pointer',
                  minHeight: '48px',
                  opacity: isCurrent ? 0.7 : 1,
                }}
              >
                {awaitingPlan ? (planError ? 'Plan unavailable' : 'Checking plan...') : isCurrent ? 'Your plan' : !session?'Create account':restorable?'Restore access above':plan.plan === 'free'?'Free after expiry':currentPlan==='premium'?'Available after expiry':review===plan.plan?'Review above':'Upgrade to '+plan.display_name}
              </button>}
            </div>
          );
        })}
      </div>


      {/* Safety notice */}
      <div
        style={{
          background: 'var(--secondary-surface)',
          border: '1px solid var(--border)',
          borderRadius: '16px',
          padding: '20px 24px',
          textAlign: 'center',
        }}
      >
        <p style={{ margin: 0, color: 'var(--text-primary)', fontSize: '14px' }}>
          <strong>Safety is never paywalled.</strong> Reporting, blocking, and account deletion are free on all plans.
        </p>
      </div>

      {session && <section id="receipts" style={{padding:20,overflowWrap:'anywhere',scrollMarginTop:100}}>
        <h2>Plan and receipts</h2>
        <p>Fair use applies. One payment covers 30 days. No automatic renewal. Access returns to Free at expiry.</p>
        {history && !history.orders.length && <p>No purchases yet.</p>}
        <p>Closing checkout does not reverse a completed payment. For a captured payment, use Request refund below. Refunds are reviewed separately.</p>
        {history?.orders.map(o=><div key={o.id} style={{marginBlock:16}}>
          <strong>{o.plan} · {o.id.startsWith('demo_')?'Test activation · ₹0 paid · List price ₹'+o.amount/100:'₹'+o.amount/100+' · '+o.state}</strong>
          {o.refunded_paise>0 && <p>Refunded ₹{o.refunded_paise/100}</p>}
          {o.state==='pending' && <p>Awaiting payment confirmation. Check your receipt before paying again. <button onClick={()=>window.location.reload()}>Refresh status</button></p>}
          {o.state==='captured' && !o.id.startsWith('demo_') && (o.refund_requests ? <p>Refund · {o.refund_requests.state}</p> :
            <button style={{color:'var(--primary)',padding:12}} onClick={async()=>{
              const reason=prompt('Why are you requesting a refund? This submits a request for review.');
              if(!reason)return;
              try{
                await apiAuthed('/billing/refund-request',session.access_token,{method:'POST',body:JSON.stringify({order:o.id,reason})});
                setHistory(await apiAuthed<NonNullable<typeof history>>('/billing/history',session.access_token));
              }catch{setError('Unable to submit request. Please check the purchase and reason.');}
            }}>Request refund</button>)}
        </div>)}
        {history && <button style={{color:'var(--primary)'}} onClick={()=>window.location.reload()}>Refresh payment status</button>}
        {history?.receipts.map(r=>{
          const demo=r.provider_payment_id?.startsWith('demo_');
          return <article key={r.id} className="receipt" style={{padding:16,marginBlock:12,border:'1px solid var(--border)',borderRadius:12}}>
            <h3>KALYA · {demo?'Test receipt':r.type==='refund'?'Refund receipt':'Payment receipt'}</h3>
            {demo&&<strong>Simulation only · No money collected</strong>}
            <p>{new Date(r.created_at).toLocaleString()} · {r.metadata?.plan}</p>
            <p>Receipt ID · {r.id}<br/>Order · {r.metadata?.order_id||'—'}<br/>Reference · {r.provider_payment_id}</p>
            {demo&&r.metadata?.list_price_paise!=null&&<p>Plan price · ₹{r.metadata.list_price_paise/100}</p>}
            <strong>{r.type==='refund'?'Refunded':'Paid'} · ₹{(r.amount_micros/1000000).toFixed(2)} INR</strong>
            <p>Payment record only. This is not a tax invoice.</p>
            <button type="button" onClick={e=>{
              const receipt=e.currentTarget.closest('article');
              if(!receipt)return;
              const frame=document.createElement('iframe');
              frame.title='Print receipt';
              frame.style.cssText='position:fixed;left:-10000px;width:800px;height:600px';
              document.body.appendChild(frame);
              const doc=frame.contentDocument,win=frame.contentWindow;
              if(!doc||!win){frame.remove();setError('Printing is unavailable in this browser.');return;}
              const copy=receipt.cloneNode(true) as HTMLElement;
              copy.querySelector('button')?.remove();
              doc.title='KALYA receipt '+r.id;
              doc.body.style.cssText='font:16px/1.6 sans-serif;overflow-wrap:anywhere;color:#25151e';
              doc.body.appendChild(copy);
              win.onafterprint=()=>frame.remove();
              win.focus();
              win.print();
              setTimeout(()=>frame.remove(),120000);
            }}>Print or save PDF</button>
          </article>;
        })}
      </section>}
      {checkoutPlan && session && (
        <RazorpayCheckout
          plan={checkoutPlan.plan}
          amount={checkoutPlan.monthly_price_paise}
          onSuccess={onCheckoutSuccess}
          onError={(msg) => setError(msg)}
          onClose={() => {setCheckoutPlan(null);setNotice('Checkout closed. Check payment status if you attempted payment.');refreshMembership();}}
        />
      )}
    </div>
  );
}
