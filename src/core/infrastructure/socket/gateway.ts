import { FastifyInstance } from 'fastify';
import { Server, Socket } from 'socket.io';
import { jwtVerify } from 'jose';
import { config } from '@config/index.js';
import { eventBus, DomainEvent } from '@infra/event-bus/event-bus.js';
import { logger } from '@infra/logger/logger.js';
import { Parcel, TrackingEvent, DeliveryAssignment } from '@dbmodels/models/index.js';
import { Rider } from '@dbmodels/models/index.js';
import { ParcelStatus, UserRole, AuthUser } from '@core/types/index.js';
import { corsOriginPolicy } from '@core/utils/cors.js';
import { DeliveryService } from '@modules/delivery/services/delivery.service.js';

// ============================================
// Room Constants
// ============================================

const ROOM_MERCHANT = 'merchant:';
const ROOM_RIDER = 'rider:';
const ROOM_HUB = 'hub:';
const ROOM_PARCEL = 'parcel:';
const ROOM_SUPPORT = 'support';

/** Roles that may observe any merchant/hub stream. */
const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);
/** Roles that may drive hub/parcel operational events. */
const OPERATIONS_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'HUB_MANAGER', 'HUB_OPERATOR']);

/**
 * Shared delivery service for the socket delivery-confirmation flow — the
 * same instance the HTTP routes use, so COD, earnings, commission and parcel
 * status all behave identically whichever path confirms a delivery.
 */
const deliveryService = new DeliveryService();

function joinRoom(socket: Socket, room: string, label: string): void {
  socket.join(room);
  logger.info({ room, label }, 'Socket joined room');
}

// ============================================
// Socket.IO Gateway
// ============================================

let ioServer: Server | null = null;

