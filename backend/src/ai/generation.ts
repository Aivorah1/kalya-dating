import {budgets} from './spend';
import { HttpException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { clean } from './intents';

export function fail(code:string,message:string,status=400):never {
  throw new HttpException({code,message},status);
}
export const invalidId=(id:string)=>typeof id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
type Engine='gemini'|'groq';
// Respect provider backpressure before reserving another member credit.
const resumeAt:Record<Engine,number>={gemini:0,groq:0};
function busy(engine:Engine):never{
 const seconds=Math.max(1,Math.ceil((resumeAt[engine]-Date.now())/1000));
 return fail('provider_busy','AI is busy. Try again in '+seconds+' seconds. No reply credit used.',429);
}
export interface Model {engine:Engine;key:string;model:string}
const rates={gemini:[0.25,1.5],groq:[0.17,0.36]};
const ceiling={personal:160,conversation_draft:192,conversation_translate:500,companion:160};
const errors:Record<string,string>={
  limit:'Daily replies used. More at midnight UTC.', duplicate:'This request was already received.',
  access:'Complete your profile first.', budget:'AI replies are paused. Try again later.',
  unavailable:'AI is temporarily unavailable. Try again later.',short:'I couldn’t finish. Try a shorter request.',
  blocked:'Let’s keep it respectful. Try different wording.'
};
function setting(name:string,def:number){
 const value=Number(process.env[name]??def);
 if(!Number.isSafeInteger(value)||value<=0)fail('unavailable',errors.unavailable,503);
 return value;
}
export async function generate(db:SupabaseClient,user:string,feature:keyof typeof ceiling,
  provider:Model,system:string,input:string,plan:string,action:string=randomUUID()){
 const {engine,key,model}=provider;
 if(invalidId(action))fail('invalid','Invalid action.');
 if(!key||model!==(engine==='groq'?'openai/gpt-oss-20b':'gemini-3.1-flash-lite'))
   fail('unavailable',errors.unavailable,503);
 const prompt=clean(input);
 if(Date.now()<resumeAt[engine])busy(engine);
 const bytes=Buffer.byteLength(prompt+system);
 if(bytes>4800)fail('length','Please choose less text.');
 const max=feature==='conversation_translate'?Math.min(500,96+Buffer.byteLength(prompt)):ceiling[feature];
 const [ir,or]=rates[engine];
 const price=(i:number,o:number)=>Math.ceil(i*ir+o*or);
 const {data:state,error}=await db.rpc('ai_begin',{actor:user,action,feature,engine,model_name:model,
   cap:setting('AI_DAILY_REQUESTS',30),estimate:price(bytes+128,max),
   member_budget:plan==='premium'?setting('AI_PREMIUM_MICRO_USD',440000):setting('AI_ELITE_MICRO_USD',165000),
   ...budgets()});
 if(error||!state)fail('accounting','Couldn’t check your allowance.',503);
 if(state!=='ok')fail(state,errors[state]||errors.unavailable,state==='duplicate'?409:state==='limit'?429:403);
 const start=Date.now();
 let outcome='unavailable',text='',inp:number|null=null,outp:number|null=null,thinking:number|null=null;
 try{
   const google=engine==='gemini';
   const url=google?'https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent':
     'https://api.groq.com/openai/v1/chat/completions';
   const body=google?{systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:prompt}]}],
     generationConfig:{maxOutputTokens:max,thinkingConfig:{thinkingLevel:'MINIMAL'}}}:
     {model,messages:[{role:'system',content:system},{role:'user',content:prompt}],
       max_completion_tokens:max,reasoning_effort:'low',reasoning_format:'hidden'};
   const response=await fetch(url,{method:'POST',signal:AbortSignal.timeout(8000),
     headers:{'Content-Type':'application/json',...(google?{'x-goog-api-key':key}:{Authorization:'Bearer '+key})},
     body:JSON.stringify(body)});
   if(response.status===429){
     outcome='provider_busy';
     const retry=response.headers.get('retry-after');
     const delay=retry&&/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry||'')-Date.now();
     resumeAt[engine]=Date.now()+(Number.isFinite(delay)&&delay>0?delay:60000);
   }
   if(response.ok){
     const json=await response.json();
     const item=google?json.candidates?.[0]:json.choices?.[0];
     const usage=google?json.usageMetadata:json.usage;
     inp=google?usage?.promptTokenCount:usage?.prompt_tokens;
     thinking=(google?usage?.thoughtsTokenCount:usage?.completion_tokens_details?.reasoning_tokens)??null;
     outp=google&&Number.isInteger(usage?.candidatesTokenCount)?usage.candidatesTokenCount+(thinking||0):
       google?null:usage?.completion_tokens;
     const reason=google?item?.finishReason:item?.finish_reason;
     const raw=google?item?.content?.parts?.filter((p:any)=>!p.thought).map((p:any)=>p.text).join(''):item?.message?.content;
     if(json.promptFeedback?.blockReason||['SAFETY','PROHIBITED_CONTENT','content_filter','BLOCKLIST'].includes(reason))outcome='blocked';
     else if(['MAX_TOKENS','length'].includes(reason))outcome='short';
     else if(['STOP','stop'].includes(reason)&&typeof raw==='string'&&raw.trim()&&!/<think|<\|/i.test(raw)){
       text=raw.trim();
       outcome='ok';
     }
   }
 }catch{/* Never log provider payloads. A timeout can still be billable. */}
 const known=Number.isSafeInteger(inp)&&Number.isSafeInteger(outp)&&inp!==null&&outp!==null&&inp>=0&&outp>=0;
 const settled=await db.rpc('ai_finish',{actor:user,action,outcome,inp:inp??null,outp:outp??null,thinking,
   cost:known?price(inp!,outp!):null,elapsed:Date.now()-start});
 if(!settled.data)fail('accounting','Couldn’t confirm your reply. Please wait.',503);
 if(outcome==='provider_busy')busy(engine);
 if(outcome!=='ok')fail(outcome,errors[outcome],outcome==='blocked'?400:503);
 return {text,provider:engine};
}
