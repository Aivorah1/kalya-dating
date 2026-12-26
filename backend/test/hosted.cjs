const test=require('node:test');
const assert=require('node:assert/strict');
const {validatePair,validateServer}=require('../dist/config/hosted');
const {spawnSync}=require('node:child_process');
test('Signup and automatic eligibility use the same calendar birthday',()=>{
  const {isAdultBirthDate}=require('../dist/config/age-check');
  const today=new Date('2026-02-28T23:59:59Z');
  assert.equal(isAdultBirthDate('2008-02-28',today),true);
  assert.equal(isAdultBirthDate('2008-02-29',today),false);
  assert.equal(isAdultBirthDate('2008-02-29',new Date('2026-03-01T00:00:00Z')),true);
  for(const bad of [null,'','2001-02-29','1990-04-31','2030-01-01','1990-01-01T00:00Z'])
    assert.equal(isAdultBirthDate(bad,today),false);
});
test('Webhook-free checkout is restricted to local test keys',()=>{
  const {BillingService}=require('../dist/billing/billing.service');
  const enabled=(env,keyId,webhookSecret='',razorpay={})=>
    BillingService.prototype.checkoutEnabled.call({
      config:{get:name=>name==='env'?env:undefined},keyId,webhookSecret,razorpay,
    });
  const testId='rzp_test_fixture';
  for(const env of ['development','test']){
    assert.equal(enabled(env,testId),true);
    assert.equal(enabled(env,'rzp_live_fixture'),false);
    assert.equal(enabled(env,testId,'',null),false);
  }
  for(const env of ['staging','production',undefined]){
    assert.equal(enabled(env,testId,' '),false);
    assert.equal(enabled(env,'rzp_live_fixture'),false);
    assert.equal(enabled(env,'rzp_live_fixture','configured'),true);
  }
});
test('DOB-only checks require an isolated test database and no manual review',t=>{
  const {allowsLocalDob}=require('../dist/config/age-check');
  const previous=process.env.AGE_REVIEW_ENABLED;
  t.after(()=>{
    if(previous===undefined) delete process.env.AGE_REVIEW_ENABLED;
    else process.env.AGE_REVIEW_ENABLED=previous;
  });
  const check=(env,url)=>allowsLocalDob({getOrThrow:name=>({env,'supabase.url':url})[name]});
  process.env.AGE_REVIEW_ENABLED='false';
  assert.equal(check('development','https://abcdefghijklmnopqrst.supabase.co'),false);
  assert.equal(check('production','http://localhost:56321'),false);
  assert.equal(check('test','http://127.0.0.1:56321'),true);
  process.env.AGE_REVIEW_ENABLED='true';
  assert.equal(check('test','http://127.0.0.1:56321'),false);
});
test('Tracked environment templates leave provider credentials empty',()=>{
  for(const file of ['backend/.env.example','backend/.env.production.example','database/.env.example','frontend/.env.example','.env.production.example',
    'backend/.env.scan.example','backend/.env.push.example','backend/.env.reconcile.example']){
    const path=require('node:path').resolve(__dirname,'../..',file);
    const values=require('node:util').parseEnv(require('node:fs').readFileSync(path,'utf8'));
    for(const [name,value] of Object.entries(values)){
      if(/(?:_KEY|_KEY_ID|_SECRET|_TOKEN|_PASSWORD)$/.test(name))
        assert.ok(!value, file+' must leave '+name+' blank');
    }
  }
});
const project='https://abcdefghijklmnopqrst.supabase.co';
const server={NODE_ENV:'production',SUPABASE_URL:project,FRONTEND_URL:'https://app.example.com',
 SUPABASE_ANON_KEY:'sb_publishable_'+ 'a'.repeat(32),SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+ 'b'.repeat(32),
 PAYMENT_BYPASS_ENABLED:'false'};
const web={NEXT_PUBLIC_SUPABASE_URL:project,NEXT_PUBLIC_API_URL:'https://api.example.com',
 NEXT_PUBLIC_SUPABASE_ANON_KEY:server.SUPABASE_ANON_KEY};
test('Hosted public/server split, project match, origins and bypass',()=>{
  assert.equal(validatePair(server,web),'abcdefghijklmnopqrst');
  for(const patch of [{SUPABASE_SERVICE_ROLE_KEY:''},{SUPABASE_ANON_KEY:server.SUPABASE_SERVICE_ROLE_KEY},
    {FRONTEND_URL:'http://localhost:3000'},{FRONTEND_URL:'https://app.example.com/path'},
    {PAYMENT_BYPASS_ENABLED:'true'},{SUPABASE_URL:'https://unrelated.example.com'}]){
    assert.throws(()=>validateServer({...server,...patch}),e=>!e.message.includes(server.SUPABASE_SERVICE_ROLE_KEY));
  }
  for(const patch of [{NEXT_PUBLIC_SUPABASE_URL:'https://other.supabase.co'},
    {NEXT_PUBLIC_API_URL:'http://127.0.0.1:3001'},{NEXT_PUBLIC_EXTRA:server.SUPABASE_SERVICE_ROLE_KEY},
    {NEXT_PUBLIC_SERVICE_ROLE_KEY:'bad'},{DATABASE_URL:'bad'}]){
    assert.throws(()=>validatePair(server,{...web,...patch}));
  }
});
test('Legacy project metadata rejects swapped or stale keys',()=>{
  const sample=claims=>'eyJ.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture';
  const claims={ref:'abcdefghijklmnopqrst',role:'anon',exp:Math.floor(Date.now()/1000)+600};
  assert.doesNotThrow(()=>validateServer({...server,SUPABASE_ANON_KEY:sample(claims)}));
  for(const patch of [{ref:'another'},{role:'service_role'},{exp:0}])
    assert.throws(()=>validateServer({...server,SUPABASE_ANON_KEY:sample({...claims,...patch})}));
});

test('Frontend rejects privileged credentials before compilation',()=>{
  for(const value of [server.SUPABASE_SERVICE_ROLE_KEY,'eyJ.'+Buffer.from('{"role":"service_role"}').toString('base64url')+'.fixture']){
    const result=spawnSync(process.execPath,['-e',"require('../frontend/next.config.js')"],{
      cwd:require('node:path').resolve(__dirname,'..'),env:{...process.env,NEXT_PUBLIC_SUPABASE_ANON_KEY:value},
      encoding:'utf8',windowsHide:true
    });
    assert.equal(result.status,1);
    assert.match(result.stderr,/Remove private credentials/);
    assert.ok(!result.stderr.includes(value));
  }
});
