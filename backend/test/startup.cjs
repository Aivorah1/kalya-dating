// Run after npm run build. No hosted credentials or network services needed.
const { spawn } = require('node:child_process');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const net = require('node:net');
const { setTimeout: sleep } = require('node:timers/promises');

test('compiled API starts and serves the live probe with request headers', async (t) => {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));
  const api = spawn(process.execPath, ['dist/main.js'], {
    env: {
      ...process.env, NODE_ENV: 'test', PORT: String(port), HOST: '127.0.0.1',
      SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'local-test',
      SUPABASE_ANON_KEY: 'local-test', JWT_SECRET: 'local-test',
      PAYMENT_BYPASS_ENABLED: 'false', RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '',
    },
    windowsHide: true,
  });
  t.after(() => api.kill());
  let log = '';
  for (const stream of [api.stdout, api.stderr]) stream.on('data', data => log += data);
  for (let i = 0; i < 600 && api.exitCode === null; i++) {
    await sleep(100);
    const res = await fetch('http://127.0.0.1:' + port + '/health/live',
      { signal: AbortSignal.timeout(2000) }).catch(() => null);
    if (!res) continue;
    assert.equal(res.status, 200);
    assert.equal((await res.json()).ok, true);
    const ready=await fetch('http://127.0.0.1:'+port+'/health/ready');
    assert.equal(ready.status,503);
    assert.ok(res.headers.get('x-request-id'));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    return;
  }
  assert.fail(log || 'API startup timed out');
});
