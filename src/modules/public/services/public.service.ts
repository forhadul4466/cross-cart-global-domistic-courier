import {
  SiteNews,
  NewsletterSubscriber,
  Parcel,
  Merchant,
  Rider,
  Hub,
  SystemConfig,
  ParcelStatus,
  KnowledgeArticle,
  Area,
  Thana,
  Upazila,
} from '@dbmodels/models/index.js';
import { UserRole } from '@core/types/index.js';
import { SupportService } from '@modules/support/services/support.service.js';
import { BadRequestError } from '@core/errors/index.js';

const supportService = new SupportService();

/**
 * Sentinel creator id for website contact-form tickets. Deliberately not a
 * user id (user ids are UUIDs), so no real account can ever be linked to an
 * anonymous submission and only support staff can open these tickets.
 */
const WEBSITE_CONTACT_ACTOR_ID = 'WEBSITE_CONTACT_FORM';

const DEFAULT_SITE_CONFIG = {
  supportPhone: '09612-123456',
  supportEmail: 'support@crosscart.com.bd',
  contactEmail: 'support@crosscart.com.bd',
  address: 'House 12, Road 5, Block C, Banani, Dhaka-1213, Bangladesh',
  deliveryCharges: {
    insideDhaka: 60,
    outsideDhaka: 100,
    codFeePercent: 1,
  },
};

async function getConfigValue(key: string): Promise<any> {
  const doc = await SystemConfig.findOne({ key }).lean();
  return doc ? (doc as any).value : undefined;
}

export class PublicService {
  async getNews() {
    const docs = await SiteNews.find({ published: true })
      .sort({ sortOrder: 1, createdAt: -1 })
      .lean();
    return docs.map((n: any) => ({
      id: n._id,
      title: n.title,
      body: n.body,
      link: n.link || undefined,
      sortOrder: n.sortOrder,
      createdAt: n.createdAt,
    }));
  }

  async getSiteConfig() {
    const [charges, supportPhone, supportEmail, contactEmail, address, testimonials, milestones, team] = await Promise.all([
      getConfigValue('delivery_charges'),
      getConfigValue('support_phone'),
      getConfigValue('support_email'),
      getConfigValue('contact_email'),
      getConfigValue('contact_address'),
      getConfigValue('site_testimonials'),
      getConfigValue('site_milestones'),
      getConfigValue('site_team'),
    ]);
    return {
      supportPhone: supportPhone || DEFAULT_SITE_CONFIG.supportPhone,
      supportEmail: supportEmail || DEFAULT_SITE_CONFIG.supportEmail,
      contactEmail: contactEmail || DEFAULT_SITE_CONFIG.contactEmail,
      address: address || DEFAULT_SITE_CONFIG.address,
      deliveryCharges: {
        insideDhaka: charges?.insideDhaka ?? DEFAULT_SITE_CONFIG.deliveryCharges.insideDhaka,
        outsideDhaka: charges?.outsideDhaka ?? DEFAULT_SITE_CONFIG.deliveryCharges.outsideDhaka,
        codFeePercent: charges?.codFeePercent ?? DEFAULT_SITE_CONFIG.deliveryCharges.codFeePercent,
      },
      // Marketing-site content edited from Admin → Settings → Website.
      content: {
        testimonials: Array.isArray(testimonials) ? testimonials : [],
        milestones: Array.isArray(milestones) ? milestones : [],
        team: Array.isArray(team) ? team : [],
      },
    };
  }

  async getStats() {
    // Districts actually covered = districts that have an active upazila → thana → served area chain.
    const areaThanaIds = await Area.distinct('thanaId', { isActive: true, deliveryAvailable: true });
    const upazilaIds = await Thana.distinct('upazilaId', { _id: { $in: areaThanaIds }, isActive: true });
    const districtIds = await Upazila.distinct('districtId', { _id: { $in: upazilaIds }, isActive: true });

    const [delivered, failed, totalParcels, merchants, riders, hubs] = await Promise.all([
      Parcel.countDocuments({ status: ParcelStatus.DELIVERED }),
      Parcel.countDocuments({ status: { $in: [ParcelStatus.FAILED_DELIVERY, ParcelStatus.CANCELLED, ParcelStatus.RETURNED] } }),
      Parcel.countDocuments(),
      Merchant.countDocuments(),
      Rider.countDocuments(),
      Hub.countDocuments(),
    ]);
    const attempted = delivered + failed;
    const successRate = attempted > 0 ? Number(((delivered / attempted) * 100).toFixed(1)) : 98.5;
    return {
      parcelsDelivered: delivered,
      totalParcels,
      merchants,
      riders,
      hubs,
      successRate,
      districts: districtIds.length,
    };
  }

