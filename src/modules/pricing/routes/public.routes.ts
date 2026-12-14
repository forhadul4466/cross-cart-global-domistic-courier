import { FastifyInstance } from 'fastify';
import { PublicQuoteController } from '../controllers/public-quote.controller.js';
import { ok, str, num, bool } from '@core/utils/swagger.js';
import { PUBLIC_QUOTE_SERVICE_TYPES } from '../validators/public-quote.validator.js';

const controller = new PublicQuoteController();

const nullableStr = { type: ['string', 'null'] };
const nullableBool = { type: ['boolean', 'null'] };

const quoteSchema = {
  type: 'object',
  properties: {
    currency: str('Always BDT'),
    serviceType: str('STANDARD | EXPRESS | SAME_DAY | NEXT_DAY | ECONOMY'),
    destination: {
      type: 'object',
      properties: {
        district: nullableStr,
        division: nullableStr,
        zone: {
          type: ['object', 'null'],
          properties: {
            code: str('Zone code'),
            name: str('Zone name'),
            type: str('URBAN | SUBURBAN | RURAL | REMOTE'),
          },
        },
        insideDhaka: nullableBool,
      },
    },
    weight: {
      type: 'object',
      properties: {
        actualKg: num('Weight supplied by the caller'),
        volumetricKg: num('l × w × h / 5000'),
        billableKg: num('The larger of actual and volumetric, rounded up (min 1 kg)'),
      },
    },
    cod: {
      type: 'object',
      properties: {
        amount: num('Cash-on-delivery amount being collected'),
        fee: num('COD handling fee'),
      },
    },
    charges: {
      type: 'object',
      properties: {
        deliveryCharge: num('Delivery charge before COD fee and VAT'),
        codFee: num(),
        vatAmount: num(),
        totalCharge: num('Amount payable by the customer'),
      },
    },
    vatPct: num('VAT percentage applied'),
    source: str('CUSTOMER_RULE when a configured pricing rule matched, SITE_CONFIG for advertised rates'),
    estimated: bool('True when the destination could not be mapped to a zone'),
    quotedAt: str('ISO timestamp of the quote'),
  },
};

const quoteQuery = {
  type: 'object',
  required: ['weight'],
  properties: {
    weight: num('Actual parcel weight in kg (0.1 – 500)'),
    length: num('Length in cm (optional, enables volumetric weight)'),
    width: num('Width in cm'),
    height: num('Height in cm'),
    codAmount: num('Cash-on-delivery amount in BDT (optional)'),
    serviceType: { type: 'string', enum: [...PUBLIC_QUOTE_SERVICE_TYPES] },
    district: str('Destination district name, e.g. Dhaka or Chattogram'),
    districtId: str('Destination district ID (alternative to the name)'),
    areaId: str('Verified delivery area ID (from address suggestions)'),
    zone: str('Destination zone code or name (overrides district lookup)'),
  },
};

/**
 * Public price checker — mounted at /api/v1/public/pricing with no auth hook.
 * Route-level rate limiting keeps an unauthenticated calculator from being
 * used to hammer the database.
 */
export async function publicPricingRoutes(app: FastifyInstance): Promise<void> {
  app.get('/quote', {
    config: {
      rateLimit: { max: 60, timeWindow: '1 minute' },
    },
    schema: {
      tags: ['Public'],
      summary: 'Public delivery price quote',
      description:
        'Calculate the delivery charge for a parcel without logging in — used by the marketing and tracking websites. Customer rates only; merchant-specific rates require authentication.',
      query: quoteQuery,
      response: ok(quoteSchema),
    },
  }, controller.quote.bind(controller));
}
