import {
  SupportTicket,
  TicketMessage,
  TicketAttachment,
  TicketRating,
  KnowledgeArticle,
  Parcel,
  User,
} from '@dbmodels/models/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '@core/errors/index.js';
import { parsePagination, phoneSearchVariants, escapeRegex } from '@core/utils/helpers.js';
import { eventBus } from '@infra/event-bus/event-bus.js';

const toId = (doc: any) => ({ ...doc, id: doc._id });

const serializeUser = (u: any) => (u ? { id: u._id, fullName: u.fullName, phone: u.phone, role: u.role } : null);

/**
 * Response/resolution SLA windows (hours) by priority. These are deliberately
 * deterministic and code-owned so the SLA clock can never be widened by a
 * request payload.
 */
export const SUPPORT_SLA_HOURS: Record<string, { response: number; resolution: number }> = {
  URGENT: { response: 1, resolution: 4 },
  HIGH: { response: 4, resolution: 12 },
  MEDIUM: { response: 8, resolution: 24 },
  LOW: { response: 24, resolution: 48 },
};

export function computeSlaDeadlines(priority: string, createdAt: Date = new Date()) {
  const policy = SUPPORT_SLA_HOURS[priority] || SUPPORT_SLA_HOURS.MEDIUM;
  return {
    slaResponseDueAt: new Date(createdAt.getTime() + policy.response * 3600000),
    slaResolutionDueAt: new Date(createdAt.getTime() + policy.resolution * 3600000),
  };
}

export class SupportService {
  private isSupportStaff(actor: AuthUser): boolean {
    return [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT].includes(actor.role);
  }

