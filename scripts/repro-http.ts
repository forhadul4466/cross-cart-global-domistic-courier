const BASE = 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

async function call(path: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  const res = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function main() {
  const login = await call('/auth/login', { method: 'POST', body: { phone: '01712345678', password: 'Test@12345' } });
  const tok = login.json?.data?.accessToken;
  console.log('login', login.status, tok ? 'OK' : JSON.stringify(login.json));

  let pl = await call('/parcels?currentHubId=401578fb-8434-4995-9cef-884b6e56f920&statuses=SORTED', { token: tok });
  let parcel = (pl.json?.data ?? [])[0];
  if (!parcel) {
    pl = await call('/parcels?currentHubId=401578fb-8434-4995-9cef-884b6e56f920&statuses=ARRIVED_HUB', { token: tok });
    parcel = (pl.json?.data ?? [])[0];
  }
  console.log('parcel', parcel?.trackingNumber, parcel?.status);

  const assignRes = await call('/deliveries/assign', { token: tok, method: 'POST', body: { parcelIds: [parcel?.id], riderId: 'f89f5754-3ca9-4f17-8939-56a96fc23181' } });
  console.log('assign', assignRes.status, JSON.stringify(assignRes.json)?.slice(0, 300));
  const a = assignRes.json?.data?.[0];
  const aid = a?.id ?? a?._id;
  console.log('assignmentId', aid);

  for (const [name, path, body] of [
    ['start', `/deliveries/${aid}/start`, {}],
    ['confirm', `/deliveries/${aid}/confirm`, { note: 'local http test' }],
    ['fail', `/deliveries/${aid}/fail`, { reason: 'local test' }],
    ['redeliver', `/deliveries/${aid}/redeliver`, { scheduledDate: new Date(Date.now() + 86400000).toISOString() }],
  ] as const) {
    const r = await call(path as string, { token: tok, method: 'POST', body: body as any });
    console.log(name, r.status, JSON.stringify(r.json)?.slice(0, 250));
  }
}

main().catch(console.error);
