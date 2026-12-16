import { Parcel, TrackingEvent, Merchant, MerchantPricing, PickupRequest, ReturnRequest, ScanHistory, MerchantLabelDesign, DeliveryAssignment, DeliveryPriority, MerchantStore, ParcelReview, Rider, Hub, User, MerchantWallet, MerchantWalletTransaction, Refund, PickupShop } from '@dbmodels/models/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { generateTrackingNumber } from '@core/security/encryption.js';
import { AuditAction, AuthUser, ParcelStatus, UserRole } from '@core/types/index.js';
import { parsePagination, escapeRegex, normalizeBdPhone } from '@core/utils/helpers.js';
import { getAutomationNumber, getAutomationValue, isAutomationEnabled } from '@core/automation/index.js';
import { outboxService } from '@infra/outbox/outbox.service.js';
import { AddressService } from '@modules/address/services/address.service.js';
import { exceptionService } from '@modules/exceptions/services/exception.service.js';
import { ReturnsService } from '@modules/returns/services/returns.service.js';
import { RouteService } from '@modules/route/services/route.service.js';
import { walletService, WALLET_TXN_TYPES } from '@modules/wallet/services/wallet.service.js';
import { MerchantChargeRule, MerchantCharge, computeMerchantCharge, computeBuiltInCharge, derivePricingZoneType } from './delivery-pricing.js';
import { createParcelSchema } from '../validators/parcel.validator.js';
import { findReceiverUserId } from './receiver-lookup.js';
import { deliveryPreferenceService } from '@modules/customer/services/delivery-preference.service.js';
import { calculateQuote } from '@modules/pricing/services/quote-engine.service.js';
import { riderCommissionService } from '@modules/settlement/services/rider-commission.service.js';
import { lockerBookingService } from '@modules/locker/services/locker-booking.service.js';
import { contractsService } from '@modules/contracts/services/contracts.service.js';
import { promotionsService, PromotionEvaluation } from '@modules/pricing-governance/services/promotions.service.js';
import { NotificationService } from '@modules/notification/services/notification.service.js';
import { eventBus } from '@core/infrastructure/event-bus/event-bus.js';
import QRCode from 'qrcode';
import bwipjs from 'bwip-js';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import mongoose from 'mongoose';

const addressService = new AddressService();
const returnsService = new ReturnsService();
const routeService = new RouteService();
const notificationService = new NotificationService();

/** Delivery options can no longer be changed once the parcel is on the road. */
const DELIVERY_OPTION_BLOCKED_STATUSES = [
  ParcelStatus.OUT_FOR_DELIVERY,
  ParcelStatus.AT_DESTINATION_LOCKER,
  ParcelStatus.AT_PICKUP_SHOP,
  ParcelStatus.DELIVERED,
  ParcelStatus.FAILED_DELIVERY,
  ParcelStatus.RETURN_REQUESTED,
  ParcelStatus.RETURN_IN_TRANSIT,
  ParcelStatus.RETURNED,
  ParcelStatus.CANCELLED,
];

/** Daily cut-off (Asia/Dhaka) for same-day delivery instruction changes. */
const DELIVERY_OPTION_CUTOFF_HOUR = 18;

const HOUR_MS = 3600_000;

/** Bulk file upload limits. */
const BULK_FILE_MAX_ROWS = 500;
const BULK_FILE_MAX_BYTES = 5 * 1024 * 1024;

/** Fields every bulk row (file uploads) must carry before creation is attempted. */
const BULK_REQUIRED_FIELDS = ['recipientName', 'recipientPhone', 'recipientAddress', 'recipientDistrict'];

/**
 * CSV/XLSX bulk booking column aliases. Keys are parcel fields, values are
 * pre-normalized header aliases (lowercase, spaces/dashes/dots stripped, so
 * Bangla multi-word headers match after the same normalization).
 */
const BULK_FILE_COLUMNS: Record<string, string[]> = {
  merchantOrderId: ['merchantorderid', 'orderid', 'order', 'orderno', 'referenceno', 'অর্ডারআইডি', 'অর্ডারনম্বর', 'অর্ডার'],
  senderName: ['sendername', 'sender', 'storename', 'shopname', 'pickupname'],
  senderPhone: ['senderphone', 'senderphonenumber', 'storephone', 'shopphone', 'pickupphone'],
  senderAddress: ['senderaddress', 'storeaddress', 'shopaddress', 'pickupaddress'],
  recipientName: ['recipientname', 'customername', 'customer', 'name', 'নাম', 'গ্রাহকেরনাম', 'গ্রাহক'],
  recipientPhone: ['recipientphone', 'customerphone', 'phone', 'phonenumber', 'mobile', 'contactno', 'ফোন', 'ফোননম্বর', 'মোবাইল', 'মোবাইলনম্বর'],
  recipientAltPhone: ['recipientaltphone', 'altphone', 'alternatenumber', 'বিকল্পফোন'],
  recipientAddress: ['recipientaddress', 'address', 'ঠিকানা', 'গ্রাহকেরঠিকানা'],
  recipientCity: ['recipientcity', 'city', 'town', 'শহর'],
  recipientDistrict: ['recipientdistrict', 'district', 'জেলা'],
  recipientDivision: ['recipientdivision', 'division', 'বিভাগ'],
  recipientArea: ['recipientarea', 'area', 'এলাকা'],
  recipientPostalCode: ['recipientpostalcode', 'postalcode', 'postcode', 'zipcode', 'postal'],
  recipientAreaId: ['recipientareaid', 'areaid'],
  recipientThanaId: ['recipientthanaid', 'thanaid'],
  recipientUpazilaId: ['recipientupazilaid', 'upazilaid'],
  recipientDistrictId: ['recipientdistrictid', 'districtid'],
  recipientDivisionId: ['recipientdivisionid', 'divisionid'],
  weight: ['weight', 'weightkg', 'ওজন', 'ওজনকেজি'],
  codAmount: ['codamount', 'cod', 'cashondelivery', 'cash', 'ক্যাশঅনডেলিভারি', 'ক্যাশ'],
  declaredValue: ['declaredvalue', 'productvalue', 'itemvalue', 'value'],
  deliveryCharge: ['deliverycharge', 'deliveryfee', 'shippingcharge'],
  packageType: ['packagetype', 'package', 'প্যাকেজ', 'প্যাকেজেরধরন'],
  contents: ['contents', 'content', 'description', 'item', 'items', 'বিবরণ', 'পণ্যেরবিবরণ'],
  priority: ['priority', 'deliverypriority'],
  deliveryNote: ['deliverynote', 'note', 'notes', 'comment', 'নোট', 'মন্তব্য'],
};

const BULK_COLUMN_ALIASES: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const [field, aliases] of Object.entries(BULK_FILE_COLUMNS)) {
    for (const alias of aliases) out[alias] = field;
  }
  return out;
})();

const normalizeBulkHeader = (header: string): string =>
  String(header ?? '').trim().toLowerCase().replace(/[\s._\-–—()/]+/g, '');

/**
 * Excel often stores Bangladeshi mobile numbers as numbers, losing the leading
 * zero (1710002201 instead of 01710002201). Restore the local format so the
 * parcel validator accepts both CSV and Excel rows.
 */
const normalizeBulkPhone = (value: any): string => {
  const raw = String(value ?? '').trim();
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length === 13) digits = `0${digits.slice(3)}`;
  if (digits.length === 10 && digits.startsWith('1')) digits = `0${digits}`;
  return digits || raw;
};

