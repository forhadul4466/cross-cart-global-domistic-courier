import fs from 'fs';
import { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { authenticate } from '@core/middleware/auth.js';
import { NotFoundError } from '@core/errors/index.js';
import { UploadController } from '../controllers/upload.controller.js';
import { ok, created, paginated, paginationQuery, idParam, int, str, query } from '@core/utils/swagger.js';
import { getStorageKind } from '@infra/storage/file-storage.js';
import { getLocalUploadsDir, isSafeLocalFileName } from '@infra/storage/local-storage.js';

const controller = new UploadController();

export async function uploadRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: {
      tags: ['Uploads'],
      summary: 'Upload file',
      description: 'Upload an image or PDF to Cloudinary (multipart/form-data, fields: purpose + file). Content is validated by magic bytes and scanned for active content.',
      consumes: ['multipart/form-data'],
      response: created({ type: 'object', additionalProperties: true }),
    },
  }, controller.upload.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Uploads'],
      summary: 'List my uploads',
      description: 'List files uploaded by the authenticated user (admins may filter by ownerId)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          purpose: str('Upload purpose'),
          mimeType: str('MIME type'),
          ownerId: str('Owner user ID (admin only)'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
  }, controller.list.bind(controller));

  app.get('/:id/url', {
    schema: {
      tags: ['Uploads'],
      summary: 'Signed download URL',
      description: 'Generate a time-limited signed URL. Only the owner or an admin may request it.',
      params: idParam,
      query: query({ expiresIn: int('URL lifetime in seconds (default 3600)') }),
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.getSignedUrl.bind(controller));

  app.delete('/:id', {
    schema: {
      tags: ['Uploads'],
      summary: 'Delete upload',
      description: 'Delete a file from storage and mark the ownership record deleted. Owner or admin only.',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.remove.bind(controller));
}

/**
 * Read-only public serving of LOCAL uploads, mounted at /uploads. Registered only
 * while storage is LOCAL, and only plain file names are accepted.
 */
export async function localUploadRoutes(app: FastifyInstance): Promise<void> {
  if (getStorageKind() !== 'LOCAL') return;
  const root = getLocalUploadsDir();
  await fs.promises.mkdir(root, { recursive: true });
  await app.register(fastifyStatic, {
    root,
    wildcard: false,
    dotfiles: 'deny',
    index: false,
    list: false,
    maxAge: 86_400_000,
  });

  app.get('/:file', {
    schema: {
      tags: ['Uploads'],
      summary: 'Serve a LOCAL upload',
      description: 'Read-only download of a file stored on disk (used when Cloudinary is not configured).',
    },
  }, async (request, reply) => {
    const { file } = request.params as { file: string };
    if (!isSafeLocalFileName(file)) throw new NotFoundError('File not found');
    return reply.sendFile(file);
  });
}
