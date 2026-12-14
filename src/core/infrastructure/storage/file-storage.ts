import { deleteFile, isCloudinaryConfigured, uploadFile } from './cloudinary.js';
import {
  buildLocalFileName,
  buildUploadUrl,
  removeLocalFile,
  resolveUploadOrigin,
  writeLocalFile,
} from './local-storage.js';

export type StorageKind = 'CLOUDINARY' | 'LOCAL';

export interface StoreFileInput {
  buffer: Buffer;
  folder: string;
  publicId: string;
  extension: string;
  resourceType: 'image' | 'raw';
  requestOrigin?: string;
}

export interface StoredFile {
  storage: StorageKind;
  /** Absolute URL for CLOUDINARY, absolute /uploads/:file URL for LOCAL. */
  url: string;
  /** Cloudinary public id, or the local file name for LOCAL. */
  publicId: string;
}

export function getStorageKind(): StorageKind {
  return isCloudinaryConfigured() ? 'CLOUDINARY' : 'LOCAL';
}

export async function storeFile(input: StoreFileInput): Promise<StoredFile> {
  if (getStorageKind() === 'CLOUDINARY') {
    const uploaded = await uploadFile(input.buffer, {
      folder: input.folder,
      publicId: input.publicId,
      resourceType: input.resourceType,
    });
    return { storage: 'CLOUDINARY', url: uploaded.secureUrl, publicId: uploaded.publicId };
  }

  const fileName = buildLocalFileName(input.publicId, input.extension);
  await writeLocalFile(fileName, input.buffer);
  return {
    storage: 'LOCAL',
    url: buildUploadUrl(resolveUploadOrigin(input.requestOrigin), fileName),
    publicId: fileName,
  };
}

export async function removeStoredFile(file: {
  storage: StorageKind;
  publicId: string;
  resourceType: string;
}): Promise<void> {
  if (file.storage === 'LOCAL') {
    await removeLocalFile(file.publicId);
    return;
  }
  await deleteFile(file.publicId, (file.resourceType as 'image' | 'raw' | 'video') || 'image');
}