const normalizeBulkPriority = (value: any): string => {
  const raw = String(value ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  const aliases: Record<string, string> = {
    NORMAL: 'STANDARD',
    REGULAR: 'STANDARD',
    SAMEDAY: 'SAME_DAY',
    SAME_DAY: 'SAME_DAY',
    EXPRESS: 'EXPRESS',
    SCHEDULED: 'SCHEDULED',
    STANDARD: 'STANDARD',
  };
  return aliases[raw] || raw;
};

/** CSV parser: RFC-4180 style quoting, commas, CRLF and BOM tolerant. */
export function parseCsvContent(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

/** Map a parsed table (header row + data rows) to parcel input rows, numbered by file row. */
export function mapBulkTable(table: string[][]): { row: number; data: any }[] {
  const rows: { row: number; data: any }[] = [];
  let columnMap: (string | null)[] | null = null;

  for (let i = 0; i < table.length; i++) {
    const cells = table[i];
    if (!columnMap) {
      columnMap = cells.map((header) => BULK_COLUMN_ALIASES[normalizeBulkHeader(header)] || null);
      if (columnMap.every((f) => !f)) columnMap = null; // not a header row, keep scanning
      continue;
    }
    if (cells.every((c) => !String(c ?? '').trim())) continue;
    const data: any = {};
    columnMap.forEach((field, idx) => {
      if (!field) return; // unknown column ignored
      const value = String(cells[idx] ?? '').trim();
      if (value !== '') data[field] = value;
    });
    // Numeric coercion; invalid values are dropped so defaults apply.
    for (const numericField of ['weight', 'codAmount', 'declaredValue', 'deliveryCharge']) {
      if (data[numericField] !== undefined) {
        const cleaned = String(data[numericField]).replace(/[^\d.-]/g, '');
        const n = cleaned === '' ? NaN : Number(cleaned);
        if (Number.isFinite(n)) data[numericField] = n;
        else delete data[numericField];
      }
    }
    for (const phoneField of ['senderPhone', 'recipientPhone', 'recipientAltPhone']) {
      if (data[phoneField] !== undefined) data[phoneField] = normalizeBulkPhone(data[phoneField]);
    }
    if (data.priority !== undefined) data.priority = normalizeBulkPriority(data.priority);
    rows.push({ row: i + 1, data });
  }
  return rows;
}

/** Parse an uploaded .csv / .xlsx bulk booking file into parcel input rows. */
export async function parseBulkFile(buffer: Buffer, filename: string): Promise<{ row: number; data: any }[]> {
  const ext = String(filename || '').split('.').pop()?.toLowerCase() || '';
  if (ext === 'csv' || ext === 'txt') {
    return mapBulkTable(parseCsvContent(buffer.toString('utf8')));
  }
  if (ext === 'xlsx' || ext === 'xls') {
    if (ext === 'xls') {
      throw new BadRequestError('Legacy .xls files are not supported. Save the file as .xlsx and upload again');
    }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new BadRequestError('No worksheet found in file');
    const table: string[][] = [];
    let columnCount = Number(sheet.columnCount) || 0;
    if (columnCount === 0) {
      sheet.eachRow({ includeEmpty: false }, (row: any) => {
        columnCount = Math.max(columnCount, Number(row.cellCount) || 0);
      });
    }
    // Use cell.text instead of raw values: this keeps leading zeros from custom
    // number formats, resolves formula results, rich text and hyperlink labels,
    // and formats numbers/dates exactly as the merchant sees them in Excel.
    sheet.eachRow({ includeEmpty: true }, (row: any) => {
      const values: string[] = [];
      for (let col = 1; col <= columnCount; col += 1) {
        values.push(String(row.getCell(col)?.text ?? '').trim());
      }
      while (table.length < row.number - 1) table.push([]);
      table[row.number - 1] = values;
    });
    return mapBulkTable(table);
  }
  throw new BadRequestError('Unsupported file type. Upload a .csv or .xlsx file');
}

/** Per-row outcome for bulk booking (JSON + file uploads). */
export interface BulkRowResult {
  row: number;
  ok: boolean;
  trackingNumber?: string;
  parcel?: any;
  reason?: string;
  existingTrackingNumber?: string;
  message?: string;
}

/** Statuses in which a parcel has not physically left the merchant yet. */
const PRE_PICKUP_STATUSES = [
  ParcelStatus.CREATED,
  ParcelStatus.PICKUP_REQUESTED,
  ParcelStatus.PICKUP_ASSIGNED,
];

const round2 = (n: number) => Math.round(n * 100) / 100;

export class ParcelService {
  static STATUS_TRANSITIONS: Record<string, string[]> = {
    [ParcelStatus.CREATED]: [ParcelStatus.PICKUP_REQUESTED, ParcelStatus.LOCKER_BOOKED, ParcelStatus.CANCELLED],
    [ParcelStatus.LOCKER_BOOKED]: [ParcelStatus.AT_ORIGIN_LOCKER, ParcelStatus.PICKUP_REQUESTED, ParcelStatus.CANCELLED],
    [ParcelStatus.AT_ORIGIN_LOCKER]: [ParcelStatus.PICKED_UP, ParcelStatus.CANCELLED],
    [ParcelStatus.PICKUP_REQUESTED]: [ParcelStatus.PICKUP_ASSIGNED, ParcelStatus.PICKED_UP, ParcelStatus.CANCELLED],
    [ParcelStatus.PICKUP_ASSIGNED]: [ParcelStatus.PICKED_UP, ParcelStatus.CANCELLED],
    [ParcelStatus.PICKED_UP]: [ParcelStatus.ARRIVED_HUB],
    [ParcelStatus.ARRIVED_HUB]: [ParcelStatus.SORTED, ParcelStatus.DISPATCHED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.ON_HOLD],
    [ParcelStatus.SORTED]: [ParcelStatus.DISPATCHED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.AT_DESTINATION_LOCKER, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.ON_HOLD],
    [ParcelStatus.DISPATCHED]: [ParcelStatus.IN_TRANSIT, ParcelStatus.ARRIVED_DESTINATION_HUB],
    [ParcelStatus.IN_TRANSIT]: [ParcelStatus.ARRIVED_DESTINATION_HUB],
    [ParcelStatus.ARRIVED_DESTINATION_HUB]: [ParcelStatus.SORTED, ParcelStatus.RIDER_ASSIGNED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.AT_DESTINATION_LOCKER, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.ON_HOLD],
    [ParcelStatus.RIDER_ASSIGNED]: [ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.AT_DESTINATION_LOCKER, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.ON_HOLD],
    [ParcelStatus.OUT_FOR_DELIVERY]: [ParcelStatus.AT_DESTINATION_LOCKER, ParcelStatus.AT_PICKUP_SHOP, ParcelStatus.DELIVERED, ParcelStatus.FAILED_DELIVERY, ParcelStatus.ON_HOLD],
    [ParcelStatus.AT_DESTINATION_LOCKER]: [ParcelStatus.DELIVERED, ParcelStatus.RETURN_REQUESTED, ParcelStatus.RETURNED],
    [ParcelStatus.AT_PICKUP_SHOP]: [ParcelStatus.DELIVERED, ParcelStatus.RETURN_REQUESTED, ParcelStatus.RETURNED],
    [ParcelStatus.ON_HOLD]: [ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.FAILED_DELIVERY, ParcelStatus.RETURN_REQUESTED, ParcelStatus.CANCELLED],
    [ParcelStatus.DELIVERED]: [],
    [ParcelStatus.FAILED_DELIVERY]: [ParcelStatus.RETURN_REQUESTED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.ON_HOLD],
    [ParcelStatus.RETURN_REQUESTED]: [ParcelStatus.RETURN_IN_TRANSIT, ParcelStatus.RETURNED, ParcelStatus.CANCELLED],
    [ParcelStatus.RETURN_IN_TRANSIT]: [ParcelStatus.ARRIVED_HUB, ParcelStatus.RETURNED],
    [ParcelStatus.RETURNED]: [],
    [ParcelStatus.CANCELLED]: [],
  };

  /** True when `target` is a legal next status from `current` (spec §12). */
  static canTransition(current: string, target: string): boolean {
    if (current === target) return false;
    const allowed = ParcelService.STATUS_TRANSITIONS[current] || [];
    return allowed.includes(target);
  }

  /** Tenant boundary: merchant-scoped actors may only touch their own parcels. */
  private assertOwnership(parcel: any, actor: AuthUser): void {
    if (actor.merchantId && parcel.merchantId !== actor.merchantId) {
      throw new ForbiddenError('Access denied to this parcel');
    }
    // A customer may only touch parcels they created themselves.
    if (actor.role === UserRole.CUSTOMER && parcel.userId && String(parcel.userId) !== String(actor.id)) {
      throw new ForbiddenError('Access denied to this parcel');
    }
  }

  /**
   * Read boundary for non-staff actors. Merchants are scoped by merchantId,
   * riders to parcels assigned to them, and customers to parcels they sent or
   * are receiving.
   */
  private async assertCanRead(parcel: any, actor: AuthUser): Promise<void> {
    const isOwningMerchant = actor.merchantId
      && String(parcel.merchantId) === String(actor.merchantId);

    if (actor.role === UserRole.RIDER) {
      const rider = await Rider.findOne({ userId: actor.id }).select('_id').lean();
      const riderId = rider ? String((rider as any)._id) : null;
      const assignedDirectly = riderId && String(parcel.deliveryAssignedTo || '') === riderId;
      const assignment = riderId
        ? await DeliveryAssignment.findOne({ parcelId: parcel._id, riderId }).select('_id').lean()
        : null;
      if (!assignedDirectly && !assignment) {
        throw new ForbiddenError('Access denied to this parcel');
      }
      return;
    }

    // Receivers can open parcels addressed to them from "My Delivery", even
    // when the sender is a different customer or merchant.
    const user = await User.findById(actor.id).select('phone fullName').lean();
    const isSender = String(parcel.userId || '') === String(actor.id);
    const isRecipient = this.isReceiverMatch(parcel, user as any);
    if (isOwningMerchant || isSender || isRecipient) return;

    if (actor.role === UserRole.CUSTOMER || actor.merchantId) {
      throw new ForbiddenError('Access denied to this parcel');
    }
  }

  /** Receiver match by linked account, phone (last 11 digits) or full name. */
  private isReceiverMatch(parcel: any, user: { _id?: any; phone?: string; fullName?: string } | null): boolean {
    if (!user) return false;
    if (parcel.recipientUserId && String(parcel.recipientUserId) === String(user._id)) return true;
    const ownDigits = String(user.phone || '').replace(/\D/g, '');
    const parcelDigits = String(parcel.recipientPhone || '').replace(/\D/g, '');
    if (ownDigits.length >= 6 && parcelDigits.length >= 6) {
      const ownLocal = ownDigits.length >= 11 ? ownDigits.slice(-11) : ownDigits;
      const parcelLocal = parcelDigits.length >= 11 ? parcelDigits.slice(-11) : parcelDigits;
      if (ownLocal === parcelLocal) return true;
    }
    const ownName = String(user.fullName || '').trim().toLowerCase();
    const parcelName = String(parcel.recipientName || '').trim().toLowerCase();
    return Boolean(ownName && parcelName && ownName === parcelName);
  }

  /** Admins can override workflow/status restrictions. */
  private isAdmin(actor: AuthUser): boolean {
    return actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.ADMIN;
  }

  /**
   * Atomically deduct the booking charge from a merchant wallet.
   *
   * - Lazily creates the wallet so a merchant without one gets a clear
   *   "top up your wallet" failure instead of a missing-wallet crash.
   * - The debit is a single guarded `findOneAndUpdate` (balance >= amount),
   *   so concurrent bookings can never overdraw the wallet.
   * - A ledger transaction is written in the same session; callers run this
   *   inside the booking transaction so a failure rolls the booking back.
   */
  private async chargeMerchantWallet(
    merchantId: string,
    amount: number,
    ref: { parcelId: string; trackingNumber: string },
    session: mongoose.ClientSession,
  ): Promise<{ balanceAfter: number }> {
    const value = round2(Math.abs(amount));
    if (value <= 0) throw new BadRequestError('Charge amount must be greater than 0');

    // Ensure the wallet document exists (balance 0 on first booking).
    await MerchantWallet.findOneAndUpdate(
      { merchantId },
      { $setOnInsert: { merchantId } },
      { upsert: true, new: true, session },
    );

    const updated = await MerchantWallet.findOneAndUpdate(
      { merchantId, balance: { $gte: value } },
      {
        $inc: { balance: -value, totalCharges: value },
        $set: { lastTransactionAt: new Date() },
      },
      { returnDocument: 'after', session },
    ).lean();

    if (!updated) {
      const current = await MerchantWallet.findOne({ merchantId }).session(session).lean();
      const available = round2(Number((current as any)?.balance || 0));
      throw new BadRequestError(
        `Insufficient merchant wallet balance: required ৳${value}, available ৳${available}. ` +
        'Please top up your wallet (finance/support) and try again.',
      );
    }

    await MerchantWalletTransaction.create([{
      walletId: (updated as any)._id,
      type: 'PAYMENT_DEDUCT',
      amount: value,
      balanceAfter: (updated as any).balance,
      reference: ref.parcelId,
      description: `Delivery charge payment for parcel ${ref.trackingNumber}`,
      status: 'COMPLETED',
    }], { session });

    return { balanceAfter: (updated as any).balance };
  }

  /**
   * Refund a parcel charge when a paid parcel is cancelled.
   *
   * - Customer wallet payments are credited back immediately.
   * - Merchant wallet payments are credited back immediately.
   * - Gateway/bank payments cannot be reversed synchronously, so a PENDING
   *   refund record is queued for the finance team to approve and process.
   *
   * Must run inside the caller's transaction.
   */
  private async refundPrepaidParcel(
    parcel: any,
    actor: AuthUser,
    session: mongoose.ClientSession,
    reason: string,
  ): Promise<{ amount: number; method: string } | null> {
    if (parcel.paymentStatus !== 'PAID') return null;

    const amount = round2(Number(parcel.totalCharge || 0));
    if (amount <= 0) return null;

    // Customer wallet payment.
    if (parcel.userId && parcel.paymentMethod === 'WALLET') {
      await walletService.credit(
        String(parcel.userId),
        amount,
        WALLET_TXN_TYPES.REFUND,
        {
          referenceType: 'PARCEL',
          referenceId: String(parcel._id),
          description: reason,
          createdBy: actor.id,
        },
        session,
      );
      await Parcel.findByIdAndUpdate(
        parcel._id,
        { $set: { paymentStatus: 'REFUNDED', refundedAt: new Date() } },
        { session },
      );
      return { amount, method: 'CUSTOMER_WALLET' };
    }

    // Merchant wallet payment.
    if (parcel.paymentMethod === 'WALLET') {
      // Credit and re-read in ONE atomic update so the ledger row records the
      // post-credit balance. The previous read-then-inc wrote a stale
      // balanceAfter whenever another transaction touched the wallet in
      // between, corrupting the finance ledger.
      const wallet = await MerchantWallet.findOneAndUpdate(
        { merchantId: parcel.merchantId },
        { $inc: { balance: amount }, $set: { lastTransactionAt: new Date() } },
        { session, returnDocument: 'after' },
      );
      if (!wallet) throw new NotFoundError('Merchant wallet not found');

      const balanceAfter = round2(Number((wallet as any).balance || 0));
      await MerchantWalletTransaction.create([{
        walletId: (wallet as any)._id,
        type: 'REFUND',
        amount,
        balanceAfter,
        reference: String(parcel._id),
        description: `${reason} (${parcel.trackingNumber})`,
        status: 'COMPLETED',
      }], { session });
      await Parcel.findByIdAndUpdate(
        parcel._id,
        { $set: { paymentStatus: 'REFUNDED', refundedAt: new Date() } },
        { session },
      );
      return { amount, method: 'MERCHANT_WALLET' };
    }

    // Gateway / bank transfer: queue a refund for finance review.
    const existing = await Refund.findOne({
      parcelId: String(parcel._id),
      status: { $in: ['PENDING', 'APPROVED', 'PROCESSING'] },
    }).session(session).lean();
    if (!existing) {
      await Refund.create([{
        parcelId: String(parcel._id),
        merchantId: parcel.merchantId,
        amount,
        reason,
        status: 'PENDING',
        requestedBy: actor.id,
      }], { session });
    }
    return { amount, method: 'MANUAL_REVIEW' };
  }

  async create(
    data: any,
    actor: AuthUser,
    externalSession?: mongoose.ClientSession,
    options?: { skipDuplicateCheck?: boolean },
  ) {
    const trackingNumber = generateTrackingNumber();

    if (actor.role === UserRole.MERCHANT || actor.role === UserRole.MERCHANT_STAFF) {
      if (!actor.merchantId) throw new ForbiddenError('No merchant profile');
      const merchant = await Merchant.findById(actor.merchantId).select('verificationStatus isActive').lean();
      if (!merchant || merchant.isActive === false) throw new ForbiddenError('Merchant account is not active');
      if (merchant.verificationStatus !== 'VERIFIED') {
        throw new ForbiddenError('Your merchant account is pending admin approval. You can only view your data until approved.');
      }
      data.merchantId = actor.merchantId;
    }

    // Credit terms are a merchant-only facility: occasional senders pay upfront.
    if (String(data.paymentMethod || '').toUpperCase() === 'CREDIT') {
      if (!data.merchantId || actor.role === UserRole.CUSTOMER) {
        throw new ForbiddenError('Credit payment is only available on merchant accounts with an active contract');
      }
    }

    // Duplicate booking detection: same merchant order ID on an active parcel.
    // Gated by the automation switch; `parcels.duplicateOrderCheck` remains a
    // supported legacy override and a missing key keeps detection on.
    if (options?.skipDuplicateCheck !== true) {
      const dupCheckEnabled =
        (await isAutomationEnabled('automation.duplicateOrderCheck')) &&
        (await getAutomationValue('parcels.duplicateOrderCheck')) !== false;
      if (dupCheckEnabled) {
        const existing = await this.findExistingOrderByMerchantOrder(data);
        if (existing) {
          throw new ConflictError(
            `A parcel with this merchant order ID already exists (tracking ${(existing as any).trackingNumber})`,
          );
        }
      }
    }

    // A store selection overrides the parcel sender address and drives the pickup.
    let store: any = null;
    if (data.storeId) {
      store = await MerchantStore.findOne({
        _id: data.storeId,
        merchantId: data.merchantId,
        isActive: true,
        deletedAt: null,
      }).lean();
      if (!store) throw new NotFoundError('Store not found');
      data.senderName = data.senderName || store.contactName || store.name;
      data.senderPhone = data.senderPhone || store.phone;
      data.senderAddress = `${store.address}, ${store.city}, ${store.district}`;
      data.senderLatitude = store.latitude;
      data.senderLongitude = store.longitude;
    }

    const volumeWeight = data.length && data.width && data.height
      ? Math.ceil((data.length * data.width * data.height) / 5000)
      : 0;

    // Verify the delivery area before anything is written. Explicit area ids
    // are validated against the configured hierarchy; free-text addresses are
    // auto-resolved only when the match is confident.
    const delivery = await this.resolveDeliveryDestination(data, store);
    const receiverUserId = data.recipientUserId || await findReceiverUserId(data.recipientPhone);
    const receiverPreferenceDefaults = receiverUserId
      ? await deliveryPreferenceService.applyToParcel(
          receiverUserId,
          data,
          delivery?.resolved?.districtName || data.recipientDistrict,
        )
      : {};

    // SLA deadlines at booking time (configurable via automation settings).
    const bookingTime = new Date();
    const [pickupHours, deliveryHours] = await Promise.all([
      getAutomationNumber('sla.pickupHours'),
      getAutomationNumber('sla.deliveryHours'),
    ]);
    const slaPickupDueAt = new Date(bookingTime.getTime() + Math.max(0, pickupHours) * HOUR_MS);
    const slaDeliveryDueAt = new Date(bookingTime.getTime() + Math.max(0, deliveryHours) * HOUR_MS);

    // Destination hub hint resolved from the recipient district (best-effort;
    // booking must never fail because no hub covers the district yet).
    let destinationHubId: string | undefined;
    if (data.recipientDistrict) {
      try {
        const hub = await routeService.getHubForDistrict(data.recipientDistrict);
        if (hub?.hubId) destinationHubId = String(hub.hubId);
      } catch {
        // Routing lookup is a hint only.
      }
    }

    // The session may be owned by a caller (bulk create) so that a whole batch
    // commits or rolls back as one unit.
    const session = externalSession ?? (await mongoose.startSession());
    const ownsSession = !externalSession;
    let pickup: any = null;
    let lockerResult: any = null;
    const now = new Date();
    try {
      if (ownsSession) session.startTransaction();

      const [p] = await Parcel.create([{
        trackingNumber,
        merchantId: data.merchantId,
        merchantOrderId: data.merchantOrderId,
        storeId: data.storeId,
        senderName: data.senderName,
        senderPhone: data.senderPhone,
        senderAddress: data.senderAddress,
        senderLatitude: data.senderLatitude,
        senderLongitude: data.senderLongitude,
        recipientName: data.recipientName,
        recipientPhone: data.recipientPhone,
        recipientAltPhone: data.recipientAltPhone,
        recipientUserId: receiverUserId || undefined,
        recipientAddress: data.recipientAddress,
        recipientCity: data.recipientCity,
        recipientDistrict: data.recipientDistrict,
        recipientDivision: data.recipientDivision,
        recipientPostalCode: data.recipientPostalCode,
        recipientUpazila: data.recipientUpazila,
        recipientThana: data.recipientThana,
        recipientArea: data.recipientArea,
        recipientDivisionId: data.recipientDivisionId,
        recipientDistrictId: data.recipientDistrictId,
        recipientUpazilaId: data.recipientUpazilaId,
        recipientThanaId: data.recipientThanaId,
        recipientAreaId: data.recipientAreaId,
        recipientZoneId: data.recipientZoneId,
        recipientZoneCode: data.recipientZoneCode,
        recipientZoneType: data.recipientZoneType,
        recipientLatitude: data.recipientLatitude,
        recipientLongitude: data.recipientLongitude,
        receiverIdentityConfirmedAt: data.receiverConfirmed ? new Date() : undefined,
        receiverIdentityConfirmedBy: data.receiverConfirmed ? actor.id : undefined,
        weight: data.weight || 0,
        length: data.length,
        width: data.width,
        height: data.height,
        volumeWeight,
        packageType: data.packageType || 'SMALL_BOX',
        contents: data.contents,
        declaredValue: data.declaredValue || 0,
        codAmount: data.codAmount || 0,
        deliveryPreference: data.deliveryPreference || receiverPreferenceDefaults.deliveryPreference,
        safePlaceInstructions: receiverPreferenceDefaults.safePlaceInstructions,
        preferredNeighbourName: receiverPreferenceDefaults.preferredNeighbourName,
        preferredNeighbourPhone: receiverPreferenceDefaults.preferredNeighbourPhone,
        preferredNeighbourConsentAt: receiverPreferenceDefaults.preferredNeighbourConsentAt,
        pickupShopId: receiverPreferenceDefaults.pickupShopId,
        pickupShopCode: receiverPreferenceDefaults.pickupShopCode,
        pickupShopName: receiverPreferenceDefaults.pickupShopName,
        pickupShopStatus: receiverPreferenceDefaults.pickupShopStatus,
        pickupShopAssignedAt: receiverPreferenceDefaults.pickupShopAssignedAt,
        isFragile: data.isFragile || false,
        isInsured: data.isInsured || false,
        insuranceValue: data.insuranceValue,
        priority: data.priority || 'STANDARD',
        deliveryNote: data.deliveryNote || receiverPreferenceDefaults.deliveryNote,
        destinationHubId,
        slaPickupDueAt,
        slaDeliveryDueAt,
        slaBreached: false,
        status: ParcelStatus.CREATED,
      }], { session });

      await TrackingEvent.create([{
        parcelId: p._id,
        status: ParcelStatus.CREATED,
        note: 'Parcel created',
        createdBy: actor.id,
      }], { session });

      // Parcel-level origin/destination locker bookings reserve a specific
      // free compartment inside the same transaction as the parcel.
      if (data.originLockerId || data.destinationLockerId) {
        lockerResult = await lockerBookingService.createForParcel({
          parcel: p,
          originLockerId: data.originLockerId,
          destinationLockerId: data.destinationLockerId,
          size: data.lockerSize,
          payer: data.lockerFeePayer,
          actor,
          session,
        });
      }

      let charge = await this.calculateCharge(
        data.merchantId,
        data.weight || 0,
        data.codAmount || 0,
        volumeWeight,
        delivery?.pricingZoneType,
      );

      // Optional promotion: it only reduces a charge produced by the normal
      // pricing path, and the redemption is written inside the booking
      // transaction so a failed booking never consumes a use.
      let promotionEvaluation: PromotionEvaluation | null = null;
      if (data.promotionCode) {
        const evaluation = await promotionsService.evaluate(String(data.promotionCode), {
          audience: data.merchantId
            ? 'MERCHANT'
            : actor.role === UserRole.CUSTOMER
              ? 'CUSTOMER'
              : 'SYSTEM',
          merchantId: data.merchantId,
          customerId: actor.role === UserRole.CUSTOMER ? actor.id : undefined,
          zoneType: delivery?.pricingZoneType,
          serviceType: String(data.priority || 'STANDARD').toUpperCase(),
          deliveryCharge: charge.deliveryCharge,
          codFee: charge.codFee,
        });
        if (!evaluation.valid || evaluation.discountAmount <= 0) {
          throw new BadRequestError(evaluation.reason || 'This promotion cannot be applied');
        }
        const appliesToDelivery = evaluation.appliesTo === 'DELIVERY_CHARGE';
        const deliveryCharge = appliesToDelivery
          ? Math.max(0, charge.deliveryCharge - evaluation.discountAmount)
          : charge.deliveryCharge;
        const codFee = appliesToDelivery
          ? charge.codFee
          : Math.max(0, charge.codFee - evaluation.discountAmount);
        const vatAmount = round2((deliveryCharge + codFee) * 0.05);
        charge = {
          ...charge,
          deliveryCharge: round2(deliveryCharge),
          codFee: round2(codFee),
          vatAmount,
          totalCharge: round2(deliveryCharge + codFee + vatAmount),
        };
        promotionEvaluation = evaluation;
      }

      // Rider commission snapshot — the applicable weight bracket is fixed
      // at booking so later rule changes never affect existing parcels.
      // Commission is optional: no active rules → no snapshot fields.
      const commissionSnapshot = await riderCommissionService.computeSnapshot({
        weight: data.weight || 0,
        volumeWeight,
      });
      const commissionSet: Record<string, any> | null = commissionSnapshot
        ? {
            riderPickupCommission: commissionSnapshot.pickupCommission,
            riderDeliveryCommission: commissionSnapshot.deliveryCommission,
            riderCodCommissionPct: commissionSnapshot.codCommissionPct,
            riderPickupCommissionRuleId: commissionSnapshot.pickupRuleId,
            riderDeliveryCommissionRuleId: commissionSnapshot.deliveryRuleId,
            riderCommissionStatus: 'PENDING',
          }
        : null;
      // Payment policy — an explicit payment-method choice is always respected:
      //   WALLET  → prepaid: the company charge (delivery + COD fee + VAT) is
      //             collected from the merchant wallet at booking time;
      //             insufficient balance blocks the booking (full rollback).
      //   COD     → postpaid: the company charges are netted from the
      //             collected COD at settlement time — no wallet balance is
      //             required at booking (the merchant panel default).
      // The wallet-first automation only decides the fallback for bookings
      // that carry NO payment method (raw API calls); Admin can disable it to
      // make those postpaid (COD) as well.
      const walletFirstEnabled = await isAutomationEnabled('automation.walletFirstPayment');
      const walletPayment =
        data.deliveryChargePaymentMethod === 'WALLET' ||
        data.paymentMethod === 'WALLET' ||
        (walletFirstEnabled && !!data.merchantId && data.paymentMethod === undefined);
      const creditPayment = String(data.paymentMethod || '').toUpperCase() === 'CREDIT' && !walletPayment;
      const chargeMethod: 'WALLET' | 'CASH' | 'CREDIT' =
        walletPayment ? 'WALLET' : creditPayment ? 'CREDIT' : 'CASH';
      const totalCharge = charge ? charge.totalCharge : 0;

      // Credit booking gate: checked before the parcel row is written, and the
      // transaction rolls back on denial. Exposure includes unpaid invoices
      // plus already-credit-booked parcels, so concurrent bookings cannot
      // silently exceed the approved limit.
      let creditContractId: string | undefined;
      if (creditPayment) {
        const credit = await contractsService.checkCredit(String(data.merchantId), totalCharge);
        if (!credit.allowed) throw new BadRequestError(credit.reason || 'Credit limit exceeded');
        creditContractId = credit.contractId;
      }

      let chargeSet: Record<string, any> | null = null;
      if (charge) {
        chargeSet = {
          deliveryCharge: charge.deliveryCharge,
          codFee: charge.codFee,
          vatAmount: charge.vatAmount,
          totalCharge: charge.totalCharge,
          pricingSource: charge.pricingSource,
          deliveryChargePaymentMethod: chargeMethod,
          deliveryChargeStatus:
            chargeMethod === 'WALLET' ? 'PAID' : chargeMethod === 'CREDIT' ? 'PENDING_INVOICE' : 'PENDING_PICKUP',
          deliveryChargeCollection: chargeMethod === 'CASH' ? totalCharge : 0,
          ...(creditContractId ? { creditContractId } : {}),
          ...(promotionEvaluation
            ? {
                discountAmount: promotionEvaluation.discountAmount,
                promotionCode: promotionEvaluation.code,
                promotionId: promotionEvaluation.promotion?.id,
                promotionDiscount: promotionEvaluation.discountAmount,
              }
            : {}),
          ...(commissionSet || {}),
        };
        if (chargeMethod === 'WALLET') {
          chargeSet.paymentMethod = 'WALLET';
          chargeSet.paymentStatus = 'PAID';
          chargeSet.paidAt = new Date();
        } else if (chargeMethod === 'CREDIT') {
          chargeSet.paymentMethod = 'CREDIT';
          chargeSet.paymentStatus = 'UNPAID';
        } else {
          chargeSet.paymentMethod = data.paymentMethod || 'COD';
          chargeSet.paymentStatus = 'UNPAID';
        }
        await Parcel.findByIdAndUpdate(p._id, { $set: chargeSet }, { session });

        if (promotionEvaluation) {
          await promotionsService.redeem(
            promotionEvaluation,
            {
              merchantId: data.merchantId,
              customerId: actor.role === UserRole.CUSTOMER ? actor.id : undefined,
              parcelId: String(p._id),
            },
            session,
          );
        }

        // Deduct the finalized charge from the merchant wallet inside the
        // same transaction as the parcel creation. The debit is guarded
        // atomically so concurrent bookings can never overdraw the wallet.
        if (walletPayment && totalCharge > 0) {
          await this.chargeMerchantWallet(
            data.merchantId,
            totalCharge,
            { parcelId: String(p._id), trackingNumber },
            session,
          );
        }
      }

      // A parcel created from a store automatically requests a pickup at that
      // store when the auto-create-pickup automation is enabled. Consecutive
      // parcels for the same store/day are grouped into one pickup request.
      const hasOriginLocker = Boolean(lockerResult?.bookings?.some((b: any) => b.direction === 'ORIGIN_DROP'));
      if (store && !hasOriginLocker && await isAutomationEnabled('automation.autoCreatePickupRequests')) {
        const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(now); dayEnd.setHours(23, 59, 59, 999);

        const existingPickup = await PickupRequest.findOne({
          merchantId: data.merchantId,
          storeId: String(store._id),
          status: 'PENDING',
          pickupDate: { $gte: dayStart, $lte: dayEnd },
        }).session(session);

        if (existingPickup) {
          const updated = await PickupRequest.findByIdAndUpdate(
            existingPickup._id,
            { $inc: { totalParcels: 1 } },
            { session, returnDocument: 'after' },
          );
          pickup = updated ? (updated as any).toObject() : null;
        } else {
          const [createdPickup] = await PickupRequest.create([{
            merchantId: data.merchantId,
            storeId: String(store._id),
            storeName: store.name,
            requestNumber: `PU-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
            status: 'PENDING',
            pickupDate: now,
            pickupTimeSlot: data.pickupTimeSlot || '09:00-18:00',
            address: store.address,
            city: store.city,
            district: store.district,
            instructions: `Auto pickup requested for store: ${store.name}`,
            latitude: store.latitude,
            longitude: store.longitude,
            totalParcels: 1,
          }], { session });
          pickup = (createdPickup as any).toObject();
        }

        await Parcel.findByIdAndUpdate(p._id, {
          $set: {
            pickupRequestId: pickup._id,
            pickupRequestedAt: now,
            status: ParcelStatus.PICKUP_REQUESTED,
          },
        }, { session });

        await TrackingEvent.create([{
          parcelId: p._id,
          status: ParcelStatus.PICKUP_REQUESTED,
          location: store.address,
          note: `Pickup requested from ${store.name}`,
          createdBy: actor.id,
        }], { session });
      }

      // Transactional outbox: the event row commits with the parcel, so a
      // crash can never leave a committed parcel that was never published.
      await outboxService.enqueue({
        eventName: 'parcel.created',
        aggregateId: String(p._id),
        aggregateType: 'parcel',
        payload: { trackingNumber: (p as any).trackingNumber, merchantId: data.merchantId },
        occurredAt: now,
      }, session);

      if (pickup) {
        await outboxService.enqueue({
          eventName: 'pickup.created',
          aggregateId: String(pickup._id),
          aggregateType: 'pickup',
          payload: { merchantId: data.merchantId, storeId: pickup.storeId },
          occurredAt: now,
        }, session);
      }

      if (ownsSession) await session.commitTransaction();
      const parcel = (p as any).toObject();
      const lockerMode = lockerResult?.lockerMode;
      const result = {
        ...parcel,
        // The charge/payment fields are stamped by a secondary update inside
        // the transaction; merge them so the API response reflects exactly
        // what was charged (and that wallet-first bookings are PAID).
        ...(chargeSet || {}),
        id: parcel._id,
        status: pickup
          ? ParcelStatus.PICKUP_REQUESTED
          : hasOriginLocker
            ? ParcelStatus.LOCKER_BOOKED
            : parcel.status,
        pickupRequestId: pickup?._id,
        pickupRequest: pickup ? { ...pickup, id: pickup._id } : null,
        ...(lockerMode ? { lockerMode } : {}),
        ...(data.originLockerId ? { originLockerId: data.originLockerId } : {}),
        ...(data.destinationLockerId ? { destinationLockerId: data.destinationLockerId } : {}),
        ...(lockerResult
          ? {
              lockerFeePayer: data.lockerFeePayer || 'SENDER',
              lockerFeeAmount: lockerResult.totalFee,
              lockerFeeStatus: lockerResult.totalFee > 0 ? 'PENDING' : 'NOT_REQUIRED',
              lockerBookings: lockerResult.bookings,
              lockerDropCodes: lockerResult.dropCodes,
              lockerPayment: lockerResult.lockerPayment,
            }
          : {}),
      };

      // Side effects are emitted only after the transaction commits; for bulk
      // creates the owning caller emits them once the whole batch commits.
      if (ownsSession) await this.recordParcelCreated(result, actor);

      return result;
    } catch (error) {
      if (ownsSession) await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      if (ownsSession) session.endSession();
    }
  }

  /** Record audit entries after the parcel transaction commits. Domain events
   * are already durably queued in the transactional outbox. */
  private async recordParcelCreated(parcel: any, actor: AuthUser): Promise<void> {
    await auditService.record({
      action: AuditAction.PARCEL_CREATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'parcel',
      resourceId: parcel.id,
      details: {
        trackingNumber: parcel.trackingNumber,
        storeId: parcel.storeId,
        pickupRequestId: parcel.pickupRequestId,
        lockerMode: parcel.lockerMode,
        originLockerId: parcel.originLockerId,
        destinationLockerId: parcel.destinationLockerId,
        lockerFeeAmount: parcel.lockerFeeAmount,
        lockerFeePayer: parcel.lockerFeePayer,
      },
    });
    if (parcel.lockerPayment) {
      await lockerBookingService.notifyFeePaymentDue(parcel, parcel.lockerPayment);
    }
  }

  /**
   * Duplicate booking detection helper: same merchant + merchantOrderId on a
   * parcel that is not cancelled. Returns the existing parcel (or null).
   */
  private async findExistingOrderByMerchantOrder(data: any, merchantIdHint?: any): Promise<any | null> {
    if (!data || !data.merchantOrderId) return null;
    const merchantId = merchantIdHint ?? data.merchantId;
    if (!merchantId) return null;
    return Parcel.findOne({
      merchantId: String(merchantId),
      merchantOrderId: String(data.merchantOrderId),
      status: { $ne: 'CANCELLED' },
    }).select('trackingNumber').lean();
  }

  /**
   * Bulk creation from a JSON array. Rows that duplicate an existing active
   * parcel are flagged per-row (reason DUPLICATE) and skipped instead of
   * aborting the whole batch; the remaining valid rows are written inside a
   * single transaction, so a validation failure on item 8 still rolls back
   * items 1-7.
   */
  async bulkCreate(items: any[], actor: AuthUser) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestError('At least one parcel is required');
    }
    if (items.length > 100) {
      throw new BadRequestError('Maximum 100 parcels per bulk request');
    }
    return this.processBulkRows(items.map((data, index) => ({ row: index + 1, data })), actor);
  }

  /** Excel template with the exact headers the uploader understands. */
  async buildBulkTemplate(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Parcels');
    const headers = [
      'Merchant Order ID', 'Sender Name', 'Sender Phone', 'Sender Address',
      'Recipient Name', 'Recipient Phone', 'Recipient Alt Phone',
      'Recipient Address', 'Recipient City', 'Recipient District',
      'Recipient Division', 'Recipient Postal Code', 'Weight (kg)',
      'Package Type', 'Contents', 'Declared Value', 'COD Amount',
      'Priority', 'Delivery Note',
    ];
    sheet.addRow(headers);
    sheet.addRow([
      'ORD-1001', 'Demo Mart Ltd', '01710002201', 'Banani, Dhaka',
      'Karim Uddin', '01811111111', '', 'House 5, Road 7, Banani',
      'Banani', 'Dhaka', 'Dhaka', '1213', 0.5,
      'SMALL_BOX', 'T-shirt', 500, 600, 'STANDARD', 'Handle with care',
    ]);
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.columns = headers.map((header) => ({
      width: Math.max(14, Math.min(30, header.length + 4)),
    }));

    const info = workbook.addWorksheet('Instructions');
    info.addRows([
      ['Required columns', 'Recipient Name, Recipient Phone, Recipient Address, Recipient District, Recipient City, Recipient Division'],
      ['Priority', 'STANDARD, EXPRESS, SAME_DAY or SCHEDULED'],
      ['Weight', 'Number in kilograms (for example 0.5)'],
      ['COD Amount', 'Cash-on-delivery amount in BDT; leave blank for prepaid'],
      ['Phone numbers', 'Use 11-digit local format (01XXXXXXXXX). Excel numbers that lost the leading zero are repaired automatically.'],
      ['Limits', 'Maximum 500 data rows and 5 MB per file. Only .xlsx (not legacy .xls) or .csv files.'],
      ['Sender fields', 'Optional for merchant uploads — the merchant profile is used when blank.'],
    ]);
    info.getColumn(1).font = { bold: true };
    info.getColumn(1).width = 20;
    info.getColumn(2).width = 90;

    return Buffer.from(await workbook.xlsx.writeBuffer() as any);
  }

  /**
   * Bulk booking from an uploaded CSV/XLSX file. Headers are mapped
   * case-insensitively (English and Bangla aliases, unknown columns ignored).
   * Rows go through the same shared processor as the JSON bulk API, with
   * required-field pre-validation so bad rows are reported with their file row
   * number instead of aborting the batch.
   */
  async bulkCreateFromFile(buffer: Buffer, filename: string, actor: AuthUser) {
    if (!buffer || buffer.length === 0) throw new BadRequestError('No file uploaded');
    if (buffer.length > BULK_FILE_MAX_BYTES) throw new BadRequestError('File too large (maximum 5MB)');

    const parsed = await parseBulkFile(buffer, filename);
    if (parsed.length === 0) throw new BadRequestError('No data rows found in file');
    if (parsed.length > BULK_FILE_MAX_ROWS) {
      throw new BadRequestError(`Maximum ${BULK_FILE_MAX_ROWS} rows per file`);
    }

    // Uploaded rows rarely carry sender details — default them from the
    // merchant profile (merchant actors) unless the file overrides them.
    let defaults: Record<string, any> = {};
    if (actor.merchantId) {
      const merchant = await Merchant.findById(actor.merchantId)
        .select('companyName tradeName phone address city district')
        .lean();
      const m: any = merchant;
      if (m) {
        defaults = {
          senderName: m.companyName || m.tradeName,
          senderPhone: m.phone,
          ...(m.address ? { senderAddress: [m.address, m.city, m.district].filter(Boolean).join(', ') } : {}),
        };
      }
    }

    const rows = parsed.map(({ row, data }) => ({ row, data: { ...defaults, ...data } }));
    return this.processBulkRows(rows, actor, { validateRequired: true });
  }

  /**
   * Shared bulk row processor for the JSON API and CSV/XLSX uploads.
   *
   * 1. Optional required-field pre-validation (file uploads).
   * 2. Per-row zod validation against the create schema (file uploads never
   *    pass the route validator, so this is where malformed rows are caught).
   * 3. Per-row duplicate check — within the batch AND against existing
   *    parcels; duplicates are reported, not fatal.
   * 4. Valid rows are created inside a single transaction; any other creation
   *    failure aborts the batch and rethrows (all-or-nothing, as before).
   *
   * Returns per-row results plus `created`/`failed` counts.
   */
  private async processBulkRows(
    rows: { row: number; data: any }[],
    actor: AuthUser,
    options: { validateRequired?: boolean } = {},
  ): Promise<{ created: number; failed: number; results: BulkRowResult[] }> {
    const results: BulkRowResult[] = rows.map(({ row }) => ({ row, ok: false, reason: 'SKIPPED' }));
    const valid: { index: number; data: any }[] = [];

    const dupCheckEnabled =
      (await isAutomationEnabled('automation.duplicateOrderCheck')) &&
      (await getAutomationValue('parcels.duplicateOrderCheck')) !== false;

    // Order ids seen in this batch, keyed per merchant. The DB check below
    // cannot catch these (nothing is written yet) and without it two rows in
    // one file with the same order id would both be created.
    const seenOrderIds = new Set<string>();

    for (let i = 0; i < rows.length; i++) {
      const { row, data } = rows[i];

      if (options.validateRequired) {
        const missing = BULK_REQUIRED_FIELDS.filter((field) => !data[field]);
        if (missing.length > 0) {
          results[i] = {
            row,
            ok: false,
            reason: 'MISSING_FIELDS',
            message: `Missing required field(s): ${missing.join(', ')}`,
          };
          continue;
        }
      }

      // merchantId / storeId are actor-controlled (or already route-validated)
      // ids, never file columns — exclude them so the uuid constraint cannot
      // reject rows the service itself scopes to the acting merchant.
      const { merchantId: _rowMerchantId, storeId: _rowStoreId, ...rowInput } = data ?? {};
      const parsedRow = createParcelSchema.safeParse(rowInput);
      if (!parsedRow.success) {
        results[i] = {
          row,
          ok: false,
          reason: 'INVALID',
          message: parsedRow.error.issues[0]?.message ?? 'Row failed parcel validation',
        };
        continue;
      }

      if (data.merchantOrderId) {
        const orderKey = `${data.merchantId ?? actor.merchantId}::${data.merchantOrderId}`;
        if (seenOrderIds.has(orderKey)) {
          results[i] = {
            row,
            ok: false,
            reason: 'DUPLICATE',
            message: 'Duplicate order ID within this batch',
          };
          continue;
        }
        seenOrderIds.add(orderKey);
      }

      if (dupCheckEnabled) {
        const existing = await this.findExistingOrderByMerchantOrder(data, data.merchantId ?? actor.merchantId);
        if (existing) {
          results[i] = {
            row,
            ok: false,
            reason: 'DUPLICATE',
            existingTrackingNumber: (existing as any).trackingNumber,
          };
          continue;
        }
      }

      valid.push({ index: i, data });
    }

    if (valid.length > 0) {
      const session = await mongoose.startSession();
      try {
        session.startTransaction();
        for (const { index, data } of valid) {
          try {
            const parcel = await this.create(data, actor, session, { skipDuplicateCheck: true });
            results[index] = {
              row: rows[index].row,
              ok: true,
              trackingNumber: (parcel as any).trackingNumber,
              parcel,
            };
          } catch (error: any) {
            // A concurrent booking won the (merchantId, merchantOrderId)
            // unique index between the pre-check and the write: abort the
            // batch with a clear conflict instead of an opaque driver error.
            const isDuplicateKey = Number(error?.code) === 11000
              || (error?.name === 'MongoServerError' && Number(error?.code) === 11000);
            if (isDuplicateKey) {
              throw new ConflictError('A parcel with this merchant order ID already exists');
            }
            throw error;
          }
        }
        await session.commitTransaction();
      } catch (error) {
        await session.abortTransaction().catch(() => undefined);
        throw error;
      } finally {
        session.endSession();
      }
    }

    // Side effects are emitted only after the batch commits.
    for (const result of results) {
      if (result.ok && result.parcel) await this.recordParcelCreated(result.parcel, actor);
    }

    const created = results.filter((r) => r.ok).length;
    return { created, failed: results.length - created, results };
  }

  /**
   * Verify/auto-resolve the delivery hierarchy for a new parcel.
   *
   * - An explicitly supplied area id is validated (active + deliverable).
   * - A typed address is auto-resolved only when the match is confident.
   * - If nothing resolves, the legacy free-text fields are kept so existing
   *   integrations keep working, but caller-supplied hierarchy ids are
   *   dropped (they were never validated).
   */
  private async resolveDeliveryDestination(
    data: any,
    store: any,
  ): Promise<{ resolved: any; pricingZoneType: string } | null> {
    const resolved = await addressService.resolveParcelDestination({
      areaId: data.recipientAreaId,
      thanaId: data.recipientThanaId,
      upazilaId: data.recipientUpazilaId,
      districtId: data.recipientDistrictId,
      divisionId: data.recipientDivisionId,
      postalCode: data.recipientPostalCode,
      address: data.recipientAddress,
      hints: {
        divisionName: data.recipientDivision,
        districtName: data.recipientDistrict,
        thanaName: data.recipientThana || data.recipientCity,
        postalCode: data.recipientPostalCode,
      },
    });

    if (!resolved) {
      // Nothing confident resolved: the caller-supplied hierarchy ids were
      // never validated against the configured tree, and persisting them
      // would fabricate a routable destination (hub routing, zone pricing)
      // out of untrusted input. Free-text names are kept for the legacy
      // flow; only ids actually supplied are cleared.
      for (const idField of [
        'recipientDivisionId',
        'recipientDistrictId',
        'recipientUpazilaId',
        'recipientThanaId',
        'recipientAreaId',
        'recipientZoneId',
        'recipientZoneCode',
        'recipientZoneType',
      ]) {
        if (data[idField] !== undefined && data[idField] !== null) delete data[idField];
      }
      return null;
    }

    const suppliedPostal = /^\d{4}$/.test(String(data.recipientPostalCode || ''))
      ? String(data.recipientPostalCode)
      : '';
    const postalCode = suppliedPostal && (resolved.postalCodes || []).includes(suppliedPostal)
      ? suppliedPostal
      : resolved.postalCode || suppliedPostal || undefined;

    // Keep the caller-supplied labels when the configured hierarchy is
    // incomplete. Previously an unseeded district/division row blanked these
    // out with `undefined`, which then failed the required parcel fields and
    // aborted creation with an opaque error.
    data.recipientDivision = resolved.divisionName
      || data.recipientDivision
      || resolved.districtName
      || resolved.thanaName
      || resolved.areaName;
    data.recipientDistrict = resolved.districtName
      || data.recipientDistrict
      || resolved.thanaName
      || resolved.areaName;
    data.recipientUpazila = resolved.upazilaName || data.recipientUpazila;
    data.recipientThana = resolved.thanaName || data.recipientThana;
    data.recipientArea = resolved.areaName || data.recipientArea;
    data.recipientCity = resolved.thanaName || resolved.upazilaName || resolved.areaName || data.recipientCity;
    data.recipientPostalCode = postalCode || data.recipientPostalCode;
    data.recipientDivisionId = resolved.divisionId || data.recipientDivisionId;
    data.recipientDistrictId = resolved.districtId || data.recipientDistrictId;
    data.recipientUpazilaId = resolved.upazilaId || data.recipientUpazilaId;
    data.recipientThanaId = resolved.thanaId || data.recipientThanaId;
    data.recipientAreaId = resolved.areaId;
    data.recipientZoneId = resolved.zoneId || data.recipientZoneId;
    data.recipientZoneCode = resolved.zoneCode || data.recipientZoneCode;
    data.recipientZoneType = resolved.zoneType || data.recipientZoneType;
    if (data.recipientLatitude === undefined && typeof resolved.latitude === 'number') {
      data.recipientLatitude = resolved.latitude;
    }
    if (data.recipientLongitude === undefined && typeof resolved.longitude === 'number') {
      data.recipientLongitude = resolved.longitude;
    }

    const pricingZoneType = derivePricingZoneType({
      zoneType: resolved.zoneType,
      deliveryAvailable: resolved.deliveryAvailable,
      destinationDistrict: resolved.districtName,
      destinationDivision: resolved.divisionName,
      originDistrict: store?.district,
      originDivision: store?.division,
    });

    return { resolved, pricingZoneType };
  }

  async getById(id: string, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    await this.assertCanRead(parcel, actor);

    const [trackingEvents, merchant, pickupRequest, returnRequest, assignment, rider, store] = await Promise.all([
      TrackingEvent.find({ parcelId: id }).sort({ createdAt: -1 }).lean(),
      (parcel as any).merchantId ? Merchant.findById((parcel as any).merchantId).select('companyName phone tradeName').lean() : null,
      (parcel as any).merchantId ? PickupRequest.findOne({ merchantId: (parcel as any).merchantId }).sort({ createdAt: -1 }).lean() : null,
      ReturnRequest.findOne({ parcelId: id }).lean(),
      DeliveryAssignment.findOne({ parcelId: id }).sort({ createdAt: -1 }).lean(),
      (parcel as any).deliveryAssignedTo ? Rider.findById((parcel as any).deliveryAssignedTo).lean() : null,
      (parcel as any).storeId
        ? MerchantStore.findById((parcel as any).storeId)
            .select('name phone address city district division postalCode latitude longitude googleMapsLink')
            .lean()
        : null,
    ]);

    const riderUser = rider ? await User.findById((rider as any).userId).select('fullName phone').lean() : null;
    const riderLat = Number((rider as any)?.currentLatitude);
    const riderLng = Number((rider as any)?.currentLongitude);
    const riderLive =
      rider &&
      Number.isFinite(riderLat) &&
      Number.isFinite(riderLng) &&
      (riderLat !== 0 || riderLng !== 0) &&
      (['OUT_FOR_DELIVERY', 'RIDER_ASSIGNED', 'IN_TRANSIT'].includes(String((parcel as any).status)) ||
        ['ASSIGNED', 'IN_TRANSIT'].includes(String((assignment as any)?.status)))
        ? {
            latitude: riderLat,
            longitude: riderLng,
            updatedAt: (rider as any).lastLocationUpdate ?? null,
            status: (rider as any).status ?? null,
          }
        : null;

    const pickupLat = Number((parcel as any).senderLatitude ?? (store as any)?.latitude ?? (pickupRequest as any)?.latitude);
    const pickupLng = Number((parcel as any).senderLongitude ?? (store as any)?.longitude ?? (pickupRequest as any)?.longitude);
    const dropLat = Number((parcel as any).recipientLatitude);
    const dropLng = Number((parcel as any).recipientLongitude);
    const deliveryLat = Number((assignment as any)?.deliveryLatitude ?? (parcel as any).deliveryLatitude);
    const deliveryLng = Number((assignment as any)?.deliveryLongitude ?? (parcel as any).deliveryLongitude);
    const hasProof =
      String((parcel as any).status) === 'DELIVERED' || String((assignment as any)?.status) === 'DELIVERED';
    const deliveryProof = hasProof
      ? {
          photo: (assignment as any)?.deliveryPhoto || (parcel as any).deliveryPhoto || null,
          signature: (assignment as any)?.signature || (parcel as any).signature || null,
          location: (assignment as any)?.deliveryLocation || (parcel as any).deliveryLocation || null,
          latitude: Number.isFinite(deliveryLat) && deliveryLat !== 0 ? deliveryLat : null,
          longitude: Number.isFinite(deliveryLng) && deliveryLng !== 0 ? deliveryLng : null,
          deliveredAt: (assignment as any)?.deliveredAt || (parcel as any).deliveredAt || null,
          receivedBy: (parcel as any).receivedBy || null,
          verified: Boolean((assignment as any)?.otpVerified),
        }
      : null;

    return {
      ...(parcel as any),
      id: (parcel as any)._id,
      lockerFeePaymentUrl: lockerBookingService.getFeePaymentUrl((parcel as any).lockerFeePaymentId),
      trackingEvents: trackingEvents.map((e: any) => ({ ...e, id: e._id })),
      merchant: merchant ? { id: (merchant as any)._id, companyName: (merchant as any).companyName || (merchant as any).tradeName, phone: (merchant as any).phone } : ((parcel as any).merchant || null),
      merchantName: (merchant as any)?.companyName || (merchant as any)?.tradeName || (parcel as any).merchantName || (parcel as any).merchant?.companyName || 'N/A',
      merchantPhone: (merchant as any)?.phone || (parcel as any).merchantPhone || null,
      rider: rider ? { id: (rider as any)._id, name: (riderUser as any)?.fullName || (rider as any).name, phone: (riderUser as any)?.phone || (rider as any).phone, status: (rider as any).status } : null,
      riderName: (riderUser as any)?.fullName || (rider as any)?.name || (parcel as any).riderName || (assignment ? 'Assigned' : 'Not assigned'),
      riderLocation: riderLive,
      store: store ? { ...store, id: (store as any)._id } : null,
      pickupLocation:
        Number.isFinite(pickupLat) && Number.isFinite(pickupLng) && (pickupLat !== 0 || pickupLng !== 0)
          ? {
              latitude: pickupLat,
              longitude: pickupLng,
              address: (parcel as any).senderAddress || (store as any)?.address || (pickupRequest as any)?.address || null,
              city: (parcel as any).senderCity || (store as any)?.city || (pickupRequest as any)?.city || null,
              district: (parcel as any).senderDistrict || (store as any)?.district || (pickupRequest as any)?.district || null,
            }
          : null,
      dropoffLocation:
        Number.isFinite(dropLat) && Number.isFinite(dropLng) && (dropLat !== 0 || dropLng !== 0)
          ? {
              latitude: dropLat,
              longitude: dropLng,
              address: (parcel as any).recipientAddress || null,
              city: (parcel as any).recipientCity || null,
              district: (parcel as any).recipientDistrict || null,
            }
          : null,
      deliveryProof,
      origin: (parcel as any).origin || (parcel as any).senderDistrict || (parcel as any).senderCity || (parcel as any).pickupRequest?.city || null,
      originAddress: (parcel as any).originAddress || (parcel as any).senderAddress || (parcel as any).pickupRequest?.address || null,
      destination: (parcel as any).destination || (parcel as any).recipientDistrict || (parcel as any).recipientCity || null,
      destinationAddress: (parcel as any).destinationAddress || (parcel as any).recipientAddress || null,
      pickupRequest: pickupRequest ? { ...(pickupRequest as any), id: (pickupRequest as any)._id } : null,
      returnRequest: returnRequest ? { ...(returnRequest as any), id: (returnRequest as any)._id } : null,
    };
  }

  async getByTracking(trackingNumber: string) {
    const parcel = await Parcel.findOne({ trackingNumber }).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    const [trackingEvents, merchant] = await Promise.all([
      TrackingEvent.find({ parcelId: parcel._id }).sort({ createdAt: -1 }).lean(),
      Merchant.findById(parcel.merchantId).select('companyName').lean(),
    ]);

    const { deliveryOtp, ...safe } = parcel;
    return {
      ...safe,
      id: parcel._id,
      trackingEvents: trackingEvents.map((e: any) => ({ ...e, id: e._id })),
      merchant: merchant ? { id: (merchant as any)._id, companyName: (merchant as any).companyName } : null,
    };
  }

  /**
   * Receiver identity/history lookup for booking forms.
   *
   * Receivers are matched by the last 11 digits of their phone number so
   * `01712345678`, `+8801712345678` and `8801712345678` resolve to the same
   * person. The response is deliberately aggregate-first: booking staff see
   * how many parcels were received, refused or placed on hold, plus the recent
   * parcel history and a risk level.
   */
  async receiverHistory(
    rawPhone: string,
    options: { name?: string; limit?: number } = {},
  ) {
    const raw = String(rawPhone || '').trim();
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 6) {
      throw new BadRequestError('Enter a valid receiver phone number');
    }
    const local = digits.length >= 11 ? digits.slice(-11) : digits;
    const phoneRegex = new RegExp(`${escapeRegex(local)}$`);
    const filter: Record<string, any> = {
      deletedAt: null,
      $or: [
        { recipientPhone: phoneRegex },
        { recipientAltPhone: phoneRegex },
      ],
    };
    const recentLimit = Math.min(Math.max(Number(options.limit) || 10, 1), 25);

    const [statusRows, recent, idRows] = await Promise.all([
      Parcel.aggregate([
        { $match: { deletedAt: null, $or: filter.$or } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            cod: { $sum: { $ifNull: ['$codAmount', 0] } },
            firstSeenAt: { $min: '$createdAt' },
            lastSeenAt: { $max: '$createdAt' },
            lastDeliveredAt: { $max: '$deliveredAt' },
          },
        },
      ]),
      Parcel.find(filter)
        .select('trackingNumber recipientName recipientPhone recipientCity recipientDistrict status codAmount createdAt deliveredAt updatedAt')
        .sort({ createdAt: -1 })
        .limit(recentLimit)
        .lean(),
      Parcel.find({ deletedAt: null, $or: filter.$or })
        .select('_id')
        .limit(2000)
        .lean(),
    ]);

    const statusCounts: Record<string, number> = {};
    const codByStatus: Record<string, number> = {};
    let firstSeenAt: Date | null = null;
    let lastSeenAt: Date | null = null;
    let lastDeliveredAt: Date | null = null;
    let total = 0;
    for (const row of statusRows as any[]) {
      const status = String(row._id || 'UNKNOWN');
      const count = Number(row.count || 0);
      statusCounts[status] = count;
      codByStatus[status] = Number(row.cod || 0);
      total += count;
      if (row.firstSeenAt && (!firstSeenAt || row.firstSeenAt < firstSeenAt)) firstSeenAt = row.firstSeenAt;
      if (row.lastSeenAt && (!lastSeenAt || row.lastSeenAt > lastSeenAt)) lastSeenAt = row.lastSeenAt;
      if (row.lastDeliveredAt && (!lastDeliveredAt || row.lastDeliveredAt > lastDeliveredAt)) lastDeliveredAt = row.lastDeliveredAt;
    }

    const parcelIds = (idRows as any[]).map((row) => row._id);
    const assignments = parcelIds.length
      ? await DeliveryAssignment.find({ parcelId: { $in: parcelIds } })
          .select('parcelId failReason createdAt')
          .lean()
      : [];
    const refusalMap = new Map<string, { at: Date | null; reason: string }>();
    for (const assignment of assignments as any[]) {
      if (String(assignment.failReason || '').toUpperCase() !== 'CUSTOMER_REFUSED') continue;
      const key = String(assignment.parcelId);
      const at = assignment.createdAt ? new Date(assignment.createdAt) : null;
      const previous = refusalMap.get(key);
      if (!previous || (at && (!previous.at || at > previous.at))) {
        refusalMap.set(key, { at, reason: String(assignment.failReason) });
      }
    }
    const refused = refusalMap.size;
    const received = statusCounts.DELIVERED || 0;
    const held = statusCounts.ON_HOLD || 0;
    const failed = statusCounts.FAILED_DELIVERY || 0;
    const returned = statusCounts.RETURNED || 0;
    const cancelled = statusCounts.CANCELLED || 0;
    const active = total - received - returned - cancelled - failed - held;
    const refusalRate = total > 0 ? Math.round((refused / total) * 10000) / 100 : 0;
    const successRate = total > 0 ? Math.round((received / total) * 10000) / 100 : 0;
    const riskLevel = total === 0
      ? 'NEW'
      : refused >= 2 || held >= 2 || refusalRate >= 40
        ? 'HIGH'
        : refused >= 1 || held >= 1 || failed >= 2 || refusalRate >= 20
          ? 'MEDIUM'
          : 'LOW';
    const lastRefusedAt = [...refusalMap.values()].reduce<Date | null>(
      (latest, item) => (item.at && (!latest || item.at > latest) ? item.at : latest),
      null,
    );

    return {
      phone: raw,
      normalizedPhone: local,
      name: options.name?.trim() || null,
      checkedAt: new Date(),
      summary: {
        total,
        received,
        refused,
        held,
        failed,
        returned,
        cancelled,
        active: Math.max(0, active),
        codReceived: Math.round(Number(codByStatus.DELIVERED || 0) * 100) / 100,
        refusalRate,
        successRate,
        riskLevel,
        requiresConfirmation: riskLevel !== 'LOW',
        firstSeenAt,
        lastSeenAt,
        lastDeliveredAt,
        lastRefusedAt,
      },
      recent: (recent as any[]).map((parcel) => {
        const refusal = refusalMap.get(String(parcel._id));
        return {
          id: parcel._id,
          trackingNumber: parcel.trackingNumber,
          recipientName: parcel.recipientName,
          recipientPhone: parcel.recipientPhone,
          recipientCity: parcel.recipientCity,
          recipientDistrict: parcel.recipientDistrict,
          status: parcel.status,
          codAmount: Number(parcel.codAmount || 0),
          createdAt: parcel.createdAt,
          deliveredAt: parcel.deliveredAt,
          refused: Boolean(refusal),
          failReason: refusal?.reason || null,
        };
      }),
    };
  }

  /**
   * "My Delivery": parcels where the signed-in user is the receiver, matched by
   * linked account id, phone number or full name. Used by the customer and
   * merchant apps/panels.
   */
  async myDeliveries(query: Record<string, any>, actor: AuthUser) {
    const user = await User.findById(actor.id).select('fullName phone').lean();
    if (!user) throw new NotFoundError('User not found');
    const { page, limit, skip } = parsePagination(query);
    const or: Record<string, any>[] = [{ recipientUserId: actor.id }];
    const digits = String((user as any).phone || '').replace(/\D/g, '');
    if (digits.length >= 6) {
      const local = digits.length >= 11 ? digits.slice(-11) : digits;
      or.push({ recipientPhone: { $regex: `${escapeRegex(local)}$` } });
    }
    if ((user as any).fullName) {
      or.push({ recipientName: { $regex: `^${escapeRegex(String((user as any).fullName).trim())}$`, $options: 'i' } });
    }
    const filter: Record<string, any> = { deletedAt: null, $or: or };
    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.search) {
      const term = escapeRegex(String(query.search));
      filter.$and = [{
        $or: [
          { trackingNumber: { $regex: term, $options: 'i' } },
          { senderName: { $regex: term, $options: 'i' } },
          { recipientName: { $regex: term, $options: 'i' } },
        ],
      }];
    }
    const [data, total] = await Promise.all([
      Parcel.find(filter)
        .select(
          'trackingNumber status recipientName recipientPhone recipientCity recipientDistrict ' +
          'senderName senderPhone senderAddress senderCity senderDistrict weight packageType codAmount ' +
          'deliveryCharge codFee vatAmount totalCharge paymentMethod paymentStatus deliveryChargePaymentMethod ' +
          'deliveryChargeStatus codStatus expectedDelivery deliveredAt createdAt deliveredPhoto deliveryPhoto',
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Parcel.countDocuments(filter),
    ]);
    return {
      data: data.map((parcel: any) => ({ ...parcel, id: parcel._id })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }

  async list(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};

    if (actor.merchantId) {
      filter.merchantId = actor.merchantId;
    }
    if (actor.hubId && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)) {
      filter.currentHubId = actor.hubId;
    }
    if (actor.role === UserRole.RIDER) {
      const rider = await Rider.findOne({ userId: actor.id }).select('_id').lean();
      filter.deliveryAssignedTo = rider ? String((rider as any)._id) : '__no_rider__';
    }
    if (actor.role === UserRole.CUSTOMER) {
      const user = await User.findById(actor.id).select('phone').lean();
      const scope: Record<string, any>[] = [{ userId: actor.id }];
      if ((user as any)?.phone) scope.push({ recipientPhone: (user as any).phone });
      filter.$or = scope;
    }

    // Staff filters may narrow the scope, but a scoped actor can never widen it.
    if (query.hubId && !actor.hubId) filter.currentHubId = query.hubId;
    if (query.riderId && actor.role !== UserRole.RIDER) filter.deliveryAssignedTo = query.riderId;
    if (query.status) filter.status = query.status;
    if (query.statuses) filter.status = { $in: String(query.statuses).split(',') };
    if (query.merchantId && !actor.merchantId) filter.merchantId = query.merchantId;
    if (query.recipientPhone) filter.recipientPhone = { $regex: escapeRegex(query.recipientPhone) };
    if (query.recipientDistrict) filter.recipientDistrict = query.recipientDistrict;
    if (query.priority) filter.priority = query.priority;
    if (query.fromDate || query.toDate) {
      filter.createdAt = {};
      if (query.fromDate) filter.createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) filter.createdAt.$lte = new Date(query.toDate);
    }
    if (query.search) {
      const term = escapeRegex(String(query.search));
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [
            { trackingNumber: { $regex: term, $options: 'i' } },
            { recipientName: { $regex: term, $options: 'i' } },
            { recipientPhone: { $regex: term } },
            { merchantOrderId: { $regex: term, $options: 'i' } },
          ],
        },
      ];
    }

    const sort: Record<string, 1 | -1> = {};
    if (['createdAt', 'updatedAt', 'recipientDistrict', 'priority', 'status', 'codAmount'].includes(query.sortBy)) {
      sort[query.sortBy] = query.sortOrder === 'asc' ? 1 : -1;
    } else {
      sort.createdAt = -1;
    }

    const [data, total] = await Promise.all([
      (query.include === 'merchant'
        ? Parcel.find(filter).populate('merchantId', 'companyName phone')
        : Parcel.find(filter)
      ).sort(sort).skip(skip).limit(limit).lean(),
      Parcel.countDocuments(filter),
    ]);

    return {
      data: data.map((p: any) => ({
        ...p,
        id: p._id,
        // Populated merchant (include=merchant) is normalized to an object with id.
        merchant: (p.merchantId && (p.merchantId as any).companyName)
          ? { ...(p.merchantId as any), id: (p.merchantId as any)._id }
          : p.merchant,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  private deliveryOptionState(parcel: any): { canChange: boolean; reason: string | null } {
    if (DELIVERY_OPTION_BLOCKED_STATUSES.includes(parcel.status as ParcelStatus)) {
      return { canChange: false, reason: `Delivery options can no longer be changed once a parcel is ${String(parcel.status).replace(/_/g, ' ').toLowerCase()}` };
    }
    if (['IN_STOCK', 'COLLECTED'].includes(String(parcel.pickupShopStatus || ''))) {
      return { canChange: false, reason: 'Delivery options are locked after the parcel reaches a pickup shop' };
    }
    return { canChange: true, reason: null };
  }

  private async assertCanManageDelivery(parcel: any, actor: AuthUser): Promise<void> {
    const allowed = [
      UserRole.SUPER_ADMIN, UserRole.ADMIN,
      UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
      UserRole.MERCHANT, UserRole.MERCHANT_STAFF,
      UserRole.CUSTOMER,
    ];
    if (!allowed.includes(actor.role as any)) {
      throw new ForbiddenError('You cannot change delivery options for this parcel');
    }
    await this.assertCanRead(parcel, actor);
  }

  private async findDeliveryPickupShop(shopId: string, parcel: any, actor: AuthUser): Promise<any> {
    const shop = await PickupShop.findById(shopId).lean();
    if (!shop) throw new NotFoundError('Pickup shop not found');
    if (!(shop as any).isActive || (shop as any).status !== 'ACTIVE') {
      throw new BadRequestError('Selected pickup shop is not accepting parcels');
    }
    // Recipients may only redirect within their own district; staff may
    // override when a customer is moving between nearby counters.
    if (
      actor.role === UserRole.CUSTOMER
      && String(parcel.recipientDistrict || '').trim()
      && String((shop as any).district || '').trim()
      && String(parcel.recipientDistrict).trim().toLowerCase() !== String((shop as any).district).trim().toLowerCase()
    ) {
      throw new BadRequestError('Choose a pickup shop in the recipient district');
    }
    const stockCount = await Parcel.countDocuments({ pickupShopId: shopId, pickupShopStatus: 'IN_STOCK' });
    if (stockCount >= Number((shop as any).capacity || 0)) {
      throw new BadRequestError('Selected pickup shop is currently full');
    }
    return shop;
  }

  private deliveryCutoff(): { cutoffAt: string; afterCutoff: boolean; effectiveFrom: string } {
    // Bangladesh has a fixed UTC+6 offset (no daylight saving).
    const now = new Date();
    const dhakaNow = new Date(now.getTime() + 6 * HOUR_MS);
    const cutoffAt = new Date(Date.UTC(
      dhakaNow.getUTCFullYear(),
      dhakaNow.getUTCMonth(),
      dhakaNow.getUTCDate(),
      DELIVERY_OPTION_CUTOFF_HOUR - 6,
      0, 0, 0,
    ));
    const afterCutoff = now.getTime() > cutoffAt.getTime();
    const effectiveFrom = afterCutoff
      ? new Date(Date.UTC(dhakaNow.getUTCFullYear(), dhakaNow.getUTCMonth(), dhakaNow.getUTCDate() + 1, 9 - 6, 0, 0, 0))
      : now;
    return { cutoffAt: cutoffAt.toISOString(), afterCutoff, effectiveFrom: effectiveFrom.toISOString() };
  }

  async getDeliveryOptions(id: string, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    await this.assertCanRead(parcel, actor);

    const district = String((parcel as any).recipientDistrict || '').trim();
    const shops = await PickupShop.find({
      status: 'ACTIVE',
      isActive: true,
      ...(district ? { district: { $regex: `^${escapeRegex(district)}$`, $options: 'i' } } : {}),
    }).limit(30).lean();

    const ids = shops.map((shop: any) => String(shop._id));
    const counts = ids.length
      ? await Parcel.aggregate([
        { $match: { pickupShopId: { $in: ids }, pickupShopStatus: 'IN_STOCK' } },
        { $group: { _id: '$pickupShopId', count: { $sum: 1 } } },
      ])
      : [];
    const countMap = new Map(counts.map((row: any) => [String(row._id), row.count]));
    const state = this.deliveryOptionState(parcel);

    return {
      parcelId: id,
      trackingNumber: (parcel as any).trackingNumber,
      status: (parcel as any).status,
      preference: (parcel as any).deliveryPreference || 'DOOR',
      safePlaceInstructions: (parcel as any).safePlaceInstructions || null,
      preferredNeighbourName: (parcel as any).preferredNeighbourName || null,
      preferredNeighbourPhone: (parcel as any).preferredNeighbourPhone || null,
      neighbourConsentAt: (parcel as any).preferredNeighbourConsentAt || null,
      deliveryWindowStart: (parcel as any).deliveryWindowStart || null,
      deliveryWindowEnd: (parcel as any).deliveryWindowEnd || null,
      pickupShop: (parcel as any).pickupShopId
        ? {
          id: String((parcel as any).pickupShopId),
          code: (parcel as any).pickupShopCode || null,
          name: (parcel as any).pickupShopName || null,
          status: (parcel as any).pickupShopStatus || null,
          assignedAt: (parcel as any).pickupShopAssignedAt || null,
        }
        : null,
      redirectCount: Number((parcel as any).redirectCount || 0),
      lastRedirectAt: (parcel as any).lastRedirectAt || null,
      codAmount: Number((parcel as any).codAmount || 0),
      paymentMethod: (parcel as any).paymentMethod || 'PREPAID',
      updatedAt: (parcel as any).deliveryPreferenceUpdatedAt || null,
      ...state,
      cutoff: this.deliveryCutoff(),
      options: [
        { value: 'DOOR', label: 'Door delivery' },
        { value: 'SAFE_PLACE', label: 'Leave in a safe place' },
        { value: 'NEIGHBOUR', label: 'Leave with a neighbour' },
        { value: 'PICKUP_SHOP', label: 'Collect from a pickup shop' },
      ],
      pickupShops: shops.map((shop: any) => {
        const stockCount = countMap.get(String(shop._id)) || 0;
        return {
          id: String(shop._id),
          code: shop.code,
          name: shop.name,
          address: shop.address,
          city: shop.city,
          district: shop.district,
          division: shop.division,
          contactPhone: shop.contactPhone,
          openingHours: shop.openingHours || null,
          maxHoldDays: shop.maxHoldDays,
          availableSlots: Math.max(0, Number(shop.capacity || 0) - stockCount),
          distanceKm: null,
        };
      }),
    };
  }

  /**
   * Recipient / merchant delivery instructions and in-flight redirects.
   * Changes are accepted until the parcel leaves for delivery or reaches a
   * counter; after the daily cut-off they still save but apply from tomorrow.
   */
  async updateDeliveryOptions(id: string, data: Record<string, any>, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    await this.assertCanManageDelivery(parcel, actor);

    const state = this.deliveryOptionState(parcel);
    if (!state.canChange) throw new BadRequestError(state.reason || 'Delivery options cannot be changed');

    const preference = String(data.preference || (parcel as any).deliveryPreference || 'DOOR').toUpperCase();
    if (!['DOOR', 'SAFE_PLACE', 'NEIGHBOUR', 'PICKUP_SHOP'].includes(preference)) {
      throw new BadRequestError('preference must be DOOR, SAFE_PLACE, NEIGHBOUR or PICKUP_SHOP');
    }

    const now = new Date();
    const patch: Record<string, any> = {
      deliveryPreference: preference,
      deliveryPreferenceUpdatedAt: now,
      deliveryPreferenceUpdatedBy: actor.id,
    };

    let selectedShop: any = null;
    if (preference === 'PICKUP_SHOP') {
      const shopId = data.pickupShopId || (parcel as any).pickupShopId;
      if (!shopId) throw new BadRequestError('pickupShopId is required for pickup shop delivery');
      selectedShop = await this.findDeliveryPickupShop(String(shopId), parcel, actor);

      const changedShop = String((parcel as any).pickupShopId || '') !== String(selectedShop._id);
      patch.pickupShopId = String(selectedShop._id);
      patch.pickupShopCode = selectedShop.code;
      patch.pickupShopName = selectedShop.name;
      patch.pickupShopStatus = 'ASSIGNED';
      patch.pickupShopAssignedAt = (parcel as any).pickupShopAssignedAt || now;
      patch.safePlaceInstructions = null;
      patch.preferredNeighbourName = null;
      patch.preferredNeighbourPhone = null;
      patch.preferredNeighbourConsentAt = null;
      if (changedShop) {
        patch.redirectCount = Number((parcel as any).redirectCount || 0) + 1;
        patch.lastRedirectAt = now;
      }
    } else {
      // Leaving pickup-shop routing clears any counter assignment that has
      // not been received yet (in-stock / collected parcels are blocked above).
      patch.pickupShopId = null;
      patch.pickupShopCode = null;
      patch.pickupShopName = null;
      patch.pickupShopStatus = null;
      patch.pickupShopAssignedAt = null;

      if (preference === 'SAFE_PLACE') {
        const instructions = String(data.safePlaceInstructions || '').trim();
        if (instructions.length < 5) {
          throw new BadRequestError('safePlaceInstructions must describe where to leave the parcel');
        }
        patch.safePlaceInstructions = instructions;
        patch.preferredNeighbourName = null;
        patch.preferredNeighbourPhone = null;
        patch.preferredNeighbourConsentAt = null;
      } else if (preference === 'NEIGHBOUR') {
        const neighbourName = String(data.preferredNeighbourName || '').trim();
        const neighbourPhone = String(data.preferredNeighbourPhone || '').trim();
        if (!neighbourName || !neighbourPhone) {
          throw new BadRequestError('preferredNeighbourName and preferredNeighbourPhone are required');
        }
        const normalizedPhone = normalizeBdPhone(neighbourPhone);
        const consent = data.neighbourConsent === true
          || (!!(parcel as any).preferredNeighbourConsentAt
            && String((parcel as any).preferredNeighbourPhone || '') === normalizedPhone);
        if (!consent) {
          throw new BadRequestError('The neighbour must consent before their contact details are shared');
        }
        patch.preferredNeighbourName = neighbourName;
        patch.preferredNeighbourPhone = normalizedPhone;
        patch.preferredNeighbourConsentAt = now;
        patch.safePlaceInstructions = null;
      } else {
        patch.safePlaceInstructions = null;
        patch.preferredNeighbourName = null;
        patch.preferredNeighbourPhone = null;
        patch.preferredNeighbourConsentAt = null;
      }
    }

    // Optional delivery window. Null / empty clears the stored window.
    const parseWindow = (value: any, field: string): Date | null | undefined => {
      if (value === undefined) return undefined;
      if (value === null || value === '') return null;
      const date = new Date(String(value));
      if (Number.isNaN(date.getTime())) throw new BadRequestError(`${field} must be a valid ISO date`);
      return date;
    };
    const start = parseWindow(data.deliveryWindowStart, 'deliveryWindowStart');
    const end = parseWindow(data.deliveryWindowEnd, 'deliveryWindowEnd');
    if (start !== undefined) patch.deliveryWindowStart = start;
    if (end !== undefined) patch.deliveryWindowEnd = end;
    const finalStart = start !== undefined ? start : (parcel as any).deliveryWindowStart;
    const finalEnd = end !== undefined ? end : (parcel as any).deliveryWindowEnd;
    if (finalStart && finalEnd && new Date(finalStart).getTime() >= new Date(finalEnd).getTime()) {
      throw new BadRequestError('deliveryWindowEnd must be after deliveryWindowStart');
    }

    const updated = await Parcel.findOneAndUpdate(
      {
        _id: id,
        status: { $nin: DELIVERY_OPTION_BLOCKED_STATUSES },
        pickupShopStatus: { $nin: ['IN_STOCK', 'COLLECTED'] },
      },
      { $set: patch },
      { new: true },
    ).lean();
    if (!updated) throw new BadRequestError('Delivery options can no longer be changed for this parcel');

    await TrackingEvent.create({
      parcelId: id,
      status: (parcel as any).status,
      note: selectedShop
        ? `Delivery option updated: collect from ${selectedShop.name}`
        : `Delivery option updated: ${preference.replace(/_/g, ' ').toLowerCase()}`,
      createdBy: actor.id,
    });

    await auditService.record({
      action: AuditAction.PARCEL_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'parcel',
      resourceId: id,
      details: {
        deliveryPreference: preference,
        pickupShopId: patch.pickupShopId ?? null,
        changedWindow: start !== undefined || end !== undefined,
      },
    });

    // Best-effort notifications to the other party.
    try {
      const recipientUserId = (parcel as any).recipientUserId || await findReceiverUserId((parcel as any).recipientPhone);
      const merchantUsers = (parcel as any).merchantId
        ? await User.find({ merchantId: (parcel as any).merchantId, role: { $in: [UserRole.MERCHANT, UserRole.MERCHANT_STAFF] }, isActive: true }).select('_id').limit(10).lean()
        : [];
      const recipientActor = recipientUserId && String(recipientUserId) === String(actor.id);
      const targets = recipientActor
        ? merchantUsers.map((u: any) => String(u._id))
        : [recipientUserId, ...merchantUsers.map((u: any) => String(u._id))].filter(Boolean);
      for (const userId of [...new Set(targets)]) {
        if (String(userId) === String(actor.id)) continue;
        await notificationService.send({
          userId: String(userId),
          type: 'PARCEL_DELIVERY_OPTIONS_UPDATED',
          title: 'Delivery options updated',
          body: selectedShop
            ? `${(updated as any).trackingNumber} can now be collected from ${selectedShop.name}.`
            : `Delivery instructions for ${(updated as any).trackingNumber} were updated.`,
          data: { parcelId: id },
        });
      }
    } catch {
      /* notifications are best effort */
    }

    eventBus.publish({
      eventName: 'parcel.delivery_options_updated',
      aggregateId: id,
      aggregateType: 'parcel',
      payload: {
        parcelId: id,
        trackingNumber: (updated as any).trackingNumber,
        merchantId: (updated as any).merchantId ?? null,
        deliveryPreference: preference,
        pickupShopId: patch.pickupShopId ?? null,
      },
      occurredAt: new Date(),
    });

    return { ...(updated as any), id };
  }

  async update(id: string, data: any, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    this.assertOwnership(parcel, actor);

    // Admins may edit a parcel at any point in its lifecycle.
    if (!this.isAdmin(actor)) {
      const updatableStatuses = [ParcelStatus.CREATED, ParcelStatus.PICKUP_REQUESTED];
      if (!updatableStatuses.includes(parcel.status as ParcelStatus)) {
        throw new BadRequestError('Parcel cannot be updated in current status');
      }
    }

    const adminFields = [
      'recipientName', 'recipientPhone', 'recipientAltPhone', 'recipientAddress',
      'recipientCity', 'recipientDistrict', 'recipientDivision', 'recipientPostalCode',
      'recipientUpazila', 'recipientThana', 'recipientArea',
      'recipientDivisionId', 'recipientDistrictId', 'recipientUpazilaId', 'recipientThanaId',
      'recipientAreaId', 'recipientZoneId', 'recipientZoneCode', 'recipientZoneType',
      'recipientLatitude', 'recipientLongitude',
      'weight', 'length', 'width', 'height', 'packageType', 'contents', 'declaredValue',
      'codAmount', 'deliveryNote', 'internalNote', 'deliveryCharge', 'priority',
      'isFragile', 'isInsured', 'insuranceValue',
    ];
    const merchantFields = [
      'recipientName', 'recipientPhone', 'recipientAddress', 'recipientCity',
      'recipientDistrict', 'recipientDivision', 'recipientPostalCode',
      'recipientUpazila', 'recipientThana', 'recipientArea', 'recipientAreaId',
      'weight', 'contents', 'codAmount', 'deliveryNote',
    ];
    const editableFields = this.isAdmin(actor) ? adminFields : merchantFields;

    const payload: Record<string, any> = {};
    for (const field of editableFields) {
      if (data[field] !== undefined) payload[field] = data[field];
    }
    // The admin UI historically sends `deliveryFee`; map it to the real field.
    if (this.isAdmin(actor) && data.deliveryFee !== undefined && data.deliveryCharge === undefined) {
      payload.deliveryCharge = data.deliveryFee;
    }

    // Re-verify changed delivery details and always persist the server-side
    // chain, never the display names sent by the client. Address-only edits
    // still work for legacy clients: an unconfident match leaves them as-is.
    if (payload.recipientAreaId !== undefined && !payload.recipientAreaId) {
      delete payload.recipientAreaId;
    }
    const areaChanged = data.recipientAreaId !== undefined;
    const addressChanged = data.recipientAddress !== undefined;
    if ((areaChanged && data.recipientAreaId) || addressChanged) {
      const resolved = await addressService.resolveParcelDestination({
        areaId: data.recipientAreaId || undefined,
        address: data.recipientAddress ?? (parcel as any).recipientAddress,
        postalCode: data.recipientPostalCode ?? (parcel as any).recipientPostalCode,
        hints: {
          districtName: data.recipientDistrict ?? (parcel as any).recipientDistrict,
          divisionName: data.recipientDivision ?? (parcel as any).recipientDivision,
          thanaName: data.recipientThana || data.recipientCity || (parcel as any).recipientThana,
          postalCode: data.recipientPostalCode ?? (parcel as any).recipientPostalCode,
        },
      });

      if (!resolved) {
        if (areaChanged) throw new BadRequestError('Selected delivery area could not be verified');
      } else {
        payload.recipientDivision = resolved.divisionName;
        payload.recipientDistrict = resolved.districtName;
        payload.recipientUpazila = resolved.upazilaName;
        payload.recipientThana = resolved.thanaName;
        payload.recipientArea = resolved.areaName;
        payload.recipientCity = resolved.thanaName || resolved.upazilaName || resolved.areaName;
        payload.recipientPostalCode = resolved.postalCode || payload.recipientPostalCode;
        payload.recipientDivisionId = resolved.divisionId;
        payload.recipientDistrictId = resolved.districtId;
        payload.recipientUpazilaId = resolved.upazilaId;
        payload.recipientThanaId = resolved.thanaId;
        payload.recipientAreaId = resolved.areaId;
        payload.recipientZoneId = resolved.zoneId;
        payload.recipientZoneCode = resolved.zoneCode;
        payload.recipientZoneType = resolved.zoneType;
      }
    }

    // ---- Re-pricing on billable-input edits ----------------------------
    // Editing weight / dimensions / COD used to leave the original charge in
    // place, so a heavier parcel kept paying the light rate. Recompute via the
    // booking charge chain whenever any billable input changes. The wallet
    // delta is deliberately NOT auto-applied: it is reported (response +
    // internalNote) so finance can adjust through the merchant wallet
    // adjust endpoint.
    let reprice: {
      zoneType: string;
      deliveryCharge: { from: number; to: number };
      codFee: { from: number; to: number };
      vatAmount: { from: number; to: number };
      totalCharge: { from: number; to: number };
      walletDelta: number;
    } | null = null;

    const billableInputChanged = payload.weight !== undefined
      || payload.length !== undefined
      || payload.width !== undefined
      || payload.height !== undefined
      || payload.codAmount !== undefined;
    const hasCharge = Number((parcel as any).totalCharge || 0) > 0
      || Number((parcel as any).deliveryCharge || 0) > 0;

    if (billableInputChanged && (parcel as any).merchantId && hasCharge) {
      // Stored zone type first (parcels created through the booking flow may
      // already carry a pricing bucket); otherwise derive it from the stored
      // recipient fields, exactly like booking does.
      const storedZone = String((parcel as any).recipientZoneType || '').toUpperCase();
      const zoneType = (['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'] as string[]).includes(storedZone)
        ? storedZone
        : derivePricingZoneType({
          zoneType: (parcel as any).recipientZoneType,
          destinationDistrict: (parcel as any).recipientDistrict,
          destinationDivision: (parcel as any).recipientDivision,
        });

      const newWeight = payload.weight !== undefined ? Number(payload.weight) : Number((parcel as any).weight || 0);
      const newLength = payload.length !== undefined ? Number(payload.length) : Number((parcel as any).length || 0);
      const newWidth = payload.width !== undefined ? Number(payload.width) : Number((parcel as any).width || 0);
      const newHeight = payload.height !== undefined ? Number(payload.height) : Number((parcel as any).height || 0);
      const newVolumeWeight = newLength > 0 && newWidth > 0 && newHeight > 0
        ? Math.ceil((newLength * newWidth * newHeight) / 5000)
        : Number((parcel as any).volumeWeight || 0);
      const newCod = payload.codAmount !== undefined
        ? Number(payload.codAmount || 0)
        : Number((parcel as any).codAmount || 0);

      const charge = await this.calculateCharge(
        String((parcel as any).merchantId),
        newWeight,
        newCod,
        newVolumeWeight,
        zoneType,
      );

      // An admin's explicit deliveryCharge override always wins over the
      // recomputed delivery component; COD fee, VAT and total follow from it.
      const finalDeliveryCharge = payload.deliveryCharge !== undefined
        ? Number(payload.deliveryCharge)
        : charge.deliveryCharge;
      const finalCodFee = charge.codFee;
      const finalVatAmount = round2((finalDeliveryCharge + finalCodFee) * 0.05);
      const finalTotalCharge = round2(finalDeliveryCharge + finalCodFee + finalVatAmount);

      payload.deliveryCharge = finalDeliveryCharge;
      payload.codFee = finalCodFee;
      payload.vatAmount = finalVatAmount;
      payload.totalCharge = finalTotalCharge;

      const oldDeliveryCharge = round2(Number((parcel as any).deliveryCharge || 0));
      const oldCodFee = round2(Number((parcel as any).codFee || 0));
      const oldVatAmount = round2(Number((parcel as any).vatAmount || 0));
      const oldTotalCharge = round2(Number((parcel as any).totalCharge || 0));
      const walletDelta = round2(finalTotalCharge - oldTotalCharge);

      reprice = {
        zoneType,
        deliveryCharge: { from: oldDeliveryCharge, to: finalDeliveryCharge },
        codFee: { from: oldCodFee, to: finalCodFee },
        vatAmount: { from: oldVatAmount, to: finalVatAmount },
        totalCharge: { from: oldTotalCharge, to: finalTotalCharge },
        walletDelta,
      };

      // TrackingEvent-style audit trail on the parcel itself so the reprice
      // is visible wherever staff inspect the parcel. A caller-supplied
      // internalNote (admin edits) is preserved and appended to.
      const repriceNote = [
        'Charge re-priced after weight/dimension/COD edit:',
        `deliveryCharge ${oldDeliveryCharge} -> ${finalDeliveryCharge},`,
        `codFee ${oldCodFee} -> ${finalCodFee},`,
        `vatAmount ${oldVatAmount} -> ${finalVatAmount},`,
        `totalCharge ${oldTotalCharge} -> ${finalTotalCharge}.`,
        `Wallet delta ${walletDelta >= 0 ? '+' : ''}${walletDelta} BDT NOT auto-applied — adjust via the merchant wallet endpoint.`,
      ].join(' ');
      payload.internalNote = payload.internalNote !== undefined
        ? `${payload.internalNote}\n${repriceNote}`
        : `${(parcel as any).internalNote ? `${(parcel as any).internalNote}\n` : ''}${repriceNote}`;
    }

    const updated = await Parcel.findByIdAndUpdate(id, { $set: payload }, { returnDocument: 'after', runValidators: true }).lean();

    await auditService.record({
      action: AuditAction.PARCEL_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'parcel',
      resourceId: id,
      details: { fields: Object.keys(payload), status: (parcel as any).status, ...(reprice ? { reprice } : {}) },
    });

    return { ...updated, id: (updated as any)._id, ...(reprice ? { reprice } : {}) };
  }

  async updateStatus(id: string, data: { status: string; note?: string }, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    this.assertOwnership(parcel, actor);

    const target = data.status;
    if (!target || !Object.values(ParcelStatus).includes(target as ParcelStatus)) {
      throw new BadRequestError('Invalid target status');
    }
    if ((parcel as any).status === target) {
      return { id, trackingNumber: (parcel as any).trackingNumber, status: target, unchanged: true };
    }

    // Admins can force any status at any point; merchants must follow the workflow.
    const workflowAllowed = (ParcelService.STATUS_TRANSITIONS[(parcel as any).status] || []).includes(target);
    if (!this.isAdmin(actor)) {
      if (!workflowAllowed) {
        throw new BadRequestError(`Parcel cannot transition from ${(parcel as any).status} to ${target}`);
      }
    } else if (!workflowAllowed && !String(data.note || '').trim()) {
      // Forced overrides bypass the workflow and must carry a written reason.
      throw new BadRequestError('A reason is required when overriding the parcel status workflow');
    }

    const now = new Date();
    const patch: Record<string, any> = { status: target };
    if (target === ParcelStatus.PICKED_UP) patch.pickedUpAt = now;
    if (target === ParcelStatus.DELIVERED) {
      patch.deliveredAt = now;
      patch.actualDelivery = now;
    }
    if (target === ParcelStatus.CANCELLED) patch.cancelledAt = now;
    if (target === ParcelStatus.RETURNED) patch.returnedAt = now;

    const session = await mongoose.startSession();
    let refund: { amount: number; method: string } | null = null;
    try {
      session.startTransaction();

      // Optimistic claim on the expected status prevents two concurrent
      // transitions from overwriting each other's side effects.
      const updated = await Parcel.findOneAndUpdate(
        { _id: id, status: (parcel as any).status },
        { $set: patch },
        { session, new: true },
      );
      if (!updated) {
        throw new BadRequestError('Parcel status changed concurrently. Refresh and retry.');
      }

      if (target === ParcelStatus.CANCELLED) {
        await lockerBookingService.cancelForParcel(id, actor, session);
        // A post-delivery cancellation is a bookkeeping correction, not a
        // reversal of service — never auto-refund a delivered parcel's
        // charge. Finance handles any real clawback via the refund queue.
        if ((parcel as any).status !== ParcelStatus.DELIVERED) {
          refund = await this.refundPrepaidParcel(updated, actor, session, 'Parcel cancelled');
        }
      }

      await TrackingEvent.create([{
        parcelId: id,
        status: target,
        note: data.note || `Status updated to ${target}`,
        createdBy: actor.id,
      }], { session });

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }

    await auditService.record({
      action: AuditAction.PARCEL_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'parcel',
      resourceId: id,
      details: { from: (parcel as any).status, to: target, refund, ...(data.note ? { reason: data.note } : {}) },
    });

    return { id, trackingNumber: (parcel as any).trackingNumber, status: target, refund };
  }

  async updatePriority(id: string, data: { priority: string }, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    this.assertOwnership(parcel, actor);

    const allowed = Object.values(DeliveryPriority) as string[];
    if (!allowed.includes(data.priority)) {
      throw new BadRequestError(`Invalid priority. Allowed: ${allowed.join(', ')}`);
    }

    await Parcel.findByIdAndUpdate(id, { $set: { priority: data.priority } });

    await auditService.record({
      action: AuditAction.PARCEL_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'parcel',
      resourceId: id,
      details: { priority: data.priority },
    });

    return { id, trackingNumber: (parcel as any).trackingNumber, priority: data.priority };
  }

  async cancel(id: string, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    this.assertOwnership(parcel, actor);

    if ((parcel as any).status === ParcelStatus.CANCELLED) {
      throw new BadRequestError('Parcel is already cancelled');
    }

    // Terminal / late-lifecycle statuses can never be cancelled — by anyone.
    // The goods have already moved (delivered or on the return leg), so a
    // cancel here would fake a reversal of a completed service and auto-refund
    // money that was actually earned. Admins who must correct such a parcel use
    // updateStatus, whose forced override requires a written reason.
    const nonCancellableStatuses = [
      ParcelStatus.DELIVERED,
      ParcelStatus.RETURNED,
      ParcelStatus.RETURN_IN_TRANSIT,
      ParcelStatus.RETURN_REQUESTED,
    ];
    if (nonCancellableStatuses.includes(parcel.status as ParcelStatus)) {
      throw new BadRequestError(`Parcel cannot be cancelled in status ${(parcel as any).status}`);
    }

    const cancellableStatuses = [
      ParcelStatus.CREATED,
      ParcelStatus.PICKUP_REQUESTED,
      ParcelStatus.PICKUP_ASSIGNED,
      ParcelStatus.LOCKER_BOOKED,
      ParcelStatus.AT_ORIGIN_LOCKER,
    ];
    if (!this.isAdmin(actor) && !cancellableStatuses.includes(parcel.status as ParcelStatus)) {
      throw new BadRequestError('Parcel cannot be cancelled in current status');
    }

    const session = await mongoose.startSession();
    let refund: { amount: number; method: string } | null = null;
    try {
      session.startTransaction();

      const claimed = await Parcel.findOneAndUpdate(
        { _id: id, status: (parcel as any).status },
        { $set: { status: ParcelStatus.CANCELLED, cancelledAt: new Date() } },
        { session, new: true },
      );
      if (!claimed) {
        throw new BadRequestError('Parcel status changed concurrently. Refresh and retry.');
      }

      await lockerBookingService.cancelForParcel(id, actor, session);

      refund = await this.refundPrepaidParcel(claimed, actor, session, 'Parcel cancelled');

      await TrackingEvent.create([{
        parcelId: id,
        status: ParcelStatus.CANCELLED,
        note: refund ? `Parcel cancelled (refund ${refund.amount} via ${refund.method})` : 'Parcel cancelled',
        createdBy: actor.id,
      }], { session });

      await outboxService.enqueue({
        eventName: 'parcel.cancelled',
        aggregateId: id,
        aggregateType: 'parcel',
        payload: { merchantId: parcel.merchantId, trackingNumber: parcel.trackingNumber, refund },
        occurredAt: new Date(),
      }, session);

      await session.commitTransaction();

      return { id, status: ParcelStatus.CANCELLED, refund };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async requestReturn(id: string, data: any, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    this.assertOwnership(parcel, actor);

    if (!this.isAdmin(actor)
      && ![ParcelStatus.DELIVERED, ParcelStatus.FAILED_DELIVERY].includes((parcel as any).status)) {
      throw new BadRequestError('Return can only be requested for delivered or failed parcels');
    }

    // Delegate to the canonical returns workflow so duplicate/status rules and
    // tracking events live in exactly one place.
    return returnsService.create({ ...(data || {}), parcelId: id }, actor);
  }

  async merge(data: { parcelIds: string[] }, actor: AuthUser) {
    const parcelIds = [...new Set((data.parcelIds || []).map(String))];
    if (parcelIds.length < 2) {
      throw new BadRequestError('At least 2 parcels required to merge');
    }
    if (parcelIds.length > 20) {
      throw new BadRequestError('Maximum 20 parcels can be merged at once');
    }

    const parcels = await Parcel.find({ _id: { $in: parcelIds } }).lean();
    if (parcels.length !== parcelIds.length) {
      throw new NotFoundError('Some parcels not found');
    }

    // Preserve request order so the first parcel is the master record.
    const ordered = parcelIds.map((pid) => parcels.find((p: any) => String((p as any)._id) === pid)!);
    for (const parcel of ordered) this.assertOwnership(parcel, actor);

    const merchantIds = new Set(ordered.map((p: any) => String(p.merchantId)));
    if (merchantIds.size > 1) throw new BadRequestError('Cannot merge parcels from different merchants');

    for (const parcel of ordered) {
      if (!PRE_PICKUP_STATUSES.includes((parcel as any).status)) {
        throw new BadRequestError(
          `Parcel ${(parcel as any).trackingNumber} cannot be merged in status ${(parcel as any).status}`,
        );
      }
    }

    // Merging parcels for different recipients would silently deliver one
    // customer's goods to another.
    const recipients = new Set(
      ordered.map((p: any) => `${p.recipientPhone}|${p.recipientAddress}`),
    );
    if (recipients.size > 1) {
      throw new BadRequestError('Parcels must share the same recipient to be merged');
    }

    const master = ordered[0] as any;
    const trackingNumber = generateTrackingNumber();
    const sum = (key: string) => round2(ordered.reduce((total, p: any) => total + Number(p[key] || 0), 0));
    const allPaid = ordered.every((p: any) => p.paymentStatus === 'PAID');
    const now = new Date();

    // Rider commission snapshot: the sources' fixed commissions are summed so
    // the merged parcel pays out exactly what the sources would have paid.
    // COD % is carried from the first source that has one; rule ids come from
    // the primary source. CONFIRMED only when every source was confirmed.
    const riderCodCommissionPct = (ordered as any[])
      .map((p: any) => p.riderCodCommissionPct)
      .find((value: any) => value !== undefined && value !== null);
    const allCommissionsConfirmed = (ordered as any[]).every((p: any) => p.riderCommissionStatus === 'CONFIRMED');

    // SLA deadlines carry over from the primary source; when it has none
    // (legacy parcels) they are recomputed from now, exactly like booking.
    const [pickupHours, deliveryHours] = await Promise.all([
      getAutomationNumber('sla.pickupHours'),
      getAutomationNumber('sla.deliveryHours'),
    ]);
    const slaPickupDueAt = master.slaPickupDueAt
      ? new Date(master.slaPickupDueAt)
      : new Date(now.getTime() + Math.max(0, pickupHours) * HOUR_MS);
    const slaDeliveryDueAt = master.slaDeliveryDueAt
      ? new Date(master.slaDeliveryDueAt)
      : new Date(now.getTime() + Math.max(0, deliveryHours) * HOUR_MS);

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // Claim every source parcel atomically; if any moved on since the read the
      // merge aborts instead of cancelling a parcel someone else is handling.
      const claimed = await Parcel.updateMany(
        { _id: { $in: parcelIds }, status: { $in: PRE_PICKUP_STATUSES } },
        { $set: { status: ParcelStatus.CANCELLED, cancelledAt: now } },
        { session },
      );
      if (claimed.modifiedCount !== parcelIds.length) {
        throw new BadRequestError('One or more parcels changed state. Refresh and retry the merge.');
      }

      const [merged] = await Parcel.create([{
        trackingNumber,
        merchantId: master.merchantId,
        // Keep the source order id so merchant reconciliation and duplicate
        // detection keep working on the consolidated parcel.
        merchantOrderId: master.merchantOrderId,
        userId: master.userId,
        storeId: master.storeId,
        senderName: master.senderName,
        senderPhone: master.senderPhone,
        senderAddress: master.senderAddress,
        senderLatitude: master.senderLatitude,
        senderLongitude: master.senderLongitude,
        recipientName: master.recipientName,
        recipientPhone: master.recipientPhone,
        recipientAltPhone: master.recipientAltPhone,
        recipientAddress: master.recipientAddress,
        recipientCity: master.recipientCity,
        recipientDistrict: master.recipientDistrict,
        recipientDivision: master.recipientDivision,
        recipientPostalCode: master.recipientPostalCode,
        recipientUpazila: master.recipientUpazila,
        recipientThana: master.recipientThana,
        recipientArea: master.recipientArea,
        recipientDivisionId: master.recipientDivisionId,
        recipientDistrictId: master.recipientDistrictId,
        recipientUpazilaId: master.recipientUpazilaId,
        recipientThanaId: master.recipientThanaId,
        recipientAreaId: master.recipientAreaId,
        recipientZoneId: master.recipientZoneId,
        recipientZoneCode: master.recipientZoneCode,
        recipientZoneType: master.recipientZoneType,
        recipientLatitude: master.recipientLatitude,
        recipientLongitude: master.recipientLongitude,
        weight: sum('weight'),
        volumeWeight: sum('volumeWeight'),
        declaredValue: sum('declaredValue'),
        codAmount: sum('codAmount'),
        deliveryCharge: sum('deliveryCharge'),
        codFee: sum('codFee'),
        vatAmount: sum('vatAmount'),
        totalCharge: sum('totalCharge'),
        packageType: master.packageType,
        priority: master.priority,
        contents: `Merged: ${ordered.map((p: any) => p.trackingNumber).join(', ')}`,
        paymentStatus: allPaid ? 'PAID' : 'UNPAID',
        paymentMethod: allPaid ? master.paymentMethod : undefined,
        paidAt: allPaid ? now : undefined,
        riderPickupCommission: sum('riderPickupCommission'),
        riderDeliveryCommission: sum('riderDeliveryCommission'),
        ...(riderCodCommissionPct !== undefined ? { riderCodCommissionPct } : {}),
        riderPickupCommissionRuleId: master.riderPickupCommissionRuleId,
        riderDeliveryCommissionRuleId: master.riderDeliveryCommissionRuleId,
        riderCommissionStatus: allCommissionsConfirmed ? 'CONFIRMED' : 'PENDING',
        slaPickupDueAt,
        slaDeliveryDueAt,
        slaBreached: false,
        status: ParcelStatus.CREATED,
      }], { session });

      await TrackingEvent.create([{
        parcelId: (merged as any)._id,
        status: ParcelStatus.CREATED,
        note: `Merged from ${ordered.length} parcels: ${ordered.map((p: any) => p.trackingNumber).join(', ')}`,
        createdBy: actor.id,
      }], { session });

      await TrackingEvent.insertMany(ordered.map((p: any) => ({
        parcelId: (p as any)._id,
        status: ParcelStatus.CANCELLED,
        note: `Merged into ${trackingNumber}`,
        createdBy: actor.id,
      })), { session });

      await session.commitTransaction();

      const mergedDoc = (merged as any).toObject();
      return { ...mergedDoc, id: mergedDoc._id, mergedParcelIds: parcelIds };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async split(id: string, data: { parcels: any[] }, actor: AuthUser) {
    const source = await Parcel.findById(id).lean();
    if (!source) throw new NotFoundError('Parcel not found');
    this.assertOwnership(source, actor);

    if (!PRE_PICKUP_STATUSES.includes((source as any).status)) {
      throw new BadRequestError(`Parcel cannot be split in status ${(source as any).status}`);
    }

    const items = Array.isArray(data?.parcels) ? data.parcels : [];
    if (items.length === 0) throw new BadRequestError('At least one child parcel is required');
    if (items.length > 20) throw new BadRequestError('Maximum 20 child parcels per split');

    const sourceWeight = Number((source as any).weight || 0);
    const sourceCod = Number((source as any).codAmount || 0);
    const sourceCharge = Number((source as any).totalCharge || 0);

    let weightSum = 0;
    let codSum = 0;
    for (const [index, item] of items.entries()) {
      const weight = Number(item?.weight);
      if (!weight || weight <= 0) {
        throw new BadRequestError(`parcels[${index}].weight must be greater than 0`);
      }
      const cod = Number(item?.codAmount || 0);
      if (cod < 0) throw new BadRequestError(`parcels[${index}].codAmount cannot be negative`);
      weightSum += weight;
      codSum += cod;
    }
    // Allow a tiny floating point tolerance.
    if (weightSum > sourceWeight + 0.001) {
      throw new BadRequestError('Sum of split weights exceeds the source parcel weight');
    }
    if (codSum > sourceCod + 0.001) {
      throw new BadRequestError('Sum of split COD amounts exceeds the source parcel COD');
    }

    const shareOf = (amount: number, weight: number) => (
      sourceWeight > 0 ? round2((amount * weight) / sourceWeight) : 0
    );
    const now = new Date();

    // Suffix base for child merchant order ids: keeps reconciliation and
    // duplicate detection working (the cancelled source frees the base id,
    // the children carry unambiguous -S1/-S2… derivatives).
    const orderSuffixBase = String((source as any).merchantOrderId || (source as any)._id);

    // Rider commission snapshot: fixed commissions split per weight share,
    // COD % carried over, status reset to PENDING for the fresh legs. Rule ids
    // travel with the children so payouts still point at the booked bracket.
    const sourceCodPct = (source as any).riderCodCommissionPct;
    const sourcePickupRuleId = (source as any).riderPickupCommissionRuleId;
    const sourceDeliveryRuleId = (source as any).riderDeliveryCommissionRuleId;

    // SLA deadlines are recomputed from now — the split children are new
    // bookings with their own pickup / delivery clocks.
    const [pickupHours, deliveryHours] = await Promise.all([
      getAutomationNumber('sla.pickupHours'),
      getAutomationNumber('sla.deliveryHours'),
    ]);
    const slaPickupDueAt = new Date(now.getTime() + Math.max(0, pickupHours) * HOUR_MS);
    const slaDeliveryDueAt = new Date(now.getTime() + Math.max(0, deliveryHours) * HOUR_MS);

    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const claimed = await Parcel.findOneAndUpdate(
        { _id: id, status: (source as any).status },
        { $set: { status: ParcelStatus.CANCELLED, cancelledAt: now } },
        { session, new: true },
      );
      if (!claimed) {
        throw new BadRequestError('Parcel changed state. Refresh and retry the split.');
      }

      const children = await Parcel.create(items.map((item, index) => {
        const weight = Number(item.weight);
        return {
          trackingNumber: generateTrackingNumber(),
          merchantId: (source as any).merchantId,
          merchantOrderId: `${orderSuffixBase}-S${index + 1}`,
          userId: (source as any).userId,
          storeId: (source as any).storeId,
          senderName: (source as any).senderName,
          senderPhone: (source as any).senderPhone,
          senderAddress: (source as any).senderAddress,
          recipientName: item.recipientName || (source as any).recipientName,
          recipientPhone: item.recipientPhone || (source as any).recipientPhone,
          recipientAddress: item.recipientAddress || (source as any).recipientAddress,
          recipientDivision: item.recipientDivision || (source as any).recipientDivision,
          recipientCity: item.recipientCity || (source as any).recipientCity,
          recipientDistrict: item.recipientDistrict || (source as any).recipientDistrict,
          // Keep the verified location hierarchy so split children stay routable
          // to the same (or a newly picked) delivery area.
          recipientPostalCode: item.recipientPostalCode ?? (source as any).recipientPostalCode,
          recipientUpazila: item.recipientUpazila ?? (source as any).recipientUpazila,
          recipientThana: item.recipientThana ?? (source as any).recipientThana,
          recipientArea: item.recipientArea ?? (source as any).recipientArea,
          recipientDivisionId: item.recipientDivisionId ?? (source as any).recipientDivisionId,
          recipientDistrictId: item.recipientDistrictId ?? (source as any).recipientDistrictId,
          recipientUpazilaId: item.recipientUpazilaId ?? (source as any).recipientUpazilaId,
          recipientThanaId: item.recipientThanaId ?? (source as any).recipientThanaId,
          recipientAreaId: item.recipientAreaId ?? (source as any).recipientAreaId,
          recipientZoneId: item.recipientZoneId ?? (source as any).recipientZoneId,
          recipientZoneCode: item.recipientZoneCode ?? (source as any).recipientZoneCode,
          recipientZoneType: item.recipientZoneType ?? (source as any).recipientZoneType,
          recipientLatitude: item.recipientLatitude ?? (source as any).recipientLatitude,
          recipientLongitude: item.recipientLongitude ?? (source as any).recipientLongitude,
          weight,
          packageType: (source as any).packageType,
          priority: (source as any).priority,
          contents: item.contents || (source as any).contents,
          declaredValue: shareOf(Number((source as any).declaredValue || 0), weight),
          codAmount: Number(item.codAmount || 0),
          deliveryCharge: shareOf(Number((source as any).deliveryCharge || 0), weight),
          codFee: shareOf(Number((source as any).codFee || 0), weight),
          vatAmount: shareOf(Number((source as any).vatAmount || 0), weight),
          totalCharge: shareOf(sourceCharge, weight),
          riderPickupCommission: shareOf(Number((source as any).riderPickupCommission || 0), weight),
          riderDeliveryCommission: shareOf(Number((source as any).riderDeliveryCommission || 0), weight),
          ...(sourceCodPct !== undefined && sourceCodPct !== null ? { riderCodCommissionPct: sourceCodPct } : {}),
          riderPickupCommissionRuleId: sourcePickupRuleId,
          riderDeliveryCommissionRuleId: sourceDeliveryRuleId,
          riderCommissionStatus: 'PENDING',
          slaPickupDueAt,
          slaDeliveryDueAt,
          slaBreached: false,
          status: ParcelStatus.CREATED,
        };
      }), { session });

      const childDocs = (children as any[]).map((c) => c.toObject());
      const childTracking = childDocs.map((c) => c.trackingNumber).join(', ');

      await TrackingEvent.create([{
        parcelId: id,
        status: ParcelStatus.CANCELLED,
        note: `Split into ${children.length} parcels: ${childTracking}`,
        createdBy: actor.id,
      }], { session });

      await TrackingEvent.insertMany(childDocs.map((c) => ({
        parcelId: c._id,
        status: ParcelStatus.CREATED,
        note: `Split from ${(source as any).trackingNumber}`,
        createdBy: actor.id,
      })), { session });

      await session.commitTransaction();

      return childDocs.map((c) => ({ ...c, id: c._id }));
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      session.endSession();
    }
  }

  async generateLabel(id: string, actor?: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    if (actor) await this.assertCanRead(parcel, actor);

    return this.buildLabel(parcel as any);
  }

  async generateCustomerLabel(id: string, userId: string) {
    const parcel = await Parcel.findOne({ _id: id, userId }).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    return this.buildLabel(parcel as any);
  }

  async bulkLabels(parcelIds: string[], actor?: AuthUser) {
    if (!parcelIds || parcelIds.length === 0) throw new BadRequestError('parcelIds is required');
    if (parcelIds.length > 500) throw new BadRequestError('Maximum 500 labels per request');

    const filter: Record<string, any> = { _id: { $in: parcelIds } };
    if (actor?.merchantId) filter.merchantId = actor.merchantId;
    const parcels = await Parcel.find(filter).lean();
    if (parcels.length !== parcelIds.length) throw new NotFoundError('Some parcels not found');

    const labels = [];
    for (const parcel of parcels) {
      labels.push(await this.buildLabel(parcel as any));
    }
    return {
      count: labels.length,
      labels,
    };
  }

  private async buildLabel(parcel: any) {
    const merchantId = parcel.merchantId || null;

    let merchant: any = null;
    if (merchantId) {
      merchant = await Merchant.findById(merchantId)
        .select('companyName tradeName logo phone address city district division postalCode').lean();
    }

    let design: any = null;
    if (merchantId) {
      design = await MerchantLabelDesign.findOne({ merchantId }).lean();
      if (!design) {
        design = await MerchantLabelDesign.create({ merchantId });
        design = (design as any).toObject();
      }
    } else {
      design = {
        widthCm: 5,
        heightCm: 8,
        logoUrl: '',
        headerText: '',
        footerText: '',
        showMerchantName: true,
        showTrackingNumber: true,
        showBarcode: true,
        showQrCode: true,
        showRecipientName: true,
        showRecipientPhone: true,
        showRecipientAddress: true,
        showSenderName: false,
        showWeight: true,
        showCodAmount: true,
        showPackageType: true,
        fontSize: 11,
      };
    }

    const trackingNumber = parcel.trackingNumber;
    const qrDataUrl = await QRCode.toDataURL(trackingNumber, { margin: 1, width: 140, errorCorrectionLevel: 'M' });
    const barcodeDataUrl = await this.generateBarcode(trackingNumber);

    const serviceLabels: Record<string, string> = {
      STANDARD: 'Standard', EXPRESS: 'Express', SAME_DAY: 'Same Day', SCHEDULED: 'Scheduled',
    };

    const labelData = {
      trackingNumber,
      merchantName: (merchant as any)?.companyName || '',
      merchantLogo: (merchant as any)?.logo || '',
      merchantPhone: (merchant as any)?.phone || '',
      merchantAddress: (merchant as any)?.address || '',
      merchantCity: (merchant as any)?.city || '',
      merchantPostalCode: (merchant as any)?.postalCode || '',
      merchantCountry: 'Bangladesh',
      senderName: parcel.senderName,
      senderPhone: parcel.senderPhone,
      senderAddress: parcel.senderAddress,
      recipientName: parcel.recipientName,
      recipientPhone: parcel.recipientPhone,
      recipientAddress: parcel.recipientAddress,
      recipientDistrict: parcel.recipientDistrict,
      recipientCity: parcel.recipientCity,
      recipientPostalCode: parcel.recipientPostalCode,
      recipientCountry: 'Bangladesh',
      weight: parcel.weight,
      codAmount: parcel.codAmount,
      packageType: parcel.packageType,
      status: parcel.status,
      priority: parcel.priority,
      serviceLabel: serviceLabels[parcel.priority] || parcel.priority || 'Standard',
      isFragile: parcel.isFragile,
      paymentStatus: parcel.codAmount > 0 ? 'COD' : 'PREPAID',
      reference: parcel.merchantOrderId || parcel.trackingNumber,
      routingCode: parcel.trackingNumber,
      hub: parcel.currentHubId || '',
    };

    const html = this.buildLabelHtml(labelData, design, qrDataUrl, barcodeDataUrl);

    return {
      ...labelData,
      id: parcel._id,
      qrCode: qrDataUrl,
      barcode: barcodeDataUrl,
      design: {
        id: (design as any)._id,
        widthCm: design.widthCm,
        heightCm: design.heightCm,
        logoUrl: design.logoUrl,
        headerText: design.headerText,
        footerText: design.footerText,
        fontSize: design.fontSize,
      },
      html,
      printSettings: { widthCm: design.widthCm, heightCm: design.heightCm },
    };
  }

  /**
   * Booking invoice for a single parcel (HTML, or PDF via `format=pdf`).
   * Access follows the standard parcel read boundary (owner merchant, staff,
   * or the sender/recipient themselves).
   */
  async getBookingInvoice(id: string, actor: AuthUser, format?: string) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    await this.assertCanRead(parcel, actor);

    const merchant = (parcel as any).merchantId
      ? await Merchant.findById((parcel as any).merchantId).select('companyName tradeName phone address city district').lean()
      : null;

    const trackingNumber = (parcel as any).trackingNumber;
    const html = this.buildBookingInvoiceHtml(parcel as any, merchant as any);
    if (String(format ?? '').toLowerCase() === 'pdf') {
      const pdf = await this.buildBookingInvoicePdf(parcel as any, merchant as any);
      return { format: 'pdf', trackingNumber, html, pdf };
    }
    return { format: 'html', trackingNumber, html, pdf: null };
  }

  /**
   * Merged printable page for batch printing: one invoice per parcel,
   * separated by page breaks. Access follows the same read boundary.
   */
  async getBookingInvoicesBulk(parcelIds: string[], actor: AuthUser) {
    if (!Array.isArray(parcelIds) || parcelIds.length === 0) {
      throw new BadRequestError('parcelIds is required');
    }
    if (parcelIds.length > 100) throw new BadRequestError('Maximum 100 invoices per request');

    const invoices: { id: string; trackingNumber: string; html: string }[] = [];
    for (const id of parcelIds) {
      const parcel = await Parcel.findById(id).lean();
      if (!parcel) throw new NotFoundError(`Parcel not found: ${id}`);
      await this.assertCanRead(parcel, actor);
      const merchant = (parcel as any).merchantId
        ? await Merchant.findById((parcel as any).merchantId).select('companyName tradeName phone address city district').lean()
        : null;
      invoices.push({
        id,
        trackingNumber: (parcel as any).trackingNumber,
        html: this.buildBookingInvoiceBody(parcel as any, merchant as any),
      });
    }

    const body = invoices.map((inv) => `<div class="invoice-page">${inv.html}</div>`).join('\n');
    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Booking invoices (${invoices.length})</title>
<style>
${this.bookingInvoiceCss()}
.invoice-page { page-break-after: always; }
</style>
</head>
<body>
${body}
</body>
</html>`;

    return { count: invoices.length, invoices, html };
  }

  private bookingInvoiceCss(): string {
    return `
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; padding: 32px; max-width: 800px; margin: 0 auto; }
  .invoice { border: 1px solid #E5E7EB; border-radius: 8px; padding: 24px 28px; margin: 0 auto; }
  .inv-header { display: flex; justify-content: space-between; border-bottom: 2px solid #111827; padding-bottom: 16px; margin-bottom: 20px; }
  .inv-header h1 { color: #1e3a8a; margin: 0; font-size: 22px; }
  .inv-sub { font-size: 12px; color: #6B7280; margin: 4px 0 0; }
  .inv-meta { text-align: right; font-size: 12px; color: #6B7280; }
  .inv-meta p { margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th, td { padding: 8px 10px; text-align: left; border-bottom: 1px solid #E5E7EB; font-size: 13px; }
  th { background: #F9FAFB; font-weight: 700; font-size: 11px; text-transform: uppercase; color: #6B7280; width: 180px; }
  .inv-charges th { width: auto; }
  .inv-charges td:last-child, .inv-charges th:last-child { text-align: right; }
  .inv-total td { font-weight: 700; border-top: 2px solid #111827; }
  .inv-footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #E5E7EB; font-size: 11px; color: #9CA3AF; }
`;
  }

  private buildBookingInvoiceBody(parcel: any, merchant: any): string {
    const e = (v: any) => this.escapeHtml(v);
    const money = (v: any) => `৳ ${Number(v || 0).toFixed(2)}`;
    const date = (v: any) => (v ? new Date(v).toLocaleString('en-GB') : '—');
    const sellerName = merchant?.companyName || merchant?.tradeName || parcel.senderName || 'Cross Cart Bangladesh';
    const sellerPhone = merchant?.phone ? ` — ${e(merchant.phone)}` : '';
    const destination = [parcel.recipientAddress, parcel.recipientCity, parcel.recipientDistrict, parcel.recipientDivision]
      .filter(Boolean).join(', ');

    return `
      <div class="invoice">
        <div class="inv-header">
          <div>
            <h1>BOOKING INVOICE</h1>
            <p class="inv-sub">Cross Cart Bangladesh &mdash; Courier &amp; Logistics</p>
          </div>
          <div class="inv-meta">
            <p><strong>Tracking:</strong> ${e(parcel.trackingNumber)}</p>
            <p><strong>Booking date:</strong> ${date(parcel.createdAt)}</p>
            <p><strong>Status:</strong> ${e(parcel.status)}</p>
          </div>
        </div>

        <table class="inv-info">
          <tr><th>Seller</th><td>${e(sellerName)}${sellerPhone}</td></tr>
          <tr><th>Merchant order ID</th><td>${e(parcel.merchantOrderId || '—')}</td></tr>
          <tr><th>Recipient</th><td>${e(parcel.recipientName)} (${e(parcel.recipientPhone)})</td></tr>
          <tr><th>Delivery address</th><td>${e(destination)}</td></tr>
          <tr><th>Weight</th><td>${e(parcel.weight || 0)} kg${parcel.volumeWeight ? ` (volumetric ${e(parcel.volumeWeight)} kg)` : ''}</td></tr>
          <tr><th>Package</th><td>${e(parcel.packageType || '—')}${parcel.contents ? ` &mdash; ${e(parcel.contents)}` : ''}</td></tr>
          <tr><th>Cash on delivery</th><td>${money(parcel.codAmount)}</td></tr>
        </table>

        <table class="inv-charges">
          <thead><tr><th>Charge</th><th>Amount (BDT)</th></tr></thead>
          <tbody>
            <tr><td>Delivery charge</td><td>${money(parcel.deliveryCharge)}</td></tr>
            <tr><td>COD fee</td><td>${money(parcel.codFee)}</td></tr>
            <tr><td>VAT</td><td>${money(parcel.vatAmount)}</td></tr>
            <tr class="inv-total"><td>Total charge</td><td>${money(parcel.totalCharge)}</td></tr>
          </tbody>
        </table>

        <p class="inv-footer">This booking invoice is computer-generated. No signature required.</p>
      </div>`;
  }

  private buildBookingInvoiceHtml(parcel: any, merchant: any): string {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Booking invoice ${this.escapeHtml(parcel.trackingNumber)}</title>
<style>${this.bookingInvoiceCss()}</style>
</head>
<body>
${this.buildBookingInvoiceBody(parcel, merchant)}
</body>
</html>`;
  }

  /** Minimal pdf-lib rendering of the booking invoice (title + key-value lines). */
  private async buildBookingInvoicePdf(parcel: any, merchant: any): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595.28, 841.89]); // A4
    const helv = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const pageWidth = 595.28;
    const marginX = 50;
    const dark = rgb(0.07, 0.07, 0.07);
    const muted = rgb(0.35, 0.35, 0.35);
    const brand = rgb(0.05, 0.25, 0.45);

    const textWidth = (text: string, font: any, size: number) => font.widthOfTextAtSize(String(text), size);
    const draw = (text: string, x: number, y: number, font: any = helv, size = 11, color: any = dark) => {
      page.drawText(String(text ?? ''), { x, y, size, font, color });
    };
    const fit = (value: any, font: any, size: number, maxWidth: number) => {
      let text = String(value ?? '-');
      while (text.length > 0 && textWidth(text, font, size) > maxWidth) text = text.slice(0, -1);
      return text || '-';
    };
    const money = (v: any) => `BDT ${(Number(v) || 0).toFixed(2)}`;

    const seller = merchant?.companyName || merchant?.tradeName || parcel.senderName || 'Cross Cart Bangladesh';
    const destination = [parcel.recipientAddress, parcel.recipientCity, parcel.recipientDistrict, parcel.recipientDivision]
      .filter(Boolean).join(', ');

    let y = 790;
    draw('CROSS CART', marginX, y, bold, 22, brand);
    draw('Enterprise Courier & Logistics', marginX, y - 16, helv, 10, muted);
    y -= 40;
    page.drawLine({ start: { x: marginX, y }, end: { x: pageWidth - marginX, y }, thickness: 2, color: dark });
    y -= 26;
    draw('BOOKING INVOICE', marginX, y, bold, 16, dark);

    y -= 34;
    const infoLines: Array<[string, string]> = [
      ['Tracking number', parcel.trackingNumber],
      ['Booking date', parcel.createdAt ? new Date(parcel.createdAt).toLocaleDateString('en-GB') : '-'],
      ['Status', parcel.status],
      ['Seller', seller],
      ['Merchant order ID', parcel.merchantOrderId || '-'],
      ['Recipient', `${parcel.recipientName} (${parcel.recipientPhone})`],
      ['Delivery address', destination || '-'],
      ['Weight', `${parcel.weight || 0} kg`],
      ['Cash on delivery', money(parcel.codAmount)],
    ];
    for (const [label, value] of infoLines) {
      draw(`${label}:`, marginX, y, bold, 11, dark);
      draw(fit(value, helv, 11, pageWidth - marginX * 2 - 130), marginX + 130, y, helv, 11, muted);
      y -= 18;
    }

    y -= 10;
    page.drawLine({ start: { x: marginX, y }, end: { x: pageWidth - marginX, y }, thickness: 1, color: rgb(0.85, 0.85, 0.85) });
    y -= 20;
    draw('Charge', marginX, y, bold, 11, dark);
    draw('Amount (BDT)', pageWidth - marginX - textWidth('Amount (BDT)', bold, 11), y, bold, 11, dark);
    y -= 18;

    const charges: Array<[string, number]> = [
      ['Delivery charge', parcel.deliveryCharge],
      ['COD fee', parcel.codFee],
      ['VAT', parcel.vatAmount],
    ];
    for (const [label, value] of charges) {
      draw(label, marginX, y, helv, 11, dark);
      const amount = money(value);
      draw(amount, pageWidth - marginX - textWidth(amount, helv, 11), y, helv, 11, dark);
      y -= 18;
    }

    page.drawLine({ start: { x: marginX, y }, end: { x: pageWidth - marginX, y }, thickness: 1, color: rgb(0.85, 0.85, 0.85) });
    y -= 30;
    draw('Total charge', marginX, y, bold, 13, dark);
    const total = money(parcel.totalCharge);
    draw(total, pageWidth - marginX - textWidth(total, bold, 13), y, bold, 13, dark);

    y -= 40;
    draw('This booking invoice is computer-generated. No signature required.', marginX, y, helv, 9, muted);

    return pdf.save();
  }

  async getPod(id: string, actor: AuthUser) {
    const parcel = await Parcel.findById(id).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');

    await this.assertCanRead(parcel, actor);

    const [deliveryEvents, assignment] = await Promise.all([
      TrackingEvent.find({
        parcelId: id,
        status: { $in: [ParcelStatus.DELIVERED, ParcelStatus.OUT_FOR_DELIVERY, ParcelStatus.FAILED_DELIVERY] },
      }).sort({ createdAt: 1 }).lean(),
      DeliveryAssignment.findOne({ parcelId: id, status: 'DELIVERED' }).lean(),
    ]);

    return {
      parcelId: id,
      trackingNumber: (parcel as any).trackingNumber,
      recipientName: (parcel as any).recipientName,
      recipientPhone: (parcel as any).recipientPhone,
      deliveryPhoto: (parcel as any).deliveryPhoto,
      signature: (parcel as any).signature,
      deliveredAt: (parcel as any).deliveredAt,
      status: (parcel as any).status,
      deliveryNote: (parcel as any).deliveryNote,
      codAmount: (parcel as any).codAmount,
      codCollection: (parcel as any).codCollection,
      rider: assignment ? { id: (assignment as any)._id, deliveredAt: (assignment as any).deliveredAt } : null,
      events: deliveryEvents.map((e: any) => ({
        id: e._id,
        status: e.status,
        note: e.note,
        location: e.location,
        createdAt: e.createdAt,
      })),
    };
  }

  async getReviewByTracking(trackingNumber: string) {
    const parcel = await Parcel.findOne({ trackingNumber }).select('_id trackingNumber status').lean();
    if (!parcel) throw new NotFoundError('Tracking number not found');
    const review = await ParcelReview.findOne({ parcelId: (parcel as any)._id }).lean();
    if (!review) return { review: null };
    return { review: { ...(review as any), id: (review as any)._id } };
  }

  async submitReview(trackingNumber: string, data: any) {
    const parcel = await Parcel.findOne({ trackingNumber }).select('_id trackingNumber status deliveryAssignedTo merchantId').lean();
    if (!parcel) throw new NotFoundError('Tracking number not found');
    if ((parcel as any).status !== ParcelStatus.DELIVERED) {
      throw new BadRequestError('Review can only be submitted for delivered parcels');
    }

    const existing = await ParcelReview.findOne({ parcelId: (parcel as any)._id }).lean();
    if (existing) throw new BadRequestError('Review already submitted for this parcel');

    let riderId = (parcel as any).deliveryAssignedTo;
    if (!riderId) {
      const assignment = await DeliveryAssignment.findOne({ parcelId: (parcel as any)._id, status: 'DELIVERED' }).lean();
      if (assignment) riderId = (assignment as any).riderId;
    }

    const rating = Number(data?.rating);
    if (!rating || rating < 1 || rating > 5) throw new BadRequestError('Rating must be between 1 and 5');

    const review = await ParcelReview.create({
      parcelId: (parcel as any)._id,
      trackingNumber,
      riderId,
      customerName: data?.customerName,
      customerPhone: data?.customerPhone,
      rating,
      comment: data?.comment,
    });

    if (riderId) {
      const reviews = await ParcelReview.find({ riderId }).select('rating').lean();
      if (reviews.length > 0) {
        const avg = reviews.reduce((sum: number, r: any) => sum + Number(r.rating || 0), 0) / reviews.length;
        await Rider.findByIdAndUpdate(riderId, { $set: { rating: Number(avg.toFixed(2)) } });
      }
    }

    // Low-rating alert: surface a bad delivery experience to supervisors as an
    // operational exception (deduped per parcel by the exceptions service).
    // A failed alert must never block the customer's review response.
    if (await isAutomationEnabled('automation.feedbackAlerts')) {
      const threshold = await getAutomationNumber('automation.feedbackAlertMaxRating');
      if (threshold > 0 && rating <= threshold) {
        await exceptionService.recordException({
          type: 'NEGATIVE_FEEDBACK',
          severity: rating <= 1 ? 'HIGH' : 'MEDIUM',
          description: `Customer rated delivery ${rating}/5 for parcel ${trackingNumber}${data?.comment ? `: ${String(data.comment).slice(0, 200)}` : ''}`,
          parcelId: String((parcel as any)._id),
          riderId: riderId ? String(riderId) : undefined,
          merchantId: (parcel as any).merchantId ? String((parcel as any).merchantId) : undefined,
          details: { rating, comment: data?.comment ?? null, trackingNumber },
          detectedBy: 'customer_feedback',
        }).catch(() => undefined);
      }
    }

    return { ...(review as any).toObject(), id: (review as any)._id };
  }

  private async generateBarcode(text: string): Promise<string> {
    try {
      const png = await bwipjs.toBuffer({ bcid: 'code128', text, scale: 3, height: 10, includetext: true, textxalign: 'center' });
      return `data:image/png;base64,${png.toString('base64')}`;
    } catch {
      return '';
    }
  }

  private escapeHtml(value: any): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  private buildLabelHtml(data: any, design: any, qrDataUrl: string, barcodeDataUrl: string): string {
    const w = design.widthCm || 5;
    const h = design.heightCm || 8;

    const PX = (px: number) => Math.round(px);
    const P = (px: number) => `${PX(px)}px`;
    const e = (v: any) => this.escapeHtml(v);
    const sec = (show: boolean, html: string) => (show ? html : '');

    const labelPad = PX(3);
    const gap = PX(2);
    const topPad = PX(3);
    const midPad = PX(3);
    const bottomPad = PX(5);
    const footerPad = PX(3);
    const cellPad = PX(2);

    const fromName = data.merchantName || data.senderName || 'Cross Cart Bangladesh';
    const fromPhone = data.merchantPhone || data.senderPhone || '';
    const fromAddr = data.merchantAddress || data.senderAddress || '';
    const fromCity = data.merchantCity || '';
    const fromPostal = data.merchantPostalCode || '';
    const fromCountry = data.merchantCountry || 'Bangladesh';

    const serviceBadge = ['EXPRESS', 'SAME_DAY'].includes(data.priority)
      ? `<span class="badge badge-express">EXPRESS</span>` : '';
    const priorityBadge = data.priority === 'SCHEDULED'
      ? `<span class="badge badge-priority">PRIORITY</span>` : '';
    const fragileBadge = data.isFragile
      ? `<span class="badge badge-fragile">FRAGILE</span>` : '';
    const codBadge = data.codAmount > 0
      ? `<span class="badge badge-cod">COD</span>` : '';
    const paidBadge = data.codAmount <= 0
      ? `<span class="badge badge-paid">PAID</span>` : '';

    const detailRows: string[] = [];
    detailRows.push(`<div class="detail-row"><span>Tracking</span><b>${e(data.trackingNumber)}</b></div>`);
    if (design.showWeight) detailRows.push(`<div class="detail-row"><span>Weight</span><b>${e(data.weight)} kg</b></div>`);
    if (design.showPackageType) detailRows.push(`<div class="detail-row"><span>Package</span><b>${e(data.packageType)}</b></div>`);
    detailRows.push(`<div class="detail-row"><span>Service</span><b>${e(data.serviceLabel)}</b></div>`);
    if (design.showCodAmount) detailRows.push(`<div class="detail-row"><span>COD</span><b>${data.codAmount ? '৳' + e(data.codAmount) : '&mdash;'}</b></div>`);
    detailRows.push(`<div class="detail-row"><span>Payment</span><b>${e(data.paymentStatus)}</b></div>`);
    detailRows.push(`<div class="detail-row"><span>Reference</span><b>${e(data.reference)}</b></div>`);
    detailRows.push(`<div class="detail-row"><span>Hub</span><b>${data.hub ? e(data.hub) : '&mdash;'}</b></div>`);
    const detailsHtml = `<div class="details">${detailRows.join('')}</div>`;

    const topHtml = `
      <div class="top">
        ${sec(design.showQrCode, `
          <div class="qr-cell">
            <img class="qr" src="${qrDataUrl}" alt="QR" />
          </div>`)}
        <div class="from">
          <div class="sec-label">FROM</div>
          ${design.logoUrl ? `<img class="from-logo" src="${e(design.logoUrl)}" alt="" />` : ''}
          ${design.showMerchantName ? `<div class="from-name">${e(fromName)}</div>` : ''}
          ${fromPhone ? `<div class="from-line">${e(fromPhone)}</div>` : ''}
          ${fromAddr ? `<div class="from-addr">${e(fromAddr)}</div>` : ''}
          ${(fromCity || fromPostal || fromCountry) ? `<div class="from-line">${[fromCity, fromPostal, fromCountry].filter(Boolean).join(' &middot; ')}</div>` : ''}
          ${design.headerText ? `<div class="from-header">${e(design.headerText)}</div>` : ''}
        </div>
      </div>`;

    const midHtml = `
      <div class="mid">
        <div class="sec-label">TO</div>
        ${design.showRecipientName && data.recipientName ? `<div class="to-name">${e(data.recipientName)}</div>` : ''}
        ${design.showRecipientPhone && data.recipientPhone ? `<div class="to-line">${e(data.recipientPhone)}</div>` : ''}
        ${design.showRecipientAddress && data.recipientAddress ? `<div class="to-addr">${e(data.recipientAddress)}</div>` : ''}
        ${(data.recipientDistrict || data.recipientCity || data.recipientPostalCode || data.recipientCountry) ? `<div class="to-line">${[data.recipientDistrict, data.recipientCity, data.recipientPostalCode, data.recipientCountry].filter(Boolean).join(' &middot; ')}</div>` : ''}
      </div>`;

    const bottomHtml = `
      <div class="bottom">
        ${sec(design.showBarcode && barcodeDataUrl, `
          <div class="barcode-cell">
            <img class="barcode" src="${barcodeDataUrl}" alt="barcode" />
            ${design.showTrackingNumber ? `<div class="barcode-no">${e(data.trackingNumber)}</div>` : ''}
          </div>`)}
        ${detailsHtml}
      </div>`;

    const footerHtml = `
      <div class="footer">
        <div class="footer-brand">Cross Cart Global</div>
        <div class="footer-line">Handle With Care</div>
        <div class="badges">${serviceBadge}${priorityBadge}${fragileBadge}${codBadge}${paidBadge}</div>
        ${design.footerText ? `<div class="footer-line">${e(design.footerText)}</div>` : ''}
      </div>`;

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Label ${e(data.trackingNumber)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { background: #FFFFFF; }
  body {
    font-family: 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;
    color: #111827;
    line-height: 1.25;
  }

  .label {
    width: ${w}cm;
    height: ${h}cm;
    display: grid;
    grid-template-rows: auto 1fr auto auto;
    grid-template-columns: 1fr;
    gap: ${gap}px;
    padding: ${labelPad}px;
    background: #FFFFFF;
    border: 1px solid #111111;
    border-radius: 3px;
    overflow: hidden;
  }

  .sec-label {
    font-size: 6px;
    font-weight: 700;
    letter-spacing: 1.1px;
    color: #6B7280;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-bottom: ${PX(1)}px;
  }

  /* ---------- TOP ---------- */
  .top {
    display: grid;
    grid-template-columns: ${design.showQrCode ? 'auto 1fr' : '1fr'};
    gap: ${gap}px;
    padding: ${topPad}px;
    border: 1px solid #111111;
    border-radius: 3px;
    background: #F9FAFB;
    align-items: stretch;
    min-width: 0;
  }
  .qr-cell {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: ${cellPad}px;
    border: 1px solid #111111;
    border-radius: 3px;
    background: #FFFFFF;
  }
  .qr {
    width: 40px;
    height: 40px;
    object-fit: contain;
    display: block;
    flex: 0 0 auto;
  }
  .from {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: ${PX(2)}px;
    min-width: 0;
    overflow: hidden;
  }
  .from-logo {
    max-height: ${PX(18)}px;
    max-width: 60%;
    object-fit: contain;
    margin-bottom: ${PX(2)}px;
  }
  .from-name {
    font-size: 8px;
    font-weight: 700;
    color: #111827;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .from-line {
    font-size: 7px;
    color: #6B7280;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .from-addr {
    font-size: 7px;
    color: #6B7280;
    word-break: break-word;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .from-header {
    font-size: 8px;
    color: #6B7280;
    font-style: italic;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ---------- MIDDLE ---------- */
  .mid {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: ${PX(2)}px;
    padding: ${midPad}px;
    border: 1px solid #111111;
    border-radius: 3px;
    background: #FFFFFF;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }
  .to-name {
    font-size: 8px;
    font-weight: 700;
    color: #111827;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex-shrink: 0;
  }
  .to-line {
    font-size: 7px;
    color: #111827;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex-shrink: 1;
  }
  .to-addr {
    font-size: 7px;
    color: #111827;
    word-break: break-word;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    flex-shrink: 1;
  }

  /* ---------- BOTTOM ---------- */
  .bottom {
    display: flex;
    flex-direction: column;
    gap: ${gap}px;
    padding: ${bottomPad}px;
    border: 1px solid #111111;
    border-radius: 3px;
    background: #F9FAFB;
    min-width: 0;
  }
  .barcode-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: ${PX(1)}px;
    padding: ${cellPad}px ${PX(2)}px;
    min-width: 0;
  }
  .barcode {
    width: 100%;
    height: ${PX(40)}px;
    display: block;
    object-fit: contain;
  }
  .barcode-no {
    font-size: ${PX(10)}px;
    font-weight: 700;
    letter-spacing: 0.5px;
    text-align: center;
    color: #111827;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .details {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: ${PX(5)}px;
    row-gap: ${PX(1)}px;
    align-content: start;
    border-top: 1px solid #111111;
    padding-top: ${PX(1.5)}px;
    min-width: 0;
  }
  .detail-row { display: contents; }
  .detail-row span {
    font-size: ${PX(6)}px;
    font-weight: 700;
    letter-spacing: 0.8px;
    color: #6B7280;
    text-transform: uppercase;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .detail-row b {
    font-size: ${PX(6)}px;
    font-weight: 500;
    color: #111827;
    text-align: right;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ---------- FOOTER ---------- */
  .footer {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: ${PX(1)}px;
    padding: ${footerPad}px ${PX(2)}px;
    border: 1px solid #111111;
    border-radius: 3px;
    background: #F9FAFB;
    text-align: center;
  }
  .footer-brand {
    font-size: 5px;
    font-weight: 700;
    color: #111827;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
  .footer-line {
    font-size: 5px;
    color: #6B7280;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: ${PX(2)}px;
  }
  .badge {
    font-size: 5px;
    font-weight: 800;
    letter-spacing: 0.8px;
    padding: ${PX(0)}px ${PX(3)}px;
    border-radius: 3px;
    border: 1px solid #111111;
    color: #111827;
    background: #FFFFFF;
    white-space: nowrap;
  }
  .badge-express { background: #2563EB; border-color: #1E40AF; color: #FFFFFF; }
  .badge-priority { background: #F59E0B; border-color: #D97706; color: #FFFFFF; }
  .badge-fragile { background: #DC2626; border-color: #B91C1C; color: #FFFFFF; }
  .badge-cod { background: #16A34A; border-color: #15803D; color: #FFFFFF; }
  .badge-paid { background: #111827; border-color: #111827; color: #FFFFFF; }

  @media print {
    @page { size: ${w}cm ${h}cm; margin: 0; }
    body { margin: 0; }
  }
</style>
</head>
<body>
  <div class="label">
    ${topHtml}
    ${midHtml}
    ${bottomHtml}
    ${footerHtml}
  </div>
</body>
</html>`;
  }

  async getDeliveryStats(query: Record<string, any>, actor?: AuthUser) {
    const filter: Record<string, any> = {};
    if (query.fromDate) filter.createdAt = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(query.toDate) };
    if (actor?.merchantId) {
      filter.merchantId = actor.merchantId;
    } else if (query.merchantId) {
      filter.merchantId = query.merchantId;
    }

    const statuses = Object.values(ParcelStatus);
    const counts = await Promise.all(
      statuses.map((status) =>
        Parcel.countDocuments({ ...filter, status }).then((count) => ({ status, count })),
      ),
    );

    const total = counts.reduce((s, c) => s + c.count, 0);
    const delivered = counts.find((c) => c.status === ParcelStatus.DELIVERED)?.count || 0;
    const successRate = total > 0 ? (delivered / total) * 100 : 0;

    const result: Record<string, number> = {};
    for (const c of counts) result[c.status as string] = c.count;

    return {
      total,
      ...result,
      successRate: Math.round(successRate * 100) / 100,
    };
  }

  /**
   * Calculate the company charge for a merchant booking.
   *
   * Resolution chain — a charge is ALWAYS produced so wallet-first payment and
   * settlement can rely on it:
   *   1. Merchant pricing row for the verified destination zone.
   *   2. Merchant pricing default row (any zone).
   *   3. Global MERCHANT audience pricing rule (admin-configured, scope/zone).
   *   4. Built-in zone-aware default (never returns null).
   */
  private async calculateCharge(
    merchantId: string,
    weight: number,
    codAmount: number,
    volumeWeight = 0,
    pricingZoneType?: string,
  ): Promise<MerchantCharge> {
    const effectiveWeight = Math.max(weight, volumeWeight);
    const baseQuery = {
      merchantId,
      isActive: true,
      weightMin: { $lte: effectiveWeight },
      weightMax: { $gte: effectiveWeight },
    };

    // Prefer the merchant rule for the verified destination zone, then fall
    // back to the merchant's default rule. Display names are never used here.
    let pricing: any = null;
    if (pricingZoneType) {
      pricing = await MerchantPricing.findOne({ ...baseQuery, zoneType: pricingZoneType })
        .sort({ source: -1, priority: 1 })
        .lean();
      if (pricing) {
        return {
          ...computeMerchantCharge(pricing as MerchantChargeRule, weight, codAmount, volumeWeight),
          pricingSource: 'MERCHANT_ZONE',
        };
      }
    }
    pricing = await MerchantPricing.findOne(baseQuery).sort({ source: -1, priority: 1 }).lean();
    if (pricing) {
      return {
        ...computeMerchantCharge(pricing as MerchantChargeRule, weight, codAmount, volumeWeight),
        pricingSource: 'MERCHANT_DEFAULT',
      };
    }

    // Global MERCHANT audience rules configured by admin/finance (scope,
    // zone, weight brackets, COD %, surcharges, VAT %...).
    try {
      const quote = await calculateQuote({
        audience: 'MERCHANT',
        merchantId,
        zone: pricingZoneType,
        zoneType: pricingZoneType,
        weight,
        codAmount,
        serviceType: 'STANDARD',
      });
      if (quote && !quote.fallback && Number(quote.totalCharge) > 0) {
        return {
          effectiveWeight: quote.billableWeight,
          deliveryCharge: Number(quote.deliveryCharge),
          codFee: Number(quote.codFee),
          vatAmount: Number(quote.vatAmount),
          totalCharge: Number(quote.totalCharge),
          pricingSource: 'GLOBAL_RULE',
        };
      }
    } catch {
      // Quote engine must never block a booking; fall through to built-in.
    }

    // Guaranteed built-in default per zone type.
    return computeBuiltInCharge(weight, codAmount, volumeWeight, pricingZoneType);
  }
}
