import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { CodController } from '../controllers/cod.controller.js';

const controller = new CodController();

export async function codRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  // COD is cash in/out: gate every action by role. Riders may only record
  // their own collections/deposits (enforced in the service).
  const FIELD = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER] as const;
  const VERIFY = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] as const;
  const FINANCE = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] as const;
  const SUMMARY = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.HUB_MANAGER] as const;

  app.post('/collect', { preHandler: [authorize(...FIELD)] }, controller.collect.bind(controller));
  app.post('/deposit', { preHandler: [authorize(...FIELD)] }, controller.deposit.bind(controller));
  app.post('/verify', { preHandler: [authorize(...VERIFY)] }, controller.verify.bind(controller));
  app.post('/approve', { preHandler: [authorize(...FINANCE)] }, controller.approve.bind(controller));
  app.get('/summary', { preHandler: [authorize(...SUMMARY)] }, controller.summary.bind(controller));
}
