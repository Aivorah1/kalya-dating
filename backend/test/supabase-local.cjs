// Requires local Supabase with confirmation enabled and Mailpit. No hosted projects.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const { createClient } = require('@supabase/supabase-js');
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');

test('Supabase signup, onboarding, profile privacy, blocks, recovery and revocation', async t => {
  const url = process.env.SUPABASE_URL;
  const mail = process.env.MAILPIT_URL;
  for (const host of [url, mail]) assert.match(host || '', /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  process.env.AGE_REVIEW_ENABLED = 'false';
  const opts = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, opts);
  const browser = createClient(url, process.env.SUPABASE_ANON_KEY, opts);
  const { AppModule } = require('../dist/app.module');
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const root = await app.getUrl();
  const email = 'qa-' + randomUUID() + '@example.com';
  const password = randomUUID() + 'aB1!';
  async function call(path, status, body, token, method = body ? 'POST' : 'GET') {
    const res = await fetch(root + path, { method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body) });
    assert.equal(res.status, status, method + ' ' + path + ' returned ' + res.status + ', expected ' + status);
    return res.json();
  }
  async function link(type) {
    for (let i = 0; i < 30; i++) {
      const inbox = await (await fetch(mail + '/api/v1/messages')).json();
      for (const message of inbox.messages.filter(m => m.To.some(a => a.Address === email))) {
        const item = await (await fetch(mail + '/api/v1/message/' + message.ID)).json();
        for (const match of item.HTML.matchAll(/href="([^"]+)"/g)) {
          const target = new URL(match[1].replaceAll('&amp;', '&'));
          if (target.searchParams.get('type') === type) {
            assert.equal(target.origin, url);
            return target;
          }
        }
      }
      await sleep(300);
    }
    assert.fail('Missing local ' + type + ' email');
  }
  await call('/profiles/me', 401);
  const account = { termsVersion: 'pilot-v1', email, password, displayName: 'Local Tester', dateOfBirth: '1990-01-01' };
  const aliasEmail = 'alias-' + randomUUID() + '@example.com';
  const registered = await call('/auth/register', 202, { ...account, email:aliasEmail });
  assert.equal(registered.status,'verification_required');
  const alias = (await admin.auth.admin.listUsers()).data.users.find(user=>user.email===aliasEmail);
  assert.ok(alias);
  t.after(()=>admin.auth.admin.deleteUser(alias.id));
  await call('/auth/verify/resend',200,{email:aliasEmail});
  await call('/auth/signup', 400, { ...account, dateOfBirth: '2020-01-01' });
  await call('/auth/signup', 201, account);
  await call('/auth/login', 401, { email, password });
  assert.equal((await call('/health/ready',200)).ready,true);
  const {error:denied}=await browser.rpc('kalya_ready');
  assert.ok(denied,'Readiness RPC must be server-only');
  const confirm = await fetch(await link('signup'), { redirect: 'manual' });
  assert.ok([302,303].includes(confirm.status));
  const login = await call('/auth/login', 200, { email, password });
  const id = login.user.id;
  t.after(async () => {
    const { data } = await admin.auth.admin.getUserById(id);
    if (data.user?.email === email) await admin.auth.admin.deleteUser(id);
  });
  const token = login.accessToken;
  const me = await call('/profiles/me', 200, undefined, token);
  assert.equal(me.is_email_verified, true);
  assert.equal(me.is_age_verified, false);
  await call('/discovery/matches', 403, undefined, token);
  await call('/onboarding/adult-gate', 400, { dateOfBirth: '2020-01-01' }, token);
  await call('/onboarding/review',403,{},token);
  const {member}=await require('./local-fixture.cjs')(t,root);
  const reviewer=await member('QA Reviewer');
  assert.ifError((await admin.auth.admin.updateUserById(reviewer.id,{app_metadata:{role:'admin'}})).error);
  process.env.AGE_REVIEW_ENABLED='true';
  // Previously issued local DOB approvals cannot substitute for an independent review.
  await reviewer.api('/moderation/age-reviews',undefined,403);
  await reviewer.update({verification_provider:'manual_review'});
  const reviewState=()=>call('/onboarding/state',200,undefined,token);
  assert.equal((await reviewState()).localAgeCheck,false);
  assert.equal((await reviewState()).review,'available');
  await call('/onboarding/adult-gate',403,{dateOfBirth:account.dateOfBirth},token);
  const submit=()=>call('/onboarding/review',201,{},token);
  assert.equal((await submit()).status,'pending');
  assert.equal((await submit()).status,'pending');
  const queue='/moderation/age-reviews';
  const decision={approved:true,reference:'synthetic-'+randomUUID()};
  assert.equal((await reviewer.api(queue)).filter(row=>row.user_id===id).length,1);
  await call(queue+'/'+id,403,decision,token,'PUT');
  await call('/onboarding/profile',403,{displayName:'Local Tester',gender:'male'},token,'PUT');
  await reviewer.api(queue+'/'+id,{...decision,reference:''},400);
  await reviewer.api(queue+'/'+id,{...decision,approved:false});
  assert.equal((await reviewState()).review,'declined');
  await call('/discovery/matches',403,undefined,token);
  assert.equal((await submit()).status,'appealed');
  assert.equal((await submit()).status,'appealed');
  await reviewer.api(queue+'/'+id,{...decision,reference:'appeal-'+randomUUID()});
  assert.equal((await reviewState()).review,'approved');
  assert.equal((await reviewer.api(queue)).some(row=>row.user_id===id),false);
  await reviewer.api(queue+'/'+id,decision,400);
  await call('/onboarding/review',400,{},token);
  const audit=await admin.from('moderation_logs').select('details').eq('target_id',id)
    .eq('moderator_id',reviewer.id).eq('action','adult_review').throwOnError();
  assert.deepEqual(audit.data.map(x=>x.details.approved).sort(),[false,true]);
  await call('/billing/entitlements', 403, undefined, token);
  const put = (path, body, status = 200) => call('/onboarding/' + path, status, body, token, 'PUT');
  const consent = { privacy: true, community: true, visible: true };
  await put('finish', consent, 403);
  await put('profile', { displayName: 'a@b.com', gender: 'male' }, 400);
  await put('profile', { displayName: 'Test Adult', gender: 'male', showAge: false });
  await put('avatar', { avatarUrl: 'https://example.org/external.jpg' }, 400);
  const invalidImage = new FormData();
  invalidImage.append('photo', new Blob(['invalid'], { type: 'image/png' }), 'invalid.png');
  const rejected = await fetch(root + '/onboarding/photo', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: invalidImage,
  });
  assert.equal(rejected.status, 400);
  await put('avatar', { avatarUrl: '' });
  const prefs = { minAge: 21, maxAge: 40, interestedIn: ['female'] };
  await put('preferences', { ...prefs, minAge: 17 }, 400);
  await put('preferences', prefs);
  await put('finish', { ...consent, community: false }, 400);
  await put('finish', consent);
  const state = await call('/onboarding/state', 200, undefined, token);
  assert.ok(state.steps.every(s => s.completed));
  assert.equal(state.profile.show_age, false);
  assert.equal(state.profile.is_discoverable, true);
  assert.equal(state.review,'approved');
  const signedInAgain=await call('/auth/login',200,{email,password});
  await call('/discovery/matches',200,undefined,signedInAgain.accessToken);
  assert.equal((await call('/billing/entitlements',200,undefined,signedInAgain.accessToken)).plan,'free');
  process.env.AGE_REVIEW_ENABLED='false';
  const secondEmail = 'qa-' + randomUUID() + '@example.com';
  const second = await admin.auth.admin.createUser({
    email: secondEmail, password, email_confirm: true,
    user_metadata: { display_name: 'Second Tester', date_of_birth: account.dateOfBirth },
  });
  assert.ifError(second.error);
  const other = second.data.user.id;
  t.after(() => admin.auth.admin.deleteUser(other));
  const otherToken = (await call('/auth/login', 200, { email: secondEmail, password })).accessToken;
  const detail = '/profiles/' + other + '/public';
  await call(detail, 404, undefined, token);
  const setup = await call('/onboarding/state', 200, undefined, otherToken);
  assert.equal(setup.steps.find(s=>!s.completed).step,'profile_setup');
  assert.equal(setup.review,null);
  assert.equal('date_of_birth' in setup.profile,false);
  const stored = await admin.from('profiles').select('verification_provider').eq('id',other).single();
  assert.equal(stored.data.verification_provider,'declared_dob');
  await call('/onboarding/profile', 200, { displayName: 'Second Tester', gender: 'female', showAge: false }, otherToken, 'PUT');
  await call('/onboarding/avatar', 200, { avatarUrl: '/avatars/bloom.svg' }, otherToken, 'PUT');
  await call('/onboarding/preferences', 200, { ...prefs, interestedIn: ['male'] }, otherToken, 'PUT');
  await call('/onboarding/finish', 200, consent, otherToken, 'PUT');
  const profile = await call(detail, 200, undefined, token);
  assert.equal(profile.age, null);
  assert.ok(!('date_of_birth' in profile));
  const match = async () => (await call('/discovery/matches', 200, undefined, token)).matches.find(m => m.id === other);
  assert.equal((await match()).age, null);
  await call('/onboarding/finish', 200, { ...consent, visible: false }, otherToken, 'PUT');
  await call(detail, 404, undefined, token);
  assert.equal(await match(), undefined);
  await call('/onboarding/finish', 200, consent, otherToken, 'PUT');
  assert.ifError((await admin.from('blocks').insert({ blocker_id: other, blocked_id: id })).error);
  await call(detail, 404, undefined, token);
  await call('/discovery/profiles/' + id, 404, undefined, otherToken);
  assert.equal(await match(), undefined);
  await call('/billing/entitlements', 200, undefined, token);
  await call('/profiles/me', 403, { plan: 'premium' }, token, 'PUT');
  await call('/moderation/reports', 403, undefined, token);
  const refreshed = await call('/auth/refresh', 200, { refreshToken: login.refreshToken });
  await call('/auth/logout', 200, {}, refreshed.accessToken);
  await call('/profiles/me', 401, undefined, refreshed.accessToken);
  const signin = await browser.auth.signInWithPassword({ email, password });
  assert.ok(signin.data.session);
  const jwt = signin.data.session.access_token;
  await call('/profiles/me', 200, undefined, jwt);
  assert.ok((await browser.from('profiles').update({ plan: 'premium' }).eq('id', id)).error);
  assert.ok((await browser.from('profiles').select('date_of_birth')).error);
  assert.ok((await browser.from('pending_profile_photos').select('*')).error);
  assert.equal((await browser.rpc('eligible_session')).data, true);
  await admin.from('profiles').update({ is_active: false }).eq('id', id).throwOnError();
  await call('/profiles/me', 403, undefined, jwt);
  assert.equal((await browser.rpc('eligible_session')).data, false);
  await admin.from('profiles').update({ is_active: true }).eq('id', id).throwOnError();
  await browser.auth.signOut();
  await sleep(1200);
  await call('/auth/forgot-password', 200, { email });
  const recovery = await link('recovery');
  const newPassword = randomUUID() + 'aB2!';
  const reset = { token: recovery.searchParams.get('token'), newPassword };
  await call('/auth/reset-password', 200, reset);
  await call('/auth/reset-password', 401, reset);
  await call('/auth/login', 401, { email, password });
  await call('/auth/login', 200, { email, password: newPassword });
});
