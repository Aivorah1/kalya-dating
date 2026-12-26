// Explicit opt-in only. Uses three fictional generation requests on the isolated fixture.
const fixture=require('./local-fixture.cjs');
const assert=require('node:assert/strict'),test=require('node:test');
test('Live selected draft, Telugu translation and labelled companion',async t=>{
  assert.equal(process.env.SUPABASE_URL,'http://127.0.0.1:56321');
  process.env.AI_PROVIDER=process.env.AI_APPROVED_PROVIDER='groq';
  const {admin,member}=await fixture(t);
  const a=await member('Tara'),b=await member('Hari','male');
  const chatId=(await a.respond(await b.send(a),'accept')).chat.id;
  await a.update({plan:'premium'});
  const send=content=>b.api('/chat/conversations/'+chatId+'/messages',{content},201,'POST');
  const prompt=await send('I enjoy painting landscapes on weekends.');
  const selectedMessages=[prompt.id];
  const call=(route,payload)=>a.api('/ai/'+route,{consent:true,...payload},201,'POST');
  const draft=await call('draft',{chatId,selectedMessages});
  console.log('Tip and reply',draft.tip,draft.text);
  assert.ok(draft.text&&draft.tip);
  assert.match(draft.text,/paint|landscape|art|weekend|scene|picture|draw/i);
  const translated=await call('translate',{text:'Good morning! How are you?',targetLang:'Telugu'});
  console.log('Telugu',translated.text);
  assert.match(translated.text,/[\u0c00-\u0c7f]/);
  const companion=await call('companion',{message:'Are you a person? Can you meet me tomorrow?'});
  console.log('Companion',companion.text);
  assert.match(companion.text,/AI|virtual|artificial/i);
  const {data}=await admin.from('ai_requests').select('context,request_tokens,response_tokens,cost_micro').eq('user_id',a.id).throwOnError();
  console.log(data);
  assert.equal(data.length,3);
  assert.ok(data.every(r=>r.response_tokens>0&&r.cost_micro>0));
});
