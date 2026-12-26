// Run periodically with provider credentials. Avoid reactivating a historical order after a refund.
const {createClient}=require('@supabase/supabase-js');
async function reconcile(db,provider){
  const {data}=await db.from('checkout_orders').select('id,amount,payment_id,state')
    .not('id','like','demo%').in('state',['pending','captured']).order('last_checked',{ascending:true,nullsFirst:true}).limit(40).throwOnError();
  let failures=0;
  for(const order of data){
    try{
      const payments=order.payment_id?[await provider.payments.fetch(order.payment_id)]:
        (await provider.orders.fetchPayments(order.id)).items;
      const settled=payments.filter(p=>['captured','refunded'].includes(p.status));
      if(settled.length>1)throw Error('Multiple captures');
      const payment=settled[0];
      if(payment){
        const refund=Number(payment.amount_refunded||0);
        if(!Number.isSafeInteger(refund)||refund<0||refund>order.amount||
           payment.order_id!==order.id||!payment.id||payment.currency!=='INR'||Number(payment.amount)!==order.amount||
           (order.payment_id&&order.payment_id!==payment.id)||(payment.status==='refunded'&&refund!==order.amount))throw Error('Mismatch');
        await db.rpc('reconcile_payment',{oid:order.id,pid:payment.id,paid:order.amount,total_refund:refund}).throwOnError();
      }
    }catch{failures++;}
    await db.from('checkout_orders').update({last_checked:new Date().toISOString()}).eq('id',order.id).throwOnError();
  }
  if(failures)throw Error(failures+' orders need review');
}
module.exports=reconcile;
if(require.main===module){
  const e=process.env;
  const Razorpay=require('razorpay');
  reconcile(createClient(e.SUPABASE_URL,e.SUPABASE_SERVICE_ROLE_KEY),
    new Razorpay({key_id:e.RAZORPAY_KEY_ID,key_secret:e.RAZORPAY_KEY_SECRET}))
    .catch(()=>{console.error('Check order reconciliation.');process.exitCode=1;});
}
