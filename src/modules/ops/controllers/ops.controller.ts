import { FastifyReply, FastifyRequest } from 'fastify';
import { sendSuccess } from '@core/utils/response.js';
import { opsService } from '../services/ops.service.js';

export class OpsController {
  async today(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, await opsService.today());
  }
}
