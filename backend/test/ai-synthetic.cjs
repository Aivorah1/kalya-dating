// Explicitly invoked provider check. No database, member data, or history access.
const {generate}=require('../dist/ai/generation');
const env=require('dotenv').parse(require('fs').readFileSync('.env'));
(async()=>{
 for(const engine of ['groq','gemini']){
  const prefix=engine.toUpperCase();
  const provider={engine,key:env[prefix+'_API_KEY'],model:env[prefix+'_MODEL']};
  const db={async rpc(fn,x){
   if(fn==='ai_begin')return {data:'ok'};
   const {outcome,inp,outp,thinking,elapsed,cost}=x;
   console.log(engine,{outcome,inp,outp,thinking,elapsed,cost});
   return {data:true};
  }};
  try{
    const result=await generate(db,'fictional','conversation_draft',provider,
    require('../dist/ai/coaching').coachingTask('friendly'),
    '[{"speaker":"other","text":"I like quiet cafes."}]','premium');
    console.log(engine,result.text.slice(0,300));
  }catch(e){console.log(engine,e.response?.code||'provider error');process.exitCode=1;}
 }
})();
