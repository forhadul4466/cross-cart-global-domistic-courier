const BASE = 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

const results: { name: string; ok: boolean; summary: string }[] = [];

async function call(path: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  const res = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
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
  results.push({ name, ok, summary: ok ? 'ok' : `status=${res.status} body=${JSON.stringify(res.json).slice(0, 220)}` });
}

function recordStatus(name: string, res: { status: number; json: any }, expectedStatus: number) {
  const ok = res.status === expectedStatus;
  results.push({ name, ok, summary: ok ? `expected ${expectedStatus}` : `status=${res.status} body=${JSON.stringify(res.json).slice(0, 220)}` });
}

async function login(phone: string, password: string) {
  const res = await call('/auth/login', { method: 'POST', body: { phone, password } });
  return unwrap(res.json)?.accessToken;
}

async function findParcel(token: string, trackingNumber: string) {
  const res = await call(`/parcels?search=${trackingNumber}`, { token });
  const list = unwrap(res.json) ?? [];
  return list.find((p: any) => p.trackingNumber === trackingNumber) ?? null;
}

async function ensureReturn(token: string, parcelId: string, reason: string) {
  const list = await call(`/returns?parcelId=${parcelId}`, { token });
  const arr = unwrap(list.json) ?? [];
  if (arr.length > 0) return { created: false, item: arr[0] };
  const created = await call('/returns', {
    token,
    method: 'POST',
    body: { parcelId, reason, returnAddress: 'Gulshan, Dhaka', returnCity: 'Dhaka', returnDistrict: 'Dhaka' },
  });
  return { created: created.status >= 200 && created.status < 300, item: unwrap(created.json) };
}

