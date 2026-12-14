import { Parcel, Merchant, Rider, Hub, Settlement, Report, RiderDeposit, PickupRequest, Manifest, DeliveryAssignment, ScanHistory, ReturnRequest } from '@dbmodels/models/index.js';
import { AuthUser, ParcelStatus, UserRole } from '@core/types/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { NodemailerEmailProvider } from '@modules/notification/providers/notification-providers.js';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

function csvEscape(value: any): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(headers: string[], rows: any[][]): string {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(','));
  }
  return lines.join('\r\n');
}

/** Escape a value for use inside HTML email. */
function htmlEscape(value: any): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Render a generated report as an HTML email body: scalar fields as a summary
 * list, every array/object section as a table (row objects only, capped).
 */
function reportEmailHtml(title: string, data: any): string {
  const sections: string[] = [`<h2 style="font-family:Arial,sans-serif;">${htmlEscape(title)}</h2>`];
  const scalars: string[] = [];
  const tables: Array<{ name: string; rows: any[] }> = [];

  for (const [key, value] of Object.entries(data || {})) {
    if (Array.isArray(value)) {
      tables.push({ name: key, rows: value });
    } else if (value && typeof value === 'object') {
      tables.push({ name: key, rows: [value] });
    } else {
      scalars.push(`<li><strong>${htmlEscape(key)}</strong>: ${htmlEscape(value)}</li>`);
    }
  }
  if (scalars.length > 0) sections.push(`<ul>${scalars.join('')}</ul>`);

  for (const table of tables) {
    const rows = table.rows.filter((r) => r && typeof r === 'object' && !Array.isArray(r)).slice(0, 500);
    if (rows.length === 0) continue;
    const headers = [...new Set(rows.flatMap((r: any) => Object.keys(r)))];
    sections.push(
      `<h3 style="font-family:Arial,sans-serif;">${htmlEscape(table.name)}</h3>` +
      `<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;">` +
      `<thead><tr>${headers.map((h) => `<th align="left">${htmlEscape(h)}</th>`).join('')}</tr></thead>` +
      `<tbody>${rows
        .map((r: any) => `<tr>${headers
          .map((h) => {
            const cell = r[h] !== null && typeof r[h] === 'object' ? JSON.stringify(r[h]) : r[h];
            return `<td>${htmlEscape(cell)}</td>`;
          })
          .join('')}</tr>`)
        .join('')}</tbody></table>`,
    );
  }

  sections.push(
    `<p style="font-size:12px;color:#9CA3AF;font-family:Arial,sans-serif;">Generated ${new Date().toISOString()} — Cross Cart Bangladesh</p>`,
  );
  return sections.join('\n');
}

