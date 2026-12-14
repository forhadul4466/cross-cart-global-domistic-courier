import { FastifyInstance } from 'fastify';
import { ok, params, str, bool, num } from '@core/utils/swagger.js';
import { lockerBookingService } from '../services/locker-booking.service.js';
import { PaymentsService } from '@modules/payments/services/payments.service.js';

const paymentsService = new PaymentsService();

const nullableObject = { type: ['object', 'null'], additionalProperties: true };

const paymentView = {
  type: 'object',
  additionalProperties: true,
  properties: {
    id: str(),
    paymentNumber: str(),
    amount: num(),
    method: str(),
    purpose: str(),
    status: str(),
    payer: str(),
    trackingNumber: str(),
    parcelStatus: str(),
    lockerFeeStatus: str(),
    paymentUrl: str(),
    qrCode: str('Data URL of the payment QR'),
    sandboxMode: bool('True only while LOCKER_PAYMENT_SANDBOX=true (dev)'),
    manual: bool('Always true: the payer pays outside the system'),
    instructions: { type: 'object', additionalProperties: true },
    proof: nullableObject,
    rejectionReason: str(),
    paidAt: str(),
    bookings: { type: 'array', items: { type: 'object', additionalProperties: true } },
  },
};

const proofBody = {
  type: 'object',
  required: ['transactionId'],
  properties: {
    transactionId: str('Transaction ID from bKash / Nagad / bank: 4-64 characters, letters, digits, "-" or "_"'),
    senderNumber: str('Sender Bangladesh mobile number (optional)'),
    amount: num('Amount you paid; must equal the locker fee'),
    note: str('Optional note, max 500 characters'),
  },
};

/**
 * Public hosted payment page API. The payment id is an unguessable UUID and
 * acts as the link token; no parcel, phone or internal account data is
 * exposed here. Payers submit proof of a manual payment; finance approves it.
 * The sandbox completion route stays available only with LOCKER_PAYMENT_SANDBOX=true.
 */
export async function lockerPaymentRoutes(app: FastifyInstance): Promise<void> {
  app.get('/:id', {
    config: { rateLimit: { max: 60, timeWindow: 60_000 } },
    schema: {
      tags: ['Locker Payments'],
      summary: 'Public locker payment page',
      description: 'Returns the sanitized locker fee, manual payment instructions, QR image, payment link and locker legs for the hosted payment page.',
      params: params({ id: str('Locker payment id') }, ['id']),
      response: ok(paymentView),
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = await lockerBookingService.getFeePaymentDetails(id);
    reply.send({ success: true, data });
  });

  app.post('/:id/proof', {
    config: { rateLimit: { max: 10, timeWindow: 60_000 } },
    schema: {
      tags: ['Locker Payments'],
      summary: 'Submit proof for a locker fee',
      description:
        'Public hosted payment page: the payer submits the transaction ID of a manual payment. The payment id in the link is the token. Sets the payment to AWAITING_VERIFICATION for finance approval.',
      params: params({ id: str('Locker payment id') }, ['id']),
      body: proofBody,
      response: ok({ payment: paymentView }),
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await paymentsService.submitLockerProof(id, request.body as any);
    const payment = await lockerBookingService.getFeePaymentDetails(id);
    reply.send({ success: true, data: { payment }, message: 'Payment proof submitted' });
  });

  app.post('/:id/sandbox-pay', {
    config: { rateLimit: { max: 20, timeWindow: 60_000 } },
    schema: {
      tags: ['Locker Payments'],
      summary: 'Complete a locker fee in sandbox mode (dev only)',
      description: 'Dev-only: completes the fee without proof or approval. Returns 403 MANUAL_PAYMENT_ONLY unless LOCKER_PAYMENT_SANDBOX=true. Idempotent for completed payments.',
      params: params({ id: str('Locker payment id') }, ['id']),
      body: {
        type: 'object',
        properties: { transactionId: str('Optional sandbox transaction id') },
      },
      response: ok({ payment: paymentView, locker: paymentView }),
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const payment = await paymentsService.payLockerFeeSandbox(id, request.body as any);
    const locker = await lockerBookingService.getFeePaymentDetails(id);
    reply.send({ success: true, data: { payment, locker }, message: 'Locker payment completed' });
  });
}

export default lockerPaymentRoutes;
