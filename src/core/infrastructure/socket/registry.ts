import type { Server } from 'socket.io';

/**
 * Single socket registry for the existing Socket.IO gateway.
 *
 * Services (tracking, notifications, etc.) emit through this registry so there
 * is still exactly one Socket.IO server attached to the existing Fastify HTTP
 * server, even when routes are loaded in tests before initSocket runs.
 */
let ioServer: Server | null = null;

export function setSocketServer(io: Server | null): void {
  ioServer = io;
}

export function getSocketServer(): Server | null {
  return ioServer;
}

export const SOCKET_ROOMS = {
  parcel: (trackingNumber: string) => `parcel:${trackingNumber}`,
  shipment: (shipmentId: string) => `shipment:${shipmentId}`,
  riderTracking: (riderId: string) => `tracking:rider:${riderId}`,
  riderUser: (userId: string) => `rider:${userId}`,
  adminTrackingAll: 'tracking:admin:all',
  adminTrackingHub: (hubId: string) => `tracking:admin:hub:${hubId}`,
  support: 'support',
} as const;
