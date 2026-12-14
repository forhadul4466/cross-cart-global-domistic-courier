import { FastifyRequest, FastifyReply } from 'fastify';
import { UploadService } from '../services/upload.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { BadRequestError } from '@core/errors/index.js';

const uploadService = new UploadService();

function requestOrigin(request: FastifyRequest): string | undefined {
  const host = request.headers.host;
  return host ? `${request.protocol}://${host}` : undefined;
}

export class UploadController {
  async upload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    let purpose = '';
    let buffer: Buffer | null = null;
    let mimetype = '';
    let originalname = '';
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'field') {
        if (part.fieldname === 'purpose') purpose = String(part.value);
      } else if (part.type === 'file') {
        buffer = await part.toBuffer();
        mimetype = part.mimetype;
        originalname = part.filename || '';
      }
    }
    if (!buffer || buffer.length === 0) {
      throw new BadRequestError('No file uploaded');
    }
    const result = await uploadService.upload(
      purpose.trim().toUpperCase(),
      { buffer, mimetype, originalname },
      request.user!,
      requestOrigin(request),
    );
    sendCreated(reply, result, 'File uploaded');
  }

  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await uploadService.list(request.user!, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getSignedUrl(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const query = request.query as { expiresIn?: string | number };
    const expiresIn = query.expiresIn === undefined ? 3600 : Number(query.expiresIn);
    const result = await uploadService.getSignedUrl(id, request.user!, expiresIn);
    sendSuccess(reply, result);
  }

  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await uploadService.remove(id, request.user!);
    sendSuccess(reply, result, 'File deleted');
  }
}
