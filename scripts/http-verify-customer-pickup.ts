import 'dotenv/config';
import mongoose from 'mongoose';
import { User, Rider } from '../src/infrastructure/database/models/index.js';
import { hashPassword } from '../src/core/security/encryption.js';

const API = 'http://127.0.0.1:4000/api/v1';
const mongoPort = process.argv[2];
const suffix = String(Date.now()).slice(-7);

async function call(path: string, init: RequestInit = {}, token?: string) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { ...init, headers });
  const text = await res.text();
  let body: any = null;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) {
    throw new Error(`${init.method || 'GET'} ${path} -> ${res.status}: ${text.slice(0, 500)}`);
  }
  return body?.data ?? body;
}

async function main() {
  if (!mongoPort) throw new Error('Usage: tsx scripts/http-verify-customer-pickup.ts <mongod-port>');

  const phone = `0197${suffix}`;
  const password = 'VerifyPass123!';
  await call('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ fullName: 'HTTP Verify Customer', phone, password }),
  });
  const customerLogin = await call('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ phone, password }),
  });
  const customerToken = customerLogin.accessToken;
  if (!customerToken) throw new Error('Customer login did not return a token');
  console.log('registered and logged in customer', phone);

  await call('/customer/addresses', {
    method: 'POST',
    body: JSON.stringify({
      label: 'Home',
      fullName: 'HTTP Verify Customer',
      phone,
      address: '45 HTTP Verification Avenue',
      city: 'Dhaka',
      district: 'Dhaka',
      division: 'Dhaka',
      isDefault: true,
      latitude: 23.7806,
      longitude: 90.4074,
    }),
  }, customerToken);

  const parcelBody = {
    recipientName: 'HTTP Recipient',
    recipientPhone: '01722222222',
    recipientAddress: '77 Recipient Street',
    recipientDistrict: 'Dhaka',
    weight: 1,
    codAmount: 0,
    paymentMethod: 'COD',
  };
  const first = await call('/customer/parcels', { method: 'POST', body: JSON.stringify(parcelBody) }, customerToken);
  console.log('parcel 1', first.trackingNumber, first.status, 'pickup', first.pickupRequestId);

  const second = await call('/customer/parcels', { method: 'POST', body: JSON.stringify(parcelBody) }, customerToken);
  console.log('parcel 2', second.trackingNumber, second.status, 'pickup', second.pickupRequestId);

  if (first.status !== 'PICKUP_REQUESTED') throw new Error(`Unexpected parcel status ${first.status}`);
  if (!first.pickupRequestId) throw new Error('Parcel 1 has no pickup request');
  if (String(second.pickupRequestId) !== String(first.pickupRequestId)) {
    throw new Error('Same-day parcels were not grouped into one pickup');
  }

  // Seed a rider directly in the running in-memory MongoDB, then log in via HTTP.
  await mongoose.connect(`mongodb://127.0.0.1:${mongoPort}/test?directConnection=true`);
  const riderPhone = `0186${suffix}`;
  const riderUser = await User.create({
    phone: riderPhone,
    passwordHash: await hashPassword(password),
    fullName: 'HTTP Verify Rider',
    role: 'RIDER',
    isVerified: true,
    isActive: true,
  });
  await Rider.create({
    userId: riderUser._id,
    phone: riderPhone,
    isVerified: true,
    isActive: true,
  });
  await mongoose.disconnect();

  const riderLogin = await call('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ phone: riderPhone, password }),
  });
  const riderToken = riderLogin.accessToken;
  if (!riderToken) throw new Error('Rider login did not return a token');

  const pickups = await call('/pickups?status=PENDING&limit=50', {}, riderToken);
  const rows = Array.isArray(pickups) ? pickups : pickups.data || [];
  const found = rows.find((p: any) => String(p.id || p._id) === String(first.pickupRequestId));
  if (!found) {
    throw new Error(`Customer pickup not visible to rider. Rows: ${JSON.stringify(rows).slice(0, 800)}`);
  }
  console.log('rider sees pickup', found.requestNumber, found.source, found.senderName, 'parcels:', found.totalParcels);
  if (found.source !== 'CUSTOMER') throw new Error(`Expected CUSTOMER source, got ${found.source}`);
  if (found.totalParcels !== 2) throw new Error(`Expected 2 grouped parcels, got ${found.totalParcels}`);

  const detail = await call(`/pickups/${first.pickupRequestId}`, {}, riderToken);
  const pickup = detail.pickup || detail;
  console.log('detail', pickup.requestNumber, pickup.senderName, pickup.senderPhone, pickup.address);

  console.log('RESULT: HTTP customer parcel -> rider-visible grouped customer pickup OK');
}

main().catch(async (error) => {
  console.error('FAILED', error);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
