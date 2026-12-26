'use client';

import { useEffect } from 'react';

export default function VerifyPage() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    const failed = [url.searchParams, fragment].some(params => params.has('error') || params.has('error_code'));
    // This is a display hint only. Login verifies the account on the server.
    const result = failed ? '?verification=expired' : fragment.has('access_token') ? '?verification=complete' : '';
    window.location.replace('/login' + result);
  }, []);

  return <p role="status">Opening login…</p>;
}
