import { ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'node:crypto';

type Relay = {urls: string; username: string; credential: string};
const lifetime = 14400;
const requests = new Map<string, Promise<Relay[]>>();

async function metered(domain: string, secret: string): Promise<Relay[]> {
  if (!/^[a-z0-9][a-z0-9-]*\.metered\.live$/i.test(domain) || !secret) throw Error();
  const base = 'https://' + domain + '/api/v1/turn/';
  const signal = AbortSignal.timeout(10000);
  const created = await fetch(base + 'credential?secretKey=' + encodeURIComponent(secret), {
    method: 'POST', signal, redirect: 'error', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({expiryInSeconds: lifetime}),
  });
  if (!created.ok) throw Error();
  const {apiKey} = await created.json();
  if (typeof apiKey !== 'string' || !apiKey) throw Error();
  const response = await fetch(base + 'credentials?apiKey=' + encodeURIComponent(apiKey),
    {signal, redirect: 'error', cache: 'no-store'});
  if (!response.ok) throw Error();
  const servers = await response.json();
  if (!Array.isArray(servers)) throw Error();
  const relays: Relay[] = [];
  for (const server of servers) {
    const {urls, username, credential} = server;
    if (typeof username !== 'string' || !username || typeof credential !== 'string' || !credential) continue;
    for (const url of Array.isArray(urls) ? urls : [urls]) {
      if (typeof url === 'string' && /^turns?:[a-z0-9.-]+(?::\d+)?(?:\?transport=(?:tcp|udp))?$/i.test(url)) {
        relays.push({urls: url, username, credential});
      }
    }
  }
  if (!relays.length) throw Error();
  return relays;
}

export async function callRelays(session: string, user: string): Promise<Relay[]> {
  const {METERED_DOMAIN: domain, METERED_SECRET_KEY: secret, TURN_URL: urls, TURN_SHARED_SECRET: key} = process.env;
  if (domain || secret) {
    const id = session + ':' + user;
    try {
      let request = requests.get(id);
      if (!request) {
        request = metered(domain || '', secret || '');
        requests.set(id, request);
        setTimeout(() => requests.delete(id), 60000).unref();
      }
      return await request;
    } catch {
      // Never log upstream URLs, API keys, or relay passwords.
      requests.delete(id);
    }
  }
  if (urls && key && /^turns?:[^\s/]+$/.test(urls)) {
    const username = (Math.floor(Date.now() / 1000) + lifetime) + ':' + user;
    return [{urls, username, credential: createHmac('sha1', key).update(username).digest('base64')}];
  }
  if (!domain && !secret && !urls && !key && ['development', 'test'].includes(process.env.NODE_ENV || 'development')) return [];
  throw new ServiceUnavailableException('Call relay unavailable. Try again later.');
}
