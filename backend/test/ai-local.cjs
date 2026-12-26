const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const fixture=require('./local-fixture.cjs');
const {intent}=require('../dist/ai/intents');
const prompts={
 greet:['good morning!','hi','hey','hello','నమస్కారం','శుభోదయం','नमस्ते','सुप्रभात'],
 profiles:['new profiles','Good morning! Any new profiles?','ప్రొఫైల్స్ ఉన్నాయా?','नई प्रोफाइल','profiles unnaya'],
 incoming:['I meant requests, not profiles','any requests?','రిక్వెస్టులు','कोई नई रिक्वेस्ट आई?'],
 chats:['matches','new connections','मैच','మ్యాచ్'],
 choose:['anyone new?','profiles or requests?','wrong topic'],
 personal:['Write my profile','make it shorter','help me improve my profile','what should I put in my bio?'],
 boundary:['they said no','not interested','stop texting','leave me alone'],
 coach:['help me chat with this person','how do I reply','starting a chat'],
 plan:['my plan','subscription'],safety:['dating safety','safety tips'],profile:['profile tips']
};
for(const [kind,examples] of Object.entries(prompts))test('Intent '+kind,()=>{
 for(const s of examples)assert.equal(intent(s).kind,kind,s);
});
test('Two members, live app data, consent, coaching, privacy, spend, credits and feedback',async t=>{
 Object.assign(process.env,{AI_APPROVED_PROVIDER:'groq',AI_PROVIDER:'groq',GROQ_API_KEY:'fixture',GROQ_MODEL:'openai/gpt-oss-20b',AI_DAILY_REQUESTS:'4'});
 const {admin,member}=await fixture(t);
 const a=await member('Vani'),b=await member('Arun','male');
 const post=(u,path,data,status=201)=>u.api('/ai/'+path,data,status,'POST');
 const ask=(message,status=201)=>post(a,'personal',{message},status);
 let calls=0,mode='stop',body;
 const original=global.fetch;
 global.fetch=async(url,opt)=>{
   if(!String(url).startsWith('https://api.groq.com/'))return original(url,opt);
   calls++;body=JSON.parse(opt.body);
   return Response.json({choices:[{message:{content:'Ask about the book.\nWhich book?'},finish_reason:mode}],
     usage:{prompt_tokens:125,completion_tokens:31,completion_tokens_details:{reasoning_tokens:12}}});
 };
 t.after(()=>{global.fetch=original;});
 const greeting=await ask('Good morning');
 assert.equal(greeting.text,'Good morning!');
 const feedback=greeting.feedback;
 await post(b,'feedback',{feedback,reason:'helpful'},403);
 const ratings=async()=> (await admin.from('ai_ratings').select('*').eq('user_id',a.id).throwOnError()).data;
 for(const reason of ['helpful','topic'])await post(a,'feedback',{feedback,reason});
 assert.equal((await ratings()).length,1);
 assert.equal((await ratings())[0].reason,'topic');
 await post(a,'feedback',{feedback,reason:'undo'});
 assert.equal((await ratings()).length,0);
 await post(a,'preferences',{style:{tone:'hacked'}},400);
 await post(a,'preferences',{style:{length:'short',emoji:'none'}});
 assert.deepEqual(await b.api('/ai/preferences'),{});
 assert.equal((await a.api('/ai/preferences')).length,'short');
 await a.update({is_discoverable:false});
 assert.equal((await ask('Good morning, any new profiles?')).text,'Good morning! No new profiles.');
 await a.update({is_discoverable:true});
 const list=await ask('new profiles');
 assert.ok(list.cards.length&&list.cards.length<=3);
 await post(a,'viewed',{ids:list.cards.map(x=>x.id)});
 assert.ok(!(await ask('profiles')).cards.some(x=>list.cards.some(y=>x.id===y.id)));
 await ask('Recommend a weekend activity',400);
 const req=await b.send(a);
 assert.equal((await ask('requests')).cards[0].name,'Arun');
 const chatId=(await a.respond(req,'accept')).chat.id;
 assert.equal((await ask('matches')).cards[0].id,chatId);
 assert.equal(calls,0);
 const send=(u,content)=>u.api('/chat/conversations/'+chatId+'/messages',{content},201,'POST');
 const first=await send(a,'What are you reading?'),second=await send(b,'A new book!');
 const draft={chatId,selectedMessages:[second.id,first.id],consent:true,actionId:randomUUID()};
 await a.update({plan:'premium'});
 await admin.from('subscriptions').upsert({user_id:a.id,provider:'razorpay',plan:'premium',status:'active',current_period_start:new Date(),current_period_end:new Date(Date.now()+86400000)},{onConflict:'user_id'}).throwOnError();
 await post(a,'privacy',{sharing:false});
 await post(a,'draft',draft,400);
 await post(a,'privacy',{sharing:true});
 const result=await post(a,'draft',draft);
 assert.equal(result.text,'Which book?');
 assert.equal(result.tip,'Ask about the book.');
 assert.equal(JSON.parse(body.messages[1].content)[0].speaker,'me');
 assert.match(body.messages[0].content,/short/);
 await post(a,'draft',draft,409);
 assert.equal(calls,1);
 mode='length';
 await post(a,'translate',{consent:true,text:'Good evening',targetLang:'Hindi'},503);
 mode='stop';
 await post(a,'companion',{consent:true,message:'Hello there'});
 const actionId=randomUUID();
 const replies=await Promise.all([1,2].map(()=>post(a,'personal',{message:'A date idea',actionId},[201,409])));
 assert.equal(replies.filter(r=>r.text).length,1);
 assert.equal(calls,4);
 const rows=(await admin.from('ai_requests').select('*').eq('user_id',a.id).throwOnError()).data;
 assert.equal(rows.length,4);
 assert.ok(rows.every(r=>r.request_tokens===125&&r.response_tokens===31&&r.cost_micro===33));
 assert.equal((await admin.from('quota_usage').select('used').eq('user_id',a.id).eq('quota_type','ai_daily').single().throwOnError()).data.used,3);
 await post(a,'preferences',{style:{}});
 assert.deepEqual(await a.api('/ai/preferences'),{});
 process.env.AI_PREMIUM_MICRO_USD='1';
 await ask('Give me a date idea',403);
 assert.equal(calls,4);
 assert.equal((await ask('Hi')).provider,'local');
});

test('Draft advice preserves boundaries and does not invent a café',()=>{
 const {parseDraft,coach}=require('../dist/ai/coaching');
 const direct=(text,speaker='other')=>coach([{speaker,text}],{},'friendly');
 assert.equal(direct('I am not interested in coffee'),undefined);
 assert.match(parseDraft('Paint outside.\nWhat landscape do you like?').tip,/Ask/);
 assert.match(direct('I like quiet cafes.').text,/favourite/);
 assert.equal(direct('Leave me alone').text,'');
 assert.equal(direct('Any plans?','me').text,'');
 assert.doesNotMatch(parseDraft('Explore nearby.\nI know a cozy spot.').text,/I know/);
});