export function initSocket(app: FastifyInstance): Server {
  const server = app.server;
  const io = new Server(server, {
    cors: { origin: corsOriginPolicy() as any, credentials: true, methods: ['GET', 'POST', 'PUT', 'DELETE'] },
    maxHttpBufferSize: 1e6,
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // ============================================
  // Authentication Middleware
  // ============================================

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token
        || socket.handshake.query?.token
        || socket.handshake.headers?.['authorization']?.replace('Bearer ', '');

      // Every socket connection must present a valid JWT.
      if (!token) {
        next(new Error('Unauthorized: token required'));
        return;
      }

      const { payload } = await jwtVerify(
        String(token),
        new TextEncoder().encode(config.jwt.accessSecret),
      );
      if (!payload) {
        next(new Error('Unauthorized: invalid token'));
        return;
      }

      socket.data.user = payload;
      next();
    } catch {
      next(new Error('Unauthorized: invalid token'));
    }
  });

  // ============================================
  // Connection Handler
  // ============================================

  io.on('connection', (socket) => {
    const user: any = socket.data.user;
    logger.info({ socketId: socket.id, userId: user?.sub }, 'Client connected');

    // Join user-specific rooms
    if (user?.sub) {
      if (user.merchantId) {
        joinRoom(socket, `${ROOM_MERCHANT}${user.merchantId}`, user.merchantId);
      }
      if (user.hubId) {
        joinRoom(socket, `${ROOM_HUB}${user.hubId}`, user.hubId);
      }
      joinRoom(socket, `${ROOM_RIDER}${user.sub}`, user.sub);
    }

    // Support room
    const role = user?.role || (Array.isArray(user?.roles) ? user.roles[0] : null);
    if (['SUPPORT_AGENT', 'SUPPORT_MANAGER', 'ADMIN', 'SUPER_ADMIN'].includes(role)) {
      joinRoom(socket, ROOM_SUPPORT, user.sub);
    }

    // ============================================
    // Parcel Tracking Events
    // ============================================

    socket.on('track:parcel', (trackingNumber: string) => {
      if (!trackingNumber) return;
      const tracking = String(trackingNumber).trim().replace(/\*/g, '');
      joinRoom(socket, `${ROOM_PARCEL}${tracking}`, tracking);
      socket.emit('tracking:subscribed', { trackingNumber: tracking });
      logger.info({ socketId: socket.id, tracking }, 'Subscribed to parcel tracking');
    });

    socket.on('track:merchant', (merchantId: string) => {
      if (!merchantId) return;
      // Merchants may only subscribe to their own stream; staff may observe any.
      if (user?.merchantId && user.merchantId !== merchantId && !ADMIN_ROLES.has(role)) {
        socket.emit('error', { message: 'Unauthorized merchant subscription' });
        return;
      }
      joinRoom(socket, `${ROOM_MERCHANT}${merchantId}`, merchantId);
    });

    socket.on('track:hub', (hubId: string) => {
      if (!hubId) return;
      if (user?.hubId && user.hubId !== hubId && !ADMIN_ROLES.has(role)) {
        socket.emit('error', { message: 'Unauthorized hub subscription' });
        return;
      }
      joinRoom(socket, `${ROOM_HUB}${hubId}`, hubId);
    });

    // ============================================
    // Rider Location Events
    // ============================================

    socket.on('rider:location', async (data: {
      riderId: string;
      latitude: number;
      longitude: number;
      accuracy?: number;
      parcelId?: string;
    }) => {
      try {
        const { riderId, latitude, longitude, parcelId } = data;

        // A rider may only publish their own location; staff may publish any.
        if (role === 'RIDER') {
          if (!socket.data.ownRiderId) {
            const own = await import('@dbmodels/models/index.js').then((m) =>
              m.Rider.findOne({ userId: user?.sub }).select('_id').lean()
            );
            socket.data.ownRiderId = own ? String((own as any)._id) : null;
          }
          if (!socket.data.ownRiderId || String(riderId) !== socket.data.ownRiderId) {
            socket.emit('error', { message: 'Unauthorized rider location update' });
            return;
          }
        } else if (!OPERATIONS_ROLES.has(role)) {
          socket.emit('error', { message: 'Insufficient role for location updates' });
          return;
        }

        // Validate rider exists
        const rider = await import('@dbmodels/models/index.js').then((m) =>
          m.Rider.findById(riderId).lean()
        );

        if (!rider) {
          socket.emit('error', { message: 'Rider not found' });
          return;
        }

        // Update rider location in database
        await import('@dbmodels/models/index.js').then(async (m) => {
          await m.Rider.findByIdAndUpdate(riderId, {
            $set: {
              currentLatitude: latitude,
              currentLongitude: longitude,
              lastLocationUpdate: new Date(),
              ...(parcelId ? { currentParcelId: parcelId } : {}),
            },
          });
        });

        // Broadcast location to parcel room if parcelId provided
        if (parcelId) {
          io.to(`${ROOM_PARCEL}${parcelId}`).emit('rider:location', {
            riderId,
            latitude,
            longitude,
            timestamp: new Date().toISOString(),
          });
        }

        // Broadcast to rider room
        socket.to(`${ROOM_RIDER}${riderId}`).emit('rider:location', {
          riderId,
          latitude,
          longitude,
          timestamp: new Date().toISOString(),
        });
      } catch (error: any) {
        logger.error({ error }, 'Rider location update failed');
      }
    });

    // ============================================
    // Parcel Status Events
    // ============================================

    socket.on('parcel:status', async (data: {
      awb: string;
      status: string;
      hubId?: string;
      riderId?: string;
      note?: string;
    }) => {
      if (!OPERATIONS_ROLES.has(role)) {
        socket.emit('error', { message: 'Insufficient role for status updates' });
        return;
      }
      try {
        const { awb, status, hubId, riderId, note } = data;
        const normalized = String(awb).trim().replace(/\*/g, '');
        const newStatus = String(status || '').trim().toUpperCase();

        // Only real parcel statuses may be written — anything else would
        // poison the tracking history.
        const validStatuses = new Set<string>(Object.values(ParcelStatus));
        if (!validStatuses.has(newStatus)) {
          socket.emit('error', { message: `Unknown parcel status '${status}'` });
          return;
        }

        // The client sends a tracking number: resolve the real parcel so the
        // tracking event references a parcel id instead of the AWB string
        // (which produced corrupted rows before).
        const parcel = await Parcel.findOne({ trackingNumber: normalized }).lean() as any;
        if (!parcel) {
          socket.emit('error', { message: `No parcel found for tracking number ${normalized}` });
          return;
        }

        await TrackingEvent.create({
          parcelId: parcel._id,
          status: newStatus,
          hubId,
          riderId,
          note,
          metadata: { socketId: socket.id },
        });

        // Direct status transition, guarded so re-scanning the same state is
        // a no-op. A null result means the parcel was already in this state
        // and nothing is emitted.
        const updated = await Parcel.findOneAndUpdate(
          { _id: parcel._id, status: { $ne: newStatus } },
          { $set: { status: newStatus } },
          { returnDocument: 'after' },
        ).lean() as any;

        // Broadcast status update to all subscribers
        io.to(`${ROOM_PARCEL}${normalized}`).emit('parcel:status-update', {
          awb: normalized,
          parcelId: String(parcel._id),
          status: newStatus,
          hubId,
          riderId,
          note,
          timestamp: new Date().toISOString(),
        });

        if (updated) {
          io.to(`${ROOM_PARCEL}${normalized}`).emit('parcel:updated', {
            parcelId: String(parcel._id),
            status: newStatus,
            timestamp: new Date().toISOString(),
          });
        }
      } catch (error: any) {
        logger.error({ error }, 'Parcel status update failed');
      }
    });

    // ============================================
    // Hub Scan Events
    // ============================================

    socket.on('hub:scan', async (data: {
      hubId: string;
      awb: string;
      action: 'RECEIVE' | 'DISPATCH' | 'SORT' | 'DELIVER';
      operatorId: string;
      note?: string;
    }) => {
      if (!OPERATIONS_ROLES.has(role)) {
        socket.emit('error', { message: 'Insufficient role for scan events' });
        return;
      }
      try {
        const { hubId, awb, action, operatorId, note } = data;
        const normalized = String(awb).trim().replace(/\*/g, '');

        // Broadcast to parcel room and hub room
        io.to(`${ROOM_PARCEL}${normalized}`).emit('hub:scan', {
          awb: normalized,
          hubId,
          action,
          operatorId,
          note,
          timestamp: new Date().toISOString(),
        });

        io.to(`${ROOM_HUB}${hubId}`).emit('hub:scan', {
          awb: normalized,
          hubId,
          action,
          operatorId,
          note,
          timestamp: new Date().toISOString(),
        });
      } catch (error: any) {
        logger.error({ error }, 'Hub scan event failed');
      }
    });

    // ============================================
    // Delivery Events
    // ============================================

    socket.on('delivery:confirm', async (data: {
      parcelId: string;
      riderId: string;
      otp: string;
      photo?: string;
      signature?: string;
      latitude: number;
      longitude: number;
    }) => {
      // Only riders (and admins) may confirm deliveries.
      if (role !== 'RIDER' && !ADMIN_ROLES.has(role)) {
        socket.emit('error', { message: 'Insufficient role for delivery confirmation' });
        return;
      }
      try {
        const { parcelId, riderId, otp, photo, signature, latitude, longitude } = data;
        if (!parcelId || !otp) {
          socket.emit('error', { message: 'parcelId and otp are required' });
          return;
        }
        const normalized = String(parcelId).trim();

        const parcel = (await Parcel.findOne({ trackingNumber: normalized }).lean())
          || (await Parcel.findById(normalized).lean().catch(() => null));
        if (!parcel) {
          socket.emit('delivery:failed', { parcelId: normalized, reason: 'Parcel not found' });
          return;
        }

        // Delegate to the delivery service so the real work happens exactly
        // like the HTTP flow: OTP attempt counting/expiry, COD collection,
        // rider earnings + commission, parcel status and the tracking event.
        // A bare "confirmed" broadcast without this did no real work.
        const assignment = await DeliveryAssignment.findOne({
          parcelId: (parcel as any)._id,
          status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
        }).lean() as any;
        if (!assignment) {
          socket.emit('delivery:failed', { parcelId: normalized, reason: 'No active delivery assignment for this parcel' });
          return;
        }

        // Server-side actor derived from the verified JWT of the socket user;
        // the service re-checks that this user may touch the assignment.
        const actor: AuthUser = {
          id: String(user?.sub),
          role: (role as UserRole) || UserRole.RIDER,
          merchantId: user?.merchantId,
          hubId: user?.hubId,
          permissions: Array.isArray(user?.permissions) ? user.permissions : [],
        };

        try {
          // Verify the recipient OTP against the assignment (idempotent when
          // the code was already verified), then run the confirmation.
          await deliveryService.verifyOtp(String(assignment._id), { otp: String(otp) }, actor);
          const confirmed = await deliveryService.confirmDelivery(
            String(assignment._id),
            { photo, signature },
            actor,
          );

          // Broadcast delivery confirmation
          io.to(`${ROOM_PARCEL}${normalized}`).emit('delivery:confirmed', {
            parcelId: normalized,
            riderId,
            otp: 'verified',
            photo,
            signature,
            latitude,
            longitude,
            timestamp: new Date().toISOString(),
            ...((confirmed as any)?.idempotent ? { idempotent: true } : {}),
          });
        } catch (error: any) {
          // Service-level failures (invalid/expired OTP, assignment already
          // closed, geo issues) are reported to the calling client.
          socket.emit('delivery:failed', {
            parcelId: normalized,
            reason: error?.message || 'Delivery confirmation failed',
          });
        }
      } catch (error: any) {
        logger.error({ error }, 'Delivery confirmation failed');
      }
    });

    // ============================================
    // Notification Events
    // ============================================

    socket.on('notification:send', async (data: {
      userId: string;
      title: string;
      body: string;
      channel?: string;
      data?: Record<string, unknown>;
    }) => {
      // Staff-only broadcast channel.
      if (!ADMIN_ROLES.has(role)) {
        socket.emit('error', { message: 'Admin access required' });
        return;
      }
      try {
        const { userId, title, body, channel = 'push', data: extraData } = data;

        // Broadcast to user's room
        io.to(`rider:${userId}`).emit('notification', {
          title,
          body,
          channel,
          data: extraData,
          timestamp: new Date().toISOString(),
        });
      } catch (error: any) {
        logger.error({ error }, 'Notification send failed');
      }
    });

    // ============================================
    // Admin Broadcast Events
    // ============================================

    socket.on('admin:broadcast', async (data: {
      event: string;
      payload: Record<string, unknown>;
    }) => {
      if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
        socket.emit('error', { message: 'Admin access required' });
        return;
      }

      io.emit(data.event, data.payload);
    });

    // ============================================
    // Disconnect Handler
    // ============================================

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, reason }, 'Client disconnected');
    });
  });

  // ============================================
  // EventBus Integration
  // ============================================

  eventBus.subscribeAll(async (event: DomainEvent) => {
    const payload = event.payload as any;
    const trackingNumber = payload?.trackingNumber || payload?.awb || payload?.barcode;
    const merchantId = payload?.merchantId;
    const hubId = payload?.hubId;
    const riderId = payload?.riderId;

    // User-targeted notifications (for the rider web panel / any socket
    // client). The gateway joins every authenticated user to `rider:<userId>`
    // on connect, so this also reaches non-rider roles.
    if (event.eventName === 'notification.created' && payload?.userId) {
      io.to(`${ROOM_RIDER}${payload.userId}`).emit('notification', {
        title: payload.title,
        body: payload.body,
        type: payload.type,
        data: payload.data,
        timestamp: event.occurredAt,
      });
    }

    // Broadcast to parcel room
    if (trackingNumber) {
      const normalized = String(trackingNumber).trim().replace(/\*/g, '');
      io.to(`${ROOM_PARCEL}${normalized}`).emit(event.eventName, {
        event: event.eventName,
        aggregateId: event.aggregateId,
        occurredAt: event.occurredAt,
        payload,
      });
    }

    // Broadcast to merchant room
    if (merchantId) {
      io.to(`${ROOM_MERCHANT}${merchantId}`).emit(event.eventName, {
        event: event.eventName,
        aggregateId: event.aggregateId,
        occurredAt: event.occurredAt,
        payload,
      });
    }

    // Broadcast to hub room
    if (hubId) {
      io.to(`${ROOM_HUB}${hubId}`).emit(event.eventName, {
        event: event.eventName,
        aggregateId: event.aggregateId,
        occurredAt: event.occurredAt,
        payload,
      });
    }

    // Broadcast to support room for support events
    if (event.eventName.startsWith('support.') || event.eventName.startsWith('ticket.')) {
      io.to(ROOM_SUPPORT).emit(event.eventName, {
        event: event.eventName,
        aggregateId: event.aggregateId,
        occurredAt: event.occurredAt,
        payload,
      });
    }
  });

  ioServer = io;
  logger.info('Socket.IO initialized');
  return io;
}

/** Close the Socket.IO server during graceful shutdown. */
export async function closeSocket(): Promise<void> {
  const io = ioServer;
  ioServer = null;
  if (!io) return;
  await new Promise<void>((resolve) => {
    io.close(() => resolve());
  });
  logger.info('Socket.IO closed');
}
