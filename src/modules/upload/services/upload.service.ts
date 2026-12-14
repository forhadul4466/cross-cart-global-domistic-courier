import crypto from 'crypto';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { buildSignedUrl } from '@infra/storage/cloudinary.js';
import { removeStoredFile, storeFile } from '@infra/storage/file-storage.js';
import { UploadedFile } from '@dbmodels/models/index.js';

export interface UploadFileInput {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

export interface UploadedFileView {
  id: string;
  purpose: string;
  url: string;
  publicId: string;
  resourceType: string;
  mimeType: string;
  size: number;
  originalName?: string;
  checksum: string;
  status: string;
  createdAt: Date;
}

const PURPOSE_FOLDERS: Record<string, string> = {
  AVATAR: 'avatars',
  LOGO: 'logos',
  PROFILE_PHOTO: 'profile-photos',
  VEHICLE_PHOTO: 'vehicle-photos',
  DOCUMENT: 'documents',
  DELIVERY_PHOTO: 'delivery-proofs',
  ATTACHMENT: 'attachments',
};

const ALLOWED_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const PDF_PURPOSES = new Set(['DOCUMENT', 'ATTACHMENT']);
const MAX_FILE_SIZE = 25 * 1024 * 1024;

/** Roles allowed to read/delete any uploaded file. */
const FILE_ADMIN_ROLES = new Set<string>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
]);

/**
 * Detect a file type from its magic bytes. The client-supplied MIME type is
 * never trusted: it is only compared against this result.
 */
export function detectMimeFromMagic(buffer: Buffer): string | null {
  if (!buffer || buffer.length < 4) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer.length >= 8 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buffer.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';

  return null;
}

/**
 * Lightweight content scan (defence in depth before the object reaches
 * Cloudinary). Rejects executables and PDFs carrying active content. This is
 * not a replacement for an antivirus service, but it stops the common
 * masquerading cases that a MIME check alone misses.
 */
export function scanBuffer(buffer: Buffer, detectedMime: string): void {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestError('Uploaded file is empty');
  }

  // Native executables / scripts disguised with an allowed extension.
  const header = buffer.subarray(0, 4);
  if (
    (header[0] === 0x4d && header[1] === 0x5a) || // MZ (Windows PE)
    (header[0] === 0x7f && header[1] === 0x45 && header[2] === 0x4c && header[3] === 0x46) || // ELF
    (header[0] === 0x23 && header[1] === 0x21) // #! shebang
  ) {
    throw new BadRequestError('File content is not allowed');
  }

  if (detectedMime === 'application/pdf') {
    const text = buffer.toString('latin1');
    for (const marker of ['/JavaScript', '/JS', '/Launch', '/EmbeddedFile']) {
      if (text.includes(marker)) {
        throw new BadRequestError('PDF contains active or embedded content and was rejected');
      }
    }
  }
}

function checksum(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function toView(doc: any): UploadedFileView {
  return {
    id: doc._id,
    purpose: doc.purpose,
    url: doc.url,
    publicId: doc.publicId,
    resourceType: doc.resourceType,
    mimeType: doc.mimeType,
    size: doc.size,
    originalName: doc.originalName,
    checksum: doc.checksum,
    status: doc.status,
    createdAt: doc.createdAt,
  };
}

export class UploadService {
  private canManageAll(actor: AuthUser): boolean {
    return FILE_ADMIN_ROLES.has(actor.role);
  }

  async upload(purpose: string, file: UploadFileInput, actor: AuthUser, requestOrigin?: string) {
    const folder = PURPOSE_FOLDERS[purpose];
    if (!folder) {
      throw new BadRequestError(`Invalid purpose. Allowed: ${Object.keys(PURPOSE_FOLDERS).join(', ')}`);
    }
    // Some clients send image/jpg; normalise only this alias before checking.
    const declared = file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype;
    if (!ALLOWED_MIMES.includes(declared)) {
      throw new BadRequestError('Only JPG, PNG, WEBP or PDF files are allowed');
    }
    if (file.buffer.length > MAX_FILE_SIZE) {
      throw new BadRequestError('File exceeds the maximum allowed size');
    }

    const detected = detectMimeFromMagic(file.buffer);
    if (!detected) {
      throw new BadRequestError('File content does not match an allowed image or PDF format');
    }
    if (declared !== detected) {
      throw new BadRequestError(`File content is ${detected} but was declared as ${file.mimetype}`);
    }
    if (detected === 'application/pdf' && !PDF_PURPOSES.has(purpose)) {
      throw new BadRequestError('PDF files are only allowed for DOCUMENT or ATTACHMENT uploads');
    }
    scanBuffer(file.buffer, detected);

    const publicId = `${purpose.toLowerCase()}_${Date.now()}_${crypto.randomBytes(12).toString('hex')}`;
    const resourceType = detected === 'application/pdf' ? 'raw' : 'image';
    const stored = await storeFile({
      buffer: file.buffer,
      folder,
      publicId,
      extension: EXTENSION_BY_MIME[detected],
      resourceType,
      requestOrigin,
    });

    const doc = await UploadedFile.create({
      ownerId: actor.id,
      purpose,
      url: stored.url,
      publicId: stored.publicId,
      storage: stored.storage,
      resourceType,
      mimeType: detected,
      size: file.buffer.length,
      originalName: file.originalname || undefined,
      checksum: checksum(file.buffer),
      status: 'ACTIVE',
    });

    return { ...toView((doc as any).toObject()), purpose };
  }

  async list(actor: AuthUser, query: Record<string, any> = {}) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { status: { $ne: 'DELETED' } };
    if (!this.canManageAll(actor)) filter.ownerId = actor.id;
    if (query.purpose) filter.purpose = String(query.purpose).toUpperCase();
    if (query.ownerId && this.canManageAll(actor)) filter.ownerId = query.ownerId;
    if (query.mimeType) filter.mimeType = query.mimeType;

    const [rows, total] = await Promise.all([
      UploadedFile.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      UploadedFile.countDocuments(filter),
    ]);

    return {
      data: rows.map(toView),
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

  private async getAccessible(id: string, actor: AuthUser): Promise<any> {
    const file: any = await UploadedFile.findById(id).lean();
    if (!file || file.status === 'DELETED') throw new NotFoundError('File not found');
    if (file.ownerId !== actor.id && !this.canManageAll(actor)) {
      throw new ForbiddenError('You do not have access to this file');
    }
    return file;
  }

  async getSignedUrl(id: string, actor: AuthUser, expiresInSeconds = 3600) {
    const file = await this.getAccessible(id, actor);
    const expiresAt = new Date(Date.now() + Math.max(60, expiresInSeconds) * 1000);
    // LOCAL files sit at unguessable public URLs and are not time-limited.
    const url =
      file.storage === 'LOCAL'
        ? file.url
        : buildSignedUrl(file.publicId, (file.resourceType as 'image' | 'raw' | 'video') || 'image', expiresInSeconds);
    return { id: file._id, url, expiresAt, resourceType: file.resourceType };
  }

  async remove(id: string, actor: AuthUser) {
    const file = await this.getAccessible(id, actor);

    await removeStoredFile({
      storage: file.storage === 'LOCAL' ? 'LOCAL' : 'CLOUDINARY',
      publicId: file.publicId,
      resourceType: file.resourceType,
    });
    // Soft-delete keeps the ownership/audit trail; the object itself is gone.
    await UploadedFile.findByIdAndUpdate(id, {
      $set: { status: 'DELETED', deletedAt: new Date(), deletedById: actor.id },
    });

    return { id, deleted: true };
  }
}
