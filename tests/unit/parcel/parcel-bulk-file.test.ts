import { afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import { Parcel, SystemConfig } from '../../../src/infrastructure/database/models/index';
import {
  ParcelService,
  parseCsvContent,
  mapBulkTable,
  parseBulkFile,
} from '../../../src/modules/parcel/services/parcel.service';
import { auditService } from '../../../src/core/audit/audit.service';

/**
 * Bulk booking side: CSV/XLSX parsing + column alias mapping, and the
 * per-row duplicate detection used by both the JSON bulk API and file uploads.
 */

function fakeRow(lean: any) {
  const query: any = { lean: async () => lean };
  query.select = () => query;
  return query;
}

/** Query stub for the automation helpers' `findOne().select().lean()` chain. */
function fakeConfigRow(row: any) {
  const query: any = { lean: async () => row };
  query.select = () => query;
  return query;
}

function validRow(overrides: Record<string, any> = {}) {
  return {
    merchantId: 'm-1',
    merchantOrderId: 'ORD-OK',
    recipientName: 'Karim',
    recipientPhone: '01711111111',
    recipientAddress: 'House 1, Road 2, Banani',
    recipientDistrict: 'Dhaka',
    recipientCity: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 1.5,
    ...overrides,
  };
}

function sessionStub() {
  return {
    startTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    abortTransaction: vi.fn(),
    endSession: vi.fn(),
  };
}

describe('CSV parsing', () => {
  it('parses quoted fields, commas and CRLF line endings', () => {
    const rows = parseCsvContent('name,phone\r\n"Karim, Uddin","say ""hi"""\r\nRahim,017');
    expect(rows).toEqual([
      ['name', 'phone'],
      ['Karim, Uddin', 'say "hi"'],
      ['Rahim', '017'],
    ]);
  });

  it('strips a UTF-8 BOM from the first header cell', () => {
    const rows = parseCsvContent('\uFEFFname,phone\nA,017');
    expect(rows[0]).toEqual(['name', 'phone']);
  });

  it('drops fully empty lines', () => {
    const rows = parseCsvContent('name,phone\n\nA,017\n,,\n');
    expect(rows).toEqual([['name', 'phone'], ['A', '017']]);
  });
});

describe('bulk file row mapping', () => {
  it('maps English headers case-insensitively and coerces numbers', () => {
    const table = [
      ['Merchant Order ID', 'Recipient Name', 'Recipient Phone', 'Recipient Address', 'Recipient City', 'Recipient District', 'Weight (kg)', 'COD Amount', 'Notes'],
      ['ORD-1', 'Karim', '01711111111', 'House 1, Road 2', 'Dhaka', 'Dhaka', '1.5', '500', 'leave at door'],
      ['', '', '', '', '', '', '', '', ''],
    ];
    const rows = mapBulkTable(table);
    expect(rows).toHaveLength(1);
    expect(rows[0].row).toBe(2);
    expect(rows[0].data).toEqual({
      merchantOrderId: 'ORD-1',
      recipientName: 'Karim',
      recipientPhone: '01711111111',
      recipientAddress: 'House 1, Road 2',
      recipientCity: 'Dhaka',
      recipientDistrict: 'Dhaka',
      weight: 1.5,
      codAmount: 500,
      deliveryNote: 'leave at door',
    });
  });

  it('supports Bangla header aliases (incl. dash normalization)', () => {
    const table = [
      ['অর্ডার আইডি', 'নাম', 'ফোন', 'ঠিকানা', 'জেলা', 'ওজন', 'ক্যাশ-অন-ডেলিভারি'],
      ['ORD-9', 'রহিম', '01811111111', 'রোড ৩, আগ্রাবাদ', 'চট্টগ্রাম', '2', '1200'],
    ];
    const rows = mapBulkTable(table);
    expect(rows[0].data).toEqual({
      merchantOrderId: 'ORD-9',
      recipientName: 'রহিম',
      recipientPhone: '01811111111',
      recipientAddress: 'রোড ৩, আগ্রাবাদ',
      recipientDistrict: 'চট্টগ্রাম',
      weight: 2,
      codAmount: 1200,
    });
  });

  it('ignores unknown columns and keeps row numbers aligned with the file', () => {
    const table = [
      ['Name', 'Phone', 'Address', 'District', 'SecretColumn'],
      ['A', '017', 'x', 'Dhaka', 'zzz'],
      ['B', '018', 'y', 'Dhaka', 'yyy'],
    ];
    const rows = mapBulkTable(table);
    expect(rows).toHaveLength(2);
    expect(rows[0].row).toBe(2);
    expect(rows[1].row).toBe(3);
    expect(rows[0].data).toEqual({
      recipientName: 'A',
      recipientPhone: '017',
      recipientAddress: 'x',
      recipientDistrict: 'Dhaka',
    });
  });

  it('drops non-numeric values for numeric fields', () => {
    const table = [['Name', 'Phone', 'Address', 'District', 'Weight']];
    table.push(['A', '017', 'x', 'Dhaka', 'heavy']);
    const rows = mapBulkTable(table);
    expect(rows[0].data.weight).toBeUndefined();
  });
});

describe('bulk file parsing', () => {
  it('parses a CSV buffer', async () => {
    const buffer = Buffer.from('Name,Phone,Address,District\nA,017,x,Dhaka\n', 'utf8');
    const rows = await parseBulkFile(buffer, 'bookings.csv');
    expect(rows).toHaveLength(1);
    expect(rows[0].row).toBe(2);
    expect(rows[0].data.recipientName).toBe('A');
  });

  it('rejects unsupported file types', async () => {
    await expect(parseBulkFile(Buffer.from('x'), 'bookings.pdf')).rejects.toThrow(/unsupported/i);
  });

  it('parses an XLSX workbook via exceljs', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Parcels');
    sheet.addRow(['Recipient Name', 'Recipient Phone', 'Recipient District', 'Weight', 'COD Amount']);
    sheet.addRow(['Karim', '01711111111', 'Dhaka', 1.5, 500]);
    const buffer = Buffer.from(await (workbook.xlsx.writeBuffer() as any));

    const rows = await parseBulkFile(buffer, 'bookings.xlsx');
    expect(rows).toHaveLength(1);
    expect(rows[0].row).toBe(2);
    expect(rows[0].data).toEqual({
      recipientName: 'Karim',
      recipientPhone: '01711111111',
      recipientDistrict: 'Dhaka',
      weight: 1.5,
      codAmount: 500,
    });
  });

  it('repairs Excel numeric phones that lost the leading zero', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Parcels');
    sheet.addRow(['Recipient Name', 'Phone', 'Address', 'District', 'Weight', 'COD Amount', 'Priority', 'Declared Value']);
    sheet.addRow(['Karim', 1710002201, 'House 1, Banani', 'Dhaka', 1, 600, 'same day', 900]);
    const buffer = Buffer.from(await (workbook.xlsx.writeBuffer() as any));

    const rows = await parseBulkFile(buffer, 'numeric-phone.xlsx');
    expect(rows[0].data.recipientPhone).toBe('01710002201');
    expect(rows[0].data.priority).toBe('SAME_DAY');
    expect(rows[0].data.declaredValue).toBe(900);
  });

  it('maps camelCase template headers and all optional columns', () => {
    const table = [
      ['recipientName', 'recipientPhone', 'recipientAddress', 'recipientDistrict', 'declaredValue', 'priority', 'recipientPostalCode'],
      ['Karim', '01711111111', 'House 1, Banani', 'Dhaka', '900', 'STANDARD', '1213'],
    ];
    const rows = mapBulkTable(table);
    expect(rows[0].data).toMatchObject({
      recipientName: 'Karim',
      recipientPhone: '01711111111',
      recipientAddress: 'House 1, Banani',
      recipientDistrict: 'Dhaka',
      declaredValue: 900,
      priority: 'STANDARD',
      recipientPostalCode: '1213',
    });
  });

  it('generates a downloadable XLSX template that parses back', async () => {
    const service = new ParcelService();
    const buffer = await service.buildBulkTemplate();
    expect(buffer.length).toBeGreaterThan(100);

    const rows = await parseBulkFile(buffer, 'crosscart-parcel-import-template.xlsx');
    expect(rows).toHaveLength(1);
    expect(rows[0].data).toMatchObject({
      merchantOrderId: 'ORD-1001',
      senderName: 'Demo Mart Ltd',
      senderPhone: '01710002201',
      recipientName: 'Karim Uddin',
      recipientPhone: '01811111111',
      recipientDistrict: 'Dhaka',
      recipientPostalCode: '1213',
      weight: 0.5,
      declaredValue: 500,
      codAmount: 600,
      priority: 'STANDARD',
    });
  });

  it('rejects legacy .xls with a clear message', async () => {
    await expect(parseBulkFile(Buffer.from('legacy'), 'bookings.xls')).rejects.toThrow(/save the file as \.xlsx/i);
  });
});

