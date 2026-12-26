const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');

async function fixture(t, endpoint) {
  const url = process.env.SUPABASE_URL;
  assert.match(url || '', /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let app;
  if (!endpoint) {
    const { NestFactory } = require('@nestjs/core');
    const { AppModule } = require('../dist/app.module');
    app = await NestFactory.create(AppModule, { rawBody:true, logger: false, abortOnError: false });
    await app.listen(0, '127.0.0.1');
    t.after(() => app.close());
    endpoint = await app.getUrl();
  }
  assert.match(endpoint, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  async function member(name, gender = 'female') {
    const email = randomUUID() + '@example.com';
    const password = randomUUID() + 'X1!';
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true,
      user_metadata: { display_name: name, date_of_birth: '1996-01-01' } });
    assert.ifError(created.error);
    const id = created.data.user.id;
    t.after(() => admin.auth.admin.deleteUser(id));
    const client = createClient(url, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const login = await client.auth.signInWithPassword({ email, password });
    assert.ifError(login.error);
    const token = login.data.session.access_token;
    const api = async (path, body, status = 200, method = body ? 'PUT' : 'GET') => {
      const res = await fetch(endpoint + path, { method, body: JSON.stringify(body),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } });
      const data = await res.json();
      assert.ok([status].flat().includes(res.status), path + ' returned ' + res.status + ' ' + (data?.message || ''));
      return data;
    };
    await api('/onboarding/adult-gate', { dateOfBirth: '1996-01-01' }, 201, 'POST');
    await api('/onboarding/profile', { displayName: name, gender, interests: ['Music'], broadRegion: 'Hyderabad' });
    await api('/onboarding/avatar', { avatarUrl: '/avatars/moon.svg' });
    await api('/onboarding/preferences', { minAge: 18, maxAge: 60, interestedIn: [gender === 'male' ? 'female' : 'male'] });
    await api('/onboarding/finish', { privacy: true, community: true, visible: true });
    return { client, api, id, email, password, token,
      send: (person, code = 201, introMessage = 'Hello') =>
        api('/chat/requests', { recipientId: person.id, introMessage }, code, 'POST'),
      respond: (request, action, code = 200) => api('/chat/requests/' + request.id + '/respond', { action }, code),
      inbox: () => api('/chat/inbox'),
      update: async fields => admin.from('profiles').update(fields).eq('id', id).throwOnError(),
    };
  }
  return { admin, member, endpoint, app };
}
module.exports = fixture;
