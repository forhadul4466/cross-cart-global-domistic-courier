import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { WalletController } from '../controllers/wallet.controller.js';
import { ok, created, paginated, paginationQuery, str, num, bool, params } from '@core/utils/swagger.js';
import { manualGatewaySchema, paymentSchema } from '@modules/payments/payment-schemas.js';

const controller = new WalletController();

// Staff who may view any customer wallet (read-only for support agents).
const WALLET_VIEWERS = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
];

// Staff who may adjust balances / refund parcels.
const WALLET_MANAGERS = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.FINANCE_MANAGER,
];

const walletUserSchema = {
  type: ['null', 'object'],
  properties: {
    id: str('Customer user ID'),
    fullName: str(),
    email: str(),
    phone: str(),
    role: str('User role'),
    isActive: bool(),
    isVerified: bool(),
    avatarUrl: str(),
    lastLoginAt: str(),
    createdAt: str(),
  },
  additionalProperties: true,
};

const walletSchema = {
  type: 'object',
  properties: {
    id: str('Wallet ID'),
    userId: str('Customer user ID'),
    balance: num('Available balance (৳)'),
    bonusBalance: num('Bonus balance (৳)'),
    totalTopUp: num('Lifetime top-up (৳)'),
    totalSpent: num('Lifetime spend (৳)'),
    totalRefunded: num('Lifetime refunds (৳)'),
    status: { type: 'string', enum: ['ACTIVE', 'BLOCKED'] },
    lastTransactionAt: str(),
    user: walletUserSchema,
  },
};

const transactionSchema = {
  type: 'object',
  properties: {
    id: str('Transaction ID'),
    walletId: str(),
    userId: str(),
    type: { type: 'string', enum: ['TOPUP', 'PAYMENT_DEDUCT', 'COD_PAYMENT', 'COD_RECEIVED', 'REFUND', 'BONUS', 'ADMIN_ADJUST', 'ADMIN_DEDUCT'] },
    amount: num('Signed amount (+ credit / - debit)'),
    balanceAfter: num(),
    referenceType: str('PARCEL | PAYMENT | BOOKING | ADMIN'),
    referenceId: str(),
    description: str(),
    status: str(),
    user: walletUserSchema,
    createdAt: str(),
  },
};

export async function walletRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // ---------------- Customer (own wallet) ----------------

  app.get('/', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'My wallet',
      description: 'Balance and lifetime summary of the authenticated customer wallet',
      response: ok(walletSchema),
    },
  }, controller.getWallet.bind(controller));

  app.get('/transactions', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'My transactions',
      description: 'Paginated wallet transaction ledger of the authenticated customer',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          type: str('Filter by transaction type'),
        },
      },
      response: paginated(transactionSchema),
    },
  }, controller.getTransactions.bind(controller));

  app.post('/top-up', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'Start wallet top-up (manual)',
      description:
        'Creates a PENDING top-up and returns the payment instructions. Pay outside the system, then submit the transaction ID with POST /api/v1/payments/:id/proof. The wallet is credited only after finance approval.',
      body: {
        type: 'object',
        required: ['amount'],
        properties: {
          amount: num('Top-up amount (৳, 10 to 100000)'),
          method: { type: 'string', enum: ['BKASH', 'NAGAD', 'BANK', 'CASH', 'OTHER'] },
        },
      },
      response: created({ payment: paymentSchema, gateway: manualGatewaySchema }),
    },
    preHandler: [authorize(UserRole.CUSTOMER)],
  }, controller.topUp.bind(controller));

  app.post('/pay', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'Pay parcel from wallet',
      description: 'Debit the wallet to pay the delivery charge of one of your parcels',
      body: {
        type: 'object',
        required: ['parcelId'],
        properties: { parcelId: str('Parcel ID') },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
  }, controller.payParcel.bind(controller));

  // ---------------- Admin / finance / support ----------------

  app.get('/admin/wallets', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'List customer wallets (staff)',
      description: 'Paginated list of all customer wallets (admin / finance / support)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          status: str('Filter by wallet status'),
          search: str('Search by customer name / phone / email'),
        },
      },
      response: paginated(walletSchema),
    },
    preHandler: [authorize(...WALLET_VIEWERS)],
  }, controller.adminListWallets.bind(controller));

  app.get('/admin/transactions', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'List wallet transactions (staff)',
      description: 'Paginated ledger across all customer wallets (admin / finance / support)',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          userId: str('Filter by customer user ID'),
          type: str('Filter by transaction type'),
        },
      },
      response: paginated(transactionSchema),
    },
    preHandler: [authorize(...WALLET_VIEWERS)],
  }, controller.adminListTransactions.bind(controller));

  app.get('/admin/:userId', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'Get customer wallet (staff)',
      description: 'Wallet + customer info for any customer (admin / finance / support)',
      params: params({ userId: str('Customer user ID') }, ['userId']),
      response: ok(walletSchema),
    },
    preHandler: [authorize(...WALLET_VIEWERS)],
  }, controller.adminGetWallet.bind(controller));

  app.post('/admin/:userId/adjust', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'Adjust wallet balance (staff)',
      description: 'Manual credit (BONUS / ADMIN_ADJUST) or debit (ADMIN_DEDUCT) with an audit reason',
      params: params({ userId: str('Customer user ID') }, ['userId']),
      body: {
        type: 'object',
        required: ['amount', 'type', 'reason'],
        properties: {
          amount: num('Amount (৳, signed by type)'),
          type: { type: 'string', enum: ['BONUS', 'ADMIN_ADJUST', 'ADMIN_DEDUCT'] },
          reason: str('Reason (audited)'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WALLET_MANAGERS)],
  }, controller.adminAdjust.bind(controller));

  app.post('/admin/refund', {
    schema: {
      tags: ['Customer Wallet'],
      summary: 'Refund parcel to wallet (staff)',
      description: 'Credit a wallet-paid parcel charge back to the owning customer wallet',
      body: {
        type: 'object',
        required: ['parcelId'],
        properties: {
          parcelId: str('Parcel ID'),
          reason: str('Optional reason'),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(...WALLET_MANAGERS)],
  }, controller.refund.bind(controller));
}
