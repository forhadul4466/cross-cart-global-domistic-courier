import 'dotenv/config';
import { connectDatabase, disconnectDatabase } from '../src/infrastructure/database/mongoose.js';
import { CustomerService } from '../src/modules/customer/services/customer.service.js';
import { PickupService } from '../src/modules/pickup/services/pickup.service.js';
import { User, CustomerAddress, Rider, PickupRequest, Parcel } from '../src/infrastructure/database/models/index.js';

async function main() {
  await connectDatabase();
  const suffix = String(Date.now()).slice(-7);
  const customer = await User.create({
    phone: `0199${suffix}`,
    fullName: 'Verification Customer',
    role: 'CUSTOMER',
    isVerified: true,
    isActive: true,
  });
  await CustomerAddress.create({
    userId: customer._id,
    fullName: 'Verification Customer',
    phone: customer.phone,
    address: '12 Verification Road',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    isDefault: true,
    latitude: 23.7806,
    longitude: 90.4074,
  });

  const customerService = new CustomerService();
  const created = await customerService.createParcel(String(customer._id), {
    recipientName: 'Verification Recipient',
    recipientPhone: '01711111111',
    recipientAddress: '99 Recipient Road',
    recipientDistrict: 'Dhaka',
    weight: 1,
    codAmount: 0,
    paymentMethod: 'COD',
  });

  const parcel = await Parcel.findById(created.id).lean();
  const pickup = await PickupRequest.findById(created.pickupRequestId).lean();
  if (!parcel || parcel.status !== 'PICKUP_REQUESTED' || String(parcel.pickupRequestId) !== String(pickup?._id)) {
    throw new Error('Parcel was not linked to a pickup request');
  }
  if (!pickup || pickup.source !== 'CUSTOMER' || pickup.status !== 'PENDING' || pickup.totalParcels !== 1) {
    throw new Error(`Unexpected pickup: ${JSON.stringify(pickup)}`);
  }
  if (pickup.customerId !== String(customer._id) || !pickup.senderName || !pickup.senderPhone) {
    throw new Error('Pickup is missing customer/sender details');
  }
  console.log('parcel', parcel.trackingNumber, parcel.status);
  console.log('pickup', pickup.requestNumber, pickup.status, pickup.address, pickup.totalParcels);

  const riderUser = await User.create({
    phone: `0188${suffix}`,
    fullName: 'Verification Rider',
    role: 'RIDER',
    isVerified: true,
    isActive: true,
  });
  const rider = await Rider.create({
    userId: riderUser._id,
    phone: riderUser.phone,
    isVerified: true,
    isActive: true,
  });
  const riderActor: any = { id: String(riderUser._id), role: 'RIDER', permissions: [] };

  const pickupService = new PickupService();
  const available = await pickupService.list({ status: 'PENDING', limit: '20' }, riderActor);
  const found = available.data.find((p: any) => String(p.id) === String(pickup._id));
  if (!found) throw new Error('Customer pickup is not visible in the rider available list');
  console.log('visible to rider', found.source, found.senderName);

  await pickupService.assign(String(pickup._id), { riderId: String(rider._id) }, riderActor);
  const assigned = await PickupRequest.findById(pickup._id).lean();
  if (!assigned || assigned.status !== 'ASSIGNED' || String(assigned.assignedTo) !== String(rider._id)) {
    throw new Error('Pickup was not assigned to the rider');
  }

  const scanned = await pickupService.scanBarcode(String(pickup._id), {
    barcode: String(parcel.trackingNumber),
    latitude: 23.7806,
    longitude: 90.4074,
  }, riderActor);
  console.log('scan', JSON.stringify(scanned));

  const completed = await PickupRequest.findById(pickup._id).lean();
  const pickedParcel = await Parcel.findById(parcel._id).lean();
  if (!completed || completed.status !== 'COMPLETED' || completed.collectedParcels !== 1) {
    throw new Error('Pickup did not complete after the parcel scan');
  }
  if (!pickedParcel || pickedParcel.status !== 'PICKED_UP') {
    throw new Error('Parcel was not marked PICKED_UP');
  }
  console.log('RESULT: customer parcel -> rider pickup -> assign -> scan -> completed OK');

  await disconnectDatabase();
}

main().catch(async (error) => {
  console.error('FAILED', error);
  try { await disconnectDatabase(); } catch {}
  process.exit(1);
});
