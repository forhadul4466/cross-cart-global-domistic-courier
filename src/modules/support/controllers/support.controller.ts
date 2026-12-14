import { FastifyRequest, FastifyReply } from 'fastify';
import { SupportService } from '../services/support.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';

const supportService = new SupportService();

export class SupportController {
  async createTicket(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await supportService.createTicket(request.body as any, request.user!);
    sendCreated(reply, data, 'Ticket created');
  }
  async listTickets(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await supportService.listTickets(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }
  async getTicket(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const ticket = await supportService.getTicket(id, request.user!);
    sendSuccess(reply, ticket);
  }
  async listAgents(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const agents = await supportService.listAgents();
    sendSuccess(reply, agents);
  }
  async getStats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const stats = await supportService.getStats();
    sendSuccess(reply, stats);
  }
  async negativeFeedback(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { limit } = request.query as { limit?: string };
    const data = await supportService.listNegativeFeedback(Number(limit) || 50);
    sendSuccess(reply, data);
  }
  async assignTicket(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const ticket = await supportService.assignTicket(id, request.body as any, request.user!);
    sendSuccess(reply, ticket, 'Ticket assigned');
  }
  async addMessage(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const message = await supportService.addMessage(id, request.body as any, request.user!);
    sendCreated(reply, message, 'Message added');
  }
  async resolveTicket(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const ticket = await supportService.resolveTicket(id, request.body as any, request.user!);
    sendSuccess(reply, ticket, 'Ticket resolved');
  }
  async escalateTicket(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const ticket = await supportService.escalateTicket(id, request.user!);
    sendSuccess(reply, ticket, 'Ticket escalated');
  }
  async closeTicket(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const ticket = await supportService.closeTicket(id, request.body as any, request.user!);
    sendSuccess(reply, ticket, 'Ticket closed');
  }
  async reopenTicket(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const ticket = await supportService.reopenTicket(id, request.body as any, request.user!);
    sendSuccess(reply, ticket, 'Ticket reopened');
  }
  async getSlaOverview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const overview = await supportService.getSlaOverview();
    sendSuccess(reply, overview);
  }
  async refreshSla(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const updated = await supportService.markSlaBreaches();
    sendSuccess(reply, { updated }, 'SLA breaches refreshed');
  }
  async getReports(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const reports = await supportService.getReports(request.query as any);
    sendSuccess(reply, reports);
  }
  async exportTickets(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const csv = await supportService.exportTickets(request.query as any);
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="support-tickets-${new Date().toISOString().slice(0, 10)}.csv"`);
    reply.send(csv);
  }
  async addAttachment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const attachment = await supportService.addAttachment(id, request.body as any, request.user!);
    sendCreated(reply, attachment, 'Attachment added');
  }
  async rateTicket(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const rating = await supportService.rateTicket(id, request.body as any, request.user!);
    sendSuccess(reply, rating, 'Rating saved');
  }
  async getRating(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const rating = await supportService.getRating(id, request.user!);
    sendSuccess(reply, rating);
  }
  async listArticles(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await supportService.listArticles(request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async getArticle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const article = await supportService.getArticle(id);
    sendSuccess(reply, article);
  }
  async createArticle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const article = await supportService.createArticle(request.body as any, request.user!);
    sendCreated(reply, article, 'Article created');
  }
  async updateArticle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const article = await supportService.updateArticle(id, request.body as any);
    sendSuccess(reply, article, 'Article updated');
  }
  async deleteArticle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await supportService.deleteArticle(id);
    sendSuccess(reply, result, 'Article deleted');
  }
}
