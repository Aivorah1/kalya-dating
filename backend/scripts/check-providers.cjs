const {parseEnv}=require('node:util');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {workerIssues,required}=require('../workers/config.cjs');

function settings(file){
  try{return parseEnv(readFileSync(resolve(__dirname,'..',file),'utf8'));}
  catch(error){if(error.code==='ENOENT')return {};throw error;}
}
function inspect(api,web,workers){
  const report={};
  for(const [name,fields] of Object.entries({
    Gemini:['GEMINI_API_KEY','GEMINI_MODEL'],
    Groq:['GROQ_API_KEY','GROQ_MODEL'],
    Razorpay:['RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET'],
    TURN:api.METERED_DOMAIN || api.METERED_SECRET_KEY ? ['METERED_DOMAIN','METERED_SECRET_KEY'] : ['TURN_URL','TURN_SHARED_SECRET'],
  }))report[name]=fields.filter(k=>!api[k]?.trim());
  if(api.METERED_DOMAIN && !/^[a-z0-9][a-z0-9-]*\.metered\.live$/i.test(api.METERED_DOMAIN)) report.TURN.push('METERED_DOMAIN format');
  if(api.TURN_URL&&!/^turns?:[^\s/]+$/.test(api.TURN_URL))report.TURN.push('TURN_URL format');
  if(api.PAYMENT_BYPASS_ENABLED!=='false')report.Razorpay.push('disable payment bypass');
  const cap=Number(api.AI_DAILY_REQUESTS||30);
  if(!Number.isSafeInteger(cap)||cap<1||cap>2147483647)report.AI=['AI_DAILY_REQUESTS'];
  for(const job of Object.keys(required)){
    const env=workers[job]||{};
    report[job]=workerIssues(job,env);
    if(env.SUPABASE_URL&&api.SUPABASE_URL!==env.SUPABASE_URL)report[job].push('API project mismatch');
    if(job==='reconcile'&&env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_ID!==api.RAZORPAY_KEY_ID)
      report[job].push('checkout key ID mismatch');
    if(job==='push'&&(!web.NEXT_PUBLIC_VAPID_PUBLIC_KEY||env.VAPID_PUBLIC_KEY!==web.NEXT_PUBLIC_VAPID_PUBLIC_KEY))
      report[job].push('NEXT_PUBLIC_VAPID_PUBLIC_KEY');
  }
  report.support=/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(web.NEXT_PUBLIC_SUPPORT_EMAIL||'')?[]:['NEXT_PUBLIC_SUPPORT_EMAIL'];
  return report;
}
module.exports=inspect;
if(require.main===module){
  try{
    const workers=Object.fromEntries(Object.keys(required).map(job=>[job,settings('.env.'+job)]));
    const report=inspect(settings('.env'),settings(process.argv.includes('--local')?'../frontend/.env.local':'../.env'),workers);
    console.log('Offline settings only. Provider access and delivery are untested.');
    for(const [name,fields] of Object.entries(report)){
      console.log(name,fields.length?'needs '+fields.join(', '):'settings present');
      if(fields.length&&process.argv.includes('--strict'))process.exitCode=1;
    }
  }catch{console.error('Unable to read provider settings');process.exitCode=1;}
}