  /** Published knowledge-base articles for public FAQ/blog pages (no auth). */
  async getPublicArticles(options: { category?: string; search?: string; limit?: number }) {
    const limit = Math.min(Math.max(Number(options.limit) || 50, 1), 100);
    const filter: Record<string, any> = { published: true };
    if (options.category?.trim()) filter.category = options.category.trim();
    if (options.search?.trim()) {
      filter.$or = [
        { title: { $regex: options.search.trim(), $options: 'i' } },
        { content: { $regex: options.search.trim(), $options: 'i' } },
      ];
    }
    const docs = await KnowledgeArticle.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return docs.map((a: any) => ({
      id: a._id,
      title: a.title,
      category: a.category,
      content: a.content,
      tags: a.tags ?? [],
      views: a.views ?? 0,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    }));
  }

  /** Single published article by id; increments the view counter. */
  async getPublicArticle(id: string) {
    const doc = await KnowledgeArticle.findOneAndUpdate(
      { _id: id, published: true },
      { $inc: { views: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!doc) return null;
    const a = doc as any;
    return {
      id: a._id,
      title: a.title,
      category: a.category,
      content: a.content,
      tags: a.tags ?? [],
      views: a.views ?? 0,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    };
  }

  /**
   * Website contact form. The message is persisted as a WEBSITE_CONTACT
   * support ticket (the same durable collection the support desk works
   * from), but NO User account is created or looked up: anonymous visitors
   * must never mint real customer accounts, and a visitor-supplied phone
   * must never get attached to an existing customer's account. The
   * requester's name/email/phone travel inside the ticket description;
   * createdById is a non-user sentinel so only support staff can open the
   * ticket. A dedicated ContactMessage model would be a cleaner home for
   * these submissions once one is added to the models.
   */
  async createContact(data: { name: string; email?: string; phone?: string; subject: string; message: string }) {
    if (!data.subject?.trim() || !data.message?.trim()) {
      throw new BadRequestError('Subject and message are required');
    }

    const contactLines = [
      `From website contact form`,
      data.name ? `Name: ${data.name}` : null,
      data.email ? `Email: ${data.email}` : null,
      data.phone ? `Phone: ${data.phone}` : null,
      `Message: ${data.message}`,
    ].filter(Boolean).join('\n');

    const ticket = await supportService.createTicket(
      {
        subject: data.subject,
        description: contactLines,
        category: 'WEBSITE_CONTACT',
        priority: 'MEDIUM',
      },
      // Sentinel actor: not a real user id, so no account exists to hijack
      // and only support staff can view the resulting ticket.
      { id: WEBSITE_CONTACT_ACTOR_ID, role: UserRole.CUSTOMER, permissions: [] },
    );

    return { ticketId: ticket.id, ticketNumber: ticket.ticketNumber };
  }

  async subscribeNewsletter(data: { email: string; name?: string }) {
    const email = data.email?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestError('A valid email address is required');
    }
    const existing = await NewsletterSubscriber.findOne({ email }).lean();
    if (existing) {
      const doc = await NewsletterSubscriber.findOneAndUpdate(
        { email },
        { $set: { status: 'SUBSCRIBED', name: data.name?.trim() || existing.name, source: 'website' } },
        { returnDocument: 'after' },
      ).lean();
      return { email: (doc as any).email, status: (doc as any).status, isNew: false };
    }
    const doc = await NewsletterSubscriber.create({ email, name: data.name?.trim() || undefined });
    return { email: (doc as any).email, status: (doc as any).status, isNew: true };
  }

  async listNewsAdmin() {
    return (await SiteNews.find().sort({ createdAt: -1 }).lean()).map((n: any) => ({
      id: n._id,
      title: n.title,
      body: n.body,
      link: n.link || undefined,
      published: n.published,
      sortOrder: n.sortOrder,
      createdAt: n.createdAt,
    }));
  }

  async createNews(data: { title: string; body: string; link?: string; published?: boolean; sortOrder?: number }) {
    if (!data.title?.trim() || !data.body?.trim()) {
      throw new BadRequestError('Title and body are required');
    }
    const doc = await SiteNews.create({
      title: data.title,
      body: data.body,
      link: data.link?.trim() || undefined,
      published: data.published ?? true,
      sortOrder: data.sortOrder ?? 0,
    });
    return { id: (doc as any)._id, title: (doc as any).title, published: (doc as any).published };
  }

  async updateNews(id: string, data: Partial<{ title: string; body: string; link: string; published: boolean; sortOrder: number }>) {
    const doc = await SiteNews.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' }).lean();
    if (!doc) throw new BadRequestError('News item not found');
    return { id: (doc as any)._id, title: (doc as any).title, published: (doc as any).published };
  }

  async deleteNews(id: string) {
    await SiteNews.findByIdAndDelete(id).lean();
    return { id };
  }

  async listSubscribers() {
    return (await NewsletterSubscriber.find().sort({ createdAt: -1 }).lean()).map((s: any) => ({
      id: s._id,
      email: s.email,
      name: s.name || undefined,
      status: s.status,
      source: s.source,
      createdAt: s.createdAt,
    }));
  }
}
