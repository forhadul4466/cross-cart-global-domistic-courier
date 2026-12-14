import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { SettlementController } from '../controllers/settlement.controller.js';

const controller = new SettlementController();

export async function settlementRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // Settlements move money: restrict the actions to finance/admin staff.
  const FINANCE = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] as const;
  const FINANCE_STAFF = [...FINANCE, UserRole.FINANCE_AGENT] as const;

  app.post('/calculate', { preHandler: [authorize(...FINANCE_STAFF)] }, controller.calculate.bind(controller));

  // Settlement creation moves money: only the period may come from the body —
  // the payable totals are recomputed server-side — and only finance
  // managers/admins may create one (agents keep calculate/list/getById).
  // Extra body fields are IGNORED (not rejected) so panels that still send
  // the old raw create payload keep working; the recompute makes them inert.
  app.post('/', {
    schema: {
      body: {
        type: 'object',
        required: ['merchantId', 'periodStart', 'periodEnd'],
        properties: {
          merchantId: { type: 'string' },
          periodStart: { type: 'string' },
          periodEnd: { type: 'string' },
          paymentMethod: { type: 'string' },
          paymentReference: { type: 'string' },
        },
      },
    },
    preHandler: [authorize(...FINANCE)],
  }, controller.create.bind(controller));
  // Manual credit/debit adjustments on a pending settlement.
  app.post('/:id/adjustments', { preHandler: [authorize(...FINANCE)] }, controller.addAdjustment.bind(controller));
  // Read routes are open to finance staff and merchants; the service scopes a
  // merchant to their own settlements.
  app.get('/', { preHandler: [authorize(...FINANCE_STAFF, UserRole.MERCHANT, UserRole.MERCHANT_STAFF)] }, controller.list.bind(controller));
  app.post('/:id/approve', { preHandler: [authorize(...FINANCE)] }, controller.approve.bind(controller));
  app.post('/:id/process', { preHandler: [authorize(...FINANCE)] }, controller.process.bind(controller));
  app.post('/:id/pay', { preHandler: [authorize(...FINANCE)] }, controller.markPaid.bind(controller));
  app.get('/:id', { preHandler: [authorize(...FINANCE_STAFF, UserRole.MERCHANT, UserRole.MERCHANT_STAFF)] }, controller.getById.bind(controller));
}
