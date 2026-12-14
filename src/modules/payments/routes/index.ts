import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { PaymentsController } from '../controllers/payments.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, bool, params } from '@core/utils/swagger.js';
import { assertSandboxPayments } from '../manual-payment.js';
import { manualGatewaySchema, paymentSchema } from '../payment-schemas.js';

const controller = new PaymentsController();

/**
 * Dev-only completion routes. Runs before the role check, so every caller gets
 * 403 MANUAL_PAYMENT_ONLY unless PAYMENT_SANDBOX=true.
 */
const requireSandboxPayments = async (): Promise<void> => assertSandboxPayments();

const proofBody = {
  type: 'object',
  required: ['transactionId'],
  properties: {
    transactionId: str('Transaction ID from bKash / Nagad / bank: 4-64 characters, letters, digits, "-" or "_"'),
    senderNumber: str('Sender Bangladesh mobile number (optional)'),
    amount: num('Amount you paid; must equal the payment amount when given'),
    note: str('Optional note, max 500 characters'),
  },
};

export async function paymentsRoutes(app: FastifyInstance): Promise<void> {
  // Gateway callbacks are public: they are authenticated by an HMAC signature
  // over the raw body (x-signature header, PAYMENT_WEBHOOK_SECRET) instead of
  // a JWT. Every other route in this module requires authentication.
  app.addHook('preHandler', async (request, reply) => {
    const routeUrl = request.routeOptions?.url || request.url || '';
    if (routeUrl.startsWith('/api/v1/payments/webhooks/')) return;
    await authenticate(request, reply);
  });

  app.post('/', {
    schema: {
      tags: ['Payments'],
      summary: 'Initiate payment (manual)',
      description:
        'Creates a PENDING payment and returns bank / bKash / Nagad / cash instructions. The payer pays outside the system and submits the transaction ID with POST /payments/:id/proof. Nothing is credited until finance approves.',
      body: {
        type: 'object',
        required: ['amount', 'method'],
        properties: {
          merchantId: str('Required for merchant/staff top-ups; ignored for customers'),
          amount: num(),
          method: str('BKASH | NAGAD | BANK | CASH | OTHER'),
          purpose: { type: 'string', enum: ['WALLET_TOPUP', 'CUSTOMER_WALLET_TOPUP', 'LOCKER_FEE', 'COD_COLLECTION', 'OTHER'] },
          reference: str('Order / invoice reference'),
        },
      },
      response: created({
        payment: paymentSchema,
        gateway: manualGatewaySchema,
      }),
    },
    preHandler: [authorize(UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.CUSTOMER, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, controller.initiate.bind(controller));

  app.get('/', {
    schema: {
      tags: ['Payments'],
      summary: 'List payments',
      description:
        'Paginated payments. Filter with status (AWAITING_VERIFICATION is the finance queue; comma-separate to match several). Each item includes its proof.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('PENDING | AWAITING_VERIFICATION | COMPLETED | REJECTED | FAILED ...'),
          merchantId: str(),
          method: str('Filter by payment method'),
        },
      },
      response: paginated(paymentSchema),
    },
  }, controller.list.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Payments'],
      summary: 'Get payment',
      description: 'Get a payment transaction by id',
      params: idParam,
      response: ok({ payment: paymentSchema }),
    },
  }, controller.getById.bind(controller));

  app.post('/:id/proof', {
    schema: {
      tags: ['Payments'],
      summary: 'Submit payment proof',
      description:
        'Owner submits the transaction ID of a manual payment. Allowed while the payment is PENDING or AWAITING_VERIFICATION. A duplicate transaction ID returns 409 DUPLICATE_TRANSACTION. Sets the status to AWAITING_VERIFICATION.',
      params: idParam,
      body: proofBody,
      response: ok({ payment: paymentSchema }),
    },
  }, controller.submitProof.bind(controller));

  app.post('/:id/execute', {
    schema: {
      tags: ['Payments'],
      summary: 'Execute payment (dev sandbox only)',
      description: 'Completes a payment without finance approval. Returns 403 MANUAL_PAYMENT_ONLY unless PAYMENT_SANDBOX=true.',
      params: idParam,
      body: { type: 'object', properties: { transactionId: str('Gateway transaction id'), gatewayFee: num('Gateway fee deducted from net') } },
      response: ok({ payment: paymentSchema }),
    },
    preHandler: [requireSandboxPayments, authorize(UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, controller.execute.bind(controller));

  app.post('/:id/execute-own', {
    schema: {
      tags: ['Payments'],
      summary: 'Complete my payment (dev sandbox only)',
      description: 'Dev-only self-completion of the caller\'s own pending top-up. Returns 403 MANUAL_PAYMENT_ONLY unless PAYMENT_SANDBOX=true.',
      params: idParam,
      body: { type: 'object', properties: { transactionId: str('Gateway transaction id (optional in sandbox mode)') } },
      response: ok({ payment: paymentSchema }),
    },
    preHandler: [requireSandboxPayments, authorize(UserRole.CUSTOMER)],
  }, controller.executeOwn.bind(controller));

  app.post('/:id/approve', {
    schema: {
      tags: ['Payments'],
      summary: 'Approve payment',
      description:
        'Finance approval of a manual payment. Completes it and credits the wallet exactly once. Uses gatewayTransactionId, otherwise the payer\'s proof transaction ID, otherwise MANUAL-<paymentNumber>.',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          gatewayTransactionId: str('Transaction id to record (defaults to the proof transaction id)'),
          transactionId: str('Alias for gatewayTransactionId'),
          note: str('Optional approval note'),
          gatewayFee: num('Gateway fee deducted from net'),
        },
      },
      response: ok({ payment: paymentSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, controller.approve.bind(controller));

  app.post('/:id/reject', {
    schema: {
      tags: ['Payments'],
      summary: 'Reject payment',
      description: 'Finance rejection with a required reason. Status becomes REJECTED and the payer is notified in-app.',
      params: idParam,
      body: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: str('Rejection reason shown to the payer (required, max 500 characters)'),
        },
      },
      response: ok({ payment: paymentSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, controller.reject.bind(controller));

  app.post('/webhooks/:gateway', {
    schema: {
      tags: ['Payments'],
      summary: 'Gateway webhook',
      description:
        'Payment gateway callback. Refused with 403 unless PAYMENT_WEBHOOK_SECRET is set and the request carries an `x-signature` header with the HMAC-SHA256 hex digest of the raw JSON body.',
      params: params({ gateway: str('Gateway name, e.g. bkash') }, ['gateway']),
      body: { type: 'object', additionalProperties: true },
      response: ok({
        received: bool('Always true for accepted callbacks'),
        status: str('Resulting payment status'),
      }),
    },
  }, controller.webhook.bind(controller));
}
