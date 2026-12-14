import { DeliveryPreference, PickupShop, User } from '@dbmodels/models/index.js';
import { AuthUser } from '@core/types/index.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';
import { normalizeBdPhone } from '@core/utils/helpers.js';

const PREFERENCES = ['DOOR', 'SAFE_PLACE', 'NEIGHBOUR', 'PICKUP_SHOP'] as const;

export type DeliveryPreferenceView = {
  preference: (typeof PREFERENCES)[number];
  safePlaceInstructions: string | null;
  propertyPhotoUrl: string | null;
  preferredNeighbourName: string | null;
  preferredNeighbourPhone: string | null;
  preferredNeighbourConsentAt: Date | null;
  preferredPickupShopId: string | null;
  defaultInstructions: string | null;
  avoidTimeSlots: string[];
  notifications: { push: boolean; sms: boolean; email: boolean; whatsapp: boolean };
  language: 'en' | 'bn';
  updatedAt?: Date;
};

const DEFAULTS: DeliveryPreferenceView = {
  preference: 'DOOR',
  safePlaceInstructions: null,
  propertyPhotoUrl: null,
  preferredNeighbourName: null,
  preferredNeighbourPhone: null,
  preferredNeighbourConsentAt: null,
  preferredPickupShopId: null,
  defaultInstructions: null,
  avoidTimeSlots: [],
  notifications: { push: true, sms: true, email: true, whatsapp: false },
  language: 'en',
};

function toView(row: any): DeliveryPreferenceView {
  if (!row) return { ...DEFAULTS };
  return {
    preference: row.preference || 'DOOR',
    safePlaceInstructions: row.safePlaceInstructions ?? null,
    propertyPhotoUrl: row.propertyPhotoUrl ?? null,
    preferredNeighbourName: row.preferredNeighbourName ?? null,
    preferredNeighbourPhone: row.preferredNeighbourPhone ?? null,
    preferredNeighbourConsentAt: row.preferredNeighbourConsentAt ?? null,
    preferredPickupShopId: row.preferredPickupShopId ?? null,
    defaultInstructions: row.defaultInstructions ?? null,
    avoidTimeSlots: Array.isArray(row.avoidTimeSlots) ? row.avoidTimeSlots : [],
    notifications: {
      push: row.notifications?.push ?? true,
      sms: row.notifications?.sms ?? true,
      email: row.notifications?.email ?? true,
      whatsapp: row.notifications?.whatsapp ?? false,
    },
    language: row.language === 'bn' ? 'bn' : 'en',
    updatedAt: row.updatedAt,
  };
}

export class DeliveryPreferenceService {
  async get(userId: string): Promise<DeliveryPreferenceView> {
    const row = await DeliveryPreference.findOne({ userId }).lean();
    return toView(row);
  }

