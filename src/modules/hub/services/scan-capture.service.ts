import { Hub, Parcel, ParcelScanCapture } from '@dbmodels/models/index.js';
import { AuthUser } from '@core/types/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors/index.js';
import { uploadFile, isCloudinaryConfigured } from '@infra/storage/cloudinary.js';

const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const MAX_LOOKUP_IDS = 50;

/** Minimum gap between two photos of the same parcel at the same hub. */
export function scanCaptureCooldownMs(): number {
  const seconds = Number(process.env.SCAN_CAPTURE_COOLDOWN_SECONDS);
  return (Number.isFinite(seconds) && seconds >= 0 ? seconds : 120) * 1000;
}

export interface ScanCaptureInput {
  scanEventId: string;
  photo: string;
  parcelId?: string;
  trackingNumber?: string;
  latitude?: number;
  longitude?: number;
}

function toView(doc: any, duplicate = false) {
  return {
    id: String(doc._id),
    parcelId: String(doc.parcelId),
    trackingNumber: doc.trackingNumber,
    hubId: String(doc.hubId),
    scanEventId: doc.scanEventId,
    photoUrl: doc.photoUrl,
    scannedBy: String(doc.scannedBy),
    scannedAt: doc.scannedAt,
    latitude: doc.latitude ?? null,
    longitude: doc.longitude ?? null,
    duplicate,
  };
}

export class ScanCaptureService {
  /**
   * Save one automatically captured parcel photo. Idempotent per scanEventId:
   * a retried upload returns the stored capture instead of creating another.
   * Does not change parcel status, dispatch, or touch the scan history.
   */
  async record(hubId: string, data: ScanCaptureInput, actor: AuthUser) {
    const hub = await Hub.findById(hubId).select('_id').lean();
    if (!hub) throw new NotFoundError('Hub not found');

    const eventId = String(data.scanEventId || '').trim();
    if (!/^[A-Za-z0-9-]{8,64}$/.test(eventId)) throw new BadRequestError('Invalid scan event id');

    const existing = await ParcelScanCapture.findOne({ scanEventId: eventId }).lean();
    if (existing) return toView(existing, true);

    const match = DATA_URL_RE.exec(data.photo || '');
    if (!match) throw new BadRequestError('Photo must be a JPEG, PNG or WebP image');
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_PHOTO_BYTES) {
      throw new BadRequestError('Photo is empty or too large');
    }

    const parcel = data.parcelId
      ? await Parcel.findById(data.parcelId).select('_id trackingNumber currentHubId').lean()
      : await Parcel.findOne({ trackingNumber: String(data.trackingNumber || '').trim().toUpperCase() })
          .select('_id trackingNumber currentHubId')
          .lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    if (String((parcel as any).currentHubId || '') !== String(hubId)) {
      throw new BadRequestError(`${(parcel as any).trackingNumber} is not at this hub`);
    }

    const since = new Date(Date.now() - scanCaptureCooldownMs());
    const recent = await ParcelScanCapture.findOne({
      parcelId: (parcel as any)._id,
      hubId,
      scannedAt: { $gte: since },
    }).lean();
    if (recent) {
      throw new ConflictError(`${(parcel as any).trackingNumber} was already photographed at this hub recently`);
    }

    let photoUrl = data.photo;
    if (isCloudinaryConfigured()) {
      const uploaded = await uploadFile(buffer, {
        folder: 'scan-captures',
        publicId: `${(parcel as any)._id}_${eventId}`,
      });
      photoUrl = uploaded.secureUrl;
    }

    try {
      const doc = await ParcelScanCapture.create({
        parcelId: (parcel as any)._id,
        trackingNumber: (parcel as any).trackingNumber,
        hubId,
        scanEventId: eventId,
        photoUrl,
        scannedBy: actor.id,
        scannedAt: new Date(),
        latitude: data.latitude,
        longitude: data.longitude,
      });
      return toView(doc.toObject());
    } catch (err: any) {
      if (err?.code === 11000) {
        const dup = await ParcelScanCapture.findOne({ scanEventId: eventId }).lean();
        if (dup) return toView(dup, true);
      }
      throw err;
    }
  }

  /** Latest capture per requested parcel at this hub (for the outgoing list). */
  async listForParcels(hubId: string, parcelIds: string[]) {
    const ids = parcelIds.map((id) => id.trim()).filter(Boolean).slice(0, MAX_LOOKUP_IDS);
    if (ids.length === 0) return [];
    const rows = await ParcelScanCapture.find({ hubId, parcelId: { $in: ids } })
      .sort({ scannedAt: -1 })
      .lean();
    return rows.map((row) => toView(row));
  }

  /** Every capture for one parcel, newest first (for parcel details). */
  async listForParcel(parcelId: string) {
    const rows = await ParcelScanCapture.find({ parcelId }).sort({ scannedAt: -1 }).limit(50).lean();
    return rows.map((row) => toView(row));
  }
}

export const scanCaptureService = new ScanCaptureService();
