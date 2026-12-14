import {
  Hub,
  Merchant,
  Parcel,
  Rider,
  SupportTicket,
  User,
} from '@dbmodels/models/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { escapeRegex } from '@core/utils/helpers.js';

export interface SearchItem {
  id: string;
  type: string;
  title: string;
  subtitle?: string;
  meta?: string;
  url: string;
}

export interface SearchGroup {
  label: string;
  items: SearchItem[];
}

export class SearchService {
  async search(rawQuery: string, actor: AuthUser, limit = 5): Promise<{ query: string; groups: SearchGroup[] }> {
    const query = String(rawQuery || '').trim();
    if (query.length < 2) return { query, groups: [] };

    const take = Math.max(1, Math.min(10, Number(limit) || 5));
    const rx = new RegExp(escapeRegex(query), 'i');
    const role = actor.role;
    const isAdmin = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(role);
    const isSupport = [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT].includes(role);
    const isFinance = [UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT].includes(role);
    const isHub = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(role);
    const isMerchant = [UserRole.MERCHANT, UserRole.MERCHANT_STAFF].includes(role);
    const isRider = role === UserRole.RIDER;
    const isCustomer = role === UserRole.CUSTOMER;

    const [parcelScope, merchantScope, riderScope, hubScope, ticketScope, userScope] = await Promise.all([
      this.parcelScope(actor),
      this.merchantScope(actor),
      this.riderScope(actor),
      this.hubScope(actor),
      this.ticketScope(actor),
      this.userScope(actor),
    ]);

    const canUsers = isAdmin || isSupport;
    const canMerchants = isAdmin || isSupport || isFinance || isMerchant;
    const canRiders = isAdmin || isSupport || isHub || isFinance;
    const canHubs = isAdmin || isSupport || isFinance || isHub;
    const canTickets = isAdmin || isSupport || isMerchant || isCustomer || isRider || isHub;

    const parcelSearch = [
      { trackingNumber: rx },
      { merchantOrderId: rx },
      { recipientName: rx },
      { recipientPhone: rx },
      { senderPhone: rx },
    ];
    let parcelFilter: Record<string, any> | null = null;
    if (parcelScope) {
      parcelFilter = { ...parcelScope };
      if (parcelFilter.$or) {
        parcelFilter.$and = [{ $or: parcelFilter.$or }, { $or: parcelSearch }];
        delete parcelFilter.$or;
      } else {
        parcelFilter.$or = parcelSearch;
      }
    }

    const [parcels, merchants, riders, hubs, tickets, users] = await Promise.all([
      parcelFilter
        ? Parcel.find(parcelFilter)
            .select('trackingNumber status recipientName recipientPhone recipientDistrict merchantOrderId')
            .limit(take)
            .lean()
        : Promise.resolve([]),
      canMerchants && merchantScope
        ? Merchant.find({
            ...merchantScope,
            $or: [{ companyName: rx }, { tradeName: rx }, { phone: rx }, { email: rx }],
          })
            .select('companyName tradeName phone city district verificationStatus')
            .limit(take)
            .lean()
        : Promise.resolve([]),
      canRiders && riderScope
        ? Rider.find({
            ...riderScope,
            $or: [{ name: rx }, { phone: rx }],
          })
            .select('name phone status hubId rating')
            .limit(take)
            .lean()
        : Promise.resolve([]),
      canHubs && hubScope
        ? Hub.find({
            ...hubScope,
            $or: [{ name: rx }, { code: rx }, { district: rx }],
          })
            .select('name code district type')
            .limit(take)
            .lean()
        : Promise.resolve([]),
      canTickets && ticketScope
        ? SupportTicket.find({
            ...ticketScope,
            $or: [{ ticketNumber: rx }, { subject: rx }, { description: rx }],
          })
            .select('ticketNumber subject status priority')
            .limit(take)
            .lean()
        : Promise.resolve([]),
      canUsers && userScope
        ? User.find({
            ...userScope,
            $or: [{ fullName: rx }, { phone: rx }, { email: rx }],
          })
            .select('fullName phone email role isActive')
            .limit(take)
            .lean()
        : Promise.resolve([]),
    ]);

    const groups: SearchGroup[] = [];

    if ((parcels as any[]).length > 0) {
      groups.push({
        label: 'Parcels',
        items: (parcels as any[]).map((p) => ({
          id: String(p._id),
          type: 'parcel',
          title: p.trackingNumber,
          subtitle: [p.recipientName, p.status, p.recipientDistrict].filter(Boolean).join(' · '),
          meta: p.recipientPhone,
          url: `/parcels/${p._id}`,
        })),
      });
    }

    if ((merchants as any[]).length > 0) {
      groups.push({
        label: 'Merchants',
        items: (merchants as any[]).map((m) => ({
          id: String(m._id),
          type: 'merchant',
          title: m.companyName || m.tradeName || m.phone,
          subtitle: [m.phone, m.district, m.verificationStatus].filter(Boolean).join(' · '),
          url: `/merchants/${m._id}`,
        })),
      });
    }

    if ((riders as any[]).length > 0) {
      groups.push({
        label: 'Riders',
        items: (riders as any[]).map((r) => ({
          id: String(r._id),
          type: 'rider',
          title: r.name || r.phone,
          subtitle: [r.phone, r.status, r.rating ? `★ ${Number(r.rating).toFixed(1)}` : null].filter(Boolean).join(' · '),
          url: `/riders/${r._id}`,
        })),
      });
    }

    if ((hubs as any[]).length > 0) {
      groups.push({
        label: 'Hubs',
        items: (hubs as any[]).map((h) => ({
          id: String(h._id),
          type: 'hub',
          title: h.name,
          subtitle: [h.code, h.district, h.type].filter(Boolean).join(' · '),
          url: `/hubs/${h._id}`,
        })),
      });
    }

    if ((tickets as any[]).length > 0) {
      groups.push({
        label: 'Support tickets',
        items: (tickets as any[]).map((t) => ({
          id: String(t._id),
          type: 'ticket',
          title: t.subject || t.ticketNumber,
          subtitle: [t.ticketNumber, t.status, t.priority].filter(Boolean).join(' · '),
          url: `/support/${t._id}`,
        })),
      });
    }

    if ((users as any[]).length > 0) {
      groups.push({
        label: 'Users',
        items: (users as any[]).map((u) => ({
          id: String(u._id),
          type: 'user',
          title: u.fullName || u.phone,
          subtitle: [u.phone, u.role, u.isActive === false ? 'inactive' : null].filter(Boolean).join(' · '),
          url: `/users/${u._id}`,
        })),
      });
    }

    return { query, groups };
  }

