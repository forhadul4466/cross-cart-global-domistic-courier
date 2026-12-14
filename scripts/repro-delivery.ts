import 'dotenv/config';
import mongoose from 'mongoose';
import { DeliveryService } from '../src/modules/delivery/services/delivery.service.js';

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
  console.log('connected', mongoose.connection.name);

  const svc = new DeliveryService();
  const parcel = await mongoose.connection.collection('parcels').findOne({ trackingNumber: 'CC-E2E-0004' });
  const rider = await mongoose.connection.collection('riders').findOne({ phone: '01834214401' });
  if (!parcel || !rider) throw new Error('missing fixture');
  console.log('parcel', parcel._id, 'rider', rider._id);

  const actor: any = { id: 'bc4f21fd-1366-4fdb-8d4f-3852b2df2c71', role: 'HUB_MANAGER', hubId: '401578fb-8434-4995-9cef-884b6e56f920', permissions: [] };

  try {
    const created = await svc.assign({ parcelIds: [String(parcel._id)], riderId: String(rider._id) }, actor);
    const aid = created[0].id || String(created[0]._id);
    console.log('ASSIGN OK', aid);
    try {
      const r = await svc.startDelivery(aid, actor);
      console.log('START OK', r.id);
    } catch (e: any) { console.log('START ERR:', e.constructor?.name, e.message); }
    try {
      const r = await svc.confirmDelivery(aid, { note: 'local repro' }, actor);
      console.log('CONFIRM OK', r.id);
    } catch (e: any) { console.log('CONFIRM ERR:', e.constructor?.name, e.message); }
    try {
      const r = await svc.failDelivery(aid, { reason: 'repro' }, actor);
      console.log('FAIL OK', r.id);
    } catch (e: any) { console.log('FAIL ERR:', e.constructor?.name, e.message); }
  } catch (e: any) {
    console.log('ASSIGN ERR:', e.constructor?.name, e.message);
  }
  process.exit(0);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
