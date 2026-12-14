import { FastifyRequest, FastifyReply } from 'fastify';
import { FinanceService } from '../services/finance.service.js';
import { merchantWalletService } from '../services/merchant-wallet.service.js';
import { riderCommissionService } from '@modules/settlement/services/rider-commission.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

const financeService = new FinanceService();

export class FinanceController {
  async createSettlement(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.createSettlement(request.body as any, request.user!);
    sendCreated(reply, data, 'Settlement created');
  }
  async approveSettlement(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.approveSettlement(id, request.user!);
    sendSuccess(reply, data, 'Settlement approved');
  }
  async processSettlement(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.processSettlement(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Settlement processed');
  }
  async listSettlements(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listSettlements(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getSettlementById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.getSettlementById(id);
    sendSuccess(reply, data);
  }
  async getWalletTransactions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    const result = await financeService.getWalletTransactions(merchantId, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async listWalletTransactions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listWalletTransactions(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async listMerchantWallets(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await merchantWalletService.listWallets(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getMerchantWallet(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    const data = await merchantWalletService.getWallet(merchantId);
    sendSuccess(reply, data);
  }
  async topUpMerchantWallet(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    const data = await merchantWalletService.topUp(
      merchantId,
      request.body as { amount: number; method?: string; reference?: string; note?: string },
      request.user!,
    );
    sendCreated(reply, data, 'Merchant wallet topped up');
  }
  async adjustMerchantWallet(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    const data = await merchantWalletService.adjust(
      merchantId,
      request.body as { amount: number; type: 'ADMIN_ADJUST' | 'ADMIN_DEDUCT'; reason: string },
      request.user!,
    );
    sendSuccess(reply, data, 'Merchant wallet adjusted');
  }
  // ---- Rider commission (weight-bracket rules + per-parcel fix) ----
  async listRiderCommissionRules(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await riderCommissionService.listRules(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async createRiderCommissionRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await riderCommissionService.createRule(request.body as any, request.user!);
    sendCreated(reply, data, 'Rider commission rule created');
  }
  async updateRiderCommissionRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await riderCommissionService.updateRule(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Rider commission rule updated');
  }
  async toggleRiderCommissionRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await riderCommissionService.toggleRule(id, request.user!);
    sendSuccess(reply, data, 'Rider commission rule toggled');
  }
  async removeRiderCommissionRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await riderCommissionService.removeRule(id, request.user!);
    sendSuccess(reply, data, 'Rider commission rule deleted');
  }
  async getParcelRiderCommission(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { parcelId } = request.params as { parcelId: string };
    const data = await riderCommissionService.getParcelCommission(parcelId);
    sendSuccess(reply, data);
  }
  async overrideParcelRiderCommission(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { parcelId } = request.params as { parcelId: string };
    const data = await riderCommissionService.overrideParcelCommission(
      parcelId,
      request.body as { amount: number; reason: string },
      request.user!,
    );
    sendSuccess(reply, data, 'Rider commission fixed for this parcel');
  }
  async listRefunds(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listRefunds(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async createRefund(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.createRefund(request.body as any, request.user!);
    sendCreated(reply, data, 'Refund created');
  }
  async getRefundById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.getRefundById(id);
    sendSuccess(reply, data);
  }
  async approveRefund(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.approveRefund(id, request.user!);
    sendSuccess(reply, data, 'Refund approved');
  }
  async rejectRefund(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.rejectRefund(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Refund rejected');
  }
  async processRefund(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.processRefund(id, request.user!);
    sendSuccess(reply, data, 'Refund processed');
  }
  async getRevenueReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.getRevenueReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getCODSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.getCODSummary(request.query as any);
    sendSuccess(reply, data);
  }
  async createRiderDeposit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.createRiderDeposit(request.body as any, request.user!);
    sendCreated(reply, data, 'Deposit created');
  }
  async listRiderDeposits(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listRiderDeposits(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }
  async getRiderDepositById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.getRiderDepositById(id, request.user!);
    sendSuccess(reply, data);
  }
  async approveRiderDeposit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.approveRiderDeposit(id, request.user!);
    sendSuccess(reply, data, 'Deposit approved');
  }
  async rejectRiderDeposit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.rejectRiderDeposit(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Deposit rejected');
  }
  async adoptRiderDeposit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.adoptLegacyRiderDeposit(id, request.user!);
    sendSuccess(reply, data, 'Legacy deposit adopted');
  }
  async getRiderCodSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { riderId } = request.params as { riderId: string };
    const data = await financeService.getRiderCodSummary(riderId, request.user!);
    sendSuccess(reply, data);
  }
  async generateInvoice(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.generateInvoice(request.body as any, request.user!);
    sendCreated(reply, data, 'Invoice generated');
  }
  async getInvoiceById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.getInvoiceById(id);
    sendSuccess(reply, data);
  }
  async getInvoiceHtml(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const html = await financeService.getInvoiceHtml(id);
    reply
      .header('Content-Type', 'text/html; charset=utf-8')
      .send(html);
  }
  async getInvoicePdf(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const pdf = await financeService.getInvoicePdf(id);
    reply
      .header('Content-Disposition', `attachment; filename="invoice-${id}.pdf"`)
      .type('application/pdf')
      .send(pdf);
  }
  async listCommissionRules(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listCommissionRules(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async createCommissionRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.createCommissionRule(request.body as any, request.user!);
    sendCreated(reply, data, 'Commission rule created');
  }
  async updateCommissionRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.updateCommissionRule(id, request.body as any);
    sendSuccess(reply, data, 'Commission rule updated');
  }
  async toggleCommissionRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.toggleCommissionRule(id);
    sendSuccess(reply, data, 'Commission rule updated');
  }
  async getMerchantCommissionReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.getMerchantCommissionReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getRiderCommissionReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.getRiderCommissionReport(request.query as any);
    sendSuccess(reply, data);
  }
  async listInvoices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listInvoices(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getFinancialReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.getFinancialReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getTaxReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.getTaxReport(request.query as any);
    sendSuccess(reply, data);
  }
  async updateInvoiceStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.updateInvoiceStatus(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Invoice updated');
  }
  async sendInvoice(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.sendInvoice(id, request.user!);
    sendSuccess(reply, data, 'Invoice sent');
  }
  async remindInvoice(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.remindInvoice(id, request.user!);
    sendSuccess(reply, data, 'Reminder sent');
  }
  async markOverdueInvoices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.markOverdueInvoices(request.user!);
    sendSuccess(reply, data, 'Overdue invoices updated');
  }
  async bulkGenerateInvoices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.bulkGenerateInvoices(request.body as any, request.user!);
    sendSuccess(reply, data, 'Bulk invoice generation finished');
  }
  async createExpense(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.createExpense(request.body as any, request.user!);
    sendCreated(reply, data, 'Expense created');
  }
  async listExpenses(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listExpenses(request.query as any);
    sendPaginated(reply, result.data, result.meta, 'Success', { summary: result.summary });
  }
  async reviewExpense(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const body = request.body as { decision: 'APPROVED' | 'REJECTED'; note?: string };
    const data = await financeService.reviewExpense(id, body.decision, body.note, request.user!);
    sendSuccess(reply, data, 'Expense reviewed');
  }
  async importReconciliation(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = request.body as { rows: any[] };
    const data = await financeService.importReconciliation(body.rows, request.user!);
    sendCreated(reply, data, 'Reconciliation imported');
  }
  async listReconciliation(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listReconciliation(request.query as any);
    sendPaginated(reply, result.data, result.meta, 'Success', { summary: result.summary });
  }
  async matchReconciliation(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.matchReconciliation(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Entry matched');
  }
  async ignoreReconciliation(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.ignoreReconciliation(id, (request.body as any).reason, request.user!);
    sendSuccess(reply, data, 'Entry ignored');
  }
  async paySettlementPartial(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.paySettlementPartial(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Settlement payment recorded');
  }
  async createSettlementDispute(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.createSettlementDispute(id, request.body as any, request.user!);
    sendCreated(reply, data, 'Dispute created');
  }
  async listSettlementDisputes(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listSettlementDisputes(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async resolveSettlementDispute(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await financeService.resolveSettlementDispute(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Dispute updated');
  }
  async generatePayoutBatch(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { settlementIds } = request.body as { settlementIds: string[] };
    const data = await financeService.generatePayoutBatch(settlementIds, request.user!);
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${data.batch.fileName}"`)
      .header('X-Batch-Id', data.batch.id)
      .header('X-Batch-Number', data.batch.batchNumber)
      .send(data.csv);
  }
  async listPayoutBatches(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await financeService.listPayoutBatches(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getGatewayReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await financeService.getGatewayReport(request.query as any);
    sendSuccess(reply, data);
  }
}
