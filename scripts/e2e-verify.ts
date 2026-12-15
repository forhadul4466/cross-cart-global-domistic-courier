const BASE = 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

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
  return j && typeof j === 'object' && 'data' in j && !Array.isArray(j.data) && (j.success === true || j.message) ? j.data : j;
}

function record(name: string, res: { status: number; json: any }, check: (j: any) => boolean) {
  const ok = res.status === 200 && check(unwrap(res.json));
  results.push({ name, ok, summary: ok ? describe(unwrap(res.json)) : `status=${res.status} body=${JSON.stringify(res.json).slice(0, 200)}` });
  return res;
}

function describe(j: any) {
  if (!j) return 'empty';
  const d = j.data ?? j;
  if (Array.isArray(d)) return `${d.length} items`;
  const keys = Object.keys(j).join(',');
  return keys;
}

async function main() {
  const login = await call('/auth/login', { method: 'POST', body: { phone: '01712345678', password: 'Test@12345' } });
  const loginData = unwrap(login.json);
  const token = loginData?.accessToken;
  record('login', login, (j) => !!j.accessToken && j.user?.role === 'HUB_MANAGER');

  if (!token) {
    console.error('LOGIN FAILED:', JSON.stringify(login.json, null, 2));
    return;
  }

  const hubId = '401578fb-8434-4995-9cef-884b6e56f920';

  record('GET /hubs', await call('/hubs', { token }), (j) => (j.data ?? []).some((h: any) => h._id === hubId || h.id === hubId));

  const stats = await call(`/hubs/${hubId}/stats`, { token });
  record('GET /hubs/:id/stats', stats, (j) => typeof j.inbound === 'number' || typeof j.totalParcels === 'number' || Object.keys(j).length > 0);

  const cod = await call(`/hubs/${hubId}/cod-summary`, { token });
  record('GET /hubs/:id/cod-summary', cod, (j) => j.totalCodCollected > 0 && j.recentDeposits?.length > 0);

  const pickups = await call(`/pickups?hubId=${hubId}`, { token });
  record('GET /pickups?hubId= (Pickups page)', pickups, (j) => (j.data ?? []).length > 0);

  const deliveries = await call('/deliveries', { token });
  record('GET /deliveries (Delivery Tracking)', deliveries, (j) => (j.data ?? []).length > 0);

  const audit = await call('/audit', { token });
  record('GET /audit (Audit Log)', audit, (j) => (j.data ?? []).length > 0);

  const notifications = await call('/notifications', { token });
  record('GET /notifications', notifications, (j) => (j.data ?? []).length > 0);

  const unread = await call('/notifications/unread-count', { token });
  record('GET /notifications/unread-count', unread, (j) => typeof j.count === 'number');

  const manifests = await call('/hubs/manifests', { token });
  record('GET /manifests', manifests, (j) => Array.isArray(j.data ?? j));

  const parcels = await call(`/parcels?currentHubId=${hubId}`, { token });
  record('GET /parcels?currentHubId= (Inventory)', parcels, (j) => Array.isArray(j.data ?? j));

  const scans = await call(`/hubs/${hubId}/scans`, { token });
  record('GET /hubs/:id/scans', scans, (j) => Array.isArray(j.data ?? j));

  console.log('\n===== E2E RESULTS =====');
  let pass = 0;
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}: ${r.summary}`);
    if (r.ok) pass++;
  }
  console.log(`\n${pass}/${results.length} checks passed`);
}

main().catch((e) => { console.error(e); process.exit(1); });
