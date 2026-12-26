const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const fixture=require('./local-fixture.cjs');
const sharp=require('sharp');

test('Member API, upload quarantine, history withdrawal, reporting and independent review',async t=>{
  process.env.DUAL_APPROVAL='true';
  const {admin,member,endpoint}=await fixture(t);
  const a=await member('Rohan','male'),b=await member('Meena'),staff=await member('Reviewer'),second=await member('Owner');
  for(const u of [staff,second])assert.ifError((await admin.auth.admin.updateUserById(u.id,{app_metadata:{role:'admin'}})).error);
  const post=(u,path,body,code=201)=>u.api(path,body,code,'POST');
  const me=await a.api('/me');
  assert.equal(me.profile.id,a.id);
  assert.equal(me.entitlements.plan,'free');
  const login=await post(a,'/auth/login',{email:a.email,password:a.password},200);
  assert.ok(login.accessToken);
  const page=await a.api('/discovery?limit=1');
  assert.ok(page.next_cursor);
  assert.notEqual((await a.api('/discovery?limit=1&cursor='+page.next_cursor)).candidates[0].id,page.candidates[0].id);
  await a.api('/me/preferences',{intent:'friendship'});
  assert.equal((await a.api('/discovery')).candidates.length,0);
  await a.api('/me/preferences',{intent:null});
  console.log('Account, login, reciprocal filters and pagination passed');
  const bytes=await sharp({create:{width:16,height:16,channels:3,background:'#a85464'}}).jpeg().toBuffer();
  async function upload(user,path,method,expected){
    const body=new FormData();body.append(path==='/onboarding/photo'?'photo':'file',new Blob([bytes],{type:'image/jpeg'}),'photo.jpg');
    const response=await fetch(endpoint+path,{method,headers:{Authorization:'Bearer '+user.token},body});
    assert.equal(response.status,expected,method+' upload returned '+response.status);
  }
  const scan=()=>require('../workers/scan.cjs')(admin,'https://scan.example.invalid','test',async(_,req)=>({
    ok:true,json:async()=>({id:req.headers['X-Asset-ID'],mime:'image/jpeg',status:'clean',sanitized:true,base64:bytes.toString('base64')})
  }));
  await upload(b,'/onboarding/photo','POST',201);
  const pending=(await admin.from('pending_profile_photos').select('revision').eq('user_id',b.id).single().throwOnError()).data.revision;
  const review='/moderation/photos/'+pending;
  await staff.api(review,{approved:true},400);
  await scan();
  await b.api(review,{approved:true},403);
  await staff.api(review,{approved:true});
  assert.match((await a.api('/profiles/portrait/'+pending)).image,/^data:image/);
  console.log('Private photo, scanner fixture and staff decision passed');
  const declined=(await post(a,'/requests',{recipient_id:staff.id})).request_id;
  await post(staff,'/requests/'+declined+'/decline',{});
  assert.ok((await a.api('/profiles/notices')).notices.some(n=>n.kind==='unavailable'));
  const rid=(await post(a,'/requests',{recipient_id:b.id})).request_id;
  const cid=(await post(b,'/requests/'+rid+'/accept',{})).conversation_id;
  assert.equal((await a.api('/conversations')).conversations[0].id,cid);
  const path='/conversations/'+cid+'/messages';
  const nonce={text:'Hello',client_idempotency_key:randomUUID()};
  const first=await post(a,path,nonce);
  assert.equal(first.quota_remaining,29);
  assert.equal((await post(a,path,nonce)).message_id,first.message_id);
  assert.equal((await b.api(path)).messages[0].id,first.message_id);
  const ticket=await post(a,'/media/upload-init',{conversation_id:cid,mime:'image/jpeg',size:bytes.length});
  await upload(staff,ticket.upload_url,'PUT',403);
  await upload(a,ticket.upload_url,'PUT',200);
  await upload(a,ticket.upload_url,'PUT',400);
  const commit={asset_id:ticket.asset_id,checksum:createHash('sha256').update(bytes).digest('hex')};
  await post(a,'/media/commit',{...commit,checksum:'0'.repeat(64)},400);
  const asset=await post(a,'/media/commit',commit);
  assert.equal((await post(a,'/media/commit',commit)).id,asset.id);
  assert.equal((await b.api(path)).messages.length,1);
  await scan();
  assert.equal((await b.api(path)).messages.length,2);
  for(let i=1;i<10;i++){
    await upload(a,'/media/'+cid,'POST',201);
  }
  await scan();
  await upload(a,'/media/'+cid,'POST',400);
  const held=await admin.from('media_attachments').select('id').eq('sender_id',a.id).eq('scan_status','clean').throwOnError();
  assert.equal(held.data.length,10);
  console.log('Staged upload, wrong owner, replay, checksum and scan gating passed');
  await post(a,'/ai/privacy',{sharing:false,personal:true});
  await post(a,'/ai/respond',{scope:'conversation',consent:true,conversation_id:cid,selected_message_ids:[first.message_id]},400);
  await admin.rpc('personal_record',{actor:a.id,question:'Question',answer:'Answer'}).throwOnError();
  assert.equal((await a.api('/ai/personal/history')).length,1);
  assert.equal((await b.api('/ai/personal/history')).length,0);
  await post(a,'/ai/privacy',{personal:false});
  assert.deepEqual(await a.api('/ai/personal/history'),[]);
  const report={target:a.id,reason:'spam',client_key:randomUUID()};
  const item=(await post(b,'/reports',report)).case_id;
  assert.equal((await post(b,'/reports',report)).case_id,item);
  await post(staff,'/moderation/reports/'+item+'/assign',{moderatorId:second.id});
  await second.api('/moderation/reports/'+item+'/escalate',{reason:'Requires review'});
  const order='order_'+randomUUID(),pid='pay_'+randomUUID();
  await admin.from('checkout_orders').insert({id:order,user_id:a.id,plan:'elite',amount:29900}).throwOnError();
  const payment={order_id:order,id:pid,amount:29900,currency:'INR',status:'captured',amount_refunded:0};
  const provider={orders:{fetchPayments:async id=>({items:id===order?[payment]:[]})},payments:{fetch:async()=>payment}};
  // Scope the synthetic reconciliation run to a disposable database with this single order.
  const orders=await admin.from('checkout_orders').select('id').throwOnError();
  assert.equal(orders.data.length,1);
  await require('../workers/reconcile.cjs')(admin,provider);
  assert.equal((await a.api('/billing/entitlements')).plan,'elite');
  const call=await post(a,'/calls/initiate',{conversation_id:cid,type:'voice'});
  await post(b,'/calls/'+call.call_id+'/answer',{decision:'accept'});
  const summary=await staff.api('/moderation/operations');
  assert.ok('Delivery retries' in summary.metrics);
  await post(b,'/blocks',{target_id:a.id});
  assert.equal((await admin.from('call_sessions').select('status').eq('id',call.call_id).single().throwOnError()).data.status,'ended');
  await a.api('/profiles/portrait/'+pending,undefined,403);
  const proposal=await post(staff,'/moderation/users/'+a.id+'/suspend',{reason:'Test review',durationHours:2});
  const decision='/moderation/suspensions/'+proposal.id;
  await staff.api(decision,{approved:true},403);
  await second.api(decision,{approved:true});
  await a.api('/me',undefined,403);
  console.log('Withdrawal, report replay, escalation, block and dual approval passed');
});

test('Production bypass fails during service construction',()=>{
  const {ConfigService}=require('@nestjs/config');
  const {BillingService}=require('../dist/billing/billing.service');
  const config=new ConfigService({env:'production',supabase:{url:'http://localhost:54321',serviceRoleKey:'fixture'},razorpay:{bypassEnabled:true}});
  assert.throws(()=>new BillingService(config),/Payment bypass forbidden/);
});
