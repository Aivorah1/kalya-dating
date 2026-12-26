'use client';

import { Banner } from '@/components/Pearl';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, apiAuthed, api } from '@/lib/supabase';
import { RazorpayCheckout } from '@/components/billing/RazorpayCheckout';

type Billing={name:string;email:string;address:string;city:string;state:string;pin:string;country:string};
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
  const [history,setHistory] = useState<{customer:{name:string;email:string};bypassAvailable:boolean;orders:{id:string;state:string;plan:string;amount:number;refunded_paise:number;refund_requests:{state:string}|null}[];subscription: {current_period_end:string;provider_subscription_id:string;plan:string;status:string;provider:string}|null; receipts: {invoice?:{number:string;issued:string;supplier:string;address:string;gstin:string;serviceCode:string;placeOfSupply:string;taxBreakdown:string;recipient:string;taxPaise:number;totalPaise:number}|null;id:string;type:string;created_at:string;amount_micros:number;provider_payment_id:string;metadata?:{billing?:Billing;invoice_number?:string;valid_until?:string;plan?:string;order_id?:string;list_price_paise?:number}}[]}>();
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
        const last=records.receipts.find(r=>r.metadata?.billing)?.metadata?.billing;
        setBilling({name:last?.name||records.customer?.name||'',email:records.customer?.email||data.session.user.email||'',
          address:last?.address||'',city:last?.city||'',state:last?.state||'',pin:last?.pin||'',country:'India'});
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
  const [billing,setBilling]=useState<Billing>();
  const [method,setMethod]=useState(false);
  const testAvailable=history?.bypassAvailable && (!unexpired || sub?.provider==='demo' || currentPlan==='free');
  const [coupon,setCoupon]=useState('');
  const [offer,setOffer]=useState('');
  const [quote,setQuote]=useState<{plan:string;amount:number;credit:number;discount:number;code:string}>();
  const selected = plans.find(p=>p.plan===review && p.plan!=='free');
  const locked = awaitingPlan || !!activating || !!checkoutPlan || verifyPending || restorable;
  const expiry = end?.toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});

  useEffect(()=>{
    const plan = new URLSearchParams(window.location.search).get('plan');
    if(plan==='premium'||plan==='elite')setReview(plan);
  },[]);

  const ready=quote && quote.plan===review && quote.code===offer && coupon.trim()===offer ? quote : null;
  useEffect(()=>{
    let cancelled=false;
    setQuote(undefined);
    if(!selected?.available || !session || awaitingPlan || restorable || currentPlan===review || currentPlan==='premium')return;
    apiAuthed<{plan:string;amount:number;credit:number;discount:number}>('/billing/quote',session.access_token,
      {method:'POST',body:JSON.stringify({plan:review,coupon:offer})})
      .then(q=>{if(!cancelled)setQuote({...q,code:offer});})
      .catch(()=>{if(!cancelled)setError(offer?'Couldn’t apply this code. Remove it or check the offer.':'Unable to verify price. Refresh to retry.');});
    return ()=>{cancelled=true;};
  },[selected,review,offer,session,awaitingPlan,restorable,currentPlan]);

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
    if(!session||!testAvailable||!currentPlan||locked||!billing||!method)return;
    setActivating(plan.plan);
    setError('');
    setNotice('');
    try{
      const result=await apiAuthed<{plan:string;order:string}>('/billing/demo-checkout',session.access_token,{
        method:'POST',body:JSON.stringify({plan:plan.plan,expected:currentPlan,billing})
      });
      setCurrentPlan(result.plan);
      setReview('');
      setMethod(false);
      router.replace('/subscription#receipts',{scroll:false});
      setNotice(plan.display_name+' activated. Payment completed · ₹0. Your test invoice is ready below.');
      setInvoiceOrder(result.order);
      refreshMembership();
    }catch{
      setError('Couldn’t confirm activation. Check your plan and invoices before retrying.');
      setMethod(false);
      refreshMembership();
    }finally{setActivating('');}
  }

  const [invoiceOrder,setInvoiceOrder]=useState('');
  useEffect(()=>{
    if(invoiceOrder&&history)document.getElementById(invoiceOrder)?.scrollIntoView({block:'center'});
  },[invoiceOrder,history]);

  function handleUpgrade(plan:Plan) {
    if (locked || currentPlan===plan.plan || currentPlan==='premium') return;
    if (!session) return router.push('/signup');
    if (plan.plan==='free') return;
    setError('');
    setNotice('');
    setInvoiceOrder('');
    setMethod(false);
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
        <section id="payment-review" className="pearl billing-flow" aria-label="Checkout">
          <span className="eyebrow">{method?'2 of 2 · Payment method':'1 of 2 · Billing details'}</span>
          <h2>{selected.display_name} · ₹{selected.monthly_price_inr}</h2>
          <p>30 days of access · No automatic renewal</p>
          {currentPlan==='elite' && <p>Premium replaces Elite immediately.</p>}
          {billing && !method && <form onSubmit={e=>{e.preventDefault();setError('');setMethod(true);
            requestAnimationFrame(()=>document.getElementById('payment-review')?.scrollIntoView({block:'start'}));}}>
            <div className="billing-fields">
            {([
              ['name','Full name','name',90],['email','Verified email','email',254],
              ['address','Street address','street-address',180],['city','City','address-level2',80],
              ['state','State or union territory','address-level1',80],['pin','PIN code','postal-code',6],
              ['country','Country','country-name',40]
            ] as const).map(([key,label,auto,max])=><label key={key}>{label}
              <input name={key} autoComplete={auto} required maxLength={max} readOnly={key==='email'||key==='country'}
                pattern={key==='pin'?'[1-9][0-9]{5}':'.*[^ ].*'} inputMode={key==='pin'?'numeric':'text'}
                title={key==='pin'?'Enter your six-digit Indian PIN code':undefined}
                value={billing[key]} onChange={e=>setBilling({...billing,[key]:e.target.value})}/></label>)}
            </div>
            <p>These details will appear on your invoice. For testing, you can use a sample address.</p>
            <button className="ruby" disabled={locked}>Choose payment method</button>
          </form>}
          {billing && method && <>
            <p><strong>{billing.name}</strong> · {billing.email}<br/>{billing.address}, {billing.city}, {billing.state} {billing.pin}, India</p>
            <button type="button" className="outline" disabled={locked} onClick={()=>setMethod(false)}>Edit billing details</button>
            <h3>Choose payment method</h3>
            {testAvailable && <div className="billing-option">
              <strong>Free testing · 100% discount</strong>
              <p>No card or UPI details needed. You’ll get a ₹0 test invoice.</p>
              <button type="button" className="ruby" disabled={locked} onClick={()=>activateDemo(selected)}>
                {activating?'Activating…':'Bypass payment · ₹0'}</button>
            </div>}
            <div className="billing-option">
            <strong>UPI, card or net banking · Razorpay</strong>
            {selected.available && <>
              <label>Offer code <input maxLength={48} disabled={locked} value={coupon} onChange={e=>setCoupon(e.target.value)}/></label>
              <button type="button" className="outline" disabled={locked || !coupon.trim()} onClick={()=>{setError('');setOffer(coupon.trim());}}>Apply</button>
              {(coupon||offer)&&<button type="button" disabled={locked} className="outline" onClick={()=>{setError('');setOffer('');setCoupon('');}}>Remove</button>}
              {ready && <p role="status">Elite credit ₹{(ready.credit/100).toFixed(2)} · Offer ₹{(ready.discount/100).toFixed(2)} · <strong>Total ₹{(ready.amount/100).toFixed(2)}</strong></p>}
            </>}
            {!selected.available && <p>Online payments are currently unavailable.</p>}
            {selected.available && ready && <button type="button" className="outline" disabled={locked}
              onClick={()=>{setError('');setCheckoutPlan({...selected,monthly_price_paise:ready.amount});}}>Pay ₹{(ready.amount/100).toFixed(2)} with Razorpay</button>}
            </div>
          </>}
            <button type="button" className="outline" disabled={!!checkoutPlan || !!activating} onClick={()=>{setReview('');setMethod(false);router.replace('/subscription',{scroll:false});}}>Cancel</button>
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

              <button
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
              </button>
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
          <strong>{o.plan} · {o.id.startsWith('demo_trial_')?'Premium trial · ₹0':o.id.startsWith('demo_')?'Test activation · ₹0 paid · List price ₹'+o.amount/100:'₹'+o.amount/100+' · '+o.state}</strong>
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
          const invoice=r.invoice;
          const bill=r.metadata?.billing;
          const demo=r.provider_payment_id?.startsWith('demo_');
          return <article id={r.metadata?.order_id} key={r.id} className="receipt" style={{padding:16,marginBlock:12,border:'1px solid var(--border)',borderRadius:12}}>
            <h3>KALYA · {invoice?'Tax invoice':bill?'Test invoice':demo?'Test receipt':r.type==='refund'?'Refund receipt':'Payment receipt'}</h3>
            {demo&&<strong>Simulation only · No money collected</strong>}
            <p>{new Date(r.created_at).toLocaleString()} · {r.metadata?.plan}</p>
            {bill && <div>
              <h4>Invoice {r.metadata?.invoice_number}</h4>
              <p>Bill to {bill.name}<br/>{bill.email}<br/>{bill.address}, {bill.city}, {bill.state} {bill.pin}, {bill.country}</p>
              <p>Payment completed · Bypass payment · 100% discount (−₹{(r.metadata?.list_price_paise||0)/100})</p>
              <p>Access through {new Date(r.metadata?.valid_until||'').toLocaleString()} unless cancelled or replaced.</p>
            </div>}
            <p>Receipt ID · {r.id}<br/>Order · {r.metadata?.order_id||'—'}<br/>Reference · {r.provider_payment_id}</p>
            {demo&&r.metadata?.list_price_paise!=null&&<p>Plan price · ₹{r.metadata.list_price_paise/100}</p>}
            <strong>{r.type==='refund'?'Refunded':'Paid'} · ₹{(r.amount_micros/1000000).toFixed(2)} INR</strong>
             {invoice ? <div>
              <p>Invoice {invoice.number} · {invoice.issued}</p>
              <p>{invoice.supplier}<br/>{invoice.address}<br/>GSTIN {invoice.gstin}</p>
              <p>Bill to {invoice.recipient} · Place of supply {invoice.placeOfSupply}</p>
              <p>KALYA membership · SAC {invoice.serviceCode} · Qty 1</p>
              <p>Taxable value ₹{((invoice.totalPaise-invoice.taxPaise)/100).toFixed(2)}<br/>{invoice.taxBreakdown}<br/>Total tax ₹{(invoice.taxPaise/100).toFixed(2)}</p>
              <strong>Total including tax ₹{(invoice.totalPaise/100).toFixed(2)}</strong>
            </div> : <p>Payment record only. This is not a tax invoice.</p>}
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
          customer={billing} coupon={offer} amount={checkoutPlan.monthly_price_paise}
          onSuccess={onCheckoutSuccess}
          onError={(msg) => setError(msg)}
          onClose={() => {setCheckoutPlan(null);setNotice('Checkout closed. Check payment status if you attempted payment.');refreshMembership();}}
        />
      )}
    </div>
  );
}
