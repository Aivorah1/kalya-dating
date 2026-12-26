const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fixture = require('./local-fixture.cjs');

test('Text chat delivery, retries, ownership, pagination, quotas and blocking', async t => {
  const { admin, member } = await fixture(t);
  const a = await member('Dev', 'male');
  const b = await member('Maya');
  const outsider = await member('Anu');
  const chat = (await b.respond(await a.send(b), 'accept')).chat.id;
  const path = '/chat/conversations/' + chat;
  const send = (u, content, status = 201, clientId = randomUUID()) =>
    u.api(path + '/messages', { content, clientId }, status, 'POST');
  const receipt = (u, id, action, code = 200) =>
    u.api('/chat/messages/' + id + '/' + action + '?chatId=' + chat, {}, code);
  const remove = (u, id, code = 200) =>
    u.api('/chat/messages/' + id + '?chatId=' + chat, undefined, code, 'DELETE');
  const quota = () => a.api('/chat/quota');
  const used = async value => admin.from('quota_usage').update({ used: value })
    .eq('user_id', a.id).eq('quota_type','messages_daily').throwOnError();
  const direct = u => u.client.from('messages').select('id').eq('chat_id', chat).throwOnError();
  assert.equal((await quota()).limit, 30);
  await send(a, '   ', 400);
  await send(a, 'x'.repeat(10001), 400);
  await outsider.api(path, undefined, 403);
  await send(outsider, 'blocked', 403);
  assert.equal((await quota()).used, 0);
  const key = randomUUID();
  const [first, retry] = await Promise.all([send(a,'Hello',201,key),send(a,'Hello',201,key)]);
  assert.equal(first.id, retry.id);
  assert.equal((await direct(outsider)).data.length, 0);
  assert.equal((await direct(b)).data.length, 1);
  await send(a, 'Changed', 400, key);
  assert.equal((await quota()).used, 1);
  assert.equal((await b.inbox()).chats[0].unread, 1);
  await receipt(a,first.id,'read',403);
  assert.equal((await receipt(b,first.id,'delivered')).status, 'delivered');
  await receipt(b,first.id,'read');
  assert.equal((await receipt(b,first.id,'delivered')).status,'read');
  assert.equal((await b.inbox()).chats[0].unread, 0);
  await remove(b,first.id,403);
  await remove(a,first.id);
  assert.equal((await b.api(path))[0].content, '');
  assert.equal((await quota()).used, 1);
  await used(29);
  const race = await Promise.all([send(a,'One',[201,429]), send(a,'Two',[201,429])]);
  assert.equal(race.filter(m => m.id).length,1);
  assert.equal(race.filter(m => m.code === 'quota_exceeded').length,1);
  assert.equal((await quota()).used,30);
  const latest = await b.api(path + '?limit=1');
  assert.equal((await b.api(path + '?before=' + latest[0].id))[0].id, first.id);
  assert.equal((await b.api(path)).length,2);
  await a.update({ plan: 'elite' });
  await used(499);
  await send(a,'Last Elite');
  await send(a,'No room',429);
  await a.update({ plan: 'premium' });
  assert.equal((await quota()).limit, null);
  assert.equal((await a.api('/billing/entitlements')).messagesPerDay, null);
  await send(a,'Premium');
  await admin.from('subscriptions').insert({ user_id:a.id, plan:'premium',provider:'test',
    current_period_end:new Date(Date.now()-60000).toISOString() }).throwOnError();
  assert.equal((await quota()).limit, 30);
  assert.equal((await a.api('/billing/entitlements')).plan, 'free');
  await send(a,'Expired',429);
  assert.equal((await b.api(path)).length,4);
  await admin.from('subscriptions').update({ current_period_end: new Date(Date.now()+600000).toISOString() })
    .eq('user_id',a.id).throwOnError();
  const burst = await Promise.all(Array.from({ length: 16 }, (_,i) => send(a,'Burst ' + i,[201,429])));
  assert.ok(burst.some(m => m.code === 'rate_limited'));
  const before = (await quota()).used;
  await b.api('/moderation/block', { blockedUserId:a.id },201,'POST');
  await a.api(path,undefined,403);
  await send(a,'Blocked',403);
  await send(b,'Blocked',403);
  assert.equal((await direct(a)).data.length,0);
  assert.equal((await quota()).used,before);
});
