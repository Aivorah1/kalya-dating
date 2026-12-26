// Node 22+. Read explicit files only. No writes, signup, or admin mutations.
const {readFileSync}=require('node:fs');
const {parseEnv}=require('node:util');
const {validatePair}=require('../dist/config/hosted');
async function main(){
  const [serverFile,webFile,flag]=process.argv.slice(2);
  if(!serverFile||!webFile||(flag&&flag!=='--online'))throw Error('Expected server.env web.env [--online]');
  const server=parseEnv(readFileSync(serverFile,'utf8'));
  const web=parseEnv(readFileSync(webFile,'utf8'));
  const ref=validatePair(server,web);
  console.log('Configuration shape and public/server split passed for '+ref+'.');
  if(!flag)return;
  async function get(path,key,method='GET'){
    const headers={apikey:key};
    if(key.startsWith('eyJ'))headers.authorization='Bearer '+key;
    if(method==='POST')headers['Content-Type']='application/json';
    const res=await fetch(server.SUPABASE_URL+path,{method,headers,body:method==='POST'?'{}':undefined,
      redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw Error('Hosted check failed. Check keys, Data API and migration status.');
    return res.json();
  }
  const settings=await get('/auth/v1/settings',server.SUPABASE_ANON_KEY);
  if(settings.external?.email!==true||settings.mailer_autoconfirm!==false||settings.external?.anonymous_users===true)
    throw Error('Check email provider, confirmation and anonymous sign-in settings.');
  if(settings.disable_signup)console.log('Signup is paused. Enable it only for the approved launch or pilot.');
  if(await get('/rest/v1/rpc/kalya_ready',server.SUPABASE_SERVICE_ROLE_KEY,'POST')!==true)
    throw Error('Database readiness check failed.');
  console.log('Auth settings and server RPC passed. Email delivery and redirects still require a controlled signup.');
}
main().catch(e=>{
  console.error(e.code||e instanceof TypeError||e instanceof SyntaxError?'Check environment files and hosted network access.':e.message);
  process.exitCode=1;
});
