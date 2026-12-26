const push=require('web-push');
const {createClient}=require('@supabase/supabase-js');
async function send(db,deliver){
  const {data}=await db.from('delivery_queue').select('notice,endpoint,attempts,web_devices(subscription)')
    .lt('attempts',5).lte('next_attempt',new Date().toISOString()).limit(50).throwOnError();
  for(const task of data){
    const match={notice:task.notice,endpoint:task.endpoint,attempts:task.attempts};
    const claim=await db.from('delivery_queue').update({attempts:task.attempts+1,
      next_attempt:new Date(Date.now()+60000*2**task.attempts).toISOString()}).match(match).select('notice').throwOnError();
    if(!claim.data.length)continue;
    try{
      const subscription=task.web_devices?.subscription;
      if(!subscription || subscription.endpoint!==task.endpoint) throw Error('Subscription unavailable');
      await deliver(subscription,JSON.stringify({title:'KALYA',body:'Open the app for an update.'}),{TTL:300,timeout:10000});
      await db.from('delivery_queue').delete().match({notice:task.notice,endpoint:task.endpoint}).throwOnError();
    }catch(err){
      if([404,410].includes(err.statusCode))await db.from('web_devices').delete().eq('endpoint',task.endpoint).throwOnError();
      else process.exitCode=1;
    }
  }
}
module.exports=send;
if(require.main===module){
 const env=process.env;
 push.setVapidDetails(env.VAPID_CONTACT,env.VAPID_PUBLIC_KEY,env.VAPID_PRIVATE_KEY);
 send(createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY),push.sendNotification.bind(push))
   .catch(()=>{console.error('Delivery queue unavailable');process.exitCode=1;});
}