  private async parcelScope(actor: AuthUser): Promise<Record<string, any> | null> {
    switch (actor.role) {
      case UserRole.MERCHANT:
      case UserRole.MERCHANT_STAFF:
        return actor.merchantId ? { merchantId: String(actor.merchantId) } : { merchantId: '__none__' };
      case UserRole.CUSTOMER:
        return { userId: String(actor.id) };
      case UserRole.RIDER: {
        const rider = await Rider.findOne({ userId: String(actor.id) }).select('_id').lean();
        if (!rider) return { _id: '__none__' };
        return { $or: [{ deliveryAssignedTo: String((rider as any)._id) }, { pickupAssignedTo: String((rider as any)._id) }] };
      }
      case UserRole.HUB_MANAGER:
      case UserRole.HUB_OPERATOR:
        return actor.hubId ? { currentHubId: String(actor.hubId) } : { currentHubId: '__none__' };
      default:
        return {};
    }
  }

  private async merchantScope(actor: AuthUser): Promise<Record<string, any> | null> {
    if ([UserRole.MERCHANT, UserRole.MERCHANT_STAFF].includes(actor.role)) {
      return actor.merchantId ? { _id: String(actor.merchantId) } : { _id: '__none__' };
    }
    if ([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT].includes(actor.role)) {
      return {};
    }
    return null;
  }

  private async riderScope(actor: AuthUser): Promise<Record<string, any> | null> {
    if ([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT].includes(actor.role)) {
      return {};
    }
    if ([UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)) {
      return actor.hubId ? { hubId: String(actor.hubId) } : { hubId: '__none__' };
    }
    return null;
  }

  private async hubScope(actor: AuthUser): Promise<Record<string, any> | null> {
    if ([UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role)) {
      return actor.hubId ? { _id: String(actor.hubId) } : { _id: '__none__' };
    }
    if ([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT].includes(actor.role)) {
      return {};
    }
    return null;
  }

  private async ticketScope(actor: AuthUser): Promise<Record<string, any> | null> {
    // SupportTicket has no merchantId/userId/hubId columns. Visibility must
    // mirror support.service.listTickets: creators see their own tickets,
    // merchant owners also see tickets opened by their staff accounts, and
    // support agents only see their assigned work or unclaimed OPEN tickets.
    switch (actor.role) {
      case UserRole.MERCHANT:
      case UserRole.MERCHANT_STAFF: {
        if (!actor.merchantId) return { createdById: '__none__' };
        const merchantUsers = await User.find({ merchantId: String(actor.merchantId) }).select('_id').lean();
        const creatorIds = new Set<string>([String(actor.id)]);
        for (const user of merchantUsers as any[]) creatorIds.add(String(user._id));
        return { createdById: { $in: [...creatorIds] } };
      }
      case UserRole.CUSTOMER:
      case UserRole.RIDER:
        return { createdById: String(actor.id) };
      case UserRole.SUPPORT_AGENT:
        return { $and: [{ $or: [{ assignedToId: String(actor.id) }, { status: 'OPEN' }] }] };
      case UserRole.HUB_MANAGER:
      case UserRole.HUB_OPERATOR:
        // Hub staff get the same cross-ticket view listTickets gives them.
        return {};
      default:
        return {};
    }
  }

  private async userScope(actor: AuthUser): Promise<Record<string, any> | null> {
    if ([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT].includes(actor.role)) {
      return {};
    }
    return null;
  }
}

export const searchService = new SearchService();
