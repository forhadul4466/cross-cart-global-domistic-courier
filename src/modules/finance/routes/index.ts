import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { FinanceController } from '../controllers/finance.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, bool, int, params, query } from '@core/utils/swagger.js';

const controller = new FinanceController();

// Finance read surface. Writes use narrower sets on each route.
const FINANCE_READ = [
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
];
// Merchant wallet views are also readable by support staff — they handle
// "my booking failed with insufficient balance" tickets and must be able to
// confirm the balance without calling finance.
const WALLET_READ = [
  ...FINANCE_READ,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
];
// Wallet money moves (top-up / adjustment): finance managers and admins only.
const WALLET_WRITERS = [
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
];
// Rider commission rule management: Admin, Super Admin (implicit bypass) and
// support/finance MANAGERS configure the weight brackets.
const COMMISSION_RULE_WRITERS = [
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.SUPPORT_MANAGER,
];
// Readers of the rider commission configuration (rules + parcel snapshots).
const COMMISSION_READERS = [
  ...COMMISSION_RULE_WRITERS,
  UserRole.FINANCE_AGENT,
  UserRole.SUPPORT_AGENT,
];
// Staff who may FIX a parcel's rider commission with an audited reason —
// admin / super admin / support (agents included per business request).
const COMMISSION_FIXERS = [
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
];
const FINANCE_DEPOSITS = [
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  // Riders submit their own handovers through this surface; the service scopes
  // every rider query to their own profile.
  UserRole.RIDER,
];

const settlementSchema = {
  type: 'object',
  properties: {
    id: str('Settlement ID'),
    settlementNumber: str(),
    merchantId: str(),
    merchant: { type: 'object', additionalProperties: true },
    amount: num(),
    status: { type: 'string', enum: ['PENDING', 'APPROVED', 'PROCESSING', 'PARTIALLY_PAID', 'COMPLETED', 'FAILED'] },
    periodStart: str(),
    periodEnd: str(),
    parcelCount: { type: 'integer' },
    totalParcels: { type: 'integer' },
    totalCodAmount: num(),
    totalDeliveryCharge: num(),
    totalCodFee: num(),
    totalVat: num(),
    returnCharges: num(),
    netAmount: num(),
    paidAmount: num(),
    remainingAmount: num(),
    disputeHold: bool(),
    adjustments: { type: 'array', items: { type: 'object', additionalProperties: true } },
    settlementParcels: { type: 'array', items: { type: 'object', additionalProperties: true } },
    paymentMethod: { type: 'string', enum: ['COD', 'ONLINE', 'WALLET', 'BANK_TRANSFER'] },
    paymentReference: str(),
    createdAt: str(),
    approvedAt: str(),
    processedAt: str(),
  },
};

const riderDepositSchema = {
  type: 'object',
  properties: {
    id: str('Deposit ID'),
    depositNumber: str(),
    riderId: str(),
    rider: { type: 'object', additionalProperties: true },
    hubId: str(),
    amount: num(),
    method: str('e.g. CASH / BKASH / NAGAD'),
    status: { type: 'string', enum: ['PENDING', 'COLLECTED', 'SUBMITTED', 'VERIFIED', 'APPROVED', 'REJECTED'] },
    note: str(),
    parcelIds: { type: 'array', items: str() },
    parcelCount: { type: 'integer' },
    createdAt: str(),
    verifiedAt: str(),
    approvedAt: str(),
    rejectedAt: str(),
  },
};

const invoiceSchema = {
  type: 'object',
  properties: {
    id: str('Invoice ID'),
    invoiceNumber: str(),
    merchantId: str(),
    merchant: { type: 'object', additionalProperties: true },
    type: { type: 'string', enum: ['MONTHLY', 'CUSTOM'] },
    periodStart: str(),
    periodEnd: str(),
    subtotal: num(),
    vat: num(),
    total: num(),
    totalAmount: num(),
    status: str(),
    dueDate: str(),
    sentAt: str(),
    paidAt: str(),
    cancelledAt: str(),
    lastReminderAt: str(),
    reminderCount: num(),
    notes: str(),
    summary: { type: 'object', additionalProperties: true },
    createdAt: str(),
  },
};

