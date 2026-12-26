import type {SupabaseClient} from '@supabase/supabase-js';
import {fail} from './generation';

export async function accountAnswer(db:SupabaseClient,user:string,kind:string,lang:'en'|'hi'|'te',question=''){
  const say=(en:string,hi:string,te:string)=>({en,hi,te})[lang];
  const unavailable=()=>fail('lookup',say('I couldn’t check. Please retry.','अभी जाँच नहीं हो सकी।','ఇప్పుడు చూడలేకపోయాను. మళ్లీ ప్రయత్నించండి.'),503);
  if(kind==='quotaChoice')return say('Messages or AI replies?','मैसेज या AI जवाब?','మెసేజ్‌లు లేదా AI సమాధానాలు?');
  if(kind==='messageQuota'){
    const {data,error}=await db.rpc('message_quota',{actor:user});
    if(error||!data)return unavailable();
    if(data.limit===null&&data.messagesRemaining===null)return say('Unlimited messages today.','आज असीमित मैसेज।','ఈరోజు అపరిమిత మెసేజ్‌లు.');
    const n=data.messagesRemaining;
    if(!Number.isSafeInteger(n)||n<0)return unavailable();
    return say(n+' messages left today.', 'आज '+n+' मैसेज बाकी हैं।','ఈరోజు ఇంకా '+n+' మెసేజ్‌లు.');
  }
  const {data:plan,error}=await db.rpc('effective_plan',{actor:user});
  if(error||!['free','elite','premium'].includes(plan))return unavailable();
  const name=plan[0].toUpperCase()+plan.slice(1);
  if(kind==='plan')return say('Your plan','आपका प्लान','మీ ప్లాన్')+' · '+name;
  if(kind==='expiry'){
    if(plan==='free')return say('Free has no expiry.','Free की कोई समाप्ति तिथि नहीं है।','Free ప్లాన్‌కు గడువు లేదు.');
    const sub=await db.from('subscriptions').select('current_period_end').eq('user_id',user).eq('plan',plan).eq('status','active').maybeSingle();
    if(sub.error)return unavailable();
    const end=sub.data?.current_period_end;
    if(!end)return say('No expiry date on file.','समाप्ति तिथि उपलब्ध नहीं है।','గడువు తేదీ అందుబాటులో లేదు.');
    const date=new Date(end);
    if(!Number.isFinite(date.valueOf()))return unavailable();
    const days=Math.max(0,Math.ceil((date.getTime()-Date.now())/86400000));
    const remaining=lang==='en'&&/\bdays?\b/i.test(question)?days+(days===1?' day':' days')+' left · ':'';
    return remaining+name+' '+say('ends','की अंतिम तारीख','గడువు')+' · '+date.toLocaleString(lang+'-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST';
  }
  const personalAccess=/\b(?:personal ai|generate another reply)\b/i.test(question);
  const premiumRequired=say('Personal AI needs Premium.','Personal AI के लिए Premium चाहिए।','Personal AI కోసం Premium అవసరం.');
  if(personalAccess&&/\b(?:on elite|on free|for free)\b/i.test(question))return premiumRequired;
  if(personalAccess&&plan!=='premium')return premiumRequired;
  if(plan==='free')return say('AI generation requires a paid plan.','AI जवाब के लिए पेड प्लान चाहिए।','AI సమాధానాలకు చెల్లింపు ప్లాన్ అవసరం.');
  const day=new Date();day.setUTCHours(0,0,0,0);
  const usage=await db.from('quota_usage').select('used').eq('user_id',user).eq('quota_type','ai_daily').eq('period_start',day.toISOString()).maybeSingle();
  const cap=Number(process.env.AI_DAILY_REQUESTS||30);
  if(usage.error||!Number.isSafeInteger(cap)||cap<1)return unavailable();
  const n=Math.max(0,cap-(usage.data?.used??0));
  if(personalAccess&&lang==='en')return n?'Personal AI · '+n+' credits left today.':'No Personal AI credits left today.';
  return say(n+' AI credits left today.', 'आज '+n+' AI क्रेडिट बाकी हैं।','ఈరోజు ఇంకా '+n+' AI క్రెడిట్లు.')+(plan==='elite'?' '+premiumRequired:'');
}