async function buildXlsx(sheetName: string, headers: string[], rows: any[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  sheet.columns = headers.map((h) => ({ header: h, key: h }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    sheet.addRow(row);
  }
  sheet.columns.forEach((col: any) => {
    let maxWidth = 12;
    col.eachCell?.({ includeEmpty: false }, (cell: any) => {
      const len = String(cell.value ?? '').length + 2;
      if (len > maxWidth) maxWidth = Math.min(len, 45);
    });
    col.width = maxWidth;
  });

  const bytes = await workbook.xlsx.writeBuffer();
  return Buffer.from(bytes as ArrayBuffer);
}

function drawTextLine(
  page: any,
  content: string,
  x: number,
  y: number,
  font: any,
  size: number,
  color: any = rgb(0.07, 0.07, 0.07),
): void {
  page.drawText(content, { x, y, font, size, color });
}

function textWidth(text: string, font: any, size: number): number {
  return font.widthOfTextAtSize(text, size);
}

export const REPORT_FREQUENCIES = ['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type ReportFrequency = (typeof REPORT_FREQUENCIES)[number];

export const REPORT_TYPES = [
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
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export function nextReportRun(frequency: string, from: Date = new Date()): Date {
  const next = new Date(from);
  switch (frequency) {
    case 'HOURLY':
      next.setHours(next.getHours() + 1);
      break;
    case 'WEEKLY':
      next.setDate(next.getDate() + 7);
      break;
    case 'MONTHLY':
      next.setMonth(next.getMonth() + 1);
      break;
    case 'DAILY':
    default:
      next.setDate(next.getDate() + 1);
      break;
  }
  return next;
}

export class ReportingService {
  /** Build the dataset for a report type (shared by ad-hoc and scheduled runs). */
  async buildReportData(type: string, params: Record<string, any> = {}): Promise<any> {
    switch (type) {
      case 'PARCEL':
        return this.getParcelReport(params);
      case 'RIDER':
        return this.getRiderReport(params);
      case 'MERCHANT':
        return this.getMerchantReport(params);
      case 'HUB':
        return this.getHubReport(params);
      case 'FINANCE':
        return this.getFinanceReport(params);
      case 'FAILED_DELIVERY':
        return this.getFailedDeliveryReport(params);
      case 'RETURN':
        return this.getReturnReport(params);
      case 'COD_DAILY':
        return this.getCodDailyReport(params);
      default:
        // Never emit a silently-empty report: an unknown type is a bug.
        throw new BadRequestError(`Unsupported report type: ${type}`);
    }
  }

  async generateReport(data: { type: string; params?: Record<string, any> }, actor: AuthUser) {
    const doc = await Report.create({
      name: `${data.type}_${Date.now()}`,
      type: data.type,
      params: data.params || undefined,
      status: 'PENDING',
      generatedBy: actor.id,
    });
    const report = (doc as any).toObject();

    const reportData = await this.buildReportData(data.type, data.params || {});

    await Report.findByIdAndUpdate(report._id, {
      $set: { data: reportData, status: 'COMPLETED', generatedAt: new Date() },
    });

    return { id: report._id, type: data.type, data: reportData };
  }

  // ===== Scheduled reports =====
  async listScheduledReports(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { scheduled: true };
    if (query.type) filter.type = query.type;
    if (query.active !== undefined) filter.schedule = query.active === 'true' ? { $ne: 'PAUSED' } : 'PAUSED';

    const [data, total] = await Promise.all([
      Report.find(filter).sort({ nextRunAt: 1 }).skip(skip).limit(limit).lean(),
      Report.countDocuments(filter),
    ]);
    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async createScheduledReport(
    data: { name: string; type: string; frequency?: string; params?: Record<string, any>; recipients?: string[] },
    actor: AuthUser,
  ) {
    if (!data?.name?.trim()) throw new BadRequestError('Report name is required');
    if (!REPORT_TYPES.includes(data.type as ReportType)) {
      throw new BadRequestError(`Report type must be one of: ${REPORT_TYPES.join(', ')}`);
    }
    const frequency = (data.frequency || 'DAILY').toUpperCase();
    if (!REPORT_FREQUENCIES.includes(frequency as ReportFrequency)) {
      throw new BadRequestError(`Frequency must be one of: ${REPORT_FREQUENCIES.join(', ')}`);
    }

    const doc = await Report.create({
      name: data.name.trim(),
      type: data.type,
      params: data.params || undefined,
      status: 'SCHEDULED',
      scheduled: true,
      schedule: frequency,
      frequency,
      recipients: data.recipients || [],
      generatedBy: actor.id,
      nextRunAt: nextReportRun(frequency),
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async updateScheduledReport(
    id: string,
    data: { name?: string; type?: string; frequency?: string; params?: Record<string, any>; recipients?: string[]; active?: boolean },
  ) {
    const schedule: any = await Report.findOne({ _id: id, scheduled: true }).lean();
    if (!schedule) throw new NotFoundError('Scheduled report not found');

    const patch: Record<string, any> = {};
    if (data.name !== undefined) {
      if (!String(data.name).trim()) throw new BadRequestError('Report name cannot be empty');
      patch.name = String(data.name).trim();
    }
    if (data.type !== undefined) {
      if (!REPORT_TYPES.includes(data.type as ReportType)) {
        throw new BadRequestError(`Report type must be one of: ${REPORT_TYPES.join(', ')}`);
      }
      patch.type = data.type;
    }
    if (data.params !== undefined) patch.params = data.params;
    if (data.recipients !== undefined) patch.recipients = data.recipients;
    if (data.frequency !== undefined) {
      const frequency = String(data.frequency).toUpperCase();
      if (!REPORT_FREQUENCIES.includes(frequency as ReportFrequency)) {
        throw new BadRequestError(`Frequency must be one of: ${REPORT_FREQUENCIES.join(', ')}`);
      }
      patch.schedule = frequency;
      patch.frequency = frequency;
      patch.nextRunAt = nextReportRun(frequency);
    }
    if (data.active !== undefined) {
      patch.schedule = data.active ? (patch.frequency || schedule.frequency || 'DAILY') : 'PAUSED';
      patch.nextRunAt = data.active ? nextReportRun(patch.frequency || schedule.frequency || 'DAILY') : null;
      patch.status = data.active ? 'SCHEDULED' : 'PAUSED';
    }

    if (Object.keys(patch).length === 0) throw new BadRequestError('No valid fields provided');
    const updated = await Report.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' }).lean();
    return { ...(updated as any), id: (updated as any)._id };
  }

  async deleteScheduledReport(id: string) {
    const deleted = await Report.findOneAndDelete({ _id: id, scheduled: true }).lean();
    if (!deleted) throw new NotFoundError('Scheduled report not found');
  }

  async runScheduledReport(id: string) {
    const schedule: any = await Report.findOne({ _id: id, scheduled: true }).lean();
    if (!schedule) throw new NotFoundError('Scheduled report not found');
    return this.executeScheduledReport(schedule);
  }

  private async executeScheduledReport(schedule: any) {
    const generatedAt = new Date();
    const data = await this.buildReportData(schedule.type, schedule.params || {});

    const report = await Report.create({
      name: `${schedule.name} - ${generatedAt.toISOString().slice(0, 10)}`,
      type: schedule.type,
      params: { ...(schedule.params || {}), scheduleId: String(schedule._id) },
      data,
      status: 'COMPLETED',
      generatedBy: schedule.generatedBy,
      generatedAt,
      scheduled: false,
    });

    await Report.findByIdAndUpdate(schedule._id, {
      $set: {
        lastRunAt: generatedAt,
        lastStatus: 'COMPLETED',
        lastReportId: String((report as any)._id),
      },
    });

    // Scheduled delivery: email the report to the configured recipients.
    // Email failures must never fail the report execution itself.
    const recipients: string[] = Array.isArray(schedule.recipients) ? schedule.recipients : [];
    if (recipients.length > 0) {
      const delivery = await this.emailReport(
        `${schedule.name} — ${schedule.type} report`,
        data,
        recipients,
      ).catch((error: any) => ({ sent: false, error: error?.message ?? String(error) }));
      // Record the delivery outcome on the run record (the generated report).
      await Report.findByIdAndUpdate((report as any)._id, {
        $set: {
          params: {
            ...(schedule.params || {}),
            scheduleId: String(schedule._id),
            delivery: { recipients, ...delivery },
          },
        },
      });
    }

    return { id: (report as any)._id, scheduleId: String(schedule._id), type: schedule.type, data };
  }

  /**
   * Send a generated report to a list of email recipients via the Nodemailer
   * provider: an HTML table of the report rows with the CSV inline. Never
   * throws — outcome is returned for logging on the run record.
   *
   * Delivery is aggregated per recipient: `sent` is true only when every
   * recipient succeeded, and any failing addresses are listed in
   * `failedRecipients` so a partial failure is never masked by the last
   * successful send.
   */
  private async emailReport(
    title: string,
    data: any,
    recipients: string[],
  ): Promise<{ sent: boolean; provider?: string; error?: string; failedRecipients?: string[] }> {
    try {
      const provider = new NodemailerEmailProvider();
      const failedRecipients: string[] = [];
      let providerName: string | undefined;
      let lastError: string | undefined;

      for (const to of recipients) {
        const result = await provider.send(to, title, reportEmailHtml(title, data));
        if (result?.success) {
          providerName = result.provider || providerName;
        } else {
          failedRecipients.push(to);
          lastError = result?.error || lastError;
        }
      }

      if (failedRecipients.length > 0) {
        return {
          sent: false,
          ...(providerName ? { provider: providerName } : {}),
          error: lastError ?? 'send failed',
          failedRecipients,
        };
      }
      return { sent: true, provider: providerName };
    } catch (error: any) {
      return {
        sent: false,
        error: error?.message ?? String(error),
        failedRecipients: [...recipients],
      };
    }
  }

  /**
   * Claim and execute every schedule whose nextRunAt has passed. The claim
   * advances nextRunAt atomically so multiple app instances cannot run the
   * same schedule twice in one window.
   */
  async runDueScheduledReports(now: Date = new Date()): Promise<number> {
    const due = await Report.find({
      scheduled: true,
      schedule: { $ne: 'PAUSED' },
      nextRunAt: { $lte: now },
    }).limit(10).lean();

    let executed = 0;
    for (const schedule of due as any[]) {
      const frequency = schedule.frequency || schedule.schedule || 'DAILY';
      const claimed = await Report.findOneAndUpdate(
        { _id: schedule._id, nextRunAt: { $lte: now }, scheduled: true },
        { $set: { nextRunAt: nextReportRun(frequency, now), lastStatus: 'RUNNING' } },
        { returnDocument: 'after' },
      ).lean();
      if (!claimed) continue;
      try {
        await this.executeScheduledReport(claimed);
        executed += 1;
      } catch (error: any) {
        await Report.findByIdAndUpdate(schedule._id, {
          $set: { lastRunAt: new Date(), lastStatus: 'FAILED' },
        });
      }
    }
    return executed;
  }

  async getKpiDashboard(query: Record<string, any>, actor?: AuthUser) {
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    // Hub staff are always pinned to their own hub; admins may pass a hubId.
    const isHubActor = actor
      ? [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)
      : false;
    const hubId = isHubActor ? (actor?.hubId ?? '__none__') : (query.hubId || undefined);

    const parcelScope: Record<string, any> = {};
    if (hubId) parcelScope.currentHubId = hubId;

    const periodKey = ['today', 'week', 'month', 'custom'].includes(String(query.period))
      ? String(query.period)
      : 'today';
    const periodStart = new Date(startOfToday);
    if (periodKey === 'week') periodStart.setDate(periodStart.getDate() - 6);
    if (periodKey === 'month') periodStart.setDate(periodStart.getDate() - 29);
    if (periodKey === 'custom' && query.fromDate) periodStart.setTime(new Date(query.fromDate).getTime());
    const periodEnd = periodKey === 'custom' && query.toDate ? new Date(query.toDate) : now;

    const createdInPeriod = { ...parcelScope, createdAt: { $gte: periodStart, $lte: periodEnd } };
    const deliveredInPeriod = {
      ...parcelScope,
      status: ParcelStatus.DELIVERED,
      deliveredAt: { $gte: periodStart, $lte: periodEnd },
    };

    let pickupScope: Record<string, any> = { createdAt: { $gte: periodStart, $lte: periodEnd } };
    if (hubId) {
      const hub = await Hub.findById(hubId).select('district').lean();
      pickupScope = { ...pickupScope, district: (hub as any)?.district ?? '__none__' };
    }

    const [
      totalParcels,
      todayParcels,
      inTransit,
      deliveredToday,
      activeRiders,
      pickupsToday,
      atHubs,
      returnedCount,
    ] = await Promise.all([
      Parcel.countDocuments(parcelScope),
      Parcel.countDocuments(createdInPeriod),
      Parcel.countDocuments({ ...parcelScope, status: { $in: [ParcelStatus.IN_TRANSIT, ParcelStatus.DISPATCHED, ParcelStatus.OUT_FOR_DELIVERY] } }),
      Parcel.countDocuments(deliveredInPeriod),
      hubId
        ? Rider.countDocuments({ hubId, status: { $ne: 'OFFLINE' } })
        : Rider.countDocuments({ status: { $ne: 'OFFLINE' } }),
      PickupRequest.countDocuments(pickupScope),
      Parcel.countDocuments({ ...parcelScope, status: { $in: [ParcelStatus.ARRIVED_HUB, ParcelStatus.SORTED] } }),
      Parcel.countDocuments({ ...parcelScope, status: { $in: [ParcelStatus.RETURN_REQUESTED, ParcelStatus.RETURNED] } }),
    ]);

    // A hub only sees the merchants/hubs it actually serves.
    const totalMerchants = hubId
      ? (await Parcel.distinct('merchantId', { ...parcelScope, merchantId: { $ne: null } })).length
      : await Merchant.countDocuments({ isActive: true });
    const totalHubs = hubId ? (await Hub.countDocuments({ _id: hubId, isActive: true })) : await Hub.countDocuments({ isActive: true });

    const deliveredTotal = await Parcel.countDocuments({ ...parcelScope, status: ParcelStatus.DELIVERED });
    const successRate = totalParcels > 0 ? Math.round((deliveredTotal / totalParcels) * 10000) / 100 : 0;
    const returnRate = totalParcels > 0 ? Math.round((returnedCount / totalParcels) * 10000) / 100 : 0;

    const last7 = new Date(startOfToday);
    last7.setDate(last7.getDate() - 6);
    const last14 = new Date(startOfToday);
    last14.setDate(last14.getDate() - 13);

    const weeklyParcels = await Parcel.aggregate([
      { $match: { ...parcelScope, createdAt: { $gte: last7 } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          parcels: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const weeklyMap: Record<string, number> = {};
    for (const row of weeklyParcels) weeklyMap[row._id] = row.parcels;

    const weekly: Array<{ date: string; parcels: number }> = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(startOfToday);
      d.setDate(d.getDate() - (6 - i));
      const key = d.toISOString().slice(0, 10);
      weekly.push({ date: key, parcels: weeklyMap[key] || 0 });
    }

    const thisWeekParcels = weekly.reduce((s, w) => s + w.parcels, 0);
    const prevWeekParcels = await Parcel.countDocuments({ ...parcelScope, createdAt: { $gte: last14, $lt: last7 } });
    const parcelTrend = prevWeekParcels > 0 ? Math.round(((thisWeekParcels - prevWeekParcels) / prevWeekParcels) * 100) : null;

    const periodLabel = periodKey === 'custom'
      ? `${periodStart.toISOString().slice(0, 10)} → ${periodEnd.toISOString().slice(0, 10)}`
      : periodKey === 'week' ? 'Last 7 days' : periodKey === 'month' ? 'Last 30 days' : 'Today';

    return {
      overview: {
        totalParcels, todayParcels, inTransit, deliveredToday, totalMerchants, activeRiders,
        totalHubs, pickupsToday, atHubs, returnedCount, successRate, returnRate,
      },
      weekly,
      trends: { parcels: parcelTrend },
      scope: { hubId: hubId || null, period: periodKey, fromDate: periodStart.toISOString(), toDate: periodEnd.toISOString() },
      periodLabels: { today: 'Today', week: 'This Week', month: 'This Month', current: periodLabel },
    };
  }

  async getParcelReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };
    if (query.merchantId) filter.merchantId = query.merchantId;

    const statusCounts = await Promise.all(
      Object.values(ParcelStatus).map((status) =>
        Parcel.countDocuments({ ...filter, status }).then((count) => ({ status, count })),
      ),
    );

    const total = statusCounts.reduce((s, sc) => s + sc.count, 0);
    const delivered = statusCounts.find((s) => s.status === ParcelStatus.DELIVERED)?.count || 0;
    const successRate = total > 0 ? Math.round((delivered / total) * 10000) / 100 : 0;

    return { total, statusCounts, successRate };
  }

  async getRiderReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.hubId) filter.hubId = query.hubId;

    const riders = await Rider.find(filter).lean();

    return {
      totalRiders: riders.length,
      verifiedRiders: riders.filter((r: any) => r.isVerified).length,
      activeRiders: riders.filter((r: any) => r.status !== 'OFFLINE').length,
      avgRating: riders.length > 0 ? riders.reduce((s, r: any) => s + r.rating, 0) / riders.length : 0,
      totalDeliveries: riders.reduce((s, r: any) => s + r.totalDeliveries, 0),
    };
  }

  async getMerchantReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.verificationStatus) filter.verificationStatus = query.verificationStatus;

    const merchants = await Merchant.find(filter).lean();

    return {
      totalMerchants: merchants.length,
      verified: merchants.filter((m: any) => m.verificationStatus === 'VERIFIED').length,
      pending: merchants.filter((m: any) => m.verificationStatus === 'PENDING').length,
      active: merchants.filter((m: any) => m.isActive).length,
    };
  }

  async getHubReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.type) filter.type = query.type;
    if (query.district) filter.district = query.district;

    const hubs = await Hub.find(filter).lean();
    const byType: Record<string, number> = {};
    const totalRiders = 0;

    for (const h of hubs as any[]) {
      byType[h.type] = (byType[h.type] || 0) + 1;
    }

    return {
      totalHubs: hubs.length,
      byType,
      totalRiders,
    };
  }

  async getFinanceReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };

    const settlements = await Settlement.find(filter).lean();

    return {
      totalSettlements: settlements.length,
      totalAmount: settlements.reduce((s, stl: any) => s + stl.netAmount, 0),
      pendingSettlements: settlements.filter((s: any) => s.status === 'PENDING').length,
      completedSettlements: settlements.filter((s: any) => s.status === 'COMPLETED').length,
    };
  }

  /**
   * Failed delivery report: failed delivery assignments grouped by reason,
   * with attempt counts and the underlying parcels.
   */
  async getFailedDeliveryReport(query: Record<string, any>) {
    const filter: Record<string, any> = { status: 'FAILED' };
    if (query.fromDate || query.toDate) {
      filter.createdAt = {
        ...(query.fromDate ? { $gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { $lte: new Date(query.toDate) } : {}),
      };
    }
    // Hub scope resolves through the hub's riders (assignments belong to riders).
    if (query.hubId) {
      const riders = await Rider.find({ hubId: query.hubId }).select('_id').lean();
      const ids = riders.map((r: any) => String(r._id));
      filter.riderId = { $in: ids.length > 0 ? ids : ['__none__'] };
    }

    const [assignments, byReasonAgg] = await Promise.all([
      DeliveryAssignment.find(filter).sort({ createdAt: -1 }).limit(1000).lean().then((rows) => rows as any[]),
      DeliveryAssignment.aggregate([
        { $match: filter },
        {
          $group: {
            _id: { $ifNull: ['$failReason', 'UNSPECIFIED'] },
            count: { $sum: 1 },
            attempts: { $sum: { $ifNull: ['$deliveryAttempts', 0] } },
          },
        },
        { $sort: { count: -1 } },
      ]),
    ]);

    const parcelIds = [...new Set(assignments.map((a: any) => String(a.parcelId)))];
    const parcels = parcelIds.length > 0
      ? await Parcel.find({ _id: { $in: parcelIds } })
        .select('trackingNumber merchantId codAmount recipientDistrict')
        .lean() as any[]
      : [];
    const parcelMap: Record<string, any> = {};
    for (const p of parcels) parcelMap[String(p._id)] = p;

    const rows = assignments.map((a: any) => ({
      id: a._id,
      parcelId: a.parcelId,
      trackingNumber: parcelMap[String(a.parcelId)]?.trackingNumber ?? null,
      merchantId: parcelMap[String(a.parcelId)]?.merchantId ?? null,
      riderId: a.riderId,
      status: a.status,
      failReason: a.failReason ?? 'UNSPECIFIED',
      attempts: Number(a.deliveryAttempts || 0),
      deliveredAt: a.deliveredAt ?? null,
      createdAt: a.createdAt ?? null,
    }));

    return {
      total: byReasonAgg.reduce((s, r: any) => s + r.count, 0),
      totalAttempts: byReasonAgg.reduce((s, r: any) => s + Number(r.attempts || 0), 0),
      byReason: byReasonAgg.map((r: any) => ({ reason: r._id, count: r.count, attempts: Number(r.attempts || 0) })),
      rows,
    };
  }

  /**
   * Return report: returns grouped by reason, status and merchant, including
   * the per-return charges that will be deducted from settlements.
   */
  async getReturnReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.fromDate || query.toDate) {
      filter.createdAt = {
        ...(query.fromDate ? { $gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { $lte: new Date(query.toDate) } : {}),
      };
    }

    const [returns, byReasonAgg, byStatusAgg, byMerchantAgg, chargeAgg] = await Promise.all([
      ReturnRequest.find(filter).sort({ createdAt: -1 }).limit(1000).lean().then((rows) => rows as any[]),
      ReturnRequest.aggregate([
        { $match: filter },
        { $group: { _id: '$reason', count: { $sum: 1 }, returnCharges: { $sum: { $ifNull: ['$returnCharge', 0] } } } },
        { $sort: { count: -1 } },
      ]),
      ReturnRequest.aggregate([
        { $match: filter },
        { $group: { _id: '$status', count: { $sum: 1 }, returnCharges: { $sum: { $ifNull: ['$returnCharge', 0] } } } },
        { $sort: { count: -1 } },
      ]),
      ReturnRequest.aggregate([
        { $match: filter },
        { $group: { _id: '$merchantId', count: { $sum: 1 }, returnCharges: { $sum: { $ifNull: ['$returnCharge', 0] } } } },
        { $sort: { count: -1 } },
      ]),
      ReturnRequest.aggregate([
        { $match: { ...filter, returnCharge: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: '$returnCharge' } } },
      ]),
    ]);

    const merchantIds = [...new Set(byMerchantAgg.map((r: any) => String(r._id)).filter(Boolean))];
    const merchants = merchantIds.length > 0
      ? await Merchant.find({ _id: { $in: merchantIds } }).select('companyName').lean() as any[]
      : [];
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[String(m._id)] = m;

    return {
      total: byReasonAgg.reduce((s, r: any) => s + r.count, 0),
      totalReturnCharges: Number((chargeAgg[0] as any)?.total || 0),
      byReason: byReasonAgg.map((r: any) => ({ reason: r._id, count: r.count, returnCharges: Number(r.returnCharges || 0) })),
      byStatus: byStatusAgg.map((r: any) => ({ status: r._id, count: r.count, returnCharges: Number(r.returnCharges || 0) })),
      byMerchant: byMerchantAgg.map((r: any) => ({
        merchantId: r._id,
        merchantName: merchantMap[String(r._id)]?.companyName ?? null,
        count: r.count,
        returnCharges: Number(r.returnCharges || 0),
      })),
      rows: returns.map((r: any) => ({
        id: r._id,
        parcelId: r.parcelId,
        merchantId: r.merchantId,
        reason: r.reason,
        status: r.status,
        returnAction: r.returnAction ?? null,
        refundAmount: r.refundAmount ?? null,
        returnCharge: Number(r.returnCharge || 0),
        createdAt: r.createdAt ?? null,
      })),
    };
  }

  /**
   * Daily COD report: per-day COD collected (delivered parcels), deposited
   * (rider deposits) and the outstanding difference.
   */
  async getCodDailyReport(query: Record<string, any>) {
    const toDate = query.toDate ? new Date(query.toDate) : new Date();
    const fromDate = query.fromDate
      ? new Date(query.fromDate)
      : new Date(toDate.getTime() - 29 * 86_400_000);

    const [collectedAgg, depositedAgg] = await Promise.all([
      Parcel.aggregate([
        { $match: { status: 'DELIVERED', codAmount: { $gt: 0 }, deliveredAt: { $gte: fromDate, $lte: toDate } } },
        {
          $project: {
            day: { $dateToString: { format: '%Y-%m-%d', date: '$deliveredAt' } },
            // Prefer the actual collected amount; fall back for older rows.
            amount: { $ifNull: ['$codCollection', '$codAmount'] },
          },
        },
        { $group: { _id: '$day', collected: { $sum: '$amount' } } },
      ]),
      RiderDeposit.aggregate([
        // Only cash counted and accepted at the hub is "deposited". COLLECTED
        // rows are the rider's liability ledger and PENDING rows are legacy
        // placeholders, so neither may be reported as a handover.
        { $match: { status: { $in: ['VERIFIED', 'APPROVED'] }, createdAt: { $gte: fromDate, $lte: toDate } } },
        { $project: { day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, amount: 1 } },
        { $group: { _id: '$day', deposited: { $sum: '$amount' } } },
      ]),
    ]);

    const collectedMap: Record<string, number> = {};
    for (const row of collectedAgg as any[]) collectedMap[row._id] = Number(row.collected || 0);
    const depositedMap: Record<string, number> = {};
    for (const row of depositedAgg as any[]) depositedMap[row._id] = Number(row.deposited || 0);

    const days = [...new Set([...Object.keys(collectedMap), ...Object.keys(depositedMap)])].sort();
    const rows = days.map((day) => {
      const collected = collectedMap[day] || 0;
      const deposited = depositedMap[day] || 0;
      return { date: day, collected, deposited, outstanding: Math.round((collected - deposited) * 100) / 100 };
    });

    const totalCollected = rows.reduce((s, r) => s + r.collected, 0);
    const totalDeposited = rows.reduce((s, r) => s + r.deposited, 0);

    return {
      totalCollected: Math.round(totalCollected * 100) / 100,
      totalDeposited: Math.round(totalDeposited * 100) / 100,
      totalOutstanding: Math.round((totalCollected - totalDeposited) * 100) / 100,
      rows,
    };
  }

  /**
   * Pickup operations report: volume by status, district and rider, plus
   * attempt/reschedule counts so supervisors can spot failing pickup runs.
   */
  async getPickupReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.fromDate || query.toDate) {
      filter.createdAt = {
        ...(query.fromDate ? { $gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { $lte: new Date(query.toDate) } : {}),
      };
    }
    if (query.hubId) filter.hubId = query.hubId;
    if (query.riderId) filter.assignedTo = query.riderId;

    const [byStatus, byDistrict, byRider, rows] = await Promise.all([
      PickupRequest.aggregate([
        { $match: filter },
        { $group: { _id: '$status', count: { $sum: 1 }, parcels: { $sum: '$totalParcels' }, collected: { $sum: '$collectedParcels' } } },
        { $sort: { count: -1 } },
      ]),
      PickupRequest.aggregate([
        { $match: filter },
        { $group: { _id: '$district', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      PickupRequest.aggregate([
        { $match: { ...filter, assignedTo: { $ne: null } } },
        {
          $group: {
            _id: '$assignedTo',
            count: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
            attempts: { $sum: { $size: { $ifNull: ['$attempts', []] } } },
            reschedules: { $sum: { $ifNull: ['$rescheduleCount', 0] } },
            parcels: { $sum: '$totalParcels' },
          },
        },
        { $sort: { count: -1 } },
      ]),
      PickupRequest.find(filter).sort({ createdAt: -1 }).limit(1000).lean().then((r) => r as any[]),
    ]);

    const riderIds = byRider.map((r: any) => String(r._id)).filter(Boolean);
    const riders = riderIds.length > 0
      ? await Rider.find({ _id: { $in: riderIds } }).select('name phone').lean() as any[]
      : [];
    const riderMap: Record<string, any> = {};
    for (const r of riders) riderMap[String(r._id)] = r;

    return {
      total: byStatus.reduce((s: number, r: any) => s + Number(r.count || 0), 0),
      totalParcels: byStatus.reduce((s: number, r: any) => s + Number(r.parcels || 0), 0),
      totalCollected: byStatus.reduce((s: number, r: any) => s + Number(r.collected || 0), 0),
      byStatus: byStatus.map((r: any) => ({ status: r._id, count: r.count, parcels: r.parcels, collected: r.collected })),
      byDistrict: byDistrict.map((r: any) => ({ district: r._id, count: r.count })),
      byRider: byRider.map((r: any) => ({
        riderId: r._id,
        riderName: riderMap[String(r._id)]?.name ?? null,
        count: r.count,
        completed: r.completed,
        attempts: r.attempts,
        reschedules: r.reschedules,
        parcels: r.parcels,
      })),
      rows: rows.map((p: any) => ({
        id: p._id,
        requestNumber: p.requestNumber,
        status: p.status,
        merchantId: p.merchantId ?? null,
        riderId: p.assignedTo ?? null,
        district: p.district,
        pickupDate: p.pickupDate,
        parcels: p.totalParcels,
        collectedParcels: p.collectedParcels,
        attempts: Array.isArray(p.attempts) ? p.attempts.length : 0,
        rescheduleCount: p.rescheduleCount ?? 0,
        createdAt: p.createdAt ?? null,
        completedAt: p.completedAt ?? null,
      })),
    };
  }

  /**
   * Rider cash handover report: deposit status totals, per-rider position and
   * the COD still held by riders (collected but not yet verified at a hub).
   */
  async getCashHandoverReport(query: Record<string, any>) {
    const dateFilter: Record<string, any> = {};
    if (query.fromDate || query.toDate) {
      dateFilter.createdAt = {
        ...(query.fromDate ? { $gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { $lte: new Date(query.toDate) } : {}),
      };
    }
    if (query.hubId) dateFilter.hubId = query.hubId;
    if (query.riderId) dateFilter.riderId = query.riderId;

    const [byStatus, byRider, outstanding, rows] = await Promise.all([
      RiderDeposit.aggregate([
        { $match: dateFilter },
        { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
        { $sort: { amount: -1 } },
      ]),
      RiderDeposit.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: '$riderId',
            deposits: { $sum: 1 },
            total: { $sum: '$amount' },
            verified: { $sum: { $cond: [{ $eq: ['$status', 'VERIFIED'] }, '$amount', 0] } },
            approved: { $sum: { $cond: [{ $eq: ['$status', 'APPROVED'] }, '$amount', 0] } },
            pending: { $sum: { $cond: [{ $in: ['$status', ['COLLECTED', 'DEPOSIT_PENDING', 'PENDING']] }, '$amount', 0] } },
            rejected: { $sum: { $cond: [{ $eq: ['$status', 'REJECTED'] }, '$amount', 0] } },
          },
        },
        { $sort: { total: -1 } },
      ]),
      Parcel.aggregate([
        { $match: { codStatus: { $in: ['COLLECTED', 'DEPOSIT_PENDING'] }, codAmount: { $gt: 0 } } },
        { $group: { _id: '$deliveryAssignedTo', amount: { $sum: { $ifNull: ['$codCollection', '$codAmount'] } }, parcels: { $sum: 1 } } },
        { $sort: { amount: -1 } },
      ]),
      RiderDeposit.find(dateFilter).sort({ createdAt: -1 }).limit(1000).lean().then((r) => r as any[]),
    ]);

    const riderIds = [...new Set([...byRider, ...outstanding].map((r: any) => String(r._id)).filter(Boolean))];
    const riders = riderIds.length > 0
      ? await Rider.find({ _id: { $in: riderIds } }).select('name phone hubId').lean() as any[]
      : [];
    const riderMap: Record<string, any> = {};
    for (const r of riders) riderMap[String(r._id)] = r;

    const num = (v: any) => Math.round(Number(v || 0) * 100) / 100;
    const sumStatus = (statuses: string[]) => num(byStatus.filter((s: any) => statuses.includes(s._id)).reduce((t: number, s: any) => t + Number(s.amount || 0), 0));

    return {
      totalDeposits: byStatus.reduce((s: number, r: any) => s + Number(r.count || 0), 0),
      totalAmount: num(byStatus.reduce((s: number, r: any) => s + Number(r.amount || 0), 0)),
      verifiedAmount: sumStatus(['VERIFIED', 'APPROVED']),
      pendingAmount: sumStatus(['COLLECTED', 'DEPOSIT_PENDING', 'PENDING']),
      rejectedAmount: sumStatus(['REJECTED']),
      byStatus: byStatus.map((r: any) => ({ status: r._id, count: r.count, amount: num(r.amount) })),
      byRider: byRider.map((r: any) => ({
        riderId: r._id,
        riderName: riderMap[String(r._id)]?.name ?? null,
        deposits: r.deposits,
        total: num(r.total),
        verified: num(r.verified),
        approved: num(r.approved),
        pending: num(r.pending),
        rejected: num(r.rejected),
      })),
      outstandingByRider: outstanding.map((r: any) => ({
        riderId: r._id,
        riderName: riderMap[String(r._id)]?.name ?? null,
        hubId: riderMap[String(r._id)]?.hubId ?? null,
        parcels: r.parcels,
        amount: num(r.amount),
      })),
      rows: rows.map((d: any) => ({
        id: d._id,
        depositNumber: d.depositNumber,
        riderId: d.riderId,
        riderName: riderMap[String(d.riderId)]?.name ?? null,
        amount: num(d.amount),
        status: d.status,
        method: d.method ?? null,
        createdAt: d.createdAt ?? null,
        verifiedAt: d.verifiedAt ?? null,
      })),
    };
  }

  /** Merchant settlement report: payable, paid and outstanding by merchant. */
  async getSettlementReport(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.fromDate || query.toDate) {
      filter.createdAt = {
        ...(query.fromDate ? { $gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { $lte: new Date(query.toDate) } : {}),
      };
    }
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.status) filter.status = query.status;

    const [byStatus, byMerchant, rows] = await Promise.all([
      Settlement.aggregate([
        { $match: filter },
        { $group: { _id: '$status', count: { $sum: 1 }, net: { $sum: '$netAmount' }, cod: { $sum: '$totalCodAmount' } } },
        { $sort: { net: -1 } },
      ]),
      Settlement.aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$merchantId',
            settlements: { $sum: 1 },
            net: { $sum: '$netAmount' },
            paid: { $sum: { $cond: [{ $in: ['$status', ['PAID', 'COMPLETED']] }, '$netAmount', 0] } },
            pending: { $sum: { $cond: [{ $in: ['$status', ['PENDING', 'APPROVED', 'PROCESSING']] }, '$netAmount', 0] } },
          },
        },
        { $sort: { net: -1 } },
      ]),
      Settlement.find(filter).sort({ createdAt: -1 }).limit(1000).lean().then((r) => r as any[]),
    ]);

    const merchantIds = byMerchant.map((m: any) => String(m._id)).filter(Boolean);
    const merchants = merchantIds.length > 0
      ? await Merchant.find({ _id: { $in: merchantIds } }).select('companyName phone').lean() as any[]
      : [];
    const merchantMap: Record<string, any> = {};
    for (const m of merchants) merchantMap[String(m._id)] = m;

    const num = (v: any) => Math.round(Number(v || 0) * 100) / 100;
    return {
      totalSettlements: byStatus.reduce((s: number, r: any) => s + Number(r.count || 0), 0),
      totalNet: num(byStatus.reduce((s: number, r: any) => s + Number(r.net || 0), 0)),
      totalCod: num(byStatus.reduce((s: number, r: any) => s + Number(r.cod || 0), 0)),
      totalPaid: num(byStatus.filter((r: any) => ['PAID', 'COMPLETED'].includes(r._id)).reduce((s: number, r: any) => s + Number(r.net || 0), 0)),
      totalPending: num(byStatus.filter((r: any) => ['PENDING', 'APPROVED', 'PROCESSING'].includes(r._id)).reduce((s: number, r: any) => s + Number(r.net || 0), 0)),
      byStatus: byStatus.map((r: any) => ({ status: r._id, count: r.count, net: num(r.net), cod: num(r.cod) })),
      byMerchant: byMerchant.map((r: any) => ({
        merchantId: r._id,
        merchantName: merchantMap[String(r._id)]?.companyName ?? null,
        settlements: r.settlements,
        net: num(r.net),
        paid: num(r.paid),
        pending: num(r.pending),
      })),
      rows: rows.map((s: any) => ({
        id: s._id,
        settlementNumber: s.settlementNumber,
        merchantId: s.merchantId,
        merchantName: merchantMap[String(s.merchantId)]?.companyName ?? null,
        totalParcels: s.totalParcels,
        totalCodAmount: num(s.totalCodAmount),
        netAmount: num(s.netAmount),
        status: s.status,
        paymentReference: s.paymentReference ?? null,
        periodStart: s.periodStart,
        periodEnd: s.periodEnd,
        createdAt: s.createdAt ?? null,
      })),
    };
  }

  /** In-flight parcels grouped by status, hub and age bucket. */
  async getPendingShipmentsReport(query: Record<string, any>) {
    const now = new Date();
    const terminal = [ParcelStatus.DELIVERED, ParcelStatus.RETURNED, ParcelStatus.CANCELLED];
    const filter: Record<string, any> = { status: { $nin: terminal } };
    if (query.hubId) filter.currentHubId = query.hubId;
    if (query.status) filter.status = query.status;

    const [byStatus, byHub, aging, rows] = await Promise.all([
      Parcel.aggregate([
        { $match: filter },
        { $group: { _id: '$status', count: { $sum: 1 }, cod: { $sum: '$codAmount' } } },
        { $sort: { count: -1 } },
      ]),
      Parcel.aggregate([
        { $match: filter },
        { $group: { _id: '$currentHubId', count: { $sum: 1 }, cod: { $sum: '$codAmount' } } },
        { $sort: { count: -1 } },
      ]),
      Parcel.aggregate([
        { $match: filter },
        {
          $project: {
            ageDays: { $divide: [{ $subtract: [now, '$createdAt'] }, 86_400_000] },
          },
        },
        {
          $bucket: {
            groupBy: '$ageDays',
            boundaries: [0, 1, 3, 7, 15, 1_000_000],
            default: 'unknown',
            output: { count: { $sum: 1 } },
          },
        },
      ]),
      Parcel.find(filter)
        .select('trackingNumber status currentHubId deliveryAssignedTo merchantId codAmount slaPickupDueAt slaDeliveryDueAt slaBreached createdAt')
        .sort({ createdAt: 1 })
        .limit(1000)
        .lean()
        .then((r) => r as any[]),
    ]);

    const hubIds = byHub.map((h: any) => String(h._id)).filter((id) => id !== 'null' && id !== 'undefined');
    const hubs = hubIds.length > 0
      ? await Hub.find({ _id: { $in: hubIds } }).select('name code').lean() as any[]
      : [];
    const hubMap: Record<string, any> = {};
    for (const h of hubs) hubMap[String(h._id)] = h;

    const ageBuckets = (['0-1d', '1-3d', '3-7d', '7-15d', '15d+'] as const).map((label, index) => {
      const bucket = aging.find((b: any) => b._id === [0, 1, 3, 7, 15][index]);
      return { bucket: label, count: Number(bucket?.count || 0) };
    });

    return {
      total: byStatus.reduce((s: number, r: any) => s + Number(r.count || 0), 0),
      totalCodAtRisk: Math.round(byStatus.reduce((s: number, r: any) => s + Number(r.cod || 0), 0) * 100) / 100,
      byStatus: byStatus.map((r: any) => ({ status: r._id, count: r.count, cod: Number(r.cod || 0) })),
      byHub: byHub.map((r: any) => ({
        hubId: r._id,
        hubName: r._id ? (hubMap[String(r._id)]?.name ?? null) : null,
        count: r.count,
        cod: Number(r.cod || 0),
      })),
      aging: ageBuckets,
      rows: rows.map((p: any) => ({
        id: p._id,
        trackingNumber: p.trackingNumber,
        status: p.status,
        hubId: p.currentHubId ?? null,
        hubName: p.currentHubId ? (hubMap[String(p.currentHubId)]?.name ?? null) : null,
        riderId: p.deliveryAssignedTo ?? null,
        merchantId: p.merchantId ?? null,
        codAmount: Number(p.codAmount || 0),
        ageHours: p.createdAt ? Math.floor((now.getTime() - new Date(p.createdAt).getTime()) / 3_600_000) : null,
        slaBreached: Boolean(p.slaBreached),
        createdAt: p.createdAt ?? null,
      })),
    };
  }

  /**
   * SLA / overdue report: pickup and delivery deadline breaches, hub-stuck
   * parcels and the oldest overdue rows for supervisor follow-up.
   */
  async getOverdueShipmentsReport(query: Record<string, any>) {
    const now = new Date();
    const terminal = [ParcelStatus.DELIVERED, ParcelStatus.RETURNED, ParcelStatus.CANCELLED];
    const overdueConditions: Record<string, any>[] = [
      { slaPickupDueAt: { $lt: now } },
      { slaDeliveryDueAt: { $lt: now } },
      { slaBreached: true },
    ];
    const filter: Record<string, any> = {
      status: { $nin: terminal },
      $or: overdueConditions,
    };
    if (query.hubId) filter.currentHubId = query.hubId;
    if (query.riderId) filter.deliveryAssignedTo = query.riderId;

    const [byHub, byRider, rows] = await Promise.all([
      Parcel.aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$currentHubId',
            count: { $sum: 1 },
            pickupOverdue: { $sum: { $cond: [{ $lt: ['$slaPickupDueAt', now] }, 1, 0] } },
            deliveryOverdue: { $sum: { $cond: [{ $lt: ['$slaDeliveryDueAt', now] }, 1, 0] } },
          },
        },
        { $sort: { count: -1 } },
      ]),
      Parcel.aggregate([
        { $match: { ...filter, deliveryAssignedTo: { $ne: null } } },
        { $group: { _id: '$deliveryAssignedTo', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Parcel.find(filter)
        .select('trackingNumber status currentHubId deliveryAssignedTo merchantId codAmount slaPickupDueAt slaDeliveryDueAt slaBreached updatedAt')
        .sort({ slaDeliveryDueAt: 1, slaPickupDueAt: 1 })
        .limit(1000)
        .lean()
        .then((r) => r as any[]),
    ]);

    const hubIds = byHub.map((h: any) => String(h._id)).filter((id) => id !== 'null' && id !== 'undefined');
    const hubs = hubIds.length > 0
      ? await Hub.find({ _id: { $in: hubIds } }).select('name code').lean() as any[]
      : [];
    const hubMap: Record<string, any> = {};
    for (const h of hubs) hubMap[String(h._id)] = h;

    const riderIds = byRider.map((r: any) => String(r._id)).filter(Boolean);
    const riders = riderIds.length > 0
      ? await Rider.find({ _id: { $in: riderIds } }).select('name phone').lean() as any[]
      : [];
    const riderMap: Record<string, any> = {};
    for (const r of riders) riderMap[String(r._id)] = r;

    const hoursOver = (due?: Date | null) => (due ? Math.max(0, Math.floor((now.getTime() - new Date(due).getTime()) / 3_600_000)) : 0);
    const enriched = rows.map((p: any) => ({
      id: p._id,
      trackingNumber: p.trackingNumber,
      status: p.status,
      hubId: p.currentHubId ?? null,
      hubName: p.currentHubId ? (hubMap[String(p.currentHubId)]?.name ?? null) : null,
      riderId: p.deliveryAssignedTo ?? null,
      riderName: p.deliveryAssignedTo ? (riderMap[String(p.deliveryAssignedTo)]?.name ?? null) : null,
      merchantId: p.merchantId ?? null,
      codAmount: Number(p.codAmount || 0),
      pickupDueAt: p.slaPickupDueAt ?? null,
      deliveryDueAt: p.slaDeliveryDueAt ?? null,
      pickupOverdueHours: hoursOver(p.slaPickupDueAt),
      deliveryOverdueHours: hoursOver(p.slaDeliveryDueAt),
      slaBreached: Boolean(p.slaBreached),
    }));

    return {
      total: enriched.length,
      pickupOverdue: enriched.filter((p) => p.pickupOverdueHours > 0).length,
      deliveryOverdue: enriched.filter((p) => p.deliveryOverdueHours > 0).length,
      oldestOverdueHours: enriched.reduce((max, p) => Math.max(max, p.pickupOverdueHours, p.deliveryOverdueHours), 0),
      byHub: byHub.map((r: any) => ({
        hubId: r._id,
        hubName: r._id ? (hubMap[String(r._id)]?.name ?? null) : null,
        count: r.count,
        pickupOverdue: r.pickupOverdue,
        deliveryOverdue: r.deliveryOverdue,
      })),
      byRider: byRider.map((r: any) => ({
        riderId: r._id,
        riderName: riderMap[String(r._id)]?.name ?? null,
        count: r.count,
      })),
      rows: enriched,
    };
  }

  async listReports(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.type) filter.type = query.type;

    const [data, total] = await Promise.all([
      Report.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Report.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async exportParcelsCSV(query: Record<string, any>): Promise<string> {
    const filter: Record<string, any> = {};
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.status) filter.status = query.status;

    const parcels = await Parcel.find(filter)
      .sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return toCsv(
      ['Tracking Number', 'Status', 'Recipient Name', 'Recipient Phone', 'Recipient District', 'Weight (kg)', 'COD Amount', 'Delivery Charge', 'Total Charge', 'Created At', 'Delivered At'],
      parcels.map((p) => [
        p.trackingNumber, p.status, p.recipientName, p.recipientPhone, p.recipientDistrict,
        p.weight, p.codAmount, p.deliveryCharge || 0, p.totalCharge || 0,
        p.createdAt ? new Date(p.createdAt).toISOString() : '', p.deliveredAt ? new Date(p.deliveredAt).toISOString() : '',
      ]),
    );
  }

  async exportRidersCSV(query: Record<string, any>): Promise<string> {
    const filter: Record<string, any> = {};
    if (query.hubId) filter.hubId = query.hubId;

    const riders = await Rider.find(filter).sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return toCsv(
      ['Name', 'Phone', 'Hub ID', 'Status', 'Rating', 'Total Deliveries', 'Total Earnings', 'Verified', 'Created At'],
      riders.map((r) => [
        r.name, r.phone, r.hubId, r.status, r.rating, r.totalDeliveries, r.totalEarnings,
        r.isVerified ? 'Yes' : 'No', r.createdAt ? new Date(r.createdAt).toISOString() : '',
      ]),
    );
  }

  async exportMerchantsCSV(query: Record<string, any>): Promise<string> {
    const filter: Record<string, any> = {};
    if (query.verificationStatus) filter.verificationStatus = query.verificationStatus;

    const merchants = await Merchant.find(filter).sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return toCsv(
      ['Company Name', 'Phone', 'Email', 'District', 'Verification', 'Active', 'Created At'],
      merchants.map((m) => [
        m.companyName, m.phone, m.email, m.district, m.verificationStatus,
        m.isActive ? 'Yes' : 'No', m.createdAt ? new Date(m.createdAt).toISOString() : '',
      ]),
    );
  }

  async exportSettlementsCSV(query: Record<string, any>): Promise<string> {
    const filter: Record<string, any> = {};
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.status) filter.status = query.status;

    const settlements = await Settlement.find(filter)
      .sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return toCsv(
      ['Settlement Number', 'Merchant ID', 'Status', 'Parcels', 'COD Amount', 'Delivery Charge', 'COD Fee', 'VAT', 'Net Amount', 'Period Start', 'Period End'],
      settlements.map((s) => [
        s.settlementNumber, s.merchantId, s.status, s.totalParcels, s.totalCodAmount,
        s.totalDeliveryCharge, s.totalCodFee, s.totalVat, s.netAmount,
        new Date(s.periodStart).toISOString(), new Date(s.periodEnd).toISOString(),
      ]),
    );
  }

  async exportDepositsCSV(query: Record<string, any>): Promise<string> {
    const filter: Record<string, any> = {};
    if (query.riderId) filter.riderId = query.riderId;
    if (query.status) filter.status = query.status;

    const deposits = await RiderDeposit.find(filter)
      .sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return toCsv(
      ['Deposit Number', 'Rider ID', 'Amount', 'Status', 'Note', 'Created At', 'Approved At'],
      deposits.map((d) => [
        d.depositNumber, d.riderId, d.amount, d.status, d.note || '',
        d.createdAt ? new Date(d.createdAt).toISOString() : '',
        d.approvedAt ? new Date(d.approvedAt).toISOString() : '',
      ]),
    );
  }

  async exportFailedDeliveriesCSV(query: Record<string, any>): Promise<string> {
    const report = await this.getFailedDeliveryReport(query);
    return toCsv(
      ['Assignment ID', 'Tracking Number', 'Merchant ID', 'Rider ID', 'Fail Reason', 'Attempts', 'Created At'],
      report.rows.map((r: any) => [
        r.id, r.trackingNumber || '', r.merchantId || '', r.riderId, r.failReason, r.attempts,
        r.createdAt ? new Date(r.createdAt).toISOString() : '',
      ]),
    );
  }

  async exportReturnsCSV(query: Record<string, any>): Promise<string> {
    const report = await this.getReturnReport(query);
    return toCsv(
      ['Return ID', 'Parcel ID', 'Merchant ID', 'Reason', 'Status', 'Return Action', 'Refund Amount', 'Return Charge', 'Created At'],
      report.rows.map((r: any) => [
        r.id, r.parcelId, r.merchantId || '', r.reason, r.status, r.returnAction || '',
        r.refundAmount ?? 0, r.returnCharge, r.createdAt ? new Date(r.createdAt).toISOString() : '',
      ]),
    );
  }

  async exportCodDailyCSV(query: Record<string, any>): Promise<string> {
    const report = await this.getCodDailyReport(query);
    return toCsv(
      ['Date', 'COD Collected', 'COD Deposited', 'Outstanding'],
      report.rows.map((r: any) => [r.date, r.collected, r.deposited, r.outstanding]),
    );
  }

  async exportParcelsXlsx(query: Record<string, any>): Promise<Buffer> {
    const filter: Record<string, any> = {};
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.status) filter.status = query.status;

    const parcels = await Parcel.find(filter)
      .sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return buildXlsx(
      'Parcels',
      ['Tracking Number', 'Status', 'Recipient Name', 'Recipient Phone', 'Recipient District', 'Weight (kg)', 'COD Amount', 'Delivery Charge', 'Total Charge', 'Created At', 'Delivered At'],
      parcels.map((p) => [
        p.trackingNumber, p.status, p.recipientName, p.recipientPhone, p.recipientDistrict,
        p.weight, p.codAmount, p.deliveryCharge || 0, p.totalCharge || 0,
        p.createdAt ? new Date(p.createdAt).toISOString() : '', p.deliveredAt ? new Date(p.deliveredAt).toISOString() : '',
      ]),
    );
  }

  async exportRidersXlsx(query: Record<string, any>): Promise<Buffer> {
    const filter: Record<string, any> = {};
    if (query.hubId) filter.hubId = query.hubId;

    const riders = await Rider.find(filter).sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return buildXlsx(
      'Riders',
      ['Name', 'Phone', 'Hub ID', 'Status', 'Rating', 'Total Deliveries', 'Total Earnings', 'Verified', 'Created At'],
      riders.map((r) => [
        r.name, r.phone, r.hubId, r.status, r.rating, r.totalDeliveries, r.totalEarnings,
        r.isVerified ? 'Yes' : 'No', r.createdAt ? new Date(r.createdAt).toISOString() : '',
      ]),
    );
  }

  async exportMerchantsXlsx(query: Record<string, any>): Promise<Buffer> {
    const filter: Record<string, any> = {};
    if (query.verificationStatus) filter.verificationStatus = query.verificationStatus;

    const merchants = await Merchant.find(filter).sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return buildXlsx(
      'Merchants',
      ['Company Name', 'Phone', 'Email', 'District', 'Verification', 'Active', 'Created At'],
      merchants.map((m) => [
        m.companyName, m.phone, m.email, m.district, m.verificationStatus,
        m.isActive ? 'Yes' : 'No', m.createdAt ? new Date(m.createdAt).toISOString() : '',
      ]),
    );
  }

  async exportSettlementsXlsx(query: Record<string, any>): Promise<Buffer> {
    const filter: Record<string, any> = {};
    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.status) filter.status = query.status;

    const settlements = await Settlement.find(filter)
      .sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return buildXlsx(
      'Settlements',
      ['Settlement Number', 'Merchant ID', 'Status', 'Parcels', 'COD Amount', 'Delivery Charge', 'COD Fee', 'VAT', 'Net Amount', 'Period Start', 'Period End'],
      settlements.map((s) => [
        s.settlementNumber, s.merchantId, s.status, s.totalParcels, s.totalCodAmount,
        s.totalDeliveryCharge, s.totalCodFee, s.totalVat, s.netAmount,
        new Date(s.periodStart).toISOString(), new Date(s.periodEnd).toISOString(),
      ]),
    );
  }

  async exportDepositsXlsx(query: Record<string, any>): Promise<Buffer> {
    const filter: Record<string, any> = {};
    if (query.riderId) filter.riderId = query.riderId;
    if (query.status) filter.status = query.status;

    const deposits = await RiderDeposit.find(filter)
      .sort({ createdAt: -1 }).limit(10000).lean() as any[];

    return buildXlsx(
      'Rider Deposits',
      ['Deposit Number', 'Rider ID', 'Amount', 'Status', 'Note', 'Created At', 'Approved At'],
      deposits.map((d) => [
        d.depositNumber, d.riderId, d.amount, d.status, d.note || '',
        d.createdAt ? new Date(d.createdAt).toISOString() : '',
        d.approvedAt ? new Date(d.approvedAt).toISOString() : '',
      ]),
    );
  }

  async exportSummaryPdf(query: Record<string, any>): Promise<Buffer> {
    // Same parcel status counts the parcel report / KPI use
    const filter: Record<string, any> = {};
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };

    const statusCounts = await Promise.all(
      Object.values(ParcelStatus).map((status) =>
        Parcel.countDocuments({ ...filter, status }).then((count) => ({ status, count })),
      ),
    );
    const totalParcels = statusCounts.reduce((s, sc) => s + sc.count, 0);
    const delivered = statusCounts.find((s) => s.status === ParcelStatus.DELIVERED)?.count || 0;
    const successRate = totalParcels > 0 ? Math.round((delivered / totalParcels) * 10000) / 100 : 0;

    // Settlements the same way getFinanceReport aggregates them
    const settlements = await Settlement.find(filter).lean() as any[];
    const totalSettlementAmount = settlements.reduce((s, stl) => s + (stl.netAmount || 0), 0);
    const pendingSettlements = settlements.filter((s) => s.status === 'PENDING').length;
    const completedSettlements = settlements.filter((s) => s.status === 'COMPLETED').length;

    // Rider deposits the same source the deposits export uses
    const deposits = await RiderDeposit.find(filter).lean() as any[];
    const totalDepositAmount = deposits
      .filter((d) => d.status !== 'REJECTED')
      .reduce((s, d) => s + (d.amount || 0), 0);
    const pendingDeposits = deposits.filter((d) => d.status === 'PENDING').length;

    const fmt = (n: number) => (Number(n) || 0).toFixed(2);

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595.28, 841.89]); // A4
    const helv = await pdf.embedFont(StandardFonts.Helvetica);
    const helvBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const pageWidth = 595.28;
    const marginX = 50;
    const dark = rgb(0.07, 0.07, 0.07);
    const muted = rgb(0.35, 0.35, 0.35);
    const brand = rgb(0.05, 0.25, 0.45);
    const right = (text: string, font: any, size: number) => pageWidth - marginX - textWidth(text, font, size);

    let y = 790;

    drawTextLine(page, 'Cross Cart BD — Operations & Finance Summary', marginX, y, helvBold, 18, brand);
    y -= 16;
    drawTextLine(page, `Generated: ${new Date().toLocaleString('en-GB')}`, marginX, y, helv, 10, muted);
    y -= 26;
    page.drawLine({ start: { x: marginX, y }, end: { x: pageWidth - marginX, y }, thickness: 2, color: dark });

    // Parcels by status
    y -= 32;
    drawTextLine(page, 'Parcels', marginX, y, helvBold, 13, dark);
    y -= 20;
    for (const sc of statusCounts) {
      const countStr = String(sc.count);
      drawTextLine(page, sc.status, marginX + 10, y, helv, 11, dark);
      drawTextLine(page, countStr, right(countStr, helv, 11), y, helv, 11, dark);
      y -= 16;
    }
    y -= 2;
    page.drawLine({ start: { x: marginX, y }, end: { x: pageWidth - marginX, y }, thickness: 1, color: rgb(0.85, 0.85, 0.85) });
    y -= 20;
    drawTextLine(page, `Total parcels: ${totalParcels}`, marginX, y, helvBold, 12, dark);
    y -= 16;
    drawTextLine(page, `Delivered: ${delivered} (success rate ${fmt(successRate)}%)`, marginX, y, helv, 11, muted);

    // Settlements
    y -= 36;
    drawTextLine(page, 'Settlements', marginX, y, helvBold, 13, dark);
    y -= 20;
    const settlementLines: Array<[string, string]> = [
      ['Total settlements', String(settlements.length)],
      ['Pending', String(pendingSettlements)],
      ['Completed', String(completedSettlements)],
      ['Total settled amount (BDT)', fmt(totalSettlementAmount)],
    ];
    for (const [label, value] of settlementLines) {
      drawTextLine(page, label, marginX + 10, y, helv, 11, dark);
      drawTextLine(page, value, right(value, helv, 11), y, helv, 11, dark);
      y -= 16;
    }

    // Rider deposits
    y -= 20;
    drawTextLine(page, 'Rider Deposits', marginX, y, helvBold, 13, dark);
    y -= 20;
    const depositLines: Array<[string, string]> = [
      ['Total deposits', String(deposits.length)],
      ['Pending', String(pendingDeposits)],
      ['Total deposit amount (BDT)', fmt(totalDepositAmount)],
    ];
    for (const [label, value] of depositLines) {
      drawTextLine(page, label, marginX + 10, y, helv, 11, dark);
      drawTextLine(page, value, right(value, helv, 11), y, helv, 11, dark);
      y -= 16;
    }

    // Footer
    page.drawLine({ start: { x: marginX, y: 70 }, end: { x: pageWidth - marginX, y: 70 }, thickness: 1, color: rgb(0.85, 0.85, 0.85) });
    drawTextLine(page, 'Thank you for choosing Cross Cart BD', marginX, 55, helv, 10, muted);
    drawTextLine(page, 'Cross Cart Bangladesh - Enterprise Courier & Logistics', marginX, 42, helv, 8, muted);

    const bytes = await pdf.save();
    return Buffer.from(bytes);
  }

  /**
   * Hub-scoped operational summary consumed by the hub panel Reports page.
   * Hub roles are always pinned to their own hub; admins must pass hubId.
   */
  async hubSummary(query: Record<string, any>, actor: AuthUser) {
    const now = new Date();
    const isHubActor = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    const hubId = isHubActor ? (actor.hubId ?? '__none__') : (query.hubId || undefined);
    if (!hubId) throw new BadRequestError('hubId is required');

    const hub = await Hub.findById(hubId).lean();
    if (!hub) throw new NotFoundError('Hub not found');

    const periodKey = ['today', 'week', 'month', 'custom'].includes(String(query.period)) ? String(query.period) : 'week';
    let periodStart: Date | undefined;
    if (periodKey === 'today') {
      periodStart = new Date(now);
      periodStart.setHours(0, 0, 0, 0);
    } else if (periodKey === 'month') {
      periodStart = new Date(now);
      periodStart.setDate(now.getDate() - 30);
    } else if (periodKey === 'custom' && query.fromDate) {
      periodStart = new Date(query.fromDate);
    } else {
      periodStart = new Date(now);
      periodStart.setDate(now.getDate() - 7);
    }
    const periodEnd = periodKey === 'custom' && query.toDate ? new Date(query.toDate) : undefined;

    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    // ===== Parcels currently held at this hub =====
    const statusRows = await Parcel.aggregate([
      { $match: { currentHubId: hubId, deletedAt: null } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    const parcelCounts: Record<string, number> = {};
    let onHand = 0;
    for (const row of statusRows) {
      parcelCounts[row._id] = row.count;
      onHand += row.count;
    }
    const [arrivalsToday, outboundToday] = await Promise.all([
      ScanHistory.countDocuments({ hubId, scanType: 'INBOUND', createdAt: { $gte: startOfToday } }),
      ScanHistory.countDocuments({ hubId, scanType: 'OUTBOUND', createdAt: { $gte: startOfToday } }),
    ]);

    // ===== Deliveries via this hub's riders =====
    const riders = await Rider.find({ hubId }).select('_id').lean();
    const riderIds = riders.map((r: any) => r._id);
    const deliveryMatch: Record<string, any> = riderIds.length > 0 ? { riderId: { $in: riderIds } } : { riderId: '__none__' };
    const [deliveryRows, deliveredToday] = await Promise.all([
      DeliveryAssignment.aggregate([
        { $match: deliveryMatch },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      DeliveryAssignment.countDocuments({ ...deliveryMatch, status: 'DELIVERED', deliveredAt: { $gte: startOfToday } }),
    ]);
    const deliveryCounts: Record<string, number> = {};
    let deliveryTotal = 0;
    for (const row of deliveryRows) {
      deliveryCounts[row._id] = row.count;
      deliveryTotal += row.count;
    }

    // ===== Pickups scoped to the hub's district merchants (mirrors pickups module) =====
    const merch = (hub as any).district
      ? await Merchant.find({ district: (hub as any).district }).select('_id').lean()
      : [];
    const merchantIds = merch.map((m: any) => m._id);
    const pickupRows = merchantIds.length > 0
      ? await PickupRequest.aggregate([{ $match: { merchantId: { $in: merchantIds } } }, { $group: { _id: '$status', count: { $sum: 1 } } }])
      : [];
    const pickupCounts: Record<string, number> = {};
    let pickupTotal = 0;
    for (const row of pickupRows) {
      pickupCounts[row._id] = row.count;
      pickupTotal += row.count;
    }

    // ===== COD =====
    const deliveredInRange = await DeliveryAssignment.find({
      ...deliveryMatch,
      status: 'DELIVERED',
      ...(periodStart || periodEnd ? { deliveredAt: { ...(periodStart ? { $gte: periodStart } : {}), ...(periodEnd ? { $lte: periodEnd } : {}) } } : {}),
    }).select('parcelId').lean();
    const deliveredParcelIds = [...new Set(deliveredInRange.map((d: any) => d.parcelId))];
    const [codDueAgg, codCollectedAgg, codDepositedAgg] = await Promise.all([
      Parcel.aggregate([
        { $match: { currentHubId: hubId, deletedAt: null, codAmount: { $gt: 0 } } },
        { $group: { _id: null, s: { $sum: '$codAmount' } } },
      ]),
      Parcel.aggregate([
        { $match: { _id: { $in: deliveredParcelIds.length > 0 ? deliveredParcelIds : ['__none__'] }, codAmount: { $gt: 0 } } },
        { $group: { _id: null, s: { $sum: '$codAmount' } } },
      ]),
      RiderDeposit.aggregate([
        { $match: { riderId: { $in: riderIds.length > 0 ? riderIds : ['__none__'] }, status: { $ne: 'REJECTED' }, ...(periodStart || periodEnd ? { createdAt: { ...(periodStart ? { $gte: periodStart } : {}), ...(periodEnd ? { $lte: periodEnd } : {}) } } : {}) } },
        { $group: { _id: null, s: { $sum: '$amount' } } },
      ]),
    ]);

    // ===== Manifests touching this hub =====
    const manifestRows = await Manifest.aggregate([
      { $match: { $or: [{ sourceHubId: hubId }, { destinationHubId: hubId }] } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    const manifestCounts: Record<string, number> = {};
    let manifestTotal = 0;
    for (const row of manifestRows) {
      manifestCounts[row._id] = row.count;
      manifestTotal += row.count;
    }

    // ===== 14-day trend (inbound / outbound scans + deliveries) =====
    const trendStart = new Date(now);
    trendStart.setDate(now.getDate() - 13);
    trendStart.setHours(0, 0, 0, 0);
    const [scanTrendRows, deliveredTrendRows] = await Promise.all([
      ScanHistory.aggregate([
        { $match: { hubId, createdAt: { $gte: trendStart } } },
        { $project: { day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, scanType: 1 } },
        { $group: { _id: { day: '$day', type: '$scanType' }, count: { $sum: 1 } } },
      ]),
      DeliveryAssignment.aggregate([
        { $match: { ...deliveryMatch, status: 'DELIVERED', deliveredAt: { $gte: trendStart } } },
        { $project: { day: { $dateToString: { format: '%Y-%m-%d', date: '$deliveredAt' } } } },
        { $group: { _id: '$day', count: { $sum: 1 } } },
      ]),
    ]);
    const scanTrendMap: Record<string, { inbound: number; outbound: number }> = {};
    for (const row of scanTrendRows) {
      const entry = scanTrendMap[row._id.day] || { inbound: 0, outbound: 0 };
      if (row._id.type === 'INBOUND') entry.inbound = row.count;
      if (row._id.type === 'OUTBOUND') entry.outbound = row.count;
      scanTrendMap[row._id.day] = entry;
    }
    const deliveredTrendMap: Record<string, number> = {};
    for (const row of deliveredTrendRows) deliveredTrendMap[row._id] = row.count;
    const trend: Array<{ date: string; inbound: number; outbound: number; delivered: number }> = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date(trendStart);
      d.setDate(d.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      const scans = scanTrendMap[key] || { inbound: 0, outbound: 0 };
      trend.push({ date: key, inbound: scans.inbound, outbound: scans.outbound, delivered: deliveredTrendMap[key] || 0 });
    }

    return {
      hubId: String(hubId),
      hubName: (hub as any).name,
      period: periodKey,
      parcels: { total: onHand, counts: parcelCounts, arrivalsToday, outboundToday },
      deliveries: { total: deliveryTotal, delivered: deliveryCounts['DELIVERED'] || 0, pending: (deliveryCounts['ASSIGNED'] || 0) + (deliveryCounts['STARTED'] || 0) + (deliveryCounts['IN_PROGRESS'] || 0), failed: deliveryCounts['FAILED'] || 0, counts: deliveryCounts },
      pickups: { total: pickupTotal, pending: pickupCounts['PENDING'] || 0, assigned: pickupCounts['ASSIGNED'] || 0, completed: pickupCounts['COMPLETED'] || pickupCounts['PICKED_UP'] || 0, counts: pickupCounts },
      cod: {
        due: codDueAgg[0]?.s || 0,
        collected: codCollectedAgg[0]?.s || 0,
        deposited: codDepositedAgg[0]?.s || 0,
      },
      manifests: { total: manifestTotal, dispatched: manifestCounts['DISPATCHED'] || 0, received: manifestCounts['RECEIVED'] || 0, pending: manifestCounts['CREATED'] || 0, verified: manifestCounts['VERIFIED'] || 0 },
      trend,
    };
  }

  async exportHubManifestsXlsx(query: Record<string, any>, actor?: AuthUser): Promise<Buffer> {
    const filter: Record<string, any> = {};
    const scopes: Record<string, any>[] = [];
    if (query.sourceHubId) filter.sourceHubId = query.sourceHubId;
    if (query.destinationHubId) filter.destinationHubId = query.destinationHubId;
    if (query.status) filter.status = query.status;
    if (query.fromDate) { filter.createdAt = { ...(filter.createdAt as any || {}), $gte: new Date(query.fromDate) }; }
    if (query.toDate) { filter.createdAt = { ...(filter.createdAt || {}), $lte: new Date(query.toDate) }; }
    if (actor && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)) {
      scopes.push({ $or: [{ sourceHubId: actor.hubId ?? '__none__' }, { destinationHubId: actor.hubId ?? '__none__' }] });
    }
    const finalFilter: Record<string, any> = scopes.length > 0 ? { $and: [filter, ...scopes] } : filter;

    const manifests = await Manifest.find(finalFilter)
      .sort({ createdAt: -1 }).limit(10000).lean() as any[];

    const hubRows = await Hub.find({ _id: { $in: [...new Set(manifests.flatMap((m: any) => [m.sourceHubId, m.destinationHubId]))] } }).select('name code').lean() as any[];
    const hubMap: Record<string, any> = {};
    for (const h of hubRows) hubMap[h._id] = h;

    return buildXlsx(
      'Hub Manifests',
      ['Manifest Number', 'Source Hub', 'Destination Hub', 'Status', 'Total Parcels', 'Dispatched At', 'Received At', 'Created At'],
      manifests.map((m) => [
        m.manifestNumber, hubMap[m.sourceHubId]?.name || m.sourceHubId, hubMap[m.destinationHubId]?.name || m.destinationHubId,
        m.status, m.totalParcels,
        m.dispatchedAt ? new Date(m.dispatchedAt).toISOString() : '',
        m.receivedAt ? new Date(m.receivedAt).toISOString() : '',
        m.createdAt ? new Date(m.createdAt).toISOString() : '',
      ]),
    );
  }
}
