// Disposable PostgreSQL databases in the local KALYA QA container only.
// No member data from the existing application database is copied or queried.
const {randomBytes}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const build=require('./build-install.cjs');
const source='kalya_drill_'+randomBytes(8).toString('hex'),copy=source+'_restore';
const created=[];
function run(args,input,expected){
 const result=spawnSync('docker',['exec','-i','supabase_db_kalya-auth-qa',...args],{input,windowsHide:true,maxBuffer:16777216});
 if(result.error)throw result.error;
 const error=result.stderr.toString();
 if(expected){assert.ok(result.status!==0&&error.includes(expected),error);return;}
 if(result.status!==0)throw Error(error);
 return result.stdout;
}
function query(db,input,expected){
 return run(['psql','-U','postgres','-X','-qAt','-v','ON_ERROR_STOP=1','-d',db],input,expected)?.toString().trim();
}
try{
 for(const db of [source,copy]){
   run(['createdb','-U','postgres','-T','template0',db]);
   created.push(db);
 }
 query(source,`
 create schema auth;
 create schema extensions;
 create extension if not exists "uuid-ossp" with schema extensions;
 create extension if not exists pgcrypto with schema extensions;
 create table auth.users(id uuid primary key,raw_user_meta_data jsonb,raw_app_meta_data jsonb, email text,email_confirmed_at timestamptz);
 create table auth.sessions(id uuid,user_id uuid);
 create function auth.jwt() returns jsonb language sql as 'select null::jsonb';
 create function auth.uid() returns uuid language sql as 'select null::uuid';
 create publication supabase_realtime;
 alter default privileges in schema public revoke all on tables from anon,authenticated,service_role;
 `);
 const install=build();
 assert.match(query(source,install),/database checks passed/);
 query(source,install,'Requires a fresh project');
 assert.equal(query(source,`
 insert into auth.users(id,raw_user_meta_data,email_confirmed_at)
 values(gen_random_uuid(),'{"display_name":"Drill","date_of_birth":"1990-01-01"}',now());
 set role service_role;
 select count(*) from public.profiles where display_name='Drill' and is_email_verified;
 select public.kalya_ready();`),'1\nt');
 console.log('Fresh install, repeat refusal, synthetic signup and service access passed');
 const dump=run(['pg_dump','-U','postgres','-Fc','-d',source]);
 run(['pg_restore','-U','postgres','-e','-d',copy],dump);
 const verify=readFileSync(__dirname+'/verify.sql','utf8');
 assert.match(query(copy,verify),/database checks passed/);
 assert.equal(query(copy,"select count(*) from public.profiles where display_name='Drill'"),'1');
 assert.equal(query(copy,'begin; grant select on public.media_attachments to authenticated; select public.kalya_ready(); rollback;'),'f');
 console.log('Synthetic dump/restore, verification and permission drift detection passed');
}finally{
 for(const name of created){
   if(!/^kalya_drill_[a-f0-9]{16}(_restore)?$/.test(name))throw Error('Unexpected test database');
   run(['dropdb','-U','postgres',name]);
 }
}
