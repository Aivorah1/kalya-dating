const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Logger}=require('@nestjs/common');
const {spendStatus}=require('../dist/ai/spend');
test('Threshold event logs once and monitor outage is distinct from zero spend',async t=>{
 const events=[];
 t.mock.method(Logger.prototype,'warn',message=>events.push(message));
 let fresh=true,offline=false;
 const db={rpc:(name,budgets)=>{
  assert.equal(name,'ai_spend_status');
  assert.ok(budgets.day_budget>0&&budgets.month_budget>0);
  return {abortSignal:async()=>offline?{error:true}:{data:[
    {scope:'day',level:70,amount:70,budget:100,starts:'2026-12-26',fresh},
    {scope:'month',level:0,amount:70,budget:10000,starts:'2026-12-01',fresh:false}
  ]}};
 }};
 assert.equal((await spendStatus(db))[0].level,70);
 fresh=false;
 await spendStatus(db);
 assert.equal(events.length,1);
 assert.equal(JSON.parse(events[0]).event,'ai_budget_threshold');
 offline=true;
 assert.equal(await spendStatus(db),null);
 assert.equal(await spendStatus(db),null);
 assert.equal(events.length,2);
});
