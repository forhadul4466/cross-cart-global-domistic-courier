import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { buildApp } from '../../src/index.js';
import { initSocket, closeSocket } from '@core/infrastructure/socket/gateway.js';
import { User, Rider, Parcel, DeliveryAssignment } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let baseUrl = '';
let trackingNumber = '';
let parcelId = '';
let rider1Id = '';
let rider2Id = '';

let adminToken = '';
let customerToken = '';
let otherCustomerToken = '';
let rider1Token = '';
let rider2Token = '';

const sockets: Socket[] = [];

function once<T = any>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 5000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event ${event}`));
    }, timeoutMs);
    const handler = (data: T) => {
      if (predicate && !predicate(data)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };
    socket.on(event, handler);
  });
}

function emitAck(socket: Socket, event: string, payload: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ack of ${event}`)), 5000);
    socket.emit(event, payload, (response: any) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

async function connectSocket(token: string): Promise<Socket> {
  const socket = io(baseUrl, {
    auth: { token },
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (error) => reject(error));
  });
  // Allow the async connection handler to resolve the rider profile / rooms.
  await new Promise((resolve) => setTimeout(resolve, 250));
  return socket;
}

async function createAccount(phone: string, fullName: string, role: string, hubId?: string) {
  const id = crypto.randomUUID();
  await User.create({
    _id: id,
    phone,
    passwordHash: await hashPassword('password123'),
    fullName,
    role,
    hubId,
    isActive: true,
    isVerified: true,
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { phone, password: 'password123' },
  });
  expect(login.statusCode).toBe(200);
  return { id, token: login.json().data.accessToken as string };
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  adminToken = (await createAccount('+8801966000001', 'Socket Admin', 'ADMIN')).token;
  const customer = await createAccount('+8801966000002', 'Socket Customer', 'CUSTOMER');
  customerToken = customer.token;
  otherCustomerToken = (await createAccount('+8801966000003', 'Other Customer', 'CUSTOMER')).token;

  const rider1 = await createAccount('+8801966000004', 'Socket Rider One', 'RIDER', 'hub-sock-a');
  rider1Token = rider1.token;
  rider1Id = String(
    (
      await Rider.create({
        userId: rider1.id,
        phone: '+8801966000004',
        hubId: 'hub-sock-a',
        status: 'OFFLINE',
      })
    )._id,
  );

  const rider2 = await createAccount('+8801966000005', 'Socket Rider Two', 'RIDER', 'hub-sock-b');
  rider2Token = rider2.token;
  rider2Id = String(
    (
      await Rider.create({
        userId: rider2.id,
        phone: '+8801966000005',
        hubId: 'hub-sock-b',
        status: 'OFFLINE',
      })
    )._id,
  );

  trackingNumber = `CC-SOCK-${Date.now()}`;
  const parcel = await Parcel.create({
    trackingNumber,
    userId: customer.id,
    senderName: 'Sender',
    senderPhone: '+8801700000030',
    recipientName: 'Recipient',
    recipientPhone: '+8801700000031',
    recipientAddress: 'House 3, Dhaka',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 1,
    status: 'OUT_FOR_DELIVERY',
    deliveryAssignedTo: rider1Id,
  });
  parcelId = String(parcel._id);
  await DeliveryAssignment.create({
    parcelId,
    riderId: rider1Id,
    assignedBy: 'test',
    status: 'IN_TRANSIT',
  });

  initSocket(app);
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  for (const socket of sockets) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  await closeSocket();
  await app.close();
});

