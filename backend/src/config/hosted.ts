// Hosted project checks. Never include values or provider errors in diagnostics.
type Env=Record<string,string|undefined>;

function origin(raw:string|undefined,field:string) {
  try {
    const url=new URL(raw||'');
    if(url.protocol==='https:'&&url.origin===raw&&url.hostname.includes('.')&&
      !/^(localhost|127\.|0\.|10\.|192\.168\.)|\.(local|invalid|localhost)$/.test(url.hostname)) return url;
  }catch{}
  throw Error(field+' must be a public HTTPS origin without a trailing slash or path.');
}
function key(raw:string|undefined,role:'anon'|'service_role',ref:string) {
  const prefix=role==='anon'?'sb_publishable_':'sb_secret_';
  if(raw?.startsWith(prefix)&&/^[A-Za-z0-9_-]{20,}$/.test(raw.slice(prefix.length)))return;
  // Legacy key metadata is a configuration hint only. Supabase checks authenticity.
  if(raw?.split('.').length===3){
    try{
      const claims=JSON.parse(Buffer.from(raw.split('.')[1],'base64url').toString());
      if(claims.role===role&&claims.ref===ref&&claims.exp>Date.now()/1000)return;
    }catch{}
  }
  throw Error('Missing or invalid Supabase '+role+' key for the selected project.');
}

export function validateServer(env:Env){
  if(env.NODE_ENV!=='production')throw Error('Set NODE_ENV=production.');
  const project=origin(env.SUPABASE_URL,'SUPABASE_URL');
  if(!/^[a-z0-9]{20}\.supabase\.co$/.test(project.host))
    throw Error('Use the standard hosted Supabase project URL.');
  const ref=project.hostname.split('.')[0];
  origin(env.FRONTEND_URL,'FRONTEND_URL');
  key(env.SUPABASE_ANON_KEY,'anon',ref);
  key(env.SUPABASE_SERVICE_ROLE_KEY,'service_role',ref);
  if(env.PAYMENT_BYPASS_ENABLED!=='false')throw Error('Set PAYMENT_BYPASS_ENABLED=false.');
  return ref;
}

export function validatePair(api:Env,web:Env){
  const ref=validateServer(api);
  if(web.NEXT_PUBLIC_SUPABASE_URL!==api.SUPABASE_URL||
     web.NEXT_PUBLIC_SUPABASE_ANON_KEY!==api.SUPABASE_ANON_KEY)
    throw Error('Web and API must use the same project URL and publishable key.');
  origin(web.NEXT_PUBLIC_API_URL,'NEXT_PUBLIC_API_URL');
  for(const [name,value] of Object.entries(web)){
    if(!value)continue;
    if(!name.startsWith('NEXT_PUBLIC_')||/SECRET|PASSWORD|SERVICE_ROLE|PRIVATE_KEY|DATABASE_URL/.test(name)
      ||value.includes(api.SUPABASE_SERVICE_ROLE_KEY!)||value.includes('sb_secret_'))
      throw Error('Public environment contains a non-public variable or key.');
  }
  return ref;
}
