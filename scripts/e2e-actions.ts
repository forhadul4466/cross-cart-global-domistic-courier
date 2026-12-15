const BASE = 'https://cross-cart-local-load-balancer.onrender.com/api/v1';
const HUB_ID = '401578fb-8434-4995-9cef-884b6e56f920';

const results: { name: string; ok: boolean; summary: string }[] = [];

async function call(path: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  const res = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}

function unwrap(j: any) {
  return j && typeof j === 'object' && 'data' in j && (j.success === true || j.message) ? j.data : j;
}

function record(name: string, res: { status: number; json: any }, check: (j: any) => boolean) {
  const ok = res.status >= 200 && res.status < 300 && check(unwrap(res.json));
  results.push({ name, ok, summary: ok ? 'ok' : `status=${res.status} body=${JSON.stringify(res.json).slice(0, 200)}` });
}

async function login(phone: string, password: string) {
  const res = await call('/auth/login', { method: 'POST', body: { phone, password } });
  return unwrap(res.json)?.accessToken;
}

async function main() {
  const manager = await login('01712345678', 'Test@12345');
  const operator = await login('01712345679', 'Test@12345');
  if (!manager || !operator) {
    console.error('LOGIN FAILED');
    return;
  }

  // fetch a pending pickup of the hub
  const pk = await call(`/pickups?hubId=${HUB_ID}&status=PENDING`, { token: manager });
  const pickup = (unwrap(pk.json) ?? [])[0];
  record('pickup assign (rider)', await call(`/pickups/${pickup?.id}/assign`, { token: manager, method: 'POST', body: { riderId: 'f89f5754-3ca9-4f17-8939-56a96fc23181' } }), (j) => j?.status === 'ASSIGNED');

  // pick a SORTED parcel at the hub and assign to rider
  const pl = await call(`/parcels?hubId=${HUB_ID}&statuses=SORTED`, { token: manager });
  const parcel = (unwrap(pl.json) ?? [])[0];
  const assignRes = await call('/deliveries/assign', { token: manager, method: 'POST', body: { parcelIds: [parcel?.id], riderId: 'f89f5754-3ca9-4f17-8939-56a96fc23181' } });
  record('delivery assign', assignRes, (j) => Array.isArray(j) && j.length === 1);
  const assigned = unwrap(assignRes.json) ?? [];
  const assignmentId = assigned?.[0]?.id ?? assigned?.[0]?._id;

  record('delivery start', await call(`/deliveries/${assignmentId}/start`, { token: manager, method: 'POST', body: {} }), (j) => j?.status === 'IN_TRANSIT');
  record('delivery confirm', await call(`/deliveries/${assignmentId}/confirm`, { token: manager, method: 'POST', body: { note: 'E2E confirm' } }), (j) => j?.status === 'DELIVERED');

  // fail + redeliver flow on the DELIVERED one is not valid; use another SORTED parcel
  const pl2 = await call(`/parcels?hubId=${HUB_ID}&statuses=ARRIVED_HUB`, { token: manager });
  const parcel2 = (unwrap(pl2.json) ?? []).find((p: any) => p.status === 'ARRIVED_HUB');
  const assign2 = await call('/deliveries/assign', { token: manager, method: 'POST', body: { parcelIds: [parcel2?.id], riderId: 'f89f5754-3ca9-4f17-8939-56a96fc23181' } });
  const assignment2Id = (unwrap(assign2.json) ?? [])[0]?.id ?? (unwrap(assign2.json) ?? [])[0]?._id;
  record('delivery fail', await call(`/deliveries/${assignment2Id}/fail`, { token: manager, method: 'POST', body: { reason: 'recipient_unavailable' } }), (j) => j?.status === 'FAILED');
  record('delivery redeliver', await call(`/deliveries/${assignment2Id}/redeliver`, { token: manager, method: 'POST', body: { scheduledDate: new Date(Date.now() + 86400000).toISOString() } }), (j) => j?.rescheduled === true);

  // permission enforcement: operator must be FORBIDDEN
  const opAssign = await call('/deliveries/assign', { token: operator, method: 'POST', body: { parcelIds: [parcel2?.id], riderId: 'f89f5754-3ca9-4f17-8939-56a96fc23181' } });
  record('operator assign -> 403', opAssign, (j) => opAssign.status === 403);

  console.log('\n===== ACTION E2E RESULTS =====');
  let pass = 0;
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}: ${r.summary}`);
    if (r.ok) pass++;
  }
  console.log(`\n${pass}/${results.length} checks passed`);
}

main().catch((e) => { console.error(e); process.exit(1); });
