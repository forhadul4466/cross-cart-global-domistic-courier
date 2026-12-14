import mongoose from 'mongoose';
import { Parcel, TrackingEvent, Merchant } from '@dbmodels/models/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { ParcelStatus } from '@core/types/index.js';

/**
 * Reports service with Excel/CSV/PDF export capability.
 */
export class ReportsService {
  /**
   * Generate shipment report with filters.
   */
  async shipmentReport(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};

    if (query.merchantId) filter.merchantId = query.merchantId;
    if (query.status) filter.status = query.status;
    if (query.hubId) filter.currentHubId = query.hubId;
    if (query.riderId) filter.assignedRider = query.riderId;
    if (query.district) filter.recipientDistrict = query.district;
    if (query.fromDate || query.toDate) {
      filter.createdAt = {};
      if (query.fromDate) filter.createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) filter.createdAt.$lte = new Date(query.toDate);
    }
    if (query.serviceType) filter.priority = query.serviceType;

    const [data, total] = await Promise.all([
      Parcel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Parcel.countDocuments(filter),
    ]);

    const statuses = Object.values(ParcelStatus);
    const counts = await Promise.all(
      statuses.map((s) =>
        Parcel.countDocuments({ ...filter, status: s }).then((c) => ({ status: s, count: c }))
      )
    );
    const totalShipments = counts.reduce((s, c) => s + c.count, 0);
    const delivered = counts.find((c) => c.status === ParcelStatus.DELIVERED)?.count || 0;
    const failed = counts.find((c) => c.status === ParcelStatus.FAILED_DELIVERY)?.count || 0;
    const returned = counts.find((c) => c.status === ParcelStatus.RETURNED)?.count || 0;

    return {
      data: data.map((p: any) => ({ ...p, id: p._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
      summary: {
        total: totalShipments,
        delivered,
        deliveredRate: totalShipments > 0 ? Math.round((delivered / totalShipments) * 100) / 100 : 0,
        failed,
        returned,
        byStatus: Object.fromEntries(statuses.map((s, i) => [s, counts[i]?.count || 0])),
      },
    };
  }

  /**
   * Generate financial report.
   */
  async financialReport(query: Record<string, any>) {
    const { fromDate, toDate, merchantId } = query;
    const match: any = {};
    if (fromDate || toDate) {
      match.createdAt = {};
      if (fromDate) match.createdAt.$gte = new Date(fromDate);
      if (toDate) match.createdAt.$lte = new Date(toDate);
    }
    if (merchantId) match.merchantId = merchantId;

    const codMatch = { ...match, status: { $in: ['COLLECTED', 'APPROVED'] } };
    const settleMatch = { ...match, status: 'PAID' };
    const [revenue, codCollected, settlements, expenses] = await Promise.all([
      Parcel.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$totalCharge' } } }]).exec() as any,
      mongoose.model('RiderDeposit').aggregate([{ $match: codMatch }, { $group: { _id: null, total: { $sum: '$amount' } } }]).exec() as any,
      mongoose.model('Settlement').aggregate([{ $match: settleMatch }, { $group: { _id: null, total: { $sum: '$netAmount' } } }]).exec() as any,
      mongoose.model('Expense').aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' } } }]).exec() as any,
    ]);

    return {
      revenue: (revenue[0] as any)?.total || 0,
      codCollected: (codCollected[0] as any)?.total || 0,
      settlementsPaid: (settlements[0] as any)?.total || 0,
      expenses: (expenses[0] as any)?.total || 0,
      profit: ((revenue[0] as any)?.total || 0) - (expenses[0] as any)?.total || 0,
    };
  }

  /**
   * Generate CSV content.
   */
  toCSV(data: Record<string, any>[], columns: string[]): string {
    const header = columns.join(',');
    const rows = data.map((row) =>
      columns.map((c) => {
        const val = row[c];
        const str = val !== null && val !== undefined ? String(val) : '';
        return str.includes(',') || str.includes('"') || str.includes('\n')
          ? `"${str.replace(/"/g, '""')}"`
          : str;
      }).join(',')
    );
    return [header, ...rows].join('\n');
  }

  /**
   * Export shipments as CSV.
   */
  async exportShipmentsCSV(query: Record<string, any>): Promise<{ csv: string; filename: string }> {
    const report = await this.shipmentReport({ ...query, limit: 10000, page: 1 });
    const columns = ['trackingNumber', 'recipientName', 'recipientPhone', 'status', 'district', 'weight', 'codAmount', 'deliveryCharge', 'createdAt'];
    const data = report.data.map((p: any) => ({
      trackingNumber: p.trackingNumber,
      recipientName: p.recipientName,
      recipientPhone: p.recipientPhone,
      status: p.status,
      district: p.recipientDistrict,
      weight: p.weight,
      codAmount: p.codAmount,
      deliveryCharge: p.deliveryCharge,
      createdAt: p.createdAt,
    }));
    return { csv: this.toCSV(data, columns), filename: `shipments-${new Date().toISOString().slice(0, 10)}.csv` };
  }

  /**
   * Export financial report as CSV.
   */
  async exportFinancialCSV(query: Record<string, any>): Promise<{ csv: string; filename: string }> {
    const report = await this.financialReport(query);
    const csv = this.toCSV([report], ['revenue', 'codCollected', 'settlementsPaid', 'expenses', 'profit']);
    return { csv, filename: `financial-${new Date().toISOString().slice(0, 10)}.csv` };
  }
}