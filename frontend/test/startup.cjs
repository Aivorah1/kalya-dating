// Run after npm run build.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const next = require('next');

test('production pages render without server errors', async t => {
  const app = next({ dev: false });
  await app.prepare();
  const server = http.createServer(app.getRequestHandler());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.close();
    await app.close();
  });
  for (const path of ['/', '/login', '/signup', '/onboarding', '/auth/verify',
    '/auth/reset', '/forgot-password', '/overview', '/connect', '/discover/test', '/chats', '/chats/test',
    '/ai', '/ai/companion', '/profile', '/moderation', '/subscription']) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + path);
    assert.equal(res.status, 200, path);
    assert.match(await res.text(), /KALYA/, path);
  }
});
