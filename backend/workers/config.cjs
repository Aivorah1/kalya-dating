// Shared by the offline check and the worker entrypoint. Report field names only.
const required={
  scan:['SCANNER_URL','SCANNER_TOKEN'],
  push:['VAPID_CONTACT','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'],
  reconcile:['RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET'],
};
function workerIssues(job,env){
  if(!Object.hasOwn(required,job))throw Error('Unknown worker');
  const fields=job==='scan' && env.SCANNER_SOCKET==='/run/kalya/scan.sock' ? [] : required[job];
  const issues=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY',...fields].filter(k=>!env[k]?.trim());
  if(env.SUPABASE_URL&&!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(env.SUPABASE_URL))issues.push('SUPABASE_URL');
  if(env.SUPABASE_SERVICE_ROLE_KEY&&!/^sb_secret_[\w-]{20,}$/.test(env.SUPABASE_SERVICE_ROLE_KEY))
    issues.push('SUPABASE_SERVICE_ROLE_KEY');
  if(job==='scan'&&env.SCANNER_URL){
    try{
      const u=new URL(env.SCANNER_URL);
      if(u.protocol!=='https:'||u.username||u.password||u.hash)issues.push('SCANNER_URL');
    }catch{issues.push('SCANNER_URL');}
  }
  if(job==='push'&&!issues.length){
    try{
      require('web-push').setVapidDetails(env.VAPID_CONTACT,env.VAPID_PUBLIC_KEY,env.VAPID_PRIVATE_KEY);
    }catch{issues.push('VAPID settings');}
  }
  return [...new Set(issues)];
}
module.exports={required,workerIssues};
