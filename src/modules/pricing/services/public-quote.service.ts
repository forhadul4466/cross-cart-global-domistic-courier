import { Area, District, Division, SystemConfig, Zone } from '@dbmodels/models/index.js';
import {
  calculateQuote,
  calcVolumetricWeight,
  getVatPct,
} from './quote-engine.service.js';
import type { PublicQuoteQuery } from '../validators/public-quote.validator.js';

/**
 * Public (unauthenticated) delivery price checker.
 *
 * The marketing website and the tracking site need a price estimate before a
 * visitor has an account, so this service is intentionally *read-only* and
 * *audience-limited*:
 *
 *   - always quotes the CUSTOMER audience, never MERCHANT / HUB scoped rates
 *   - never accepts a merchantId / userId (see the strict query schema)
 *   - exposes only customer-facing totals, never rule ids or margins
 *
 * Pricing source, in order:
 *   1. an active CUSTOMER pricing rule matched by the unified quote engine
 *   2. the advertised `delivery_charges` SystemConfig values (inside / outside
 *      Dhaka), which is what the public pricing page already shows
 *
 * A quote is always returned: an unknown destination produces an outside-Dhaka
 * estimate marked `estimated: true` instead of a hard failure, so the website
 * calculator never breaks on a typo.
 */

export type PublicQuoteSource = 'CUSTOMER_RULE' | 'SITE_CONFIG';

export interface PublicQuoteResult {
  currency: string;
  serviceType: string;
  destination: {
    district: string | null;
    division: string | null;
    zone: { code: string; name: string; type: string } | null;
    insideDhaka: boolean | null;
  };
  weight: {
    actualKg: number;
    volumetricKg: number;
    billableKg: number;
  };
  cod: {
    amount: number;
    fee: number;
  };
  charges: {
    deliveryCharge: number;
    codFee: number;
    vatAmount: number;
    totalCharge: number;
  };
  vatPct: number;
  source: PublicQuoteSource;
  estimated: boolean;
  quotedAt: string;
}

const DEFAULT_DELIVERY_CHARGES = {
  insideDhaka: 60,
  outsideDhaka: 100,
  codFeePercent: 1,
};

const DHAKA_DIVISION = 'dhaka';

const round2 = (value: number) => Math.round(value * 100) / 100;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toFiniteNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

interface ResolvedDestination {
  district: string | null;
  division: string | null;
  zone: { code: string; name: string; type: string } | null;
  insideDhaka: boolean | null;
}

export class PublicQuoteService {
  /** Read the customer-facing price breakdown for a public quote request. */
  async quote(input: PublicQuoteQuery): Promise<PublicQuoteResult> {
    const actualKg = round2(input.weight);
    const volumetricKg = calcVolumetricWeight(input.length, input.width, input.height);
    const codAmount = round2(input.codAmount ?? 0);
    const serviceType = input.serviceType || 'STANDARD';

    const destination = await this.resolveDestination(input);

    const engineQuote = await calculateQuote({
      audience: 'CUSTOMER',
      weight: actualKg,
      length: input.length,
      width: input.width,
      height: input.height,
      codAmount,
      serviceType,
      zone: destination.zone?.code,
      zoneType: destination.zone?.type,
    });

    let deliveryCharge: number;
    let codFee: number;
    let vatAmount: number;
    let vatPct: number;
    let source: PublicQuoteSource;

    if (engineQuote.fallback) {
      // No customer rule configured yet: fall back to the advertised rates so
      // the public number matches the pricing page instead of the engine's
      // internal default.
      const advertised = await this.readDeliveryCharges();
      const insideDhaka = destination.insideDhaka === true;
      deliveryCharge = round2(insideDhaka ? advertised.insideDhaka : advertised.outsideDhaka);
      codFee = codAmount > 0 ? round2((codAmount * advertised.codFeePercent) / 100) : 0;
      vatPct = await getVatPct();
      vatAmount = round2(((deliveryCharge + codFee) * vatPct) / 100);
      source = 'SITE_CONFIG';
    } else {
      deliveryCharge = engineQuote.deliveryCharge;
      codFee = engineQuote.codFee;
      vatAmount = engineQuote.vatAmount;
      vatPct = engineQuote.vatPct;
      source = 'CUSTOMER_RULE';
    }

    return {
      currency: 'BDT',
      serviceType,
      destination,
      weight: {
        actualKg,
        volumetricKg,
        billableKg: engineQuote.billableWeight,
      },
      cod: { amount: codAmount, fee: codFee },
      charges: {
        deliveryCharge,
        codFee,
        vatAmount,
        totalCharge: round2(deliveryCharge + codFee + vatAmount),
      },
      vatPct,
      source,
      estimated: source === 'SITE_CONFIG' || destination.zone === null,
      quotedAt: new Date().toISOString(),
    };
  }

