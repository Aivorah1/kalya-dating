import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

test('empty PostgreSQL database accepts migrations, seed and signup trigger', async t => {
  const db = new PGlite({ extensions: { uuid_ossp, pgcrypto } });
  t.after(() => db.close());
  // Minimal Supabase prerequisites. Auth and RLS need separate integration tests.
  await db.exec(`
    create schema auth;
    create table auth.users(id uuid primary key, raw_user_meta_data jsonb, raw_app_meta_data jsonb, email_confirmed_at timestamptz);
    create table auth.sessions(id uuid, user_id uuid);
    create function auth.jwt() returns jsonb language sql as 'select null::jsonb';
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    create role authenticated;
    create role service_role;
    create role anon;
  `);
  for (const folder of ['migrations', 'seed']) {
    const root = new URL('../../database/' + folder + '/', import.meta.url);
    for (const name of readdirSync(root).filter(n => n.endsWith('.sql')).sort()) {
      await db.exec(readFileSync(new URL(name, root), 'utf8'));
    }
  }
  await db.exec(`
    insert into auth.users (id, raw_user_meta_data)
    values (gen_random_uuid(), '{"display_name":"Test Adult","date_of_birth":"1990-01-01"}');
    select "limit" from quota_usage;
    select "limit" from call_quota_usage;
  `);
  const { rows } = await db.query(`
    select display_name, language from profiles p
    join discovery_preferences d on d.user_id = p.id
  `);
  await db.exec(`insert into auth.users (id,raw_app_meta_data,raw_user_meta_data)
    values (gen_random_uuid(),'{"provider":"google"}','{"date_of_birth":"1980-01-01"}')`);
  const pending = await db.query('select is_age_verified from profiles where date_of_birth is null');
  assert.deepEqual(pending.rows,[{is_age_verified:false}]);
  assert.deepEqual(rows, [{ display_name: 'Test Adult', language: 'en' }]);
});
