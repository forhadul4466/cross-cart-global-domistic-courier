const BASE = 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

async function call(path: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  const res = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, text: await res.text() };
}

async function main() {
  const login = await call('/auth/login', { method: 'POST', body: { phone: '01712345678', password: 'Test@12345' } });
  const tok = JSON.parse(login.text)?.data?.accessToken;
  console.log('login', login.status, tok ? 'OK' : 'FAIL');

  for (const q of [
    '/pickups?hubId=401578fb-8434-4995-9cef-884b6e56f920&status=PENDING',
    '/pickups?hubId=401578fb-8434-4995-9cef-884b6e56f920',
    '/parcels?hubId=401578fb-8434-4995-9cef-884b6e56f920&statuses=SORTED',
    '/parcels?currentHubId=401578fb-8434-4995-9cef-884b6e56f920&statuses=SORTED',
    '/parcels?currentHubId=401578fb-8434-4995-9cef-884b6e56f920',
  ]) {
    const r = await call(q, { token: tok });
    const body = r.text.slice(0, 400);
    console.log('\n' + q);
    console.log(r.status, body);
  }
}

main().catch(console.error);
