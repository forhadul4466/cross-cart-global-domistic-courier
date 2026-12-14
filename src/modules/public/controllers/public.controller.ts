import { FastifyRequest, FastifyReply } from 'fastify';
import { PublicService } from '../services/public.service.js';

const service = new PublicService();

export class PublicController {
  async getNews(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const news = await service.getNews();
    reply.send({ success: true, message: 'News fetched', data: { news }, timestamp: new Date().toISOString() });
  }

  async getSiteConfig(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await service.getSiteConfig();
    reply.send({ success: true, message: 'Site config fetched', data, timestamp: new Date().toISOString() });
  }

  async getStats(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const stats = await service.getStats();
    reply.send({ success: true, message: 'Stats fetched', data: stats, timestamp: new Date().toISOString() });
  }

  async getArticles(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { category, search, limit } = request.query as any;
    const articles = await service.getPublicArticles({ category, search, limit });
    reply.send({ success: true, message: 'Articles fetched', data: { articles }, timestamp: new Date().toISOString() });
  }

  async getArticle(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const article = await service.getPublicArticle(id);
    if (!article) {
      reply.code(404).send({ success: false, message: 'Article not found', data: null, timestamp: new Date().toISOString() });
      return;
    }
    reply.send({ success: true, message: 'Article fetched', data: article, timestamp: new Date().toISOString() });
  }

  async createContact(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await service.createContact(request.body as any);
    reply.code(201).send({ success: true, message: 'Contact submitted', data: result, timestamp: new Date().toISOString() });
  }

  async subscribeNewsletter(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await service.subscribeNewsletter(request.body as any);
    reply.code(201).send({ success: true, message: 'Subscribed', data: result, timestamp: new Date().toISOString() });
  }

  async listNewsAdmin(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const news = await service.listNewsAdmin();
    reply.send({ success: true, message: 'News fetched', data: { news }, timestamp: new Date().toISOString() });
  }

  async createNews(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await service.createNews(request.body as any);
    reply.code(201).send({ success: true, message: 'News created', data: result, timestamp: new Date().toISOString() });
  }

  async updateNews(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const result = await service.updateNews(id, request.body as any);
    reply.send({ success: true, message: 'News updated', data: result, timestamp: new Date().toISOString() });
  }

  async deleteNews(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as any;
    const result = await service.deleteNews(id);
    reply.send({ success: true, message: 'News deleted', data: result, timestamp: new Date().toISOString() });
  }

  async listSubscribers(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const subscribers = await service.listSubscribers();
    reply.send({ success: true, message: 'Subscribers fetched', data: { subscribers }, timestamp: new Date().toISOString() });
  }
}
