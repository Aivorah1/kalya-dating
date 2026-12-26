// Read-only checks for the local web/API pair backed by the Kalya hosted project.
// Keep the production HTTPS checks in check-hosted.cjs independent.
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {parseEnv}=require('node:util');
const read=file=>parseEnv(readFileSync(resolve(__dirname,file),'utf8'));
const project='https://csutzjqpjiwvwibwiszk.supabase.co';
const origin='http://localhost:3000';
const api='http://localhost:3001';
async function check(){
  const server=read('../.env');
  const web=read('../../frontend/.env.local');
  if(server.NODE_ENV!=='development'||server.HOST!=='127.0.0.1'||server.PORT!=='3001'||
     server.FRONTEND_URL!==origin||web.NEXT_PUBLIC_API_URL!==api||
     server.PAYMENT_BYPASS_ENABLED!=='false'||server.SUPABASE_URL!==project||
     web.NEXT_PUBLIC_SUPABASE_URL!==project||
     server.SUPABASE_ANON_KEY!==web.NEXT_PUBLIC_SUPABASE_ANON_KEY||
     !server.SUPABASE_ANON_KEY?.startsWith('sb_publishable_')||
     !server.SUPABASE_SERVICE_ROLE_KEY?.startsWith('sb_secret_')||
     Object.entries(web).some(([name,value])=>name.startsWith('NEXT_PUBLIC_')&&value.includes('sb_secret_')))
    throw Error('configuration');
  console.log('Local origins and hosted project settings match.');
  async function request(url,status,headers={}){
    const r=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(20000)});
    if(r.status!==status)throw Error('status');
    return r;
  }
  const settings=await (await request(project+'/auth/v1/settings',200,{apikey:web.NEXT_PUBLIC_SUPABASE_ANON_KEY})).json();
  if(settings.external?.email!==true||settings.external?.anonymous_users!==false||settings.mailer_autoconfirm!==false)
    throw Error('provider');
  console.log('Hosted email confirmation enabled and anonymous login disabled.');
  const health=await (await request(api+'/health/ready',200)).json();
  if(!health.ready||health.database!=='ok')throw Error('database');
  const guest=await request(api+'/me',401,{Origin:origin});
  if(guest.headers.get('access-control-allow-origin')!==origin||guest.headers.get('cache-control')!=='no-store')
    throw Error('headers');
  console.log('Database readiness, guest rejection and response headers passed.');
  for(const path of ['/login','/auth/verify','/auth/reset','/onboarding']){
    const page=await request(origin+path,200);
    if(!page.headers.get('content-type')?.includes('text/html'))throw Error('page');
    await page.body?.cancel();
  }
  console.log('Local Auth pages served. No accounts or emails created.');
}
check().catch(error=>{
  const known=['configuration','status','provider','database','headers','page'];
  const reason=known.includes(error.message)?error.message:'files or connectivity';
  console.error('Local check failed ('+reason+').');
  process.exitCode=1;
});
