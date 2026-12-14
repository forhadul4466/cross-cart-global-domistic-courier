import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SupportController } from '../controllers/support.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, bool } from '@core/utils/swagger.js';

const controller = new SupportController();

// Every authenticated role may open and reply to their own tickets; support
// staff get the cross-ticket views.
const ALL_ROLES: UserRole[] = Object.values(UserRole);
const SUPPORT_STAFF = [UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT];
const SUPPORT_MANAGERS = [UserRole.ADMIN, UserRole.SUPPORT_MANAGER];

const ticketSchema = {
  type: 'object',
  properties: {
    id: str('Ticket ID'),
    ticketNumber: str(),
    subject: str(),
    description: str(),
    category: str(),
    priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] },
    status: { type: 'string', enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] },
    parcelId: str(),
    assignedToId: str('User ID of assigned support agent'),
    resolution: str(),
    resolvedAt: str(),
    createdAt: str(),
    messages: { type: 'array', items: { type: 'object', additionalProperties: true } },
  },
};

const articleSchema = {
  type: 'object',
  properties: {
    id: str('Article ID'),
    title: str(),
    category: str(),
    content: str(),
    authorId: str(),
    tags: { type: 'array', items: str() },
    published: bool(),
    views: { type: 'number' },
  },
};

export async function supportRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.post('/', {
    schema: {
      tags: ['Support'],
      summary: 'Create ticket',
      description: 'Open a new support ticket',
      body: {
        type: 'object',
        required: ['subject', 'description'],
        properties: {
          subject: str(),
          description: str(),
          category: str('e.g. DELIVERY / BILLING / OTHER'),
          parcelId: str('Related parcel ID'),
          customerPhone: str('Open the ticket on behalf of the customer with this phone (support staff only)'),
          priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] },
        },
      },
      response: created({ ticket: ticketSchema }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.createTicket.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Support'],
      summary: 'List tickets',
      description: 'Paginated list of support tickets (users see their own, agents see all)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('Filter by status'),
          category: str(),
          priority: str(),
          assignedToId: str('Filter by assigned agent'),
          assignedTo: str('Alias for assignedToId'),
          escalated: bool('Only escalated tickets'),
          level: str('L1 or L2'),
          slaBreached: bool('Only SLA-breached tickets'),
          slaAtRisk: bool('Tickets due within 2 hours'),
          slaDue: bool('Tickets past their resolution deadline'),
          unassigned: bool('Only unassigned tickets'),
          search: str('Search ticket number or subject'),
        },
      },
      response: paginated(ticketSchema),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.listTickets.bind(controller));

  app.get('/negative-feedback', {
    schema: {
      tags: ['Support'],
      summary: 'Negative feedback queue',
      description: 'Tickets rated 1–2 stars with customer comment and linked parcel context.',
      query: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200 } } },
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.negativeFeedback.bind(controller));

  app.get('/stats', {
    schema: {
      tags: ['Support'],
      summary: 'Support stats',
      description: 'Dashboard stats: counts by status/priority/category, weekly volume, recent tickets',
      response: ok({ stats: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.getStats.bind(controller));

  app.get('/sla', {
    schema: {
      tags: ['Support'],
      summary: 'SLA overview',
      description: 'Open/breached/at-risk ticket counts and per-priority SLA compliance',
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.getSlaOverview.bind(controller));

  app.post('/sla/refresh', {
    schema: {
      tags: ['Support'],
      summary: 'Refresh SLA breaches',
      description: 'Persist SLA breaches for open tickets that passed their deadlines',
      response: ok({ updated: { type: 'integer' } }),
    },
    preHandler: [authorize(...SUPPORT_MANAGERS)],
  }, controller.refreshSla.bind(controller));

  app.get('/agents', {
    schema: {
      tags: ['Support'],
      summary: 'List support agents',
      description: 'Active support agents and managers for ticket assignment',
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.listAgents.bind(controller));

  app.get('/reports', {
    schema: {
      tags: ['Support'],
      summary: 'Support reports',
      description: 'Volume/category/agent performance analytics',
      query: {
        type: 'object',
        properties: {
          months: { type: 'integer', minimum: 1, maximum: 12, description: 'Number of months (1-12, default 6)' },
        },
      },
      response: ok({ report: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.getReports.bind(controller));

  app.get('/reports/export', {
    schema: {
      tags: ['Support'],
      summary: 'Export tickets CSV',
      description: 'Download all (or filtered) support tickets as CSV',
      query: {
        properties: {
          status: str(),
          priority: str(),
          category: str(),
          escalated: str('true to include escalated only'),
        },
      },
      response: {
        200: { description: 'CSV file', content: { 'text/csv': { schema: { type: 'string' } } } },
      },
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.exportTickets.bind(controller));

  app.get('/articles', {
    schema: {
      tags: ['Support'],
      summary: 'List knowledge articles',
      description: 'Paginated knowledge base articles',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, category: str(), search: str() },
      },
      response: paginated(articleSchema),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.listArticles.bind(controller));

  app.post('/articles', {
    schema: {
      tags: ['Support'],
      summary: 'Create article',
      description: 'Create a knowledge base article',
      body: {
        type: 'object',
        required: ['title', 'category', 'content'],
        properties: {
          title: str(),
          category: str(),
          content: str(),
          tags: { type: 'array', items: str() },
          published: bool(),
        },
      },
      response: created({ article: articleSchema }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.createArticle.bind(controller));

  app.get('/articles/:id', {
    schema: {
      tags: ['Support'],
      summary: 'Get article',
      params: idParam,
      response: ok({ article: articleSchema }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.getArticle.bind(controller));

  app.put('/articles/:id', {
    schema: {
      tags: ['Support'],
      summary: 'Update article',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          title: str(),
          category: str(),
          content: str(),
          tags: { type: 'array', items: str() },
          published: bool(),
        },
      },
      response: ok({ article: articleSchema }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.updateArticle.bind(controller));

  app.delete('/articles/:id', {
    schema: {
      tags: ['Support'],
      summary: 'Delete article',
      params: idParam,
      response: ok({ result: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.deleteArticle.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Support'],
      summary: 'Get ticket',
      description: 'Get a ticket with its message thread',
      params: idParam,
      response: ok({ ticket: ticketSchema }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.getTicket.bind(controller));

  app.post('/:id/assign', {
    schema: {
      tags: ['Support'],
      summary: 'Assign ticket',
      description: 'Assign a ticket to a support agent',
      params: idParam,
      body: { type: 'object', required: ['assignedToId'], properties: { assignedToId: str('Support agent user ID') } },
      response: ok({ ticket: ticketSchema }),
    },
    preHandler: [authorize(...SUPPORT_MANAGERS)],
  }, controller.assignTicket.bind(controller));

  app.post('/:id/messages', {
    schema: {
      tags: ['Support'],
      summary: 'Add message',
      description: 'Reply on a ticket with a message',
      params: idParam,
      body: {
        type: 'object',
        required: ['message'],
        properties: { message: str(), isInternal: bool('Internal note (agents only)') },
      },
      response: created({ message: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.addMessage.bind(controller));

  app.post('/:id/resolve', {
    schema: {
      tags: ['Support'],
      summary: 'Resolve ticket',
      description: 'Mark a ticket as resolved',
      params: idParam,
      body: { type: 'object', properties: { resolution: str('Resolution summary') } },
      response: ok({ ticket: ticketSchema }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.resolveTicket.bind(controller));

  app.post('/:id/escalate', {
    schema: {
      tags: ['Support'],
      summary: 'Escalate ticket',
      description: 'Escalate a ticket to a higher priority',
      params: idParam,
      response: ok({ ticket: ticketSchema }),
    },
    preHandler: [authorize(...SUPPORT_STAFF)],
  }, controller.escalateTicket.bind(controller));

  app.post('/:id/close', {
    schema: {
      tags: ['Support'],
      summary: 'Close ticket',
      params: idParam,
      response: ok({ ticket: ticketSchema }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.closeTicket.bind(controller));

  app.post('/:id/reopen', {
    schema: {
      tags: ['Support'],
      summary: 'Reopen ticket',
      params: idParam,
      response: ok({ ticket: ticketSchema }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.reopenTicket.bind(controller));

  app.post('/:id/attachments', {
    schema: {
      tags: ['Support'],
      summary: 'Add attachment',
      description: 'Attach a file to a ticket (file must first be uploaded to /uploads)',
      params: idParam,
      body: {
        type: 'object',
        required: ['fileName', 'fileUrl'],
        properties: {
          fileName: str(),
          fileUrl: str('Uploaded file URL'),
          fileType: str('MIME type'),
          fileSize: { type: 'number' },
        },
      },
      response: created({ attachment: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.addAttachment.bind(controller));

  app.post('/:id/rating', {
    schema: {
      tags: ['Support'],
      summary: 'Rate ticket',
      description: 'Submit or update a CSAT rating (1-5) for a ticket',
      params: idParam,
      body: {
        type: 'object',
        required: ['rating'],
        properties: {
          rating: { type: 'number', minimum: 1, maximum: 5 },
          comment: str(),
        },
      },
      response: ok({ rating: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.rateTicket.bind(controller));

  app.get('/:id/rating', {
    schema: {
      tags: ['Support'],
      summary: 'Get ticket rating',
      params: idParam,
      response: ok({ rating: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(...ALL_ROLES)],
  }, controller.getRating.bind(controller));
}
