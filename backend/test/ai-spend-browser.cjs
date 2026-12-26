// Isolated QA only. Live admin dashboard plus synthetic threshold UI states.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fixture=require('./local-fixture.cjs');
test('Admin spend panel, simulated thresholds, monitor outage',async t=>{
 const {chromium}=require(process.env.KALYA_PLAYWRIGHT||'playwright-core');
 assert.equal(process.env.SUPABASE_URL,'http://127.0.0.1:56321');
 const origin='http://127.0.0.1:3510',endpoint='http://127.0.0.1:3511';
 assert.equal(process.env.FRONTEND_URL,origin);
 process.env.AI_APPROVED_PROVIDER='';
 if(process.env.KALYA_USE_RUNNING_DEMO!=='true'){
 const {NestFactory}=require('@nestjs/core');
 const {AppModule}=require('../dist/app.module');
 const app=await NestFactory.create(AppModule,{logger:false,abortOnError:false});
 app.enableCors({origin});
 await app.listen(3511,'127.0.0.1');
 t.after(()=>app.close());
 const web=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3510'],{
  cwd:'../frontend',env:{...process.env,NODE_ENV:'production'},windowsHide:true,stdio:'ignore'});
 t.after(()=>web.kill());
 }else{
   assert.equal((await fetch(endpoint+'/health/ready')).status,200);
 }
 const {admin,member}=await fixture(t,endpoint);
 const a=await member('Demo Admin');
 assert.ifError((await admin.auth.admin.updateUserById(a.id,{app_metadata:{role:'admin'}})).error);
 const browser=await chromium.launch({channel:'msedge',headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1366,height:840}});
 page.setDefaultTimeout(18000);
 const errors=[];
 page.on('pageerror',err=>errors.push(err.name));
 page.on('response',r=>{if(r.url().startsWith(endpoint+'/ai/'))console.log(new URL(r.url()).pathname,r.status());});
 await page.goto(origin+'/login');
 await page.locator('#login-email').fill(a.email);
 await page.locator('#login-password').fill(a.password);
 await page.locator('button[type=submit]').first().click();
 await page.waitForURL(/\/overview/);
 await page.goto(origin+'/ai');
 await page.goto(origin+'/operations');
 await page.getByRole('heading',{name:'AI spending'}).waitFor();
 assert.equal(await page.getByRole('progressbar').count(),2);
 let level=70;
 await page.route(endpoint+'/moderation/operations',async route=>{
   const response=await route.fetch();
   const json=await response.json();
   assert.ok(json.spend?.length===2);
   if(level)json.spend[0]={scope:'day',amount:level,budget:100,level};
   else json.spend=null;
   await route.fulfill({response,json});
 });
 for(level of [70,90,100,0]){
  await page.getByRole('button',{name:'Refresh queues'}).click();
  await page.getByText(level===0?/Spending monitor unavailable/:level===100?/Budget reached/:new RegExp(level+'% warning')).waitFor();
  console.log('Panel verified',level||'outage');
 }
 assert.deepEqual(errors,[]);
});
