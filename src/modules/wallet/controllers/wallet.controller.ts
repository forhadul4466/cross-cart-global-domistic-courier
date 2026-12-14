import { FastifyRequest, FastifyReply } from 'fastify';
import { WalletService } from '../services/wallet.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { ValidationError } from '@core/errors/index.js';
import {
  topUpSchema,
  paySchema,
  adminAdjustSchema,
  refundSchema,
} from '../validators/wallet.validator.js';

const walletService = new WalletService();

export class WalletController {
  async getWallet(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const summary = await walletService.getSummary(request.user!.id);
    sendSuccess(reply, summary);
  }

  async getTransactions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await walletService.getTransactions(request.user!.id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async topUp(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = topUpSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    }
    const payment = await walletService.initiateTopUp(request.user!.id, parsed.data);
    sendCreated(reply, payment, 'Top-up initiated');
  }

  async payParcel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = paySchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    }
    const result = await walletService.payForParcel(request.user!.id, parsed.data.parcelId);
    sendSuccess(reply, result, 'Payment completed from wallet');
  }

  // ---------------- Admin / finance / support ----------------

  async adminGetWallet(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { userId } = request.params as { userId: string };
    const wallet = await walletService.adminGetWallet(userId);
    sendSuccess(reply, wallet);
  }

  async adminAdjust(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { userId } = request.params as { userId: string };
    const parsed = adminAdjustSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    }
    const result = await walletService.adminAdjust(userId, parsed.data, request.user!);
    sendSuccess(reply, result, 'Wallet adjusted');
  }

  async refund(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parsed = refundSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors as any);
    }
    const result = await walletService.refundForParcel(parsed.data.parcelId, request.user!, parsed.data.reason);
    sendSuccess(reply, result, 'Refund credited to customer wallet');
  }

  async adminListTransactions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await walletService.adminListTransactions(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async adminListWallets(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await walletService.adminListWallets(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
}
