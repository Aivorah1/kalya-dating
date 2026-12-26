// Real Nest routing and Supabase JS client with an isolated HTTP provider fixture.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { NestFactory } = require('@nestjs/core');

test('access policy across anonymous, pending, adult, suspended and staff sessions', async t => {
  let revoked = false;
  let planAvailable = true;
  let role;
  let active = true;
  let adult = false;
  let verified = false;
  const provider = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    res.setHeader('content-type', 'application/json');
    function reply(data, status = 200) {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    }
    if(path==='/rest/v1/rpc/effective_plan') return planAvailable ? reply('free') : reply({message:'Unavailable'},503);
    if(path==='/rest/v1/rpc/traffic_allowed') return reply(true);
    if (path === '/auth/v1/user') {
      if (req.headers.authorization !== 'Bearer local-session' || revoked) {
        return reply({ message: 'Invalid session' }, 401);
      }
      return reply({ id: 'tester', email: 'local@example.invalid',
        email_confirmed_at: verified ? new Date().toISOString() : null,
        app_metadata: { role }, user_metadata: { role: 'admin' } });
    }
    if (path === '/auth/v1/logout') {
      revoked = true;
      res.writeHead(204).end();
      return;
    }
    if (path === '/rest/v1/profiles' && req.method === 'GET') {
      const row = { id: 'tester', is_active: active, is_age_verified: adult, privacy_accepted_at: true, community_accepted_at: true, plan: 'free' };
      return reply(req.headers.accept.includes('object') ? row : [row]);
    }
    if (path === '/rest/v1/reports') return reply([]);
    return reply({ message: 'Unexpected request' }, 400);
  });
  provider.listen(0, '127.0.0.1');
  await once(provider, 'listening');
  t.after(() => provider.close());
  Object.assign(process.env, {
    SUPABASE_URL: 'http://127.0.0.1:' + provider.address().port,
    SUPABASE_SERVICE_ROLE_KEY: 'fixture-service', SUPABASE_ANON_KEY: 'fixture-anon',
  });
  const { AppModule } = require('../dist/app.module');
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const root = await app.getUrl();
  async function check(path, expected, token = 'local-session', method = 'GET', body) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    const res = await fetch(root + path, { method, headers, body: JSON.stringify(body) });
    const response = await res.text();
    assert.equal(res.status, expected, path + ' ' + response);
  }
  await check('/billing/plans', 200, '');
  await check('/profiles/me', 401, '');
  await check('/profiles/me', 401, 'expired');
  await check('/profiles/me', 403);
  verified = true;
  await check('/profiles/me', 200);
  for (const path of ['/discovery/matches', '/chat/conversations', '/calls/quota', '/media/url', '/billing/entitlements']) {
    await check(path, 403);
  }
  adult = true;
  await check('/billing/entitlements', 200);
  planAvailable = false;
  await check('/billing/entitlements',503);
  planAvailable = true;
  await check('/profiles/me', 403, 'local-session', 'PUT', { plan: 'premium' });
  await check('/moderation/reports', 403);
  role = 'moderator';
  await check('/moderation/reports', 200);
  active = false;
  await check('/profiles/me', 403);
  active = true;
  await check('/auth/logout', 200, 'local-session', 'POST');
  await check('/profiles/me', 401);
});
