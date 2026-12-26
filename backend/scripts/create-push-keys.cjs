// Never print or replace a private key. Activate the matching public key at web build time.
const {writeFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {generateVAPIDKeys}=require('web-push');
try{
  const {publicKey,privateKey}=generateVAPIDKeys();
  writeFileSync(resolve(__dirname,'../.env.push'),[
    'SUPABASE_URL=','SUPABASE_SERVICE_ROLE_KEY=','VAPID_CONTACT=',
    'VAPID_PUBLIC_KEY='+publicKey,'VAPID_PRIVATE_KEY='+privateKey,'',
  ].join('\n'),{flag:'wx',mode:0o600});
  console.log('Created backend/.env.push. Copy only VAPID_PUBLIC_KEY to NEXT_PUBLIC_VAPID_PUBLIC_KEY when enabling notifications.');
}catch(error){
  console.error(error.code==='EEXIST'?'Existing push configuration preserved.':'Unable to prepare push configuration.');
  process.exitCode=1;
}