  /**
   * Resolve the destination to a zone without trusting free-text input:
   * an explicit zone code/name wins, then a district id or name is mapped to
   * the district's active zone (falling back to its division zone).
   */
  private async resolveDestination(input: PublicQuoteQuery): Promise<ResolvedDestination> {
    let zoneDoc: any = null;
    let districtDoc: any = null;
    let divisionDoc: any = null;

    if (input.zone) {
      zoneDoc = await Zone.findOne({
        isActive: true,
        $or: [
          { code: input.zone.toUpperCase() },
          { name: { $regex: `^${escapeRegex(input.zone)}$`, $options: 'i' } },
        ],
      })
        .sort({ priority: 1 })
        .lean();
    }

    if (!zoneDoc && input.areaId) {
      // The booking form has a verified area from address suggestions. Use
      // its explicit zone first, then its thana zone, so the public preview
      // matches the price the API will charge when the parcel is created.
      const area = await Area.findById(input.areaId).select('_id thanaId zoneId').lean();
      if (area) {
        if ((area as any).zoneId) {
          zoneDoc = await Zone.findOne({ _id: (area as any).zoneId, isActive: true }).lean();
        }
        if (!zoneDoc) {
          zoneDoc = await Zone.findOne({
            isActive: true,
            $or: [
              { areaIds: String((area as any)._id) },
              { thanaIds: String((area as any).thanaId) },
            ],
          })
            .sort({ priority: 1 })
            .lean();
        }
      }
    }

    if (!zoneDoc && (input.districtId || input.district)) {
      if (input.districtId) {
        districtDoc = await District.findById(input.districtId).lean();
      }
      if (!districtDoc && input.district) {
        districtDoc = await District.findOne({
          isActive: true,
          name: { $regex: `^${escapeRegex(input.district)}$`, $options: 'i' },
        }).lean();
      }

      if (districtDoc) {
        divisionDoc = await Division.findById(districtDoc.divisionId).lean();
        zoneDoc = await Zone.findOne({ isActive: true, districtIds: String(districtDoc._id) })
          .sort({ priority: 1 })
          .lean();
        if (!zoneDoc && divisionDoc) {
          zoneDoc = await Zone.findOne({ isActive: true, divisionIds: String(divisionDoc._id) })
            .sort({ priority: 1 })
            .lean();
        }
      }
    }

    if (!divisionDoc && zoneDoc && Array.isArray(zoneDoc.divisionIds) && zoneDoc.divisionIds.length > 0) {
      divisionDoc = await Division.findById(zoneDoc.divisionIds[0]).lean();
    }

    const divisionName: string | null = divisionDoc?.name ?? null;
    const insideDhaka = divisionName
      ? divisionName.toLowerCase().replace(/\s+division$/, '') === DHAKA_DIVISION
      : districtDoc
        ? false
        : null;

    return {
      district: districtDoc?.name ?? null,
      division: divisionName,
      zone: zoneDoc
        ? {
            code: String(zoneDoc.code),
            name: String(zoneDoc.name),
            type: String(zoneDoc.type || 'URBAN'),
          }
        : null,
      insideDhaka,
    };
  }

  /** Advertised delivery charges, editable from admin settings. */
  private async readDeliveryCharges() {
    const doc: any = await SystemConfig.findOne({ key: 'delivery_charges' }).lean();
    const value = doc?.value || {};
    return {
      insideDhaka: toFiniteNumber(value.insideDhaka, DEFAULT_DELIVERY_CHARGES.insideDhaka),
      outsideDhaka: toFiniteNumber(value.outsideDhaka, DEFAULT_DELIVERY_CHARGES.outsideDhaka),
      codFeePercent: toFiniteNumber(value.codFeePercent, DEFAULT_DELIVERY_CHARGES.codFeePercent),
    };
  }
}
