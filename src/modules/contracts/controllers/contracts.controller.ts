import { FastifyRequest, FastifyReply } from 'fastify';
import { contractsService } from '../services/contracts.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

export class ContractsController {
  async stats(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, await contractsService.creditStats());
  }

  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await contractsService.listContracts(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async myContracts(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await contractsService.listMyContracts(request.user!, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await contractsService.getContract(id));
  }

  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await contractsService.createContract(request.body as any, request.user!);
    sendCreated(reply, result, 'Contract created');
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await contractsService.updateContract(id, request.body as any, request.user!), 'Contract updated');
  }

  async changeStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(
      reply,
      await contractsService.changeContractStatus(id, request.body as any, request.user!),
      'Contract status updated',
    );
  }

  async renew(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await contractsService.renewContract(id, request.body as any, request.user!), 'Contract renewed');
  }

  async credit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    sendSuccess(reply, await contractsService.creditSummary(merchantId));
  }

  async myCredit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, await contractsService.creditSummary(String(request.user!.merchantId)));
  }

  async setCreditHold(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    sendSuccess(
      reply,
      await contractsService.setCreditHold(merchantId, request.body as any, request.user!),
      'Credit hold updated',
    );
  }

  async listRateCards(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await contractsService.listRateCards(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async getRateCard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await contractsService.getRateCard(id));
  }

  async createRateCard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendCreated(reply, await contractsService.createRateCard(request.body as any, request.user!), 'Rate card created');
  }

  async updateRateCard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(
      reply,
      await contractsService.updateRateCard(id, request.body as any, request.user!),
      'Rate card updated',
    );
  }

  async archiveRateCard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await contractsService.archiveRateCard(id, request.user!), 'Rate card archived');
  }

  async duplicateRateCard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendCreated(reply, await contractsService.duplicateRateCard(id, request.user!), 'Rate card duplicated');
  }

  async listCrm(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    const result = await contractsService.listCrmActivities(merchantId, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }

  async createCrm(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { merchantId } = request.params as { merchantId: string };
    sendCreated(
      reply,
      await contractsService.createCrmActivity(merchantId, request.body as any, request.user!),
      'CRM activity recorded',
    );
  }

  async updateCrm(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(
      reply,
      await contractsService.updateCrmActivity(id, request.body as any, request.user!),
      'CRM activity updated',
    );
  }

  async deleteCrm(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    sendSuccess(reply, await contractsService.deleteCrmActivity(id, request.user!), 'CRM activity deleted');
  }
}