  async update(userId: string, data: Record<string, any>, actor: AuthUser): Promise<DeliveryPreferenceView> {
    const preference = String(data.preference || 'DOOR').toUpperCase();
    if (!PREFERENCES.includes(preference as any)) {
      throw new BadRequestError('preference must be DOOR, SAFE_PLACE, NEIGHBOUR or PICKUP_SHOP');
    }

    const patch: Record<string, any> = {
      preference,
      updatedBy: actor.id,
    };

    if (data.safePlaceInstructions !== undefined) {
      patch.safePlaceInstructions = String(data.safePlaceInstructions || '').trim() || null;
    }
    if (data.propertyPhotoUrl !== undefined) {
      patch.propertyPhotoUrl = String(data.propertyPhotoUrl || '').trim() || null;
    }
    if (data.defaultInstructions !== undefined) {
      patch.defaultInstructions = String(data.defaultInstructions || '').trim() || null;
    }
    if (data.avoidTimeSlots !== undefined) {
      if (!Array.isArray(data.avoidTimeSlots)) throw new BadRequestError('avoidTimeSlots must be an array');
      patch.avoidTimeSlots = data.avoidTimeSlots
        .map((value: any) => String(value).trim())
        .filter(Boolean)
        .slice(0, 20);
    }
    if (data.language !== undefined) {
      const language = String(data.language).toLowerCase();
      if (!['en', 'bn'].includes(language)) throw new BadRequestError('language must be en or bn');
      patch.language = language;
    }
    if (data.notifications !== undefined) {
      const n = data.notifications || {};
      patch.notifications = {
        push: n.push !== false,
        sms: n.sms !== false,
        email: n.email !== false,
        whatsapp: n.whatsapp === true,
      };
    }

    if (preference === 'SAFE_PLACE') {
      const instructions = String(patch.safePlaceInstructions ?? data.safePlaceInstructions ?? '').trim();
      if (instructions.length < 5) {
        throw new BadRequestError('safePlaceInstructions must describe where to leave the parcel');
      }
      patch.preferredNeighbourName = null;
      patch.preferredNeighbourPhone = null;
      patch.preferredNeighbourConsentAt = null;
      patch.preferredPickupShopId = null;
    } else if (preference === 'NEIGHBOUR') {
      const name = String(data.preferredNeighbourName || '').trim();
      const phone = String(data.preferredNeighbourPhone || '').trim();
      if (!name || !phone) {
        throw new BadRequestError('preferredNeighbourName and preferredNeighbourPhone are required');
      }
      if (!data.neighbourConsent && !data.preferredNeighbourConsentAt) {
        throw new BadRequestError('The neighbour must consent before their contact details are shared');
      }
      patch.preferredNeighbourName = name;
      patch.preferredNeighbourPhone = normalizeBdPhone(phone);
      patch.preferredNeighbourConsentAt = new Date();
      patch.safePlaceInstructions = null;
      patch.preferredPickupShopId = null;
    } else if (preference === 'PICKUP_SHOP') {
      const shopId = String(data.preferredPickupShopId || '').trim();
      if (!shopId) throw new BadRequestError('preferredPickupShopId is required for pickup shop delivery');
      const shop = await PickupShop.findById(shopId).lean();
      if (!shop || (shop as any).isActive === false) throw new NotFoundError('Pickup shop not found');
      patch.preferredPickupShopId = shopId;
      patch.safePlaceInstructions = null;
      patch.preferredNeighbourName = null;
      patch.preferredNeighbourPhone = null;
      patch.preferredNeighbourConsentAt = null;
    } else {
      patch.safePlaceInstructions = null;
      patch.preferredNeighbourName = null;
      patch.preferredNeighbourPhone = null;
      patch.preferredNeighbourConsentAt = null;
      patch.preferredPickupShopId = null;
    }

    const row = await DeliveryPreference.findOneAndUpdate(
      { userId },
      { $set: patch, $setOnInsert: { userId } },
      { upsert: true, new: true },
    ).lean();

    // Notification channels and language are enforced by the existing
    // notification service, which reads User.notificationPreferences/language.
    // Keep both stores in sync so the preference editor is not cosmetic.
    const userPatch: Record<string, any> = {};
    if (patch.notifications) {
      userPatch['notificationPreferences.push'] = patch.notifications.push;
      userPatch['notificationPreferences.sms'] = patch.notifications.sms;
      userPatch['notificationPreferences.email'] = patch.notifications.email;
      userPatch['notificationPreferences.whatsapp'] = patch.notifications.whatsapp;
    }
    if (patch.language) userPatch.language = patch.language;
    if (Object.keys(userPatch).length > 0) {
      await User.findByIdAndUpdate(userId, { $set: userPatch });
    }

    return toView(row);
  }

  /**
   * Defaults applied to a new parcel. Explicit booking fields always win.
   */
  async applyToParcel(
    userId: string,
    data: Record<string, any>,
    recipientDistrict?: string,
  ): Promise<Record<string, any>> {
    const pref = await this.get(userId);
    const fields: Record<string, any> = {};

    if (!data.deliveryPreference) {
      let preference = pref.preference;
      if (preference === 'PICKUP_SHOP') {
        const shop = pref.preferredPickupShopId
          ? await PickupShop.findById(pref.preferredPickupShopId).lean()
          : null;
        const usable =
          shop
          && (shop as any).isActive !== false
          && (!recipientDistrict
            || !(shop as any).district
            || String((shop as any).district).toLowerCase() === String(recipientDistrict).toLowerCase());
        if (usable) {
          fields.pickupShopId = String((shop as any)._id);
          fields.pickupShopCode = (shop as any).code;
          fields.pickupShopName = (shop as any).name;
          fields.pickupShopStatus = 'ASSIGNED';
          fields.pickupShopAssignedAt = new Date();
        } else {
          preference = 'DOOR';
        }
      }
      fields.deliveryPreference = preference;
      if (preference === 'SAFE_PLACE' && pref.safePlaceInstructions) {
        fields.safePlaceInstructions = pref.safePlaceInstructions;
      }
      if (preference === 'NEIGHBOUR' && pref.preferredNeighbourName && pref.preferredNeighbourPhone) {
        fields.preferredNeighbourName = pref.preferredNeighbourName;
        fields.preferredNeighbourPhone = pref.preferredNeighbourPhone;
        fields.preferredNeighbourConsentAt = pref.preferredNeighbourConsentAt || new Date();
      }
    }

    if (!data.deliveryNote && pref.defaultInstructions) {
      fields.deliveryNote = pref.defaultInstructions;
    }
    return fields;
  }
}

export const deliveryPreferenceService = new DeliveryPreferenceService();