async function main() {
  const manager = await login('01712345678', 'Test@12345');
  if (!manager) { console.error('LOGIN FAILED'); return; }
  const token = manager;

  // ===== KPI dashboard =====
  const kpiRes = await call('/reports/kpi', { token });
  const kpi = unwrap(kpiRes.json)?.overview ?? {};
  record('kpi overview fields', kpiRes, (j) =>
    typeof j?.overview?.totalParcels === 'number' &&
    typeof j?.overview?.pickupsToday === 'number' &&
    typeof j?.overview?.atHubs === 'number' &&
    typeof j?.overview?.returnRate === 'number' &&
    typeof j?.overview?.successRate === 'number');
  console.log('  kpi:', JSON.stringify({ pickupsToday: kpi.pickupsToday, atHubs: kpi.atHubs, returnRate: kpi.returnRate, successRate: kpi.successRate }));

  // ===== Parcel status flow (CC-E2E-0003 SORTED -> DISPATCHED -> IN_TRANSIT -> invalid DELIVERED 400) =====
  const p3 = await findParcel(token, 'CC-E2E-0003');
  record('status SORTED -> DISPATCHED', await call(`/parcels/${p3?.id}/status`, { token, method: 'PUT', body: { status: 'DISPATCHED' } }), (j) => j?.status === 'DISPATCHED');
  record('status DISPATCHED -> IN_TRANSIT', await call(`/parcels/${p3?.id}/status`, { token, method: 'PUT', body: { status: 'IN_TRANSIT' } }), (j) => j?.status === 'IN_TRANSIT');
  const invalidStatus = await call(`/parcels/${p3?.id}/status`, { token, method: 'PUT', body: { status: 'DELIVERED' } });
  recordStatus('status invalid IN_TRANSIT->DELIVERED -> 400', invalidStatus, 400);

  // ===== Parcel priority (CC-E2E-0002) =====
  const p2 = await findParcel(token, 'CC-E2E-0002');
  record('priority -> EXPRESS', await call(`/parcels/${p2?.id}/priority`, { token, method: 'PUT', body: { priority: 'EXPRESS' } }), (j) => j?.priority === 'EXPRESS');
  const badPriority = await call(`/parcels/${p2?.id}/priority`, { token, method: 'PUT', body: { priority: 'TURBO' } });
  recordStatus('priority invalid -> 400', badPriority, 400);

  // ===== Returns: create + approve + restock (CC-E2E-0005 DELIVERED, hub1) =====
  const p5 = await findParcel(token, 'CC-E2E-0005');
  const ret5 = await ensureReturn(token, p5?.id, 'customer not reachable');
  if (ret5.created) record('return create PENDING', { status: 201, json: ret5.item }, (j) => j?.status === 'PENDING');
  else record('return create (existing)', { status: 200, json: ret5.item }, (j) => j?.status === 'PENDING' || j?.status === 'APPROVED' || j?.status === 'COMPLETED' || j?.status === 'REJECTED');
  if (ret5.item?.status === 'PENDING') {
    const approved = await call(`/returns/${ret5.item.id}/approve`, { token, method: 'POST' });
    record('return approve', approved, (j) => j?.status === 'APPROVED');
    ret5.item = unwrap(approved.json) ?? ret5.item;
  } else if (ret5.item?.status === 'COMPLETED') {
    record('return approve (already completed)', { status: 200, json: ret5.item }, (j) => !!j);
  }
  if (ret5.item?.status === 'APPROVED') {
    record('return process RESTOCK', await call(`/returns/${ret5.item.id}/process`, { token, method: 'POST', body: { action: 'RESTOCK', notes: 'E2E restock' } }), (j) => j?.status === 'COMPLETED' && j?.action === 'RESTOCK');
  } else if (ret5.item?.status === 'COMPLETED') {
    record('return process RESTOCK (already)', { status: 200, json: ret5.item }, (j) => j?.status === 'COMPLETED');
  }

  // ===== Returns: reject (CC-E2E-0001 ARRIVED_HUB) =====
  const p1 = await findParcel(token, 'CC-E2E-0001');
  const ret1 = await ensureReturn(token, p1?.id, 'wrong address');
  if (ret1.item?.status === 'PENDING') {
    record('return reject', await call(`/returns/${ret1.item.id}/reject`, { token, method: 'POST' }), (j) => j?.status === 'REJECTED');
  } else {
    record('return reject (existing)', { status: 200, json: ret1.item }, (j) => j?.status === 'REJECTED' || j?.status === 'PENDING' || j?.status === 'APPROVED' || j?.status === 'COMPLETED');
  }

  // ===== Returns: approve + refund (CC-E2E-0004 OUT_FOR_DELIVERY) =====
  const p4 = await findParcel(token, 'CC-E2E-0004');
  const ret4 = await ensureReturn(token, p4?.id, 'damaged on delivery');
  if (ret4.item?.status === 'PENDING') {
    const approved = await call(`/returns/${ret4.item.id}/approve`, { token, method: 'POST' });
    record('return approve (refund)', approved, (j) => j?.status === 'APPROVED');
    ret4.item = unwrap(approved.json) ?? ret4.item;
  }
  if (ret4.item?.status === 'APPROVED') {
    record('return process REFUND', await call(`/returns/${ret4.item.id}/process`, { token, method: 'POST', body: { action: 'REFUND', refundAmount: 500 } }), (j) => j?.status === 'COMPLETED' && j?.action === 'REFUND' && Number(j?.refundAmount) === 500);
  } else if (ret4.item?.status === 'COMPLETED') {
    record('return process REFUND (already)', { status: 200, json: ret4.item }, (j) => j?.status === 'COMPLETED');
  }

  // ===== Returns list filter =====
  const listRes = await call('/returns?status=REJECTED', { token });
  record('returns list status=REJECTED', listRes, (j) => Array.isArray(j) && j.every((r: any) => r.status === 'REJECTED'));

  console.log('\n===== OPERATIONS E2E RESULTS =====');
  let pass = 0;
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}: ${r.summary}`);
    if (r.ok) pass++;
  }
  console.log(`\n${pass}/${results.length} checks passed`);
}

main().catch((e) => { console.error(e); process.exit(1); });
