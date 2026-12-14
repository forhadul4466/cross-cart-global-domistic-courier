import 'dotenv/config';
import mongoose from 'mongoose';

function directUri() {
  const u = new URL(process.env.DATABASE_URL!);
  const creds = `${u.username}:${u.password}@`;
  const hosts = [
    'ac-1ax8fya-shard-00-00.j7ldell.mongodb.net:27017',
    'ac-1ax8fya-shard-00-01.j7ldell.mongodb.net:27017',
    'ac-1ax8fya-shard-00-02.j7ldell.mongodb.net:27017',
  ].join(',');
  return `mongodb://${creds}${hosts}/?ssl=true&replicaSet=atlas-r974r4-shard-0&authSource=admin&retryWrites=true&w=majority`;
}

async function main() {
  await mongoose.connect(directUri(), { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db!;

  console.log('--- USERS ---');
  const users = await db.collection('users').find({}).project({ phone: 1, fullName: 1, role: 1, hubId: 1, merchantId: 1, isActive: 1 }).toArray();
  for (const u of users) console.log(JSON.stringify({ id: String(u._id), phone: u.phone, name: u.fullName, role: u.role, hubId: u.hubId, merchantId: u.merchantId, active: u.isActive }));

  console.log('--- MERCHANTS ---');
  const merchants = await db.collection('merchants').find({}).project({ companyName: 1, phone: 1, district: 1, city: 1, division: 1, registrationNumber: 1, verificationStatus: 1 }).toArray();
  for (const m of merchants) console.log(JSON.stringify({ id: String(m._id), name: m.companyName, phone: m.phone, district: m.district, city: m.city, division: m.division, reg: m.registrationNumber, vs: m.verificationStatus }));

  console.log('--- RIDERS ---');
  const riders = await db.collection('riders').find({}).project({ phone: 1, hubId: 1, userId: 1, isActive: 1, isVerified: 1 }).toArray();
  for (const r of riders) console.log(JSON.stringify({ id: String(r._id), phone: r.phone, hubId: r.hubId, userId: String(r.userId), active: r.isActive, verified: r.isVerified }));

  console.log('--- PICKUP REQUESTS ---');
  const pk = await db.collection('pickup_requests').find({}).project({ requestNumber: 1, status: 1, merchantId: 1, district: 1 }).toArray();
  for (const p of pk) console.log(JSON.stringify({ id: String(p._id), num: p.requestNumber, status: p.status, merchantId: String(p.merchantId), district: p.district }));

  await mongoose.disconnect();
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
