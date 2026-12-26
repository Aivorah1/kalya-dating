// Build an SQL Editor compatible, fresh-project installation offline. No database connection.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const digest=text=>createHash('sha256').update(text).digest('hex');
function build(){
  const migrations=fs.readdirSync(path.join(__dirname,'migrations')).filter(s=>s.endsWith('.sql')).sort();
  if(migrations.length!==23 || migrations.some((name,i)=>!name.startsWith(String(i+1).padStart(3,'0')+'_')))
    throw Error('Review the migration inventory before creating a new release.');
  const files=[...migrations.map(name=>'migrations/'+name),'seed/001_plans.sql','verify.sql'];
  const sources=files.map(name=>{
    const sql=fs.readFileSync(path.join(__dirname,name),'utf8').replace(/\r\n/g,'\n');
    if(/^\s*(begin|commit|rollback)\s*;/im.test(sql))throw Error('Unexpected transaction in '+name);
    return '-- '+name+'  sha256 '+digest(sql)+'\n'+sql;
  });
  return [
    '-- KALYA | Fresh, dedicated Supabase project only. Do not run over an existing installation.',
    'begin;',
    "set local lock_timeout='5s';",
    "set local statement_timeout='90s';",
    'set local search_path=public,extensions;',
    `do $guard$
begin
  if not pg_try_advisory_xact_lock(29180901) then raise exception 'Another installation is running'; end if;
  if to_regclass('auth.users') is null or to_regclass('auth.sessions') is null
     or not exists(select from pg_publication where pubname='supabase_realtime') then
    raise exception 'Supabase Auth and Realtime are required';
  end if;
  if to_regnamespace('kalya') is not null or exists(select from auth.users)
     or exists(select from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p','v','m','f')) then
    raise exception 'Requires a fresh project with no public tables or Auth accounts';
  end if;
end $guard$;`,
    ...sources,'commit;',''
  ].join('\n\n');
}
module.exports=build;
if(require.main===module){
  const sql=build();
  const out=path.join(__dirname,'out');
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'install.sql'),sql);
  console.log('database/out/install.sql  SHA256 '+digest(sql));
}
