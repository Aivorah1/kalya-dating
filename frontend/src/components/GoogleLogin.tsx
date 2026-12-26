'use client';

import { useEffect, useState } from 'react';

export function GoogleLogin() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + '/auth/v1/settings', {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
      signal: controller.signal,
    }).then(r => r.ok ? r.json() : null)
      .then(settings => setAvailable(settings?.external?.google === true))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  if (!available) return null;
  return <div style={{display:'grid',textAlign:'center',gap:10,marginBottom:12}}>
    <a className="outline" href="/auth/google?start=1">Continue with Google</a>
    <small>or use email</small>
  </div>;
}