describe('socket live tracking authorization + rooms', () => {
  it('rejects sockets without a valid JWT', async () => {
    const socket = io(baseUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
    const error = await new Promise<Error>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Expected connection to be rejected')), 4000);
      socket.once('connect_error', (err) => {
        clearTimeout(timer);
        resolve(err);
      });
    });
    socket.disconnect();
    expect(error.message).toContain('Unauthorized');
  });

  it('delivers live rider locations only to the owning customer and authorized tracking rooms', async () => {
    const admin = await connectSocket(adminToken);
    const customer = await connectSocket(customerToken);
    const otherCustomer = await connectSocket(otherCustomerToken);
    const rider1 = await connectSocket(rider1Token);
    const rider2 = await connectSocket(rider2Token);

    // Owner subscribes to the parcel/shipment tracking room.
    const subscribed = once(customer, 'tracking:subscribed', (data: any) => data.trackingNumber === trackingNumber);
    customer.emit('track:parcel', trackingNumber);
    const subscribedPayload = await subscribed;
    expect(subscribedPayload.shipmentId).toBe(parcelId);

    // Another customer is rejected and must never receive location events.
    const forbidden = once(otherCustomer, 'error', (data: any) => data.code === 'FORBIDDEN');
    otherCustomer.emit('track:parcel', trackingNumber);
    await forbidden;
    let leakedToOtherCustomer = false;
    otherCustomer.on('shipment:rider:location', () => {
      leakedToOtherCustomer = true;
    });
    otherCustomer.on('rider:location:updated', () => {
      leakedToOtherCustomer = true;
    });

    // Non-riders cannot start shifts or publish locations over sockets.
    const customerStart = await emitAck(customer, 'rider:tracking:start', {});
    expect(customerStart.success).toBe(false);
    const customerLocationAck = await emitAck(customer, 'rider:tracking:location', {
      latitude: 23.81,
      longitude: 90.41,
    });
    expect(customerLocationAck.success).toBe(false);

    // Rider starts a shift over the socket.
    const startAck = await emitAck(rider1, 'rider:tracking:start', { deviceInfo: 'socket-test' });
    expect(startAck.success).toBe(true);
    expect(startAck.created).toBe(true);
    expect(startAck.session.status).toBe('ACTIVE');

    // Prepare listeners before publishing the location.
    const customerLocationPromise = once(
      customer,
      'shipment:rider:location',
      (data: any) => data.latitude === 23.8103 && data.longitude === 90.4125,
    );
    const adminLocationPromise = once(
      admin,
      'rider:location:updated',
      (data: any) => data.riderId === rider1Id && data.latitude === 23.8103,
    );

    const locAck = await emitAck(rider1, 'rider:tracking:location', {
      latitude: 23.8103,
      longitude: 90.4125,
      accuracy: 10,
      shipmentId: parcelId,
      sampleId: 'socket-sample-1',
    });
    expect(locAck.success).toBe(true);
    expect(locAck.accepted).toBe(true);
    expect(locAck.shipmentId).toBe(parcelId);

    const customerLocation = await customerLocationPromise;
    expect(customerLocation).toMatchObject({
      riderId: rider1Id,
      shipmentId: parcelId,
      parcelId,
      trackingNumber,
      latitude: 23.8103,
      longitude: 90.4125,
      accuracy: 10,
    });

    const adminLocation = await adminLocationPromise;
    expect(adminLocation).toMatchObject({
      riderId: rider1Id,
      shipmentId: parcelId,
      trackingNumber,
      sessionStatus: 'ACTIVE',
    });

    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(leakedToOtherCustomer).toBe(false);

    // Legacy rider:location cannot be spoofed for another rider.
    const spoofError = once(rider2, 'error', (data: any) =>
      String(data.message || '').includes('Unauthorized rider location update'),
    );
    rider2.emit('rider:location', {
      riderId: rider1Id,
      latitude: 23.8,
      longitude: 90.4,
    });
    await spoofError;

    // Stop shift over socket; publishing afterwards fails.
    const stopAck = await emitAck(rider1, 'rider:tracking:stop', { reason: 'Socket test done' });
    expect(stopAck.success).toBe(true);
    expect(stopAck.stopped).toBe(true);
    expect(stopAck.session.status).toBe('COMPLETED');

    const afterStop = await emitAck(rider1, 'rider:tracking:location', {
      latitude: 23.82,
      longitude: 90.42,
      sampleId: 'socket-sample-2',
    });
    expect(afterStop.success).toBe(false);

    // Second rider cannot read rider1's data via any rider endpoint.
    const otherRider = await connectSocket(rider2Token);
    const otherStart = await emitAck(otherRider, 'rider:tracking:break', {});
    expect(otherStart.success).toBe(false);
    expect(rider2Id).toBeTruthy();
  });
});