const commissionRuleSchema = {
  type: 'object',
  properties: {
    id: str('Rule ID'),
    name: str(),
    type: { type: 'string', enum: ['DELIVERY_FEE', 'COD_FEE', 'RIDER_COMMISSION', 'VALUE_ADDED'] },
    rate: num('Percentage rate'),
    scope: { type: 'string', enum: ['ALL', 'PREMIUM', 'BULK', 'STANDARD'] },
    minAmount: num(),
    maxAmount: num(),
    isActive: { type: 'boolean' },
    createdAt: str(),
  },
};

export async function financeRoutes(app: FastifyInstance): Promise<void> {
  // The dedicated `/api/v1/settlements` module is canonical for settlement
  // state transitions; these finance routes remain as a compatibility surface.
  app.addHook('onSend', async (request, reply, payload) => {
    const path = request.url.split('?')[0];
    if (path.startsWith('/api/v1/finance/settlements') || path.startsWith('/settlements')) {
      reply.header('X-API-Canonical', '/api/v1/settlements');
      reply.header('Deprecation', 'true');
    }
    return payload;
  });
  app.addHook('preHandler', authenticate);

  app.post('/settlements', {
    schema: {
      tags: ['Finance'],
      summary: 'Create settlement',
      description: 'Create a settlement batch for delivered parcels of a merchant (finance manager)',
      body: {
        type: 'object',
        required: ['merchantId', 'periodStart', 'periodEnd'],
        properties: {
          merchantId: str(),
          periodStart: str('Period start (ISO)'),
          periodEnd: str('Period end (ISO)'),
          paymentMethod: { type: 'string', enum: ['COD', 'ONLINE', 'WALLET', 'BANK_TRANSFER'] },
          paymentReference: str(),
        },
      },
      response: created({ settlement: settlementSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.createSettlement.bind(controller));

  app.get('/settlements', {
    schema: {
      tags: ['Finance'],
      summary: 'List settlements',
      description: 'Paginated list of settlements',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by status'), merchantId: str() },
      },
      response: paginated(settlementSchema),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.listSettlements.bind(controller));

  app.get('/settlements/:id', {
    schema: {
      tags: ['Finance'],
      summary: 'Get settlement',
      description: 'Get a settlement with its parcel details',
      params: idParam,
      response: ok({ settlement: settlementSchema }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getSettlementById.bind(controller));

  app.post('/settlements/:id/approve', {
    schema: {
      tags: ['Finance'],
      summary: 'Approve settlement',
      description: 'Approve a pending settlement (finance manager)',
      params: idParam,
      response: ok({ settlement: settlementSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.approveSettlement.bind(controller));

  app.post('/settlements/:id/process', {
    schema: {
      tags: ['Finance'],
      summary: 'Process settlement',
      description: 'Mark an approved settlement as processed / paid (finance manager)',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          paymentMethod: { type: 'string', enum: ['COD', 'ONLINE', 'WALLET', 'BANK_TRANSFER'] },
          paymentReference: str('Transaction reference'),
        },
      },
      response: ok({ settlement: settlementSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.processSettlement.bind(controller));

  app.get('/wallets', {
    schema: {
      tags: ['Finance'],
      summary: 'List merchant wallets',
      description: 'Paginated merchant wallet list with balance filters and company/phone/email search',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          search: str('Search by company name / phone / email'),
          merchantId: str('Filter by merchant ID'),
          minBalance: num('Minimum balance (৳)'),
          maxBalance: num('Maximum balance (৳)'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WALLET_READ)],
  }, controller.listMerchantWallets.bind(controller));

  app.get('/wallets/summary/:merchantId', {
    schema: {
      tags: ['Finance'],
      summary: 'Merchant wallet summary',
      description: 'Balance, lifetime totals and merchant info for one merchant wallet',
      params: params({ merchantId: str('Merchant ID') }, ['merchantId']),
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WALLET_READ)],
  }, controller.getMerchantWallet.bind(controller));

  app.post('/wallets/:merchantId/top-up', {
    schema: {
      tags: ['Finance'],
      summary: 'Top up merchant wallet',
      description: 'Credit a merchant wallet after an offline payment (bKash / bank transfer). Writes an audited ledger entry.',
      params: params({ merchantId: str('Merchant ID') }, ['merchantId']),
      body: {
        type: 'object',
        required: ['amount'],
        properties: {
          amount: num('Top-up amount (৳)'),
          method: { type: 'string', enum: ['BKASH', 'NAGAD', 'BANK', 'CASH', 'MANUAL'] },
          reference: str('Payment reference (e.g. bKash TrxID)'),
          note: str('Optional note'),
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WALLET_WRITERS)],
  }, controller.topUpMerchantWallet.bind(controller));

  app.post('/wallets/:merchantId/adjust', {
    schema: {
      tags: ['Finance'],
      summary: 'Adjust merchant wallet',
      description: 'Manual credit (ADMIN_ADJUST) or debit (ADMIN_DEDUCT) with a mandatory audited reason',
      params: params({ merchantId: str('Merchant ID') }, ['merchantId']),
      body: {
        type: 'object',
        required: ['amount', 'type', 'reason'],
        properties: {
          amount: num('Amount (৳, always positive; the type decides direction)'),
          type: { type: 'string', enum: ['ADMIN_ADJUST', 'ADMIN_DEDUCT'] },
          reason: str('Mandatory reason (audited)'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WALLET_WRITERS)],
  }, controller.adjustMerchantWallet.bind(controller));

  app.get('/rider-commission/rules', {
    schema: {
      tags: ['Finance'],
      summary: 'List rider commission rules',
      description: 'Weight-bracket rider commission rules (pickup / delivery). Admin, finance and support manage these; amounts are snapshotted per parcel at booking.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          taskType: { type: 'string', enum: ['PICKUP', 'DELIVERY'] },
          isActive: bool('Filter by active status'),
          search: str('Search by rule name'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...COMMISSION_READERS)],
  }, controller.listRiderCommissionRules.bind(controller));

  app.post('/rider-commission/rules', {
    schema: {
      tags: ['Finance'],
      summary: 'Create rider commission rule',
      description: 'Create a weight-bracket rider commission rule (admin / super admin / support manager / finance manager). New bookings snapshot this amount immediately.',
      body: {
        type: 'object',
        required: ['name', 'taskType', 'baseAmount'],
        properties: {
          name: str('Rule name, e.g. "Delivery 0-1 kg"'),
          taskType: { type: 'string', enum: ['PICKUP', 'DELIVERY'] },
          weightMin: num('Weight bracket start in kg (default 0)'),
          weightMax: num('Weight bracket end in kg (empty = no upper limit)'),
          baseAmount: num('Flat commission per parcel (৳)'),
          perKgAmount: num('Extra per kg above the bracket start (৳)'),
          codCommissionPct: num('Percent of collected COD paid to the rider (delivery only)'),
          remoteBonus: num('Flat bonus for REMOTE destination zones (৳)'),
          priority: int('Lower number = matched first'),
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...COMMISSION_RULE_WRITERS)],
  }, controller.createRiderCommissionRule.bind(controller));

  app.put('/rider-commission/rules/:id', {
    schema: {
      tags: ['Finance'],
      summary: 'Update rider commission rule',
      description: 'Update a rider commission rule. Already-booked parcels keep their fixed snapshot.',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          name: str(),
          weightMin: num(),
          weightMax: num('Empty = no upper limit'),
          baseAmount: num(),
          perKgAmount: num(),
          codCommissionPct: num(),
          remoteBonus: num(),
          priority: int(),
          isActive: bool(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...COMMISSION_RULE_WRITERS)],
  }, controller.updateRiderCommissionRule.bind(controller));

  app.patch('/rider-commission/rules/:id/status', {
    schema: {
      tags: ['Finance'],
      summary: 'Toggle rider commission rule',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...COMMISSION_RULE_WRITERS)],
  }, controller.toggleRiderCommissionRule.bind(controller));

  app.delete('/rider-commission/rules/:id', {
    schema: {
      tags: ['Finance'],
      summary: 'Delete rider commission rule',
      description: 'Delete an inactive rider commission rule (deactivate first)',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...COMMISSION_RULE_WRITERS)],
  }, controller.removeRiderCommissionRule.bind(controller));

  app.get('/rider-commission/parcels/:parcelId', {
    schema: {
      tags: ['Finance'],
      summary: 'Parcel rider commission',
      description: 'The commission snapshot of a parcel: pickup / delivery amounts, COD %, status (PENDING → CONFIRMED at hub receive → EARNED on delivery) and override history.',
      params: params({ parcelId: str('Parcel ID or tracking number') }, ['parcelId']),
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...COMMISSION_READERS)],
  }, controller.getParcelRiderCommission.bind(controller));

  app.put('/rider-commission/parcels/:parcelId', {
    schema: {
      tags: ['Finance'],
      summary: 'Fix parcel rider commission',
      description: 'Admin / super admin / support override of the delivery commission fixed for the rider. Requires a reason; blocked once the commission is already paid out (EARNED).',
      params: params({ parcelId: str('Parcel ID') }, ['parcelId']),
      body: {
        type: 'object',
        required: ['amount', 'reason'],
        properties: {
          amount: num('New delivery commission (৳)'),
          reason: str('Mandatory reason (audited)'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...COMMISSION_FIXERS)],
  }, controller.overrideParcelRiderCommission.bind(controller));

  app.get('/wallets/:merchantId/transactions', {
    schema: {
      tags: ['Finance'],
      summary: 'Wallet transactions',
      description: 'Paginated list of wallet transactions for a merchant',
      params: params({ merchantId: str('Merchant ID') }, ['merchantId']),
      query: paginationQuery,
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WALLET_READ)],
  }, controller.getWalletTransactions.bind(controller));

  app.get('/wallets/transactions', {
    schema: {
      tags: ['Finance'],
      summary: 'All wallet transactions',
      description: 'Paginated list of wallet transactions across all merchants',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          type: str('Transaction type filter'),
          status: str('Transaction status filter'),
          merchantId: str('Filter by merchant ID'),
          fromDate: str('Start date (ISO)'),
          toDate: str('End date (ISO)'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WALLET_READ)],
  }, controller.listWalletTransactions.bind(controller));

  app.post('/refunds', {
    schema: {
      tags: ['Finance'],
      summary: 'Create refund',
      description: 'Create a refund for a parcel (finance team)',
      body: {
        type: 'object',
        required: ['parcelId', 'amount', 'reason'],
        properties: {
          parcelId: str(),
          amount: num(),
          reason: str(),
        },
      },
      response: created({ refund: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authorize(
      UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT,
      // Support raises refund requests while handling tickets; finance still
      // owns approval and payout.
      UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
    )],
  }, controller.createRefund.bind(controller));

  app.get('/refunds', {
    schema: {
      tags: ['Finance'],
      summary: 'List refunds',
      description: 'Paginated list of refunds with optional status filter',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('Filter by refund status'),
          merchantId: str('Filter by merchant ID'),
          fromDate: str('Start date (ISO)'),
          toDate: str('End date (ISO)'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.listRefunds.bind(controller));

  app.get('/refunds/:id', {
    schema: {
      tags: ['Finance'],
      summary: 'Get refund',
      description: 'Get a single refund with parcel and merchant info',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT)],
  }, controller.getRefundById.bind(controller));

  app.post('/refunds/:id/approve', {
    schema: {
      tags: ['Finance'],
      summary: 'Approve refund',
      description: 'Approve a pending refund (finance manager)',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.approveRefund.bind(controller));

  app.post('/refunds/:id/reject', {
    schema: {
      tags: ['Finance'],
      summary: 'Reject refund',
      description: 'Reject a pending or approved refund (finance manager)',
      params: idParam,
      body: {
        type: 'object',
        properties: { note: str('Rejection reason') },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.rejectRefund.bind(controller));

  app.post('/refunds/:id/process', {
    schema: {
      tags: ['Finance'],
      summary: 'Process refund',
      description: 'Pay out an approved refund to the wallet and complete it (finance manager)',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.processRefund.bind(controller));

  app.get('/reports/revenue', {
    schema: {
      tags: ['Finance'],
      summary: 'Revenue report',
      description: 'Revenue summary for a date range (finance manager)',
      query: query({
        fromDate: str('Start date (ISO)'),
        toDate: str('End date (ISO)'),
      }),
      response: ok({
        totalRevenue: num(),
        totalDeliveryCharges: num(),
        totalCodFee: num(),
        totalVat: num(),
        totalParcels: num(),
        settlementCount: num(),
        breakdown: { type: 'object', additionalProperties: true },
      }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getRevenueReport.bind(controller));


  app.get('/reports/cod', {
    schema: {
      tags: ['Finance'],
      summary: 'COD summary',
      description: 'Summary of cash-on-delivery collections',
      query: query({
        fromDate: str(),
        toDate: str(),
        merchantId: str(),
      }),
      response: ok({
        totalCod: num(),
        totalCollected: num(),
        totalPending: num(),
        delivered: num(),
        outstanding: num(),
        parcelCount: num(),
        aging: { type: 'array', items: { type: 'object', additionalProperties: true } },
        byMerchant: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getCODSummary.bind(controller));

  app.post('/rider-deposits', {
    schema: {
      tags: ['Finance'],
      summary: 'Create rider deposit',
      description: 'Record a COD deposit made by a rider',
      body: {
        type: 'object',
        required: ['riderId', 'parcelIds'],
        properties: {
          riderId: str(),
          amount: num('Optional; defaults to the selected parcels collected COD total'),
          method: str('e.g. CASH / BKASH / NAGAD'),
          note: str(),
          parcelIds: { type: 'array', items: str('Parcel ID to link with this deposit') },
        },
      },
      response: created({ deposit: riderDepositSchema }),
    },
    preHandler: [authorize(...FINANCE_DEPOSITS)],
  }, controller.createRiderDeposit.bind(controller));

  app.get('/rider-deposits', {
    schema: {
      tags: ['Finance'],
      summary: 'List rider deposits',
      description: 'Paginated list of rider COD deposits',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by status'), riderId: str() },
      },
      response: paginated(riderDepositSchema),
    },
    preHandler: [authorize(...FINANCE_DEPOSITS)],
  }, controller.listRiderDeposits.bind(controller));

  app.get('/rider-deposits/:id', {
    schema: {
      tags: ['Finance'],
      summary: 'Get rider deposit',
      description: 'Get a single rider deposit',
      params: idParam,
      response: ok({ deposit: riderDepositSchema }),
    },
    preHandler: [authorize(...FINANCE_DEPOSITS)],
  }, controller.getRiderDepositById.bind(controller));

  app.post('/rider-deposits/:id/approve', {
    schema: {
      tags: ['Finance'],
      summary: 'Approve rider deposit',
      description: 'Approve a pending rider deposit',
      params: idParam,
      response: ok({ deposit: riderDepositSchema }),
    },
    // Two-person control: hub staff verify the handover (COD verify route);
    // the money sign-off stays with finance/admin staff only.
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.approveRiderDeposit.bind(controller));

  app.post('/rider-deposits/:id/reject', {
    schema: {
      tags: ['Finance'],
      summary: 'Reject rider deposit',
      description: 'Reject a pending rider deposit',
      params: idParam,
      body: { type: 'object', properties: { note: str('Rejection reason') } },
      response: ok({ deposit: riderDepositSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.HUB_MANAGER)],
  }, controller.rejectRiderDeposit.bind(controller));

  app.post('/rider-deposits/:id/adopt', {
    schema: {
      tags: ['Finance'],
      summary: 'Adopt legacy deposit',
      description: 'Move a legacy PENDING rider deposit into the COD cash-handover workflow: parcels COLLECTED → DEPOSIT_PENDING, rider wallet liability transferred, row becomes SUBMITTED for hub verification.',
      params: idParam,
      response: ok({ deposit: riderDepositSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.HUB_MANAGER)],
  }, controller.adoptRiderDeposit.bind(controller));

  app.get('/riders/:riderId/cod-summary', {
    schema: {
      tags: ['Finance'],
      summary: 'Rider COD summary',
      description: 'COD collection summary for a specific rider',
      params: params({ riderId: str('Rider ID') }, ['riderId']),
      response: ok({
        rider: { type: 'object', additionalProperties: true },
        totalCodCollected: num(),
        totalDeposited: num(),
        inHandover: num(),
        outstanding: num(),
        pendingParcels: { type: 'array', items: { type: 'object', additionalProperties: true } },
        deposits: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(...FINANCE_DEPOSITS)],
  }, controller.getRiderCodSummary.bind(controller));

  app.post('/invoices', {
    schema: {
      tags: ['Finance'],
      summary: 'Generate invoice',
      description: 'Generate an invoice for a merchant for a period (finance manager)',
      body: {
        type: 'object',
        required: ['merchantId', 'periodStart', 'periodEnd'],
        properties: {
          merchantId: str(),
          type: { type: 'string', enum: ['MONTHLY', 'CUSTOM'] },
          periodStart: str(),
          periodEnd: str(),
        },
      },
      response: created({ invoice: invoiceSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.generateInvoice.bind(controller));

  app.get('/invoices/:id', {
    schema: {
      tags: ['Finance'],
      summary: 'Get invoice',
      description: 'Get an invoice by id',
      params: idParam,
      response: ok({ invoice: invoiceSchema }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getInvoiceById.bind(controller));

  app.get('/invoices/:id/html', {
    schema: {
      tags: ['Finance'],
      summary: 'Get invoice HTML',
      description: 'Get a printable HTML rendering of the invoice',
      params: idParam,
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getInvoiceHtml.bind(controller));

  app.get('/invoices/:id/pdf', {
    schema: {
      tags: ['Finance'],
      summary: 'Get invoice PDF',
      description: 'Download a real PDF rendering of the invoice (A4, pdf-lib)',
      params: idParam,
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getInvoicePdf.bind(controller));

  app.get('/invoices', {
    schema: {
      tags: ['Finance'],
      summary: 'List invoices',
      description: 'Paginated list of generated invoices',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by status'), merchantId: str() },
      },
      response: paginated(invoiceSchema),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.listInvoices.bind(controller));

  app.get('/commissions/rules', {
    schema: {
      tags: ['Finance'],
      summary: 'List commission rules',
      description: 'Paginated list of commission rules',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, type: str('Filter by type'), isActive: str('Filter by isActive (true/false)') },
      },
      response: paginated(commissionRuleSchema),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.listCommissionRules.bind(controller));

  app.post('/commissions/rules', {
    schema: {
      tags: ['Finance'],
      summary: 'Create commission rule',
      description: 'Create a commission rule (finance manager)',
      body: {
        type: 'object',
        required: ['name', 'type', 'rate'],
        properties: {
          name: str(),
          type: { type: 'string', enum: ['DELIVERY_FEE', 'COD_FEE', 'RIDER_COMMISSION', 'VALUE_ADDED'] },
          rate: num('Percentage rate'),
          scope: { type: 'string', enum: ['ALL', 'PREMIUM', 'BULK', 'STANDARD'] },
          minAmount: num(),
          maxAmount: num(),
        },
      },
      response: created({ rule: commissionRuleSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.createCommissionRule.bind(controller));

  app.put('/commissions/rules/:id', {
    schema: {
      tags: ['Finance'],
      summary: 'Update commission rule',
      description: 'Update a commission rule (finance manager)',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          name: str(),
          type: { type: 'string', enum: ['DELIVERY_FEE', 'COD_FEE', 'RIDER_COMMISSION', 'VALUE_ADDED'] },
          rate: num(),
          scope: { type: 'string', enum: ['ALL', 'PREMIUM', 'BULK', 'STANDARD'] },
          minAmount: num(),
          maxAmount: num(),
          isActive: { type: 'boolean' },
        },
      },
      response: ok({ rule: commissionRuleSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.updateCommissionRule.bind(controller));

  app.patch('/commissions/rules/:id/status', {
    schema: {
      tags: ['Finance'],
      summary: 'Toggle commission rule status',
      description: 'Activate or deactivate a commission rule (finance manager)',
      params: idParam,
      response: ok({ rule: commissionRuleSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.toggleCommissionRule.bind(controller));

  app.get('/reports/merchant-commissions', {
    schema: {
      tags: ['Finance'],
      summary: 'Merchant commission report',
      description: 'Per-merchant commission report for delivered parcels in a period',
      query: query({ fromDate: str(), toDate: str() }),
      response: ok({
        summary: { type: 'object', additionalProperties: true },
        merchants: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getMerchantCommissionReport.bind(controller));

  app.get('/reports/rider-commissions', {
    schema: {
      tags: ['Finance'],
      summary: 'Rider commission report',
      description: 'Per-rider commission report for delivered parcels in a period',
      query: query({ fromDate: str(), toDate: str() }),
      response: ok({
        summary: { type: 'object', additionalProperties: true },
        riders: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getRiderCommissionReport.bind(controller));

  app.get('/reports/financial', {
    schema: {
      tags: ['Finance'],
      summary: 'Financial report',
      description: 'Monthly revenue / profit summary from completed settlements',
      query: query({ fromDate: str(), toDate: str() }),
      response: ok({
        summary: { type: 'object', additionalProperties: true },
        monthly: { type: 'array', items: { type: 'object', additionalProperties: true } },
        expenseBreakdown: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getFinancialReport.bind(controller));

  app.get('/reports/tax', {
    schema: {
      tags: ['Finance'],
      summary: 'Tax report',
      description: 'Tax filing summary from completed settlements',
      query: query({ fromDate: str(), toDate: str() }),
      response: ok({
        summary: { type: 'object', additionalProperties: true },
        records: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.getTaxReport.bind(controller));

  // ===== Invoice lifecycle =====
  app.patch('/invoices/:id/status', {
    schema: {
      tags: ['Finance'],
      summary: 'Update invoice status',
      description: 'Mark an invoice SENT / PAID / OVERDUE / CANCELLED',
      params: idParam,
      body: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['SENT', 'PAID', 'OVERDUE', 'CANCELLED'] },
          note: str(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.updateInvoiceStatus.bind(controller));

  app.post('/invoices/:id/send', {
    schema: {
      tags: ['Finance'],
      summary: 'Send invoice email',
      description: 'Email the invoice to the merchant and mark it SENT',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.sendInvoice.bind(controller));

  app.post('/invoices/:id/remind', {
    schema: {
      tags: ['Finance'],
      summary: 'Send invoice reminder',
      description: 'Email a payment reminder for an unpaid invoice',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.remindInvoice.bind(controller));

  app.post('/invoices/mark-overdue', {
    schema: {
      tags: ['Finance'],
      summary: 'Mark overdue invoices',
      description: 'Mark pending/sent invoices whose due date has passed as OVERDUE',
      response: ok({ updated: num() }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.markOverdueInvoices.bind(controller));

  app.post('/invoices/bulk', {
    schema: {
      tags: ['Finance'],
      summary: 'Bulk generate invoices',
      description: 'Generate invoices for several merchants over one period',
      body: {
        type: 'object',
        required: ['merchantIds', 'periodStart', 'periodEnd'],
        properties: {
          merchantIds: { type: 'array', items: str(), minItems: 1, maxItems: 200 },
          periodStart: str(),
          periodEnd: str(),
          type: { type: 'string', enum: ['MONTHLY', 'CUSTOM'] },
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.bulkGenerateInvoices.bind(controller));

  // ===== Expenses =====
  app.post('/expenses', {
    schema: {
      tags: ['Finance'],
      summary: 'Create expense',
      description: 'Record an operating expense for approval',
      body: {
        type: 'object',
        required: ['category', 'amount', 'expenseDate'],
        properties: {
          category: str('OPERATIONS / SALARY / RENT / UTILITIES / MARKETING / FUEL / PACKAGING / TECHNOLOGY / TAX / OTHER'),
          amount: num(),
          expenseDate: str(),
          paymentMethod: str(),
          reference: str(),
          note: str(),
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.createExpense.bind(controller));

  app.get('/expenses', {
    schema: {
      tags: ['Finance'],
      summary: 'List expenses',
      description: 'Paginated operating expenses with status/category/date filters',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          category: str(),
          status: str(),
          fromDate: str(),
          toDate: str(),
          search: str(),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.listExpenses.bind(controller));

  app.post('/expenses/:id/review', {
    schema: {
      tags: ['Finance'],
      summary: 'Approve or reject expense',
      description: 'Finance manager approves or rejects a pending expense',
      params: idParam,
      body: {
        type: 'object',
        required: ['decision'],
        properties: {
          decision: { type: 'string', enum: ['APPROVED', 'REJECTED'] },
          note: str(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.reviewExpense.bind(controller));

  // ===== Reconciliation =====
  app.post('/reconciliation/import', {
    schema: {
      tags: ['Finance'],
      summary: 'Import bank/gateway statement rows',
      description: 'Import CSV rows and auto-match by payment reference',
      body: {
        type: 'object',
        required: ['rows'],
        properties: {
          rows: {
            type: 'array',
            maxItems: 5000,
            items: {
              type: 'object',
              required: ['source', 'direction', 'transactionDate', 'amount', 'reference'],
              properties: {
                source: { type: 'string', enum: ['BANK', 'BKASH', 'NAGAD', 'GATEWAY', 'OTHER'] },
                direction: { type: 'string', enum: ['CREDIT', 'DEBIT'] },
                transactionDate: str(),
                amount: num(),
                reference: str(),
                description: str(),
              },
            },
          },
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.importReconciliation.bind(controller));

  app.get('/reconciliation', {
    schema: {
      tags: ['Finance'],
      summary: 'List reconciliation entries',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str(),
          source: str(),
          importBatch: str(),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.listReconciliation.bind(controller));

  app.post('/reconciliation/:id/match', {
    schema: {
      tags: ['Finance'],
      summary: 'Manually match a statement entry',
      params: idParam,
      body: {
        type: 'object',
        required: ['type', 'targetId'],
        properties: {
          type: { type: 'string', enum: ['SETTLEMENT', 'PAYMENT', 'REFUND'] },
          targetId: str(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.matchReconciliation.bind(controller));

  app.post('/reconciliation/:id/ignore', {
    schema: {
      tags: ['Finance'],
      summary: 'Ignore a reconciliation entry',
      params: idParam,
      body: { type: 'object', required: ['reason'], properties: { reason: str() } },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.ignoreReconciliation.bind(controller));

  // ===== Partial settlement / disputes / payout batches =====
  app.post('/settlements/:id/pay-partial', {
    schema: {
      tags: ['Finance'],
      summary: 'Record a partial settlement payout',
      params: idParam,
      body: {
        type: 'object',
        required: ['amount', 'paymentMethod'],
        properties: {
          amount: num(),
          paymentMethod: { type: 'string', enum: ['COD', 'ONLINE', 'WALLET', 'BANK_TRANSFER'] },
          paymentReference: str(),
          note: str(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.paySettlementPartial.bind(controller));

  app.post('/settlements/:id/disputes', {
    schema: {
      tags: ['Finance'],
      summary: 'Create settlement dispute',
      params: idParam,
      body: {
        type: 'object',
        required: ['reason'],
        properties: {
          amount: num(),
          reason: str(),
          description: str(),
          evidenceUrls: { type: 'array', items: str() },
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.createSettlementDispute.bind(controller));

  app.get('/settlement-disputes', {
    schema: {
      tags: ['Finance'],
      summary: 'List settlement disputes',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str(), settlementId: str() },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.listSettlementDisputes.bind(controller));

  app.patch('/settlement-disputes/:id', {
    schema: {
      tags: ['Finance'],
      summary: 'Resolve or review settlement dispute',
      params: idParam,
      body: {
        type: 'object',
        required: ['status', 'resolutionNote'],
        properties: {
          status: { type: 'string', enum: ['UNDER_REVIEW', 'RESOLVED', 'REJECTED'] },
          resolutionNote: str(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.resolveSettlementDispute.bind(controller));

  app.post('/settlements/payout-batch', {
    schema: {
      tags: ['Finance'],
      summary: 'Generate a payout batch CSV',
      description: 'Build a bank/bKash payout file for approved settlements',
      body: {
        type: 'object',
        required: ['settlementIds'],
        properties: { settlementIds: { type: 'array', items: str(), minItems: 1, maxItems: 500 } },
      },
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.generatePayoutBatch.bind(controller));

  app.get('/payout-batches', {
    schema: {
      tags: ['Finance'],
      summary: 'List payout batches',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str() },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...FINANCE_READ)],
  }, controller.listPayoutBatches.bind(controller));

  app.get('/reports/gateway', {
    schema: {
      tags: ['Finance'],
      summary: 'Gateway fee and net settlement report',
      query: query({ fromDate: str(), toDate: str() }),
      response: ok({
        summary: { type: 'object', additionalProperties: true },
        byMethod: { type: 'array', items: { type: 'object', additionalProperties: true } },
        payments: { type: 'array', items: { type: 'object', additionalProperties: true } },
      }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.getGatewayReport.bind(controller));
}
