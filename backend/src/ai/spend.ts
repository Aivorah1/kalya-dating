import { Logger } from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';

export function budgets(){
  const day_budget=Number(process.env.AI_DAY_MICRO_USD??5000000);
  const month_budget=Number(process.env.AI_MONTH_MICRO_USD??100000000);
  if(![day_budget,month_budget].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Invalid AI budget');
  return {day_budget,month_budget};
}
type Window={scope:'day'|'month';starts:string;amount:number;budget:number;level:number;fresh:boolean};
const log=new Logger('AiSpend');
let unavailable=false;
export async function spendStatus(db:SupabaseClient){
  try{
    const {data,error}=await db.rpc('ai_spend_status',budgets()).abortSignal(AbortSignal.timeout(10000));
    if(error||!Array.isArray(data)||data.length!==2)throw Error();
    unavailable=false;
    return (data as Window[]).map(({fresh,...period})=>{
      if(fresh)log.warn(JSON.stringify({event:'ai_budget_threshold',...period}));
      return period;
    });
  }catch{
    if(!unavailable)log.warn('AI spend monitoring unavailable. Check migration 023 and budget configuration.');
    unavailable=true;
    return null;
  }
}
