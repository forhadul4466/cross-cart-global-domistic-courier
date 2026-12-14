import { FastifyRequest, FastifyReply } from 'fastify';
import { RiderService } from '../services/rider.service.js';
import { riderCashService } from '../services/rider-cash.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { BadRequestError, ForbiddenError } from '@core/errors/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';

const riderService = new RiderService();

// Staff roles that may read / operate on any rider profile.
const RIDER_STAFF_ROLES: string[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
];

export class RiderController {
  /**
   * A rider may only touch their own rider profile; staff may touch any.
   * Without this an authenticated rider could read every other rider's
   * earnings, location and attendance by iterating ids.
   */
  private async assertSelfOrStaff(riderId: string, user: AuthUser): Promise<void> {
    if (RIDER_STAFF_ROLES.includes(user.role)) return;
    if (user.role !== UserRole.RIDER) {
      throw new ForbiddenError('Access denied to this rider profile');
    }
    const ownRiderId = await riderService.resolveRiderId(user.id);
    if (String(ownRiderId) !== String(riderId)) {
      throw new ForbiddenError('Access denied to this rider profile');
    }
  }

  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await riderService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }
  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await this.assertSelfOrStaff(id, request.user!);
    const rider = await riderService.getById(id);
    sendSuccess(reply, rider);
  }
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const rider = await riderService.create(request.body as any, request.user!);
    sendCreated(reply, rider, 'Rider registered');
  }
  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await this.assertSelfOrStaff(id, request.user!);
    const rider = await riderService.update(id, request.body as any, request.user!);
    sendSuccess(reply, rider, 'Rider updated');
  }
  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await riderService.remove(id);
    sendSuccess(reply, result, 'Rider deleted');
  }
  async verify(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const rider = await riderService.verify(id, request.user!);
    sendSuccess(reply, rider, 'Rider verified');
  }
  async reject(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const rider = await riderService.reject(id, request.body as any, request.user!);
    sendSuccess(reply, rider, 'Rider verification rejected');
  }
  async getPerformance(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await this.assertSelfOrStaff(id, request.user!);
    const perf = await riderService.getPerformance(id);
    sendSuccess(reply, perf);
  }
  async getEarnings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await this.assertSelfOrStaff(id, request.user!);
    const result = await riderService.getEarnings(id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getCashLedger(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await this.assertSelfOrStaff(id, request.user!);
    const data = await riderCashService.getLedger(id);
    sendSuccess(reply, data);
  }
  async updateLocation(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await this.assertSelfOrStaff(id, request.user!);
    const rider = await riderService.updateLocation(id, request.body as any);
    sendSuccess(reply, rider, 'Location updated');
  }
  async getHeatmap(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await riderService.getHeatmap(request.query as any, request.user);
    sendSuccess(reply, data);
  }
  async getAttendance(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await this.assertSelfOrStaff(id, request.user!);
    const result = await riderService.getAttendance(id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  // ===== Rider attendance (self-service) =====
  async getMyAttendance(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await riderService.getMyAttendance(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async checkIn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const record = await riderService.checkIn(request.user!.id, request.body as any);
    sendCreated(reply, record, 'Checked in');
  }
  async checkOut(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const record = await riderService.checkOut(request.user!.id, request.body as any);
    sendSuccess(reply, record, 'Checked out');
  }
  async getMyAttendanceSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const summary = await riderService.getMyAttendanceSummary(request.user!.id, request.query as any);
    sendSuccess(reply, summary);
  }

  // ===== Rider self-service =====
  async getMe(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const rider = await riderService.getMe(request.user!.id);
    sendSuccess(reply, rider);
  }
  async setStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { status } = request.body as { status: string };
    const rider = await riderService.updateStatus(request.user!.id, status);
    sendSuccess(reply, rider, 'Status updated');
  }
  async updateMe(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const rider = await riderService.updateMe(request.user!.id, request.body as any);
    sendSuccess(reply, rider, 'Profile updated');
  }
  async uploadDocument(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    let documentType = '';
    let buffer: Buffer | null = null;
    let mimetype = '';
    let originalname = '';
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'field') {
        if (part.fieldname === 'documentType') documentType = String(part.value);
      } else if (part.type === 'file') {
        buffer = await part.toBuffer();
        mimetype = part.mimetype;
        originalname = part.filename || '';
      }
    }
    if (!buffer || buffer.length === 0) {
      throw new BadRequestError('No file uploaded');
    }
    const rider = await riderService.uploadDocument(
      request.user!.id,
      { buffer, mimetype, originalname },
      documentType,
    );
    sendCreated(reply, rider, 'Document uploaded');
  }
  async uploadPhoto(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    let buffer: Buffer | null = null;
    let mimetype = '';
    let originalname = '';
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'file') {
        buffer = await part.toBuffer();
        mimetype = part.mimetype;
        originalname = part.filename || '';
      }
    }
    if (!buffer || buffer.length === 0) {
      throw new BadRequestError('No file uploaded');
    }
    const rider = await riderService.uploadPhoto(
      request.user!.id,
      { buffer, mimetype, originalname },
    );
    sendCreated(reply, rider, 'Profile photo uploaded');
  }
  async updateSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { settings } = request.body as { settings: Record<string, any> };
    const updated = await riderService.updateSettings(request.user!.id, settings || {});
    sendSuccess(reply, updated, 'Settings updated');
  }
  async updateMyLocation(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const riderId = await riderService.resolveRiderId(request.user!.id);
    const result = await riderService.updateLocation(riderId, request.body as any);
    sendSuccess(reply, result, 'Location updated');
  }
  async getWallet(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const wallet = await riderService.getWallet(request.user!.id);
    sendSuccess(reply, wallet);
  }
  async withdraw(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const withdrawal = await riderService.withdraw(request.user!.id, request.body as any);
    sendCreated(reply, withdrawal, 'Withdrawal request submitted');
  }
  async getWithdrawals(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await riderService.getWithdrawals(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async listAllWithdrawals(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await riderService.listAllWithdrawals(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getWithdrawalById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const withdrawal = await riderService.getWithdrawalById(id);
    sendSuccess(reply, withdrawal);
  }
  async approveWithdrawal(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const withdrawal = await riderService.approveWithdrawal(id, request.user!);
    sendSuccess(reply, withdrawal, 'Withdrawal approved');
  }
  async rejectWithdrawal(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const withdrawal = await riderService.rejectWithdrawal(id, request.body as any, request.user!);
    sendSuccess(reply, withdrawal, 'Withdrawal rejected');
  }
  async processWithdrawal(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const withdrawal = await riderService.processWithdrawal(id, request.user!);
    sendSuccess(reply, withdrawal, 'Withdrawal processed');
  }
}