  /**
   * Staff-like roles that may reference any parcel when opening a ticket
   * (support desk, admins and hub operators working operational issues).
   */
  private isTicketStaff(actor: AuthUser): boolean {
    return this.isSupportStaff(actor)
      || [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
  }

  /**
   * Ticket reads and replies are limited to support staff and the ticket
   * creator. Support agents may only see tickets assigned to them or still
   * unclaimed (OPEN), matching the list scope.
   */
  private assertTicketAccess(ticket: any, actor: AuthUser): void {
    if (this.isSupportStaff(actor)) {
      if (actor.role === UserRole.SUPPORT_AGENT) {
        const assigned = String(ticket.assignedToId || '') === String(actor.id);
        if (!assigned && ticket.status !== 'OPEN') {
          throw new ForbiddenError('Access denied to this ticket');
        }
      }
      return;
    }
    if (String(ticket.createdById || '') !== String(actor.id)) {
      throw new ForbiddenError('Access denied to this ticket');
    }
  }

  async createTicket(data: { subject: string; description: string; category: string; parcelId?: string; priority?: string; customerPhone?: string }, actor: AuthUser) {
    const priority = data.priority || 'MEDIUM';
    const sla = computeSlaDeadlines(priority, new Date());

    // Staff may open a ticket on behalf of a customer. Resolve the phone to a
    // user account so the customer owns the conversation (and can rate it).
    let createdById = actor.id;
    if (data.customerPhone && this.isSupportStaff(actor)) {
      const variants = phoneSearchVariants(data.customerPhone);
      const customer = await User.findOne({ phone: { $in: variants } }).select('_id').lean();
      if (!customer) {
        throw new BadRequestError('No user account found for this phone number');
      }
      createdById = String((customer as any)._id);
    }

    // Non-staff actors may only open tickets about their own parcels: either
    // a parcel they booked themselves (userId) or one belonging to their
    // merchant (merchantId). Without this check any logged-in user could
    // pull other people's parcel data into a support conversation.
    if (data.parcelId && !this.isTicketStaff(actor)) {
      const parcel = await Parcel.findById(data.parcelId).lean();
      const ownsParcel = !!parcel
        && (
          String((parcel as any).userId || '') === String(actor.id)
          || (Boolean(actor.merchantId) && String((parcel as any).merchantId || '') === String(actor.merchantId))
        );
      if (!ownsParcel) {
        throw new BadRequestError('You can only open tickets about your own parcels');
      }
    }

    const doc = await SupportTicket.create({
      ticketNumber: `TKT-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`,
      subject: data.subject,
      description: data.description,
      category: data.category,
      parcelId: data.parcelId,
      priority: priority as any,
      status: 'OPEN',
      createdById,
      slaResponseDueAt: sla.slaResponseDueAt,
      slaResolutionDueAt: sla.slaResolutionDueAt,
      slaBreached: false,
    });
    const t = (doc as any).toObject();

    eventBus.publish({
      eventName: 'support.ticket.created',
      aggregateId: t._id,
      aggregateType: 'support_ticket',
      payload: { ticketId: t._id, ticketNumber: t.ticketNumber, subject: t.subject, priority: t.priority },
      occurredAt: new Date(),
    });

    return { ...t, id: t._id };
  }

  async listTickets(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};

    if (query.status) filter.status = query.status;
    if (query.priority) filter.priority = query.priority;
    if (query.category) filter.category = query.category;
    if (query.assignedToId || query.assignedTo) filter.assignedToId = query.assignedToId || query.assignedTo;
    if (query.escalated === 'true' || query.escalated === true) filter.escalationLevel = { $gte: 1 };
    if (query.level === 'L2') filter.escalationLevel = { $gte: 2 };
    if (query.level === 'L1') filter.escalationLevel = { $lte: 1 };
    if (query.slaBreached === 'true' || query.slaBreached === true) {
      filter.slaBreached = true;
    } else if (query.slaAtRisk === 'true' || query.slaAtRisk === true) {
      const soon = new Date(Date.now() + 2 * 3600000);
      filter.slaBreached = { $ne: true };
      filter.slaResolutionDueAt = { $lte: soon, $gte: new Date() };
      filter.status = { $nin: ['RESOLVED', 'CLOSED'] };
    } else if (query.slaDue === 'true' || query.slaDue === true) {
      filter.slaResolutionDueAt = { $lte: new Date() };
      filter.status = { $nin: ['RESOLVED', 'CLOSED'] };
    }
    if (query.unassigned === 'true' || query.unassigned === true) {
      filter.assignedToId = { $exists: false };
    }
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [
        { ticketNumber: { $regex: search, $options: 'i' } },
        { subject: { $regex: search, $options: 'i' } },
      ];
    }
    if (query.createdById) filter.createdById = query.createdById;

    // Support agents only see open work or tickets assigned to them; managers
    // (and admins) get the whole cross-ticket view.
    if (actor.role === UserRole.SUPPORT_AGENT) {
      const scope: Record<string, any>[] = [{ assignedToId: actor.id }, { status: 'OPEN' }];
      filter.$and = filter.$or ? [{ $or: filter.$or }, { $or: scope }] : [{ $or: scope }];
      delete filter.$or;
    }
    // Everyone outside the support desk sees only the tickets they opened,
    // matching assertTicketAccess(). Without this scope hub/ops staff could
    // list every ticket but then receive a 403 when opening one.
    if (!this.isSupportStaff(actor)) {
      filter.createdById = actor.id;
    }

    const [data, total] = await Promise.all([
      SupportTicket.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      SupportTicket.countDocuments(filter),
    ]);

    const userIds = [...new Set([...data.map((t: any) => t.createdById), ...data.filter((t: any) => t.assignedToId).map((t: any) => t.assignedToId)])];
    const users = await User.find({ _id: { $in: userIds } }).select('fullName phone role').lean();
    const userMap = new Map(users.map((u: any) => [u._id.toString(), u]));