describe('bulk duplicate detection', () => {
  const actor: any = { id: 'u1', role: 'MERCHANT', merchantId: 'm-1' };

  afterEach(() => vi.restoreAllMocks());

  it('flags duplicate rows with the existing tracking number and creates the rest', async () => {
    // Automation config missing → duplicate check defaults to enabled.
    vi.spyOn(SystemConfig, 'findOne').mockImplementation((() => fakeConfigRow(null)) as any);
    const findOne = vi.spyOn(Parcel, 'findOne').mockImplementation(((filter: any) => (
      filter.merchantOrderId === 'ORD-DUP' ? fakeRow({ trackingNumber: 'CC-EXISTING' }) : fakeRow(null)
    )) as any);

    const session = sessionStub();
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(session as any);

    const service = new ParcelService();
    const createSpy = vi.spyOn(service as any, 'create').mockResolvedValue({
      _id: 'p1',
      id: 'p1',
      trackingNumber: 'CC-NEW',
    });
    const auditSpy = vi.spyOn(auditService, 'record').mockResolvedValue(undefined as any);

    const result = await (service as any).processBulkRows(
      [
        { row: 1, data: validRow({ merchantOrderId: 'ORD-DUP' }) },
        { row: 2, data: validRow({ merchantOrderId: 'ORD-OK', recipientName: 'Rahim' }) },
      ],
      actor,
    );

    expect(result.created).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.results[0]).toEqual({
      row: 1,
      ok: false,
      reason: 'DUPLICATE',
      existingTrackingNumber: 'CC-EXISTING',
    });
    expect(result.results[1]).toMatchObject({ row: 2, ok: true, trackingNumber: 'CC-NEW' });

    // The duplicate filter must ignore cancelled parcels.
    expect(findOne).toHaveBeenCalledWith(expect.objectContaining({
      merchantId: 'm-1',
      status: { $ne: 'CANCELLED' },
    }));

    // Valid rows go to create() inside the batch transaction, skipping the
    // redundant duplicate check.
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({ merchantOrderId: 'ORD-OK' }),
      actor,
      session,
      { skipDuplicateCheck: true },
    );
    expect(session.commitTransaction).toHaveBeenCalledTimes(1);
    // Side effects only after commit.
    expect(auditSpy).toHaveBeenCalledTimes(1);
  });

  it('skips the duplicate query entirely when the automation flag is false', async () => {
    vi.spyOn(SystemConfig, 'findOne').mockImplementation((() => fakeConfigRow({ key: 'parcels.duplicateOrderCheck', value: false })) as any);
    const findOne = vi.spyOn(Parcel, 'findOne').mockImplementation((() => fakeRow(null)) as any);
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(sessionStub() as any);

    const service = new ParcelService();
    vi.spyOn(service as any, 'create').mockResolvedValue({ _id: 'p2', id: 'p2', trackingNumber: 'CC-2' });
    vi.spyOn(auditService, 'record').mockResolvedValue(undefined as any);

    const result = await (service as any).processBulkRows(
      [{ row: 1, data: validRow({ merchantOrderId: 'ORD-DUP' }) }],
      actor,
    );

    expect(findOne).not.toHaveBeenCalled();
    expect(result.created).toBe(1);
    expect(result.failed).toBe(0);
  });

  it('reports rows missing required fields before any creation (file uploads)', async () => {
    vi.spyOn(SystemConfig, 'findOne').mockImplementation((() => fakeConfigRow(null)) as any);
    const findOne = vi.spyOn(Parcel, 'findOne');
    const startSession = vi.spyOn(mongoose, 'startSession');

    const service = new ParcelService();
    const createSpy = vi.spyOn(service as any, 'create');

    const result = await (service as any).processBulkRows(
      [{ row: 2, data: { recipientName: 'A', recipientPhone: '017' } }],
      actor,
      { validateRequired: true },
    );

    expect(result.created).toBe(0);
    expect(result.failed).toBe(1);
    expect(result.results[0]).toMatchObject({
      row: 2,
      ok: false,
      reason: 'MISSING_FIELDS',
    });
    expect(result.results[0].message).toContain('recipientAddress');
    expect(findOne).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
    expect(createSpy).not.toHaveBeenCalled();
  });
});
