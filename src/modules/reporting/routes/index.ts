import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { ReportingController } from '../controllers/reporting.controller.js';
import { ok, created, paginated, paginationQuery, str, num, int, bool, query } from '@core/utils/swagger.js';

const controller = new ReportingController();

const reportSchema = {
  type: 'object',
  properties: {
    id: str('Report ID'),
    reportType: str('e.g. PARCEL / RIDER / MERCHANT'),
    title: str(),
    data: { type: 'object', additionalProperties: true },
    filters: { type: 'object', additionalProperties: true },
    generatedBy: str('User ID'),
    createdAt: str(),
  },
};

const reportQuery = query({
  fromDate: str('Start date (ISO)'),
  toDate: str('End date (ISO)'),
  period: { type: 'string', enum: ['today', 'week', 'month', 'custom'], description: 'Reporting window' },
  merchantId: str(),
  hubId: str(),
  riderId: str(),
  status: str(),
});

export async function reportingRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/kpi', {
    schema: {
      tags: ['Reports'],
      summary: 'KPI dashboard',
      description: 'Key performance indicators: parcel counts, delivery rate, on-time rate, revenue',
      query: reportQuery,
      response: ok({
        overview: {
          type: 'object',
          additionalProperties: true,
          properties: {
            totalParcels: int(),
            todayParcels: int(),
            inTransit: int(),
            deliveredToday: int(),
            totalMerchants: int(),
            activeRiders: int(),
            totalHubs: int(),
            pickupsToday: int(),
            atHubs: int(),
            returnedCount: int(),
            successRate: num('Percentage'),
            returnRate: num('Percentage'),
          },
        },
        periodLabels: { type: 'object', additionalProperties: true },
        scope: { type: 'object', additionalProperties: true },
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, controller.getKpiDashboard.bind(controller));

  app.post('/generate', {
    schema: {
      tags: ['Reports'],
      summary: 'Generate report',
      description: 'Generate an on-demand report (admin)',
      body: {
        type: 'object',
        properties: {
          reportType: {
            type: 'string',
            enum: [
              'PARCEL',
              'RIDER',
              'MERCHANT',
              'HUB',
              'FINANCE',
              'FAILED_DELIVERY',
              'RETURN',
              'COD_DAILY',
              'PICKUP',
              'CASH_HANDOVER',
              'SETTLEMENT',
              'PENDING_SHIPMENTS',
              'OVERDUE_SHIPMENTS',
            ],
          },
          filters: { type: 'object', additionalProperties: true },
        },
      },
      response: ok({ report: reportSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.generateReport.bind(controller));

  // ===== Scheduled reports =====
  app.get('/scheduled', {
    schema: {
      tags: ['Reports'],
      summary: 'List scheduled reports',
      description: 'Scheduled (recurring) report definitions with their next run time (admin)',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, type: str(), active: str('true or false') },
      },
      response: paginated(reportSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.listScheduledReports.bind(controller));

  app.post('/scheduled', {
    schema: {
      tags: ['Reports'],
      summary: 'Create scheduled report',
      description: 'Create a recurring report (HOURLY / DAILY / WEEKLY / MONTHLY) (admin)',
      body: {
        type: 'object',
        required: ['name', 'type'],
        additionalProperties: false,
        properties: {
          name: str(),
          type: { type: 'string', enum: ['PARCEL', 'RIDER', 'MERCHANT', 'HUB', 'FINANCE', 'FAILED_DELIVERY', 'RETURN', 'COD_DAILY'] },
          frequency: { type: 'string', enum: ['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY'] },
          params: { type: 'object', additionalProperties: true },
          recipients: { type: 'array', items: str() },
        },
      },
      response: created(reportSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.createScheduledReport.bind(controller));

  app.put('/scheduled/:id', {
    schema: {
      tags: ['Reports'],
      summary: 'Update scheduled report',
      description: 'Update a recurring report definition or pause/resume it (admin)',
      params: { type: 'object', properties: { id: str() }, required: ['id'] },
      body: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: str(),
          type: { type: 'string', enum: ['PARCEL', 'RIDER', 'MERCHANT', 'HUB', 'FINANCE', 'FAILED_DELIVERY', 'RETURN', 'COD_DAILY'] },
          frequency: { type: 'string', enum: ['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY'] },
          params: { type: 'object', additionalProperties: true },
          recipients: { type: 'array', items: str() },
          active: bool(),
        },
      },
      response: ok(reportSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.updateScheduledReport.bind(controller));

  app.delete('/scheduled/:id', {
    schema: {
      tags: ['Reports'],
      summary: 'Delete scheduled report',
      description: 'Delete a recurring report definition (admin)',
      params: { type: 'object', properties: { id: str() }, required: ['id'] },
      response: ok(),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.deleteScheduledReport.bind(controller));

  app.post('/scheduled/:id/run', {
    schema: {
      tags: ['Reports'],
      summary: 'Run scheduled report now',
      description: 'Execute a recurring report immediately without waiting for its schedule (admin)',
      params: { type: 'object', properties: { id: str() }, required: ['id'] },
      response: ok(reportSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.runScheduledReport.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Reports'],
      summary: 'List reports',
      description: 'Paginated list of previously generated reports',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, reportType: str() },
      },
      response: paginated(reportSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.listReports.bind(controller));

  app.get('/parcels', {
    schema: {
      tags: ['Reports'],
      summary: 'Parcel report',
      description: 'Detailed parcel report for a date range',
      query: reportQuery,
      response: ok({
        total: int(),
        delivered: int(),
        inTransit: int(),
        failed: int(),
        returned: int(),
        revenue: num(),
        rows: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getParcelReport.bind(controller));

  app.get('/riders', {
    schema: {
      tags: ['Reports'],
      summary: 'Rider report',
      description: 'Rider performance report',
      query: reportQuery,
      response: ok({
        total: int(),
        active: int(),
        totalDeliveries: int(),
        avgSuccessRate: num(),
        rows: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getRiderReport.bind(controller));

  app.get('/merchants', {
    schema: {
      tags: ['Reports'],
      summary: 'Merchant report',
      description: 'Merchant activity report',
      query: reportQuery,
      response: ok({
        total: int(),
        verified: int(),
        totalParcels: int(),
        totalCod: num(),
        rows: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getMerchantReport.bind(controller));

  app.get('/hubs', {
    schema: {
      tags: ['Reports'],
      summary: 'Hub report',
      description: 'Hub volume and performance report',
      query: reportQuery,
      response: ok({
        total: int(),
        inbound: int(),
        outbound: int(),
        rows: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getHubReport.bind(controller));

  app.get('/failed-deliveries', {
    schema: {
      tags: ['Reports'],
      summary: 'Failed delivery report',
      description: 'Failed attempts, reasons and reattempt outcomes for a date range',
      query: reportQuery,
      response: ok({ rows: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getFailedDeliveryReport.bind(controller));

  app.get('/returns', {
    schema: {
      tags: ['Reports'],
      summary: 'Return (RTO) report',
      description: 'Return requests, completion status and return charges for a date range',
      query: reportQuery,
      response: ok({ rows: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getReturnReport.bind(controller));

  app.get('/cod-daily', {
    schema: {
      tags: ['Reports'],
      summary: 'Daily COD report',
      description: 'COD collected, deposited and outstanding by day',
      query: reportQuery,
      response: ok({ rows: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getCodDailyReport.bind(controller));

  app.get('/export/parcels', {
    schema: {
      tags: ['Reports'],
      summary: 'Export parcels CSV',
      description: 'Download a CSV export of parcel data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportParcelsCSV.bind(controller));

  app.get('/export/riders', {
    schema: {
      tags: ['Reports'],
      summary: 'Export riders CSV',
      description: 'Download a CSV export of rider data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportRidersCSV.bind(controller));

  app.get('/export/merchants', {
    schema: {
      tags: ['Reports'],
      summary: 'Export merchants CSV',
      description: 'Download a CSV export of merchant data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportMerchantsCSV.bind(controller));

  app.get('/export/settlements', {
    schema: {
      tags: ['Reports'],
      summary: 'Export settlements CSV',
      description: 'Download a CSV export of settlement data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportSettlementsCSV.bind(controller));

  app.get('/export/deposits', {
    schema: {
      tags: ['Reports'],
      summary: 'Export rider deposits CSV',
      description: 'Download a CSV export of rider deposit data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportDepositsCSV.bind(controller));

  app.get('/export/parcels.xlsx', {
    schema: {
      tags: ['Reports'],
      summary: 'Export parcels XLSX',
      description: 'Download an Excel (xlsx) export of parcel data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportParcelsXlsx.bind(controller));

  app.get('/export/riders.xlsx', {
    schema: {
      tags: ['Reports'],
      summary: 'Export riders XLSX',
      description: 'Download an Excel (xlsx) export of rider data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportRidersXlsx.bind(controller));

  app.get('/export/merchants.xlsx', {
    schema: {
      tags: ['Reports'],
      summary: 'Export merchants XLSX',
      description: 'Download an Excel (xlsx) export of merchant data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportMerchantsXlsx.bind(controller));

  app.get('/export/settlements.xlsx', {
    schema: {
      tags: ['Reports'],
      summary: 'Export settlements XLSX',
      description: 'Download an Excel (xlsx) export of settlement data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportSettlementsXlsx.bind(controller));

  app.get('/export/deposits.xlsx', {
    schema: {
      tags: ['Reports'],
      summary: 'Export rider deposits XLSX',
      description: 'Download an Excel (xlsx) export of rider deposit data',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportDepositsXlsx.bind(controller));

  app.get('/export/summary.pdf', {
    schema: {
      tags: ['Reports'],
      summary: 'Export operations & finance summary PDF',
      description: 'Download an A4 PDF summary: parcel status counts, settlement and deposit totals (admin, finance)',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, controller.exportSummaryPdf.bind(controller));

  // ===== Hub-scoped reporting (hub panel) =====
  app.get('/hub-summary', {
    schema: {
      tags: ['Reports'],
      summary: 'Hub operational summary',
      description: 'Parcels / deliveries / pickups / COD / manifests breakdown for the hub panel Reports page. Hub roles are always scoped to their own hub; admins must pass hubId.',
      query: {
        type: 'object',
        properties: {
          hubId: str('Hub ID (required for admins)'),
          period: { type: 'string', enum: ['today', 'week', 'month', 'custom'] },
          fromDate: str('Custom period start (ISO)'),
          toDate: str('Custom period end (ISO)'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getHubSummary.bind(controller));

  app.get('/export/hub-manifests.xlsx', {
    schema: {
      tags: ['Reports'],
      summary: 'Export hub manifests XLSX',
      description: 'Download an Excel (xlsx) export of transfer manifests; hub roles are scoped to manifests touching their hub',
      query: reportQuery,
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.exportHubManifestsXlsx.bind(controller));
}