    return {
      data: data.map((t: any) => ({
        ...t,
        id: t._id,
        createdBy: serializeUser(userMap.get(t.createdById.toString())),
        assignedTo: serializeUser(userMap.get(t.assignedToId?.toString())),
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getTicket(id: string, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');
    this.assertTicketAccess(ticket, actor);

    // Non-staff viewers (the ticket creator) only see the parcel's tracking
    // number and status; recipient PII and COD amounts stay support-side.
    const staffViewer = this.isSupportStaff(actor);
    const parcelProjection = staffViewer
      ? 'trackingNumber status recipientName recipientPhone codAmount deliveryFee createdAt'
      : 'trackingNumber status';

    const [createdBy, assignedTo, parcel, messages, attachments, senders, rating] = await Promise.all([
      (ticket as any).createdById ? User.findById((ticket as any).createdById).select('fullName phone role').lean() : null,
      (ticket as any).assignedToId ? User.findById((ticket as any).assignedToId).select('fullName phone role').lean() : null,
      (ticket as any).parcelId ? Parcel.findById((ticket as any).parcelId).select(parcelProjection).lean() : null,
      TicketMessage.find({ ticketId: id }).sort({ createdAt: 1 }).lean(),
      TicketAttachment.find({ ticketId: id }).lean(),
      TicketMessage.distinct('senderId', { ticketId: id }),
      TicketRating.findOne({ ticketId: id }).lean(),
    ]);

    const senderUsers = await User.find({ _id: { $in: senders } }).select('fullName phone role').lean();
    const senderMap = new Map(senderUsers.map((u: any) => [u._id.toString(), u]));

    return {
      ...ticket,
      id: (ticket as any)._id,
      createdBy: serializeUser(createdBy),
      assignedTo: serializeUser(assignedTo),
      parcel: parcel ? { ...parcel, id: (parcel as any)._id } : null,
      messages: messages.map((m: any) => ({ ...m, id: m._id, sender: serializeUser(senderMap.get(m.senderId?.toString())) })),
      attachments: attachments.map((a: any) => ({ ...a, id: a._id })),
      rating: rating ? { ...rating, id: (rating as any)._id } : null,
    };
  }

  /** Low-rating feedback queue (1–2 stars) with ticket/parcel context. */
  async listNegativeFeedback(limit = 50) {
    const ratings = await TicketRating.find({ rating: { $lte: 2 } })
      .sort({ createdAt: -1 })
      .limit(Math.max(1, Math.min(200, limit)))
      .lean();

    const ticketIds = (ratings as any[]).map((r) => r.ticketId).filter(Boolean);
    const tickets = ticketIds.length > 0
      ? await SupportTicket.find({ _id: { $in: ticketIds } })
          .select('ticketNumber subject status priority category parcelId createdById assignedToId createdAt')
          .lean()
      : [];
    const ticketMap = new Map((tickets as any[]).map((t) => [String(t._id), t]));
    const parcelIds = (tickets as any[]).map((t) => t.parcelId).filter(Boolean);
    const parcels = parcelIds.length > 0
      ? await Parcel.find({ _id: { $in: parcelIds } }).select('trackingNumber status recipientName').lean()
      : [];
    const parcelMap = new Map((parcels as any[]).map((p) => [String(p._id), p]));

    return (ratings as any[]).map((rating) => {
      const ticket: any = ticketMap.get(String(rating.ticketId));
      return {
        id: rating._id,
        rating: rating.rating,
        comment: rating.comment ?? '',
        createdAt: rating.createdAt,
        ticket: ticket
          ? {
              id: ticket._id,
              ticketNumber: ticket.ticketNumber,
              subject: ticket.subject,
              status: ticket.status,
              priority: ticket.priority,
              category: ticket.category,
              createdAt: ticket.createdAt,
              parcel: ticket.parcelId ? parcelMap.get(String(ticket.parcelId)) ?? null : null,
            }
          : null,
      };
    });
  }

  async listAgents() {
    const agents = await User.find({
      role: { $in: [UserRole.SUPPORT_AGENT, UserRole.SUPPORT_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      isActive: true,
    })
      .select('fullName phone role')
      .sort({ fullName: 1 })
      .lean();

    const ids = agents.map((u: any) => u._id);
    const workloads = await SupportTicket.aggregate([
      { $match: { assignedToId: { $in: ids }, status: { $in: ['OPEN', 'IN_PROGRESS'] } } },
      { $group: { _id: '$assignedToId', open: { $sum: 1 } } },
    ]);
    const workloadMap = new Map(workloads.map((w: any) => [w._id.toString(), w.open]));

    return agents.map((u: any) => ({
      id: u._id,
      fullName: u.fullName,
      phone: u.phone,
      role: u.role,
      openTickets: workloadMap.get(u._id.toString()) ?? 0,
    }));
  }

  async getStats() {
    const [byStatus, byPriority, byCategory, total, escalated, unassigned, todayNew, recent, week, csat, slaBreached, slaAtRisk] = await Promise.all([
      SupportTicket.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      SupportTicket.aggregate([{ $group: { _id: '$priority', count: { $sum: 1 } } }]),
      SupportTicket.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
      SupportTicket.countDocuments(),
      SupportTicket.countDocuments({ escalationLevel: { $gte: 1 } }),
      SupportTicket.countDocuments({ assignedToId: { $exists: false } }),
      SupportTicket.countDocuments({ createdAt: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) } }),
      SupportTicket.find().sort({ createdAt: -1 }).limit(5).lean(),
      SupportTicket.aggregate([
        { $match: { createdAt: { $gte: new Date(Date.now() - 6 * 86400000) } } },
        { $project: { day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } } } },
        { $group: { _id: '$day', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      TicketRating.aggregate([
        { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]),
      SupportTicket.countDocuments({ slaBreached: true }),
      SupportTicket.countDocuments({
        slaBreached: { $ne: true },
        status: { $nin: ['RESOLVED', 'CLOSED'] },
        slaResolutionDueAt: { $gte: new Date(), $lte: new Date(Date.now() + 2 * 3600000) },
      }),
    ]);

    const toMap = (arr: any[]) => Object.fromEntries(arr.map((x) => [x._id, x.count]));
    const statusMap = toMap(byStatus);
    const priorityMap = toMap(byPriority);
    const categoryMap = toMap(byCategory);

    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const volume = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.now() - (6 - i) * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { name: dayNames[d.getDay()], value: week.find((w: any) => w._id === key)?.count ?? 0 };
    });

    return {
      total,
      open: statusMap.OPEN ?? 0,
      inProgress: statusMap.IN_PROGRESS ?? 0,
      resolved: statusMap.RESOLVED ?? 0,
      closed: statusMap.CLOSED ?? 0,
      escalated,
      unassigned,
      todayNew,
      slaBreached,
      slaAtRisk,
      csat: csat.length ? Math.round((csat[0].avg + Number.EPSILON) * 10) / 10 : 0,
      csatCount: csat.length ? csat[0].count : 0,
      byPriority: Object.entries(priorityMap).map(([name, value]) => ({ name, value })),
      byCategory: Object.entries(categoryMap).map(([name, value]) => ({ name, value })),
      volume,
      recent: await this.mapTicketUsers(recent),
    };
  }

  async assignTicket(id: string, data: { assignedToId: string }, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');

    const updated = await SupportTicket.findByIdAndUpdate(id, {
      $set: {
        assignedToId: data.assignedToId,
        status: (ticket as any).status === 'OPEN' ? 'IN_PROGRESS' : (ticket as any).status,
      },
    }, { returnDocument: 'after' }).lean();

    eventBus.publish({
      eventName: 'support.ticket.assigned',
      aggregateId: id,
      aggregateType: 'support_ticket',
      payload: { ticketId: id, assignedToId: data.assignedToId, ticketNumber: (ticket as any).ticketNumber },
      occurredAt: new Date(),
    });

    return toId(updated);
  }

  async addMessage(id: string, data: { message: string; isInternal?: boolean }, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');
    this.assertTicketAccess(ticket, actor);
    if (data.isInternal && !this.isSupportStaff(actor)) {
      throw new ForbiddenError('Only support staff can post internal notes');
    }

    const doc = await TicketMessage.create({
      ticketId: id,
      senderId: actor.id,
      message: data.message,
      isInternal: data.isInternal || false,
    });

    const patch: Record<string, any> = {};
    if ((ticket as any).status === 'OPEN') patch.status = 'IN_PROGRESS';

    // The first staff reply stops the response SLA clock. Customer replies
    // must never satisfy it.
    if (this.isSupportStaff(actor) && !(ticket as any).firstResponseAt) {
      const firstResponseAt = new Date();
      patch.firstResponseAt = firstResponseAt;
      const due = (ticket as any).slaResponseDueAt;
      if (due && firstResponseAt.getTime() > new Date(due).getTime()) {
        patch.slaBreached = true;
        patch.slaBreachedAt = (ticket as any).slaBreachedAt || firstResponseAt;
      }
    }

    if (Object.keys(patch).length > 0) {
      await SupportTicket.findByIdAndUpdate(id, { $set: patch });
    }

    eventBus.publish({
      eventName: 'support.ticket.message',
      aggregateId: id,
      aggregateType: 'support_ticket',
      payload: { ticketId: id, ticketNumber: (ticket as any).ticketNumber, isInternal: data.isInternal || false },
      occurredAt: new Date(),
    });

    return toId((doc as any).toObject());
  }

  async resolveTicket(id: string, data: { resolution: string }, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');
    if (!this.isSupportStaff(actor)) throw new ForbiddenError('Only support staff can resolve tickets');

    const resolvedAt = new Date();
    const patch: Record<string, any> = {
      status: 'RESOLVED',
      resolvedAt,
      resolution: data.resolution,
    };
    if (!(ticket as any).firstResponseAt) patch.firstResponseAt = resolvedAt;
    if ((ticket as any).slaResolutionDueAt && resolvedAt.getTime() > new Date((ticket as any).slaResolutionDueAt).getTime()) {
      patch.slaBreached = true;
      patch.slaBreachedAt = (ticket as any).slaBreachedAt || resolvedAt;
    }

    const updated = await SupportTicket.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' }).lean();

    return toId(updated);
  }

  /**
   * Persist SLA breaches for open tickets. Safe to run repeatedly; only the
   * transition into breach is written.
   */
  async markSlaBreaches(now: Date = new Date()): Promise<number> {
    const [resolution, response] = await Promise.all([
      SupportTicket.updateMany(
        {
          slaBreached: { $ne: true },
          status: { $nin: ['RESOLVED', 'CLOSED'] },
          slaResolutionDueAt: { $lte: now },
        },
        { $set: { slaBreached: true, slaBreachedAt: now } },
      ),
      SupportTicket.updateMany(
        {
          slaBreached: { $ne: true },
          firstResponseAt: { $exists: false },
          status: { $nin: ['RESOLVED', 'CLOSED'] },
          slaResponseDueAt: { $lte: now },
        },
        { $set: { slaBreached: true, slaBreachedAt: now } },
      ),
    ]);
    return (resolution.modifiedCount || 0) + (response.modifiedCount || 0);
  }

  async getSlaOverview() {
    const now = new Date();
    const soon = new Date(now.getTime() + 2 * 3600000);
    const openFilter = { status: { $nin: ['RESOLVED', 'CLOSED'] } };
    const [totalOpen, breached, atRisk, dueResponse, byPriority] = await Promise.all([
      SupportTicket.countDocuments(openFilter),
      SupportTicket.countDocuments({ ...openFilter, slaBreached: true }),
      SupportTicket.countDocuments({
        ...openFilter,
        slaBreached: { $ne: true },
        slaResolutionDueAt: { $gte: now, $lte: soon },
      }),
      SupportTicket.countDocuments({
        ...openFilter,
        firstResponseAt: { $exists: false },
        slaResponseDueAt: { $lte: soon },
      }),
      SupportTicket.aggregate([
        { $match: openFilter },
        {
          $group: {
            _id: '$priority',
            open: { $sum: 1 },
            breached: { $sum: { $cond: ['$slaBreached', 1, 0] } },
          },
        },
      ]),
    ]);

    return {
      asOf: now,
      totalOpen,
      breached,
      atRisk,
      awaitingFirstResponse: dueResponse,
      complianceRate: totalOpen ? Math.round(((totalOpen - breached) / totalOpen) * 1000) / 10 : 100,
      byPriority: byPriority.map((p: any) => ({ priority: p._id, open: p.open, breached: p.breached })),
    };
  }

  async escalateTicket(id: string, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');

    const currentPriority = (ticket as any).priority;
    const newPriority = currentPriority === 'LOW' ? 'MEDIUM' : currentPriority === 'MEDIUM' ? 'HIGH' : 'URGENT';

    const updated = await SupportTicket.findByIdAndUpdate(id, {
      $inc: { escalationLevel: 1 },
      $set: { priority: newPriority },
    }, { returnDocument: 'after' }).lean();

    return toId(updated);
  }

  async closeTicket(id: string, data: { note?: string } | undefined, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');
    this.assertTicketAccess(ticket, actor);
    if (['CLOSED', 'RESOLVED'].includes(String((ticket as any).status))) {
      return toId(ticket);
    }

    const updated = await SupportTicket.findByIdAndUpdate(id, {
      $set: { status: 'CLOSED', resolvedAt: new Date(), ...(data?.note ? { resolution: data.note } : {}) },
    }, { returnDocument: 'after' }).lean();

    return toId(updated);
  }

  async reopenTicket(id: string, data: { note?: string } | undefined, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');
    this.assertTicketAccess(ticket, actor);
    if ((ticket as any).status !== 'CLOSED') {
      throw new BadRequestError('Only a closed ticket can be reopened');
    }

    const updated = await SupportTicket.findByIdAndUpdate(id, {
      $set: { status: 'OPEN', resolvedAt: null, resolution: data?.note ?? null },
    }, { returnDocument: 'after' }).lean();

    return toId(updated);
  }

  async getReports(query: Record<string, any>) {
    const months = Math.max(1, Math.min(12, Number(query.months) || 6));
    const from = new Date();
    from.setMonth(from.getMonth() - (months - 1));
    from.setDate(1);
    from.setHours(0, 0, 0, 0);

    const [volume, category, priority, agentRows, resolution, response, statusCounts, csat] = await Promise.all([
      SupportTicket.aggregate([
        { $match: { createdAt: { $gte: from } } },
        { $project: { month: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, status: 1 } },
        { $group: { _id: { month: '$month', status: '$status' }, count: { $sum: 1 } } },
      ]),
      SupportTicket.aggregate([{ $group: { _id: '$category', tickets: { $sum: 1 } } }]),
      SupportTicket.aggregate([{ $group: { _id: '$priority', tickets: { $sum: 1 } } }]),
      SupportTicket.aggregate([
        { $match: { assignedToId: { $ne: null } } },
        { $group: { _id: '$assignedToId', assigned: { $sum: 1 }, resolved: { $sum: { $cond: [{ $in: ['$status', ['RESOLVED', 'CLOSED']] }, 1, 0] } } } },
      ]),
      SupportTicket.aggregate([
        { $match: { resolvedAt: { $ne: null }, createdAt: { $ne: null } } },
        { $project: { diff: { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000] } } },
        { $group: { _id: null, avg: { $avg: '$diff' } } },
      ]),
      TicketMessage.aggregate([
        { $group: { _id: '$ticketId', first: { $min: '$createdAt' } } },
        { $count: 'withReply' },
      ]),
      SupportTicket.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      TicketRating.aggregate([
        { $group: { _id: '$rating', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const agentIds = agentRows.map((r: any) => r._id);
    const agents = await User.find({ _id: { $in: agentIds } }).select('fullName').lean();
    const agentMap = new Map(agents.map((u: any) => [u._id.toString(), u.fullName]));

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const volumeMap = new Map(volume.map((v: any) => [`${v._id.month}-${v._id.status}`, v.count]));
    const monthly = [];
    for (let i = 0; i < months; i++) {
      const d = new Date(from.getFullYear(), from.getMonth() + i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthly.push({
        name: monthNames[d.getMonth()],
        opened: (volumeMap.get(`${key}-OPEN`) ?? 0) + (volumeMap.get(`${key}-IN_PROGRESS`) ?? 0),
        resolved: (volumeMap.get(`${key}-RESOLVED`) ?? 0) + (volumeMap.get(`${key}-CLOSED`) ?? 0),
      });
    }

    const statusMap = Object.fromEntries(statusCounts.map((s: any) => [s._id, s.count]));
    const doneCount = (statusMap.RESOLVED ?? 0) + (statusMap.CLOSED ?? 0);
    const totalCount = Object.values(statusMap).reduce((a: number, b: any) => a + b, 0);

    return {
      total: await SupportTicket.countDocuments(),
      resolutionRate: totalCount ? Math.round((doneCount / totalCount) * 100) : 0,
      avgResolutionHours: resolution.length ? Math.round(resolution[0].avg * 10) / 10 : 0,
      responded: response.length ? response[0].withReply : 0,
      csat: (() => {
        const rated = csat.reduce((a: number, r: any) => a + r.count, 0);
        const sum = csat.reduce((a: number, r: any) => a + r._id * r.count, 0);
        return rated ? Math.round((sum / rated) * 10) / 10 : 0;
      })(),
      csatCount: csat.reduce((a: number, r: any) => a + r.count, 0),
      csatDistribution: csat.map((r: any) => ({ rating: r._id, count: r.count })),
      volume: monthly,
      category: category.map((c: any) => ({ name: c._id, tickets: c.tickets })),
      priority: priority.map((p: any) => ({ name: p._id, tickets: p.tickets })),
      agents: agentRows.map((r: any) => ({
        id: r._id,
        name: agentMap.get(r._id.toString()) || 'Unassigned',
        assigned: r.assigned,
        resolved: r.resolved,
        rate: r.assigned ? Math.round((r.resolved / r.assigned) * 100) : 0,
      })),
    };
  }

  async addAttachment(id: string, data: { fileName: string; fileUrl: string; fileType: string; fileSize: number }, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');
    this.assertTicketAccess(ticket, actor);

    const doc = await TicketAttachment.create({
      ticketId: id,
      fileName: data.fileName,
      fileUrl: data.fileUrl,
      fileType: data.fileType || '',
      fileSize: data.fileSize || 0,
      uploadedById: actor.id,
    });
    return toId((doc as any).toObject());
  }

  async rateTicket(id: string, data: { rating: number; comment?: string }, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');
    if (String((ticket as any).createdById || '') !== String(actor.id)) {
      throw new ForbiddenError('Only the ticket creator can rate this ticket');
    }

    if (data.rating < 1 || data.rating > 5) throw new BadRequestError('Rating must be between 1 and 5');

    const existing = await TicketRating.findOne({ ticketId: id });
    if (existing) {
      const updated = await TicketRating.findByIdAndUpdate(
        existing._id,
        { $set: { rating: data.rating, comment: data.comment || '' } },
        { returnDocument: 'after' },
      ).lean();
      return toId(updated);
    }

    const doc = await TicketRating.create({
      ticketId: id,
      rating: data.rating,
      comment: data.comment || '',
      createdById: actor.id,
    });
    return toId((doc as any).toObject());
  }

  async getRating(id: string, actor: AuthUser) {
    const ticket = await SupportTicket.findById(id).lean();
    if (!ticket) throw new NotFoundError('Ticket not found');
    this.assertTicketAccess(ticket, actor);
    const rating = await TicketRating.findOne({ ticketId: id }).lean();
    return rating ? { ...rating, id: rating._id } : null;
  }

  async exportTickets(query: Record<string, any>) {
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.priority) filter.priority = query.priority;
    if (query.category) filter.category = query.category;
    if (query.escalated === 'true') filter.escalationLevel = { $gte: 1 };

    const [tickets, ratingRows] = await Promise.all([
      SupportTicket.find(filter).sort({ createdAt: -1 }).limit(5000).lean(),
      TicketRating.aggregate([{ $group: { _id: '$ticketId', rating: { $first: '$rating' } } }]),
    ]);
    const ratingMap = new Map(ratingRows.map((r: any) => [r._id.toString(), r.rating]));

    const userIds = [...new Set([
      ...tickets.map((t: any) => t.createdById),
      ...tickets.filter((t: any) => t.assignedToId).map((t: any) => t.assignedToId),
    ])];
    const users = await User.find({ _id: { $in: userIds } }).select('fullName').lean();
    const userMap = new Map(users.map((u: any) => [u._id.toString(), u.fullName]));

    const escape = (v: any) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const header = ['Ticket No', 'Subject', 'Category', 'Priority', 'Status', 'Escalation', 'Created By', 'Assigned To', 'Created At', 'Resolved At', 'Rating'];
    const rows = tickets.map((t: any) => [
      escape(t.ticketNumber),
      escape(t.subject),
      escape(t.category),
      escape(t.priority),
      escape(t.status),
      escape(t.escalationLevel ?? 0),
      escape(userMap.get(t.createdById?.toString()) || ''),
      escape(userMap.get(t.assignedToId?.toString()) || ''),
      escape(t.createdAt?.toISOString() || ''),
      escape(t.resolvedAt?.toISOString() || ''),
      escape(ratingMap.get(t._id.toString()) ?? ''),
    ].join(','));

    return `${header.join(',')}\n${rows.join('\n')}`;
  }

  async listArticles(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.category) filter.category = query.category;
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { content: { $regex: search, $options: 'i' } },
      ];
    }
    const [data, total] = await Promise.all([
      KnowledgeArticle.find(filter).skip(skip).limit(limit).sort({ updatedAt: -1 }).lean(),
      KnowledgeArticle.countDocuments(filter),
    ]);
    return {
      data: data.map((a: any) => ({ ...a, id: a._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getArticle(id: string) {
    const article = await KnowledgeArticle.findByIdAndUpdate(id, { $inc: { views: 1 } }, { returnDocument: 'after' }).lean();
    if (!article) throw new NotFoundError('Article not found');
    const author = article.authorId ? await User.findById(article.authorId).select('fullName').lean() : null;
    return { ...article, id: article._id, author: author ? { id: author._id, fullName: author.fullName } : null };
  }

  async createArticle(data: { title: string; category: string; content: string; tags?: string[]; published?: boolean }, actor: AuthUser) {
    const doc = await KnowledgeArticle.create({
      title: data.title,
      category: data.category,
      content: data.content,
      tags: data.tags || [],
      published: data.published ?? true,
      authorId: actor.id,
    });
    return toId((doc as any).toObject());
  }

  async updateArticle(id: string, data: { title?: string; category?: string; content?: string; tags?: string[]; published?: boolean }) {
    const updated = await KnowledgeArticle.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    if (!updated) throw new NotFoundError('Article not found');
    return toId(updated);
  }

  async deleteArticle(id: string) {
    const deleted = await KnowledgeArticle.findByIdAndDelete(id).lean();
    if (!deleted) throw new NotFoundError('Article not found');
    return { id };
  }

  private async mapTicketUsers(tickets: any[]) {
    const userIds = [...new Set([...tickets.map((t: any) => t.createdById), ...tickets.filter((t: any) => t.assignedToId).map((t: any) => t.assignedToId)])];
    const users = await User.find({ _id: { $in: userIds } }).select('fullName role').lean();
    const userMap = new Map(users.map((u: any) => [u._id.toString(), u]));
    return tickets.map((t: any) => ({
      ...t,
      id: t._id,
      createdBy: serializeUser(userMap.get(t.createdById.toString())),
      assignedTo: serializeUser(userMap.get(t.assignedToId?.toString())),
    }));
  }
}
