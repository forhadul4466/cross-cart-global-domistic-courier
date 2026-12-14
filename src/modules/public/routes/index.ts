import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { PublicController } from '../controllers/public.controller.js';
import { ok, created, str, num, bool, idParam } from '@core/utils/swagger.js';

const controller = new PublicController();

const newsItemSchema = {
  type: 'object',
  properties: {
    id: str('News ID'),
    title: str('Announcement title'),
    body: str('Announcement text'),
    link: str('Optional link'),
    sortOrder: num('Display order'),
    createdAt: str(),
  },
};

// Public endpoints consumed by the marketing website (no auth).
export async function publicSiteRoutes(app: FastifyInstance): Promise<void> {
  app.get('/news', {
    schema: {
      tags: ['Public'],
      summary: 'Published news & announcements',
      description: 'List published announcements for the marketing website (no authentication required)',
      response: ok({ news: { type: 'array', items: newsItemSchema } }),
    },
  }, controller.getNews.bind(controller));

  app.get('/site-config', {
    schema: {
      tags: ['Public'],
      summary: 'Site configuration',
      description: 'Delivery charges, contact details and other public site settings (no authentication required)',
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.getSiteConfig.bind(controller));

  app.get('/stats', {
    schema: {
      tags: ['Public'],
      summary: 'Site statistics',
      description: 'Live delivery, merchant, rider and hub counters for the marketing website (no authentication required)',
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.getStats.bind(controller));

  // Published knowledge-base articles power the public FAQ and blog pages.
  app.get('/kb', {
    schema: {
      tags: ['Public'],
      summary: 'Published knowledge-base articles',
      description: 'List published FAQ/blog articles for public pages. Filter by category or search text (no authentication required)',
      querystring: {
        type: 'object',
        properties: {
          category: str('Category filter, e.g. FAQ or Blog'),
          search: str('Search title/content'),
          limit: num('Max items (default 50, max 100)'),
        },
      },
      response: ok({ articles: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
    },
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
  }, controller.getArticles.bind(controller));

  app.get('/kb/:id', {
    schema: {
      tags: ['Public'],
      summary: 'Single published article',
      description: 'Fetch one published knowledge-base article by id and count the view (no authentication required)',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
  }, controller.getArticle.bind(controller));

  app.post('/contact', {
    schema: {
      tags: ['Public'],
      summary: 'Contact form',
      description: 'Submit the website contact form. Records the message as a WEBSITE_CONTACT support ticket — no account is created (no authentication required, rate limited)',
      body: {
        type: 'object',
        required: ['subject', 'message'],
        properties: {
          name: str('Sender name'),
          email: str('Sender email'),
          phone: str('Sender phone'),
          subject: str('Message subject'),
          message: str('Message body'),
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
  }, controller.createContact.bind(controller));

  app.post('/newsletter', {
    schema: {
      tags: ['Public'],
      summary: 'Newsletter signup',
      description: 'Subscribe to the newsletter (no authentication required)',
      body: {
        type: 'object',
        required: ['email'],
        properties: {
          email: str('Subscriber email'),
          name: str('Optional subscriber name'),
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
  }, controller.subscribeNewsletter.bind(controller));
}

// Admin endpoints to manage site content (authenticated).
export async function adminSiteRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  const admin = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

  app.get('/news', {
    schema: {
      tags: ['Site'],
      summary: 'List news (admin)',
      description: 'List all news items including unpublished ones',
      response: ok({ news: { type: 'array', items: newsItemSchema } }),
    },
    preHandler: [authorize(...admin)],
  }, controller.listNewsAdmin.bind(controller));

  app.post('/news', {
    schema: {
      tags: ['Site'],
      summary: 'Create news (admin)',
      body: {
        type: 'object',
        required: ['title', 'body'],
        properties: {
          title: str('Announcement title'),
          body: str('Announcement text'),
          link: str('Optional link'),
          published: bool('Publish immediately'),
          sortOrder: num('Display order'),
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...admin)],
  }, controller.createNews.bind(controller));

  app.put('/news/:id', {
    schema: {
      tags: ['Site'],
      summary: 'Update news (admin)',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          title: str(),
          body: str(),
          link: str(),
          published: bool(),
          sortOrder: num(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...admin)],
  }, controller.updateNews.bind(controller));

  app.delete('/news/:id', {
    schema: {
      tags: ['Site'],
      summary: 'Delete news (admin)',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...admin)],
  }, controller.deleteNews.bind(controller));

  app.get('/newsletter-subscribers', {
    schema: {
      tags: ['Site'],
      summary: 'List newsletter subscribers (admin)',
      response: ok({ subscribers: { type: 'array', additionalProperties: true } }),
    },
    preHandler: [authorize(...admin)],
  }, controller.listSubscribers.bind(controller));
}
