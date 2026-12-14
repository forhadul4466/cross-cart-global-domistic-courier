import { FastifyRequest, FastifyReply } from 'fastify';
import { LockerService } from '../services/locker.service.js';
import { UnauthorizedError } from '@core/errors/index.js';

const lockerService = new LockerService();

/**
 * Smart-locker displays authenticate with the long-lived key issued during
 * pairing (x-locker-key header). The key only unlocks kiosk endpoints; it is
 * never accepted by the normal staff/admin API.
 */
export async function authenticateLockerKiosk(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const raw = request.headers['x-locker-key'];
  const deviceKey = Array.isArray(raw) ? raw[0] : raw;
  if (!deviceKey) throw new UnauthorizedError('Locker display is not paired');

  const locker = await lockerService.authenticateKiosk(String(deviceKey));
  (request as any).locker = locker;
  (request as any).lockerId = String((locker as any)._id);
}
