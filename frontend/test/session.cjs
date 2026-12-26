const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../src/lib/supabase.ts'), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
const token = (id, version) => 'test.' + Buffer.from(JSON.stringify({session_id:id})).toString('base64url') + '.' + version;
const first = token('A', 1);
const rotated = token('A', 2);

for (const [name, current, method, expected] of [
  ['AI request rejected with current token', first, 'GET', 1],
  ['read after token rotation', rotated, 'GET', 2],
  ['account changed during navigation', token('B', 1), 'GET', 1],
  ['no duplicate message on retry', rotated, 'POST', 1],
  ['signed out in another tab', null, 'GET', 1],
]) {
  test(name, async () => {
    let logouts = 0;
    const calls = [];
    const auth = {
      getSession: async () => ({ data: {session: current && {access_token:current}} }),
      signOut: async () => { logouts++; return {}; }
    };
    const fetch = async (_, options) => {
      calls.push(options.headers.Authorization);
      return Response.json({}, {status: calls.length === 1 ? 401 : 200});
    };
    const client = {};
    new Function('exports', 'require', 'fetch', js)(client, () => ({createClient: () => ({auth})}), fetch);
    const request = client.apiAuthed('/ai/privacy', first, {method});
    if (expected === 1) await assert.rejects(request, {status:401});
    else await request;
    assert.deepEqual(calls, [first, rotated].slice(0,expected).map(t => 'Bearer ' + t));
    assert.equal(logouts, 0);
  });
}
