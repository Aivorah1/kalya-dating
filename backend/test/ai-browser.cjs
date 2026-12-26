/* Explicit local QA only. Run after a Next production build with matching QA URLs. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fixture=require('./local-fixture.cjs');
test('Browser sign-in, free lookups, feedback, preferences and live fictional premium turn',async t=>{
 const {chromium}=require(process.env.KALYA_PLAYWRIGHT||'playwright-core');
 assert.equal(process.env.SUPABASE_URL,'http://127.0.0.1:56321');
 const origin='http://127.0.0.1:3510',endpoint='http://127.0.0.1:3511';
 assert.equal(process.env.FRONTEND_URL,origin);
 process.env.AI_PROVIDER=process.env.AI_APPROVED_PROVIDER='groq';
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
 const {member}=await fixture(t,endpoint);
 const a=await member('Nila'),b=await member('Ravi','male');
 await b.send(a);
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
 const send=async msg=>{
   await page.getByLabel('Message',{exact:true}).fill(msg);
   await page.getByLabel('Send message',{exact:true}).click();
 };
 await send('Good morning');
 await page.getByText('Good morning!',{exact:true}).waitFor();
 await page.getByText('Helpful',{exact:true}).click();
 await page.getByText('Undo',{exact:true}).click();
 await page.getByText('Helpful',{exact:true}).waitFor();
 await send('I meant requests, not profiles');
 await page.getByRole('link',{name:/Ravi/}).waitFor();
 for(const width of [320,390,768,1366]){
  await page.setViewportSize({width,height:width<400?700:850});
  await page.waitForTimeout(300);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  console.log('Layout',width,overflow);
  assert.ok(overflow<=1);
 }
 await page.locator('summary').filter({hasText:/preferences/}).click();
 await page.getByRole('combobox',{name:/length/i}).selectOption('short');
 await page.getByText(/Preferences saved/).waitFor();
 await page.reload();
 await page.locator('summary').filter({hasText:/preferences/}).click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('select')).some(x=>x.value==='short'));
 await page.getByText('Reset preferences',{exact:true}).click();
 await page.getByText(/Preferences saved/).waitFor();
 await page.locator('summary').filter({hasText:/preferences/}).click();
 await a.update({plan:'premium'});
 await page.reload();
 const response=page.waitForResponse(r=>r.url()===endpoint+'/ai/personal');
 await send('Give one friendly opening question about hiking, under ten words.');
 const reply=await (await response).json();
 assert.equal(reply.provider,'groq',reply.message);
 await page.getByText(reply.text,{exact:true}).waitFor();
 console.log('Synthetic live answer',reply.text.slice(0,160));
 assert.deepEqual(errors,[]);
});
