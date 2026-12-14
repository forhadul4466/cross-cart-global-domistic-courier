import { FastifyRequest, FastifyReply } from 'fastify';
import { lockerBookingService } from '../services/locker-booking.service.js';
import { sendPaginated, sendSuccess } from '@core/utils/response.js';

export class LockerBookingController {
  async available(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await lockerBookingService.available(request.query as any);
    sendSuccess(reply, result.data);
  }

  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await lockerBookingService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const booking = await lockerBookingService.getById(id, request.user!);
    sendSuccess(reply, booking);
  }

  async cancel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await lockerBookingService.cancel(id, request.user!, (request.body as any)?.reason);
    sendSuccess(reply, data, 'Locker booking cancelled');
  }

  async expire(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const expired = await lockerBookingService.expireDue();
    const overdue = await lockerBookingService.expireStoredPickups();
    sendSuccess(reply, { ...expired, overdueCreated: overdue.created }, 'Expired locker bookings released');
  }

  async riderParcelBookings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { parcelId } = request.params as { parcelId: string };
    const data = await lockerBookingService.getRiderBookingForParcel(parcelId, request.user!);
    sendSuccess(reply, data);
  }

  async riderAuthorization(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await lockerBookingService.issueRiderAuthorization(id, request.user!);
    sendSuccess(reply, data, 'Locker authorization code generated');
  }
}
