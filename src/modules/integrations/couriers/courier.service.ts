import { Parcel } from '@dbmodels/models/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors/index.js';
import { AuthUser } from '@core/types/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { logger } from '@infra/logger/logger.js';
import { assertParcelAccess } from '../services/integration.service.js';
import {
  CourierProvider,
  CourierLinkStatus,
  IParcelCourierLink,
  ParcelCourierLink,
} from '../models/integrations.models.js';
import type { Consignment } from './courier.adapter.js';
import pathaoAdapter from './pathao.service.js';
import steadfastAdapter from './steadfast.service.js';
import redxAdapter from './redx.service.js';

/**
 * Courier booking orchestration: parcels → provider consignments →
 * ParcelCourierLink records with tracking codes and raw diagnostics.
 *
 * Ownership is enforced here (merchant users may only book their own parcels;
 * admins override) and every interaction is logged on the link for support.
 */

const adapters = {
  [CourierProvider.PATHAO]: pathaoAdapter,
  [CourierProvider.STEADFAST]: steadfastAdapter,
  [CourierProvider.REDX]: redxAdapter,
} as const;

const PROVIDER_NAMES = Object.values(CourierProvider) as string[];

export function courierConfigured(provider: string): boolean {
  const adapter = adapters[provider as keyof typeof adapters];
  return Boolean(adapter?.isConfigured?.());
}

/** Platform parcel → provider-agnostic Consignment. */
function buildConsignment(parcel: any): Consignment {
  return {
    platformTrackingNumber: String(parcel.trackingNumber),
    merchantOrderId: String(parcel.merchantOrderId || ''),
    recipient: {
      name: String(parcel.recipientName || 'Unknown'),
      phone: String(parcel.recipientPhone || ''),
      address: [parcel.recipientAddress, parcel.recipientCity, parcel.recipientDistrict]
        .filter((v) => String(v || '').trim()).join(', ') || 'N/A',
      city: parcel.recipientCity || undefined,
      district: parcel.recipientDistrict || undefined,
      postalCode: parcel.recipientPostalCode || undefined,
    },
    codAmount: Number(parcel.codAmount || 0),
    weightKg: Number(parcel.weight || 0) > 0 ? Number(parcel.weight) : 0.5,
    Note: parcel.deliveryNote || undefined,
    itemCount: 1,
    itemDescription: String(parcel.contents || '').slice(0, 250) || undefined,
  };
}

async function getLink(parcelId: string, provider: string): Promise<IParcelCourierLink | null> {
  return (await ParcelCourierLink.findOne({ parcelId, provider } as any).lean()) as IParcelCourierLink | null;
}

/** Book a parcel with a courier provider (one booking per parcel+provider). */
async function book(providerInput: string, parcelId: string, user: AuthUser): Promise<IParcelCourierLink> {
  const provider = String(providerInput || '').toUpperCase();
  const adapter = adapters[provider as keyof typeof adapters];
  if (!adapter) {
    throw new BadRequestError(`Unsupported courier provider. Allowed: ${PROVIDER_NAMES.join(', ')}`);
  }

  const parcel = await Parcel.findById(parcelId).lean();
  if (!parcel) throw new NotFoundError('Parcel not found');
  assertParcelAccess(parcel, user);

  const existing = await getLink(String(parcel._id), provider);
  if (existing && existing.status !== CourierLinkStatus.CANCELLED && existing.status !== CourierLinkStatus.BOOKING_FAILED) {
    throw new ConflictError(`Parcel already booked with ${provider} (tracking ${existing.trackingCode})`);
  }

  const consignment = buildConsignment(parcel);
  const [link] = (await ParcelCourierLink.create([{
    parcelId: String(parcel._id),
    merchantId: String(parcel.merchantId),
    provider,
    trackingCode: 'PENDING',
    status: CourierLinkStatus.BOOKED,
    payload: { request: consignment },
    logs: [],
    requestedBy: String(user.id),
  } as any])) as any[];

  try {
    const result = await adapter.book(consignment);
    (link as any).trackingCode = result.trackingCode;
    (link as any).status = result.status || CourierLinkStatus.BOOKED;
    (link as any).payload = { request: consignment, response: result.raw };
    (link as any).logs = [{ at: new Date(), event: 'BOOKED', detail: result.trackingCode }];
    await (link as any).save();
    logger.info({ parcelId: String(parcel._id), provider, trackingCode: result.trackingCode }, 'Courier booking created');
  } catch (error: any) {
    (link as any).status = CourierLinkStatus.BOOKING_FAILED;
    (link as any).payload = {
      request: consignment,
      error: String(error?.message || 'unknown error').slice(0, 2000),
    };
    (link as any).logs = [{ at: new Date(), event: 'BOOKING_FAILED', detail: String(error?.message || '').slice(0, 500) }];
    await (link as any).save().catch(() => undefined);
    throw error;
  }

  return ((link as any).toObject ? (link as any).toObject() : (link as any)) as IParcelCourierLink;
}

/** Query the provider for a parcel's current courier status. */
async function status(providerInput: string, parcelId: string, user: AuthUser): Promise<{
  parcelId: string;
  provider: string;
  trackingCode: string;
  status: string;
  description?: string;
  link: IParcelCourierLink;
}> {
  const provider = String(providerInput || '').toUpperCase();
  const adapter = adapters[provider as keyof typeof adapters];
  if (!adapter) {
    throw new BadRequestError(`Unsupported courier provider. Allowed: ${PROVIDER_NAMES.join(', ')}`);
  }

  const parcel = await Parcel.findById(parcelId).lean();
  if (!parcel) throw new NotFoundError('Parcel not found');
  assertParcelAccess(parcel, user);

  const link = await getLink(String(parcel._id), provider);
  if (!link) throw new NotFoundError(`Parcel has no ${provider} booking`);

  const result = await adapter.status(link.trackingCode);

  const logs = Array.isArray((link as any).logs) ? [...(link as any).logs] : [];
  logs.push({ at: new Date(), event: 'STATUS', detail: result.status });
  await ParcelCourierLink.updateOne(
    { _id: link._id },
    {
      $set: {
        status: result.status || CourierLinkStatus.UNKNOWN,
        payload: { ...((link as any).payload || {}), lastStatusResponse: result.raw },
        logs: logs.slice(-100),
      },
    },
  );
  logger.info({ parcelId: String(parcel._id), provider, trackingCode: result.trackingCode, status: result.status }, 'Courier status refreshed');

  return {
    parcelId: String(parcel._id),
    provider,
    trackingCode: result.trackingCode,
    status: result.status,
    description: result.description,
    link: { ...(link as any), status: result.status, id: link._id },
  };
}

/** List courier links for one parcel (ownership enforced). */
async function links(parcelId: string, user: AuthUser, query: Record<string, any>): Promise<{
  data: any[];
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrev: boolean };
}> {
  const parcel = await Parcel.findById(parcelId).lean();
  if (!parcel) throw new NotFoundError('Parcel not found');
  assertParcelAccess(parcel, user);

  const { page, limit, skip } = parsePagination(query);
  const filter: Record<string, any> = { parcelId: String(parcelId) };
  if (query.provider) filter.provider = String(query.provider).toUpperCase();

  const [data, total] = await Promise.all([
    ParcelCourierLink.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ParcelCourierLink.countDocuments(filter),
  ]);
  return {
    data,
    meta: {
      total, page, limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total, hasPrev: page > 1,
    },
  };
}

export const courierAdapterService = {
  courierConfigured,
  book,
  status,
  links,
};
