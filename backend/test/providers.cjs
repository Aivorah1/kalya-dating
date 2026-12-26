const test=require('node:test');
const assert=require('node:assert/strict');
const schedule=require('../workers/schedule.cjs');
const inspect=require('../scripts/check-providers.cjs');
const scan=require('../workers/scan.cjs');
const reconcile=require('../workers/reconcile.cjs');
const send=require('../workers/push.cjs');

test('Configuration check reports only labels and rejects project and VAPID mismatches',()=>{
  const keys=require('web-push').generateVAPIDKeys();
  const api={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',PAYMENT_BYPASS_ENABLED:'false',
    GEMINI_API_KEY:'private-fixture',GEMINI_MODEL:'fixture',GROQ_API_KEY:'fixture',GROQ_MODEL:'fixture',
    TURN_URL:'turns:relay.example.invalid',TURN_SHARED_SECRET:'fixture',
    RAZORPAY_KEY_ID:'fixture',RAZORPAY_KEY_SECRET:'fixture',RAZORPAY_WEBHOOK_SECRET:'fixture'};
  const common={SUPABASE_URL:api.SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+'x'.repeat(30)};
  const workers={
    scan:{...common,SCANNER_URL:'https://scan.example.invalid',SCANNER_TOKEN:'fixture'},
    reconcile:{...common,RAZORPAY_KEY_ID:'fixture',RAZORPAY_KEY_SECRET:'fixture'},
    push:{...common,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_PUBLIC_KEY:keys.publicKey,VAPID_CONTACT:'mailto:test@example.invalid'},
  };
  const web={NEXT_PUBLIC_SUPPORT_EMAIL:'test@example.invalid',NEXT_PUBLIC_VAPID_PUBLIC_KEY:keys.publicKey};
  assert.ok(Object.values(inspect(api,web,workers)).every(fields=>!fields.length));
  workers.scan.SCANNER_URL='http://scan.example.invalid';
  workers.reconcile.SUPABASE_URL='https://bcdefghijklmnopqrstu.supabase.co';
  web.NEXT_PUBLIC_VAPID_PUBLIC_KEY='other';
  const result=inspect(api,web,workers);
  assert.ok(result.scan.includes('SCANNER_URL'));
  assert.ok(result.push.includes('NEXT_PUBLIC_VAPID_PUBLIC_KEY'));
  assert.ok(result.reconcile.includes('API project mismatch'));
  assert.ok(!JSON.stringify(result).includes('private-fixture'));
  assert.ok(!JSON.stringify(result).includes(keys.privateKey));
});

test('Scheduled batches serialize, back off, recover and stop without logging provider errors',async()=>{
  const stop=new AbortController();
  const delays=[],logs=[];
  let count=0,running=false;
  await schedule('push',async()=>{
    assert.equal(running,false);
    running=true;
    await Promise.resolve();
    running=false;
    if(++count<3)throw Error('private message');
  },stop.signal,async ms=>{
    delays.push(ms);
    if(delays.length===3)stop.abort();
  },line=>logs.push(line));
  assert.deepEqual(delays,[30000,60000,15000]);
  assert.equal(logs.some(line=>line.includes('private message')),false);
  await assert.rejects(schedule('unknown',async()=>{},stop.signal),/Unknown worker/);
});

test('Malformed or mismatched sanitizer replies leave the attachment pending',async()=>{
  let releases=0;
  const file={aid:'sample',mime:'image/jpeg',body:'YWJj'};
  const db={rpc:name=>({throwOnError:async()=>{
    if(name==='scan_result')releases++;
    return {data:[file]};
  }})};
  for(const patch of [{id:'different'},{sanitized:false},{mime:'application/pdf'},{base64:'bad!'},{base64:'YWJj'}]){
    await assert.rejects(scan(db,'https://scan.example.invalid','fixture',async()=>({ok:true,
      json:async()=>({id:file.aid,mime:file.mime,status:'clean',sanitized:true,base64:'/9j/',...patch})})));
  }
  assert.equal(releases,0);
});

test('Invalid refund totals never settle a payment',async()=>{
  let settled=0;
  const table={select(){return this},not(){return this},in(){return this},order(){return this},limit(){return this},
    update(){return this},eq(){return this},throwOnError:async()=>({data:[{id:'order',amount:29900}]})};
  const db={from:()=>table,rpc:()=>{settled++;return table}};
  for(const amount_refunded of [-1,0.5,29901,'invalid']){
    const payment={order_id:'order',id:'payment',currency:'INR',amount:29900,status:'captured',amount_refunded};
    await assert.rejects(reconcile(db,{orders:{fetchPayments:async()=>({items:[payment]})}}),/need review/);
  }
  assert.equal(settled,0);
});

test('Expired notification subscriptions are removed and lost claims do not send',async()=>{
  const tasks=['gone','claimed'].map(endpoint=>({notice:'n',endpoint,attempts:0,web_devices:{subscription:{endpoint}}}));
  const removed=[],sent=[];
  const db={from(table){return {
    select(){return this},lt(){return this},lte(){return this},limit(){return this},
    update(){this.claim=true;return this},match(m){this.filter=m;return this},
    delete(){return this},eq(_,value){removed.push([table,value]);return this},
    async throwOnError(){return {data:this.claim?(this.filter.endpoint==='gone'?[{}]:[]):tasks}}
  }}};
  await send(db,async sub=>{sent.push(sub.endpoint);throw {statusCode:410}});
  assert.deepEqual(sent,['gone']);
  assert.deepEqual(removed,[['web_devices','gone']]);
});
