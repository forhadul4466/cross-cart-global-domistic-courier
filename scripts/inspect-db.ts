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
  const url = directUri();
  console.log('connecting via direct URI...');
  await mongoose.connect(url, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection;
  console.log('DB name:', db.name);

  const collections = await db.db!.listCollections().toArray();
  const names = collections.map((c) => c.name).sort();
  console.log('Collections:', names.join(', '));

  const counts: Record<string, number> = {};
  for (const n of names) {
    try {
      counts[n] = await db.db!.collection(n).countDocuments();
    } catch {
      counts[n] = -1;
    }
  }
  console.log('Counts:', JSON.stringify(counts, null, 2));

  const sample = async (c: string, fields: any) => {
    const doc = await db.db!.collection(c).findOne({}, { projection: fields });
    if (doc) {
      const out: any = {};
      for (const k of Object.keys(fields)) out[k] = doc[k];
      out._id = String(doc._id);
      console.log(`\nSample ${c}:`, JSON.stringify(out, null, 2));
    } else {
      console.log(`\nSample ${c}: (none)`);
    }
  };

  await sample('hubs', { name: 1, code: 1, district: 1, division: 1, isActive: 1 });
  await sample('users', { phone: 1, fullName: 1, role: 1, hubId: 1, isActive: 1 });
  await sample('merchants', { companyName: 1, phone: 1, district: 1, verificationStatus: 1 });
  await sample('riders', { phone: 1, hubId: 1, isActive: 1 });
  await sample('parcels', { trackingNumber: 1, status: 1, currentHubId: 1, codAmount: 1 });
  await sample('pickup_requests', { requestNumber: 1, status: 1, merchantId: 1, district: 1 });

  await mongoose.disconnect();
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
