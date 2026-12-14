import { FastifyRequest, FastifyReply } from 'fastify';
import { ReportingService } from '../services/reporting.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

const reportingService = new ReportingService();

function sendCsv(reply: FastifyReply, csv: string, filename: string): void {
  reply
    .header('Content-Type', 'text/csv; charset=utf-8')
    .header('Content-Disposition', `attachment; filename="${filename}.csv"`)
    .send(csv);
}

function sendXlsx(reply: FastifyReply, xlsx: Buffer, filename: string): void {
  reply
    .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .header('Content-Disposition', `attachment; filename="${filename}.xlsx"`)
    .send(xlsx);
}

export class ReportingController {
  async generateReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.generateReport(request.body as any, request.user!);
    sendSuccess(reply, data, 'Report generated');
  }
  async getKpiDashboard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.getKpiDashboard(request.query as any, request.user!);
    sendSuccess(reply, data);
  }
  async getParcelReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.getParcelReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getRiderReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.getRiderReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getMerchantReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.getMerchantReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getHubReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.getHubReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getFailedDeliveryReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.getFailedDeliveryReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getReturnReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.getReturnReport(request.query as any);
    sendSuccess(reply, data);
  }
  async getCodDailyReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await reportingService.getCodDailyReport(request.query as any);
    sendSuccess(reply, data);
  }
  async listReports(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await reportingService.listReports(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async listScheduledReports(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await reportingService.listScheduledReports(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async createScheduledReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const schedule = await reportingService.createScheduledReport(request.body as any, request.user!);
    sendCreated(reply, { schedule }, 'Scheduled report created');
  }
  async updateScheduledReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const schedule = await reportingService.updateScheduledReport(id, request.body as any);
    sendSuccess(reply, { schedule }, 'Scheduled report updated');
  }
  async deleteScheduledReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await reportingService.deleteScheduledReport(id);
    sendSuccess(reply, null, 'Scheduled report deleted');
  }
  async runScheduledReport(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const report = await reportingService.runScheduledReport(id);
    sendSuccess(reply, { report }, 'Scheduled report executed');
  }
  async exportParcelsCSV(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const csv = await reportingService.exportParcelsCSV(request.query as any);
    sendCsv(reply, csv, 'parcels');
  }
  async exportRidersCSV(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const csv = await reportingService.exportRidersCSV(request.query as any);
    sendCsv(reply, csv, 'riders');
  }
  async exportMerchantsCSV(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const csv = await reportingService.exportMerchantsCSV(request.query as any);
    sendCsv(reply, csv, 'merchants');
  }
  async exportSettlementsCSV(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const csv = await reportingService.exportSettlementsCSV(request.query as any);
    sendCsv(reply, csv, 'settlements');
  }
  async exportDepositsCSV(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const csv = await reportingService.exportDepositsCSV(request.query as any);
    sendCsv(reply, csv, 'rider-deposits');
  }
  async exportParcelsXlsx(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const xlsx = await reportingService.exportParcelsXlsx(request.query as any);
    sendXlsx(reply, xlsx, 'parcels');
  }
  async exportRidersXlsx(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const xlsx = await reportingService.exportRidersXlsx(request.query as any);
    sendXlsx(reply, xlsx, 'riders');
  }
  async exportMerchantsXlsx(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const xlsx = await reportingService.exportMerchantsXlsx(request.query as any);
    sendXlsx(reply, xlsx, 'merchants');
  }
  async exportSettlementsXlsx(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const xlsx = await reportingService.exportSettlementsXlsx(request.query as any);
    sendXlsx(reply, xlsx, 'settlements');
  }
  async exportDepositsXlsx(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const xlsx = await reportingService.exportDepositsXlsx(request.query as any);
    sendXlsx(reply, xlsx, 'rider-deposits');
  }
  async exportSummaryPdf(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const pdf = await reportingService.exportSummaryPdf(request.query as any);
    reply
      .header('Content-Disposition', 'attachment; filename="cross-cart-summary.pdf"')
      .type('application/pdf')
      .send(pdf);
  }

  async getHubSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const summary = await reportingService.hubSummary(request.query as any, request.user!);
    sendSuccess(reply, summary);
  }

  async exportHubManifestsXlsx(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const xlsx = await reportingService.exportHubManifestsXlsx(request.query as any, request.user!);
    sendXlsx(reply, xlsx, 'hub-manifests');
  }
}
