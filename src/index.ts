import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import sensible from '@fastify/sensible';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import underPressure from '@fastify/under-pressure';

import { config } from '@config/index.js';
import { connectDatabase, disconnectDatabase } from '@dbmodels/mongoose.js';
import { connectRedis, disconnectRedis } from '@infra/cache/redis.js';
import { logger } from '@infra/logger/logger.js';
import { handleError } from '@core/errors/index.js';
import { corsOriginPolicy } from '@core/utils/cors.js';
import { requestContext } from '@core/middleware/request-context.js';
import { requestStart, responseLogger, responseTimeHeader } from '@core/middleware/request-logger.js';
import { healthCheck, readinessCheck, livenessCheck } from '@core/monitoring/health.js';
import { initSocket, closeSocket } from '@core/infrastructure/socket/gateway.js';
import { startWorkers, stopWorkers } from '@infra/queue/workers.js';
import { initDispatchers } from '@infra/dispatchers/index.js';
import { closeQueues } from '@infra/queue/job-queue.js';
import { metrics } from '@core/monitoring/metrics.js';
import { timingSafeTokenCompare } from '@core/monitoring/metrics.js';
import { runBootMigrations } from '@dbmodels/migrations.js';
import { scheduler } from '@core/infrastructure/scheduler/scheduler.js';
import { registerAutomationRunners } from '@core/automation/register-runners.js';

// Import all module routes
import { authRoutes } from '@modules/auth/routes/index.js';
import { userRoutes } from '@modules/user/routes/index.js';
import { merchantRoutes } from '@modules/merchant/routes/index.js';
import { parcelRoutes, publicParcelRoutes } from '@modules/parcel/routes/index.js';
import { riderRoutes } from '@modules/rider/routes/index.js';
import { attendanceRoutes } from '@modules/attendance/routes/index.js';
import { pickupRoutes } from '@modules/pickup/routes/index.js';
import { deliveryRoutes } from '@modules/delivery/routes/index.js';
import { hubRoutes } from '@modules/hub/routes/index.js';
import { lockerRoutes } from '@modules/locker/routes/index.js';
import { lockerKioskRoutes } from '@modules/locker/routes/kiosk.routes.js';
import { lockerBookingRoutes } from '@modules/locker/routes/locker-booking.routes.js';
import { lockerPaymentRoutes } from '@modules/locker/routes/locker-payment.routes.js';
import { financeRoutes } from '@modules/finance/routes/index.js';
import { supportRoutes } from '@modules/support/routes/index.js';
import { notificationRoutes } from '@modules/notification/routes/index.js';
import { reportingRoutes } from '@modules/reporting/routes/index.js';
import { pricingRoutes } from '@modules/pricing/routes/index.js';
import { routeRoutes } from '@modules/route/routes/index.js';
import { customerRoutes } from '@modules/customer/routes/index.js';
import { settingsRoutes, publicSettingsRoutes } from '@modules/settings/routes/index.js';
import { auditRoutes } from '@modules/audit/routes/index.js';
import { returnsRoutes } from '@modules/returns/routes/index.js';
import { claimsRoutes } from '@modules/claims/routes/index.js';
import { vehiclesRoutes } from '@modules/vehicles/routes/index.js';
import { contractsRoutes } from '@modules/contracts/routes/index.js';
import { pricingGovernanceRoutes } from '@modules/pricing-governance/routes/index.js';
import { paymentsRoutes } from '@modules/payments/routes/index.js';
import { uploadRoutes, localUploadRoutes } from '@modules/upload/routes/index.js';
import { publicSiteRoutes, adminSiteRoutes } from '@modules/public/routes/index.js';
import { addressRoutes, publicAddressRoutes } from '@modules/address/routes/index.js';
import { webhookRoutes } from '@modules/webhooks/routes/index.js';
import { codRoutes } from '@modules/cod/routes/index.js';
import { settlementRoutes } from '@modules/settlement/routes/index.js';
import { exceptionRoutes } from '@modules/exceptions/routes/index.js';
import { pickupShopRoutes } from '@modules/pickup-shop/routes/index.js';
import { mapsRoutes } from '@modules/maps/routes/index.js';
import { riderTrackingRoutes, adminTrackingRoutes, riderTrackingService } from '@modules/tracking/index.js';
import { walletRoutes } from '@modules/wallet/routes/index.js';
import { audiencePricingRoutes } from '@modules/pricing/routes/audience.routes.js';
import { publicPricingRoutes } from '@modules/pricing/routes/public.routes.js';
import { hubBookingRoutes } from '@modules/hub/routes/booking.routes.js';
import { locationRoutes } from '@modules/locations/routes/index.js';
import { integrationsRoutes } from '@modules/integrations/routes/index.js';
import { smsRoutes } from '@modules/sms/routes/index.js';
import { searchRoutes } from '@modules/search/routes/index.js';
import { opsRoutes } from '@modules/ops/routes/index.js';
import { automationRoutes } from '@modules/automation/routes/index.js';
import { systemRoutes } from '@modules/system/routes/index.js';
import { appRoutes } from '@modules/app/routes/index.js';
import { accessRoutes } from '@modules/roles/routes/index.js';
import { organizationRoutes } from '@modules/organization/routes/index.js';
import { franchiseRoutes } from '@modules/franchise/routes/index.js';
import { branchRoutes } from '@modules/branch/routes/index.js';
import { transferRoutes } from '@modules/transfer/routes/index.js';
import { pricingExtensionRoutes } from '@modules/pricing/routes/extension.routes.js';
import { parcelOperationalRoutes } from '@modules/parcel/routes/operational.routes.js';
import { deliveryExtensionRoutes } from '@modules/delivery/routes/extension.routes.js';
import { codExtensionRoutes } from '@modules/cod/routes/extension.routes.js';
import { hubExtensionRoutes } from '@modules/hub/routes/extension.routes.js';
import { vehicleExtensionRoutes } from '@modules/vehicles/routes/extension.routes.js';
import { employeeRoutes, payrollRoutes } from '@modules/hr/routes/index.js';
import { claimExtensionRoutes } from '@modules/claims/routes/extension.routes.js';
import { slaRoutes, fraudRoutes } from '@modules/risk/routes/index.js';
import { inventoryRoutes } from '@modules/inventory/routes/index.js';
import { developerRoutes } from '@modules/developer/routes/index.js';
import {
  auditExtensionRoutes,
  backupRoutes,
  healthAliasRoutes,
  jobRoutes,
  securityRoutes,
  systemOpsRoutes,
} from '@modules/security/routes/index.js';
import { SystemErrorLog } from '@dbmodels/enterprise.models.js';

export async function buildApp() {
  // Tests (and any embedder calling buildApp directly) do not run start(), so
  // wait for the database and its indexes before routes can serve requests.
  // When start() already connected this is a cheap idempotent fast path.
  await connectDatabase();

  const app = Fastify({
    logger: false,
    bodyLimit: 25 * 1024 * 1024,
    requestTimeout: 30000,
    trustProxy: config.isProd,
    // Mobile/web clients frequently append a trailing slash (for example
    // `/address/upazilas/`). Treat `/x` and `/x/` as the same route instead of
    // returning a confusing 404.
    ignoreTrailingSlash: true,
    ignoreDuplicateSlashes: true,
  });

  // Plugins
  await app.register(cors, {
    origin: corsOriginPolicy() as any,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-API-Key',
      'X-Locker-Key',
      'X-Requested-With',
      'Accept',
      'X-Request-Id',
      // Expo/React Native clients identify the app on native builds. Web
      // builds omit these in the client to avoid an unnecessary preflight.
      'X-Client',
      'X-Mobile-App',
    ],
    exposedHeaders: ['X-Request-Id', 'X-Response-Time'],
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
  });

  await app.register(jwt, {
    secret: config.jwt.accessSecret,
    sign: {
      expiresIn: config.jwt.accessExpiresIn,
    },
    verify: {
      extractToken: (request) => {
        return request.headers.authorization?.replace('Bearer ', '');
      },
    },
  });

  await app.register(rateLimit, {
    global: true,
    max: config.rateLimit.max,
    timeWindow: config.rateLimit.windowMs,
    // Keep health checks and static asset probes out of the limiter.
    allowList: (request) => {
      const path = request.url.split('?')[0];
      return path === '/health' || path === '/ready' || path === '/live' || path === '/metrics'
        || path === '/health/live' || path === '/health/ready'
        || path === '/api/v1/health/live' || path === '/api/v1/health/ready';
    },
    // Prefer the API key (merchant integrations) over IP for attribution.
    keyGenerator: (request) => {
      const apiKey = request.headers['x-api-key'];
      if (typeof apiKey === 'string' && apiKey.length > 0) return `key:${apiKey}`;
      return request.ip;
    },
    errorResponseBuilder: () => ({
      success: false,
      message: 'Too many requests',
      code: 'RATE_LIMIT_EXCEEDED',
      timestamp: new Date().toISOString(),
    }),
  });

  await app.register(sensible);
  await app.register(multipart, {
    limits: {
      fileSize: config.upload.maxFileSize,
      files: 1,
      fields: 5,
    },
  });
  // Load shedding is a production safeguard. In development and tests the JIT
  // and module-load spike exceeds the thresholds and would 503 the first
  // requests, so it is only enabled for production deployments.
  if (config.isProd) {
    await app.register(underPressure, {
      maxEventLoopDelay: 1000,
      maxHeapUsedBytes: 500 * 1024 * 1024,
      maxRssBytes: 700 * 1024 * 1024,
      message: 'Service is under heavy load',
      retryAfter: 30,
    });
  }

  if (config.isDev) {
    await app.register(swagger, {
  openapi: {
    info: {
      title: 'Cross Cart Bangladesh API',
      description: 'Enterprise-Grade Courier, Logistics & Supply Chain Management Platform',
      version: '1.0.0',
    },

    tags: [
      { name: 'Auth', description: 'Authentication, OTP, password & session management' },
      { name: 'Users', description: 'User & staff management (admin)' },
      { name: 'Merchants', description: 'Merchant onboarding, pricing, wallets, webhooks, labels' },
      { name: 'Parcels', description: 'Parcel lifecycle, labels, returns, POD, tracking' },
      { name: 'Pickups', description: 'Pickup requests, rider assignment & barcode scan' },
      { name: 'Deliveries', description: 'Delivery assignments, barcode scan, OTP & geo-fence' },
      { name: 'Returns', description: 'Return-to-merchant flow with barcode scan' },
      { name: 'Riders', description: 'Rider profiles, performance, earnings & location' },
      { name: 'Hubs', description: 'Hub operations, manifests & inventory' },
      { name: 'Lockers', description: 'Parcel locker compartments & access' },
      { name: 'Finance', description: 'Settlements, rider COD deposits, invoices & refunds' },
      { name: 'Payments', description: 'Merchant wallet top-ups via payment gateways' },
      { name: 'Reports', description: 'KPIs, reports & CSV exports' },
      { name: 'Pricing', description: 'Global delivery pricing rules & quote calculation' },
      { name: 'Customer Wallet', description: 'Customer wallet balance, top-ups, payments & refunds' },
      { name: 'Hub Bookings', description: 'Hub drop-off slot bookings & pricing' },
      { name: 'Routes', description: 'Delivery route optimization & zone assignment' },
      { name: 'Customers', description: 'Customer portal: addresses, parcels, tracking' },
      { name: 'Notifications', description: 'In-app notifications & templates' },
      { name: 'Support', description: 'Support tickets & messages' },
      { name: 'Settings', description: 'System settings & configuration' },
      { name: 'Audit', description: 'Audit logs' },
      { name: 'Health', description: 'Health & readiness checks' },
      { name: 'Uploads', description: 'Cloudinary file uploads (avatars, logos, documents, proof photos)' },
      { name: 'Maps', description: 'Geocoding, reverse geocoding, routing & service points' },
      { name: 'Webhooks', description: 'Webhook management, delivery & signature verification' },
      { name: 'COD', description: 'Cash on Delivery collection, deposits & settlements' },
      { name: 'Settlement', description: 'Merchant & rider settlements, commissions & invoices' },
      { name: 'SMS', description: 'Transactional SMS delivery, logs & device push tokens' },
      { name: 'Organizations', description: 'Organization hierarchy and financial summary' },
      { name: 'Franchises', description: 'Franchise onboarding, branches, commissions, settlements, ledger & performance' },
      { name: 'Branches', description: 'Branch management, staff, riders, parcels, COD, ledger & working hours' },
      { name: 'Transfers', description: 'Inter-branch and hub parcel transfers with manifests and discrepancy handling' },
      { name: 'Access', description: 'Scoped roles, permission catalog and user-role assignments' },
      { name: 'Employees', description: 'Employee records, documents and branch assignments' },
      { name: 'Payroll', description: 'Payroll generation, approval and payment' },
      { name: 'SLA', description: 'SLA rules, violations and compliance reports' },
      { name: 'Fraud', description: 'Fraud rules, alerts and investigations' },
      { name: 'Inventory', description: 'Parcel supplies stock, adjustments and reconciliation' },
      { name: 'Developer', description: 'Merchant API keys, webhooks and delivery logs' },
      { name: 'Security', description: 'Security events, login attempts and session control' },
      { name: 'Backups', description: 'Backup requests and history' },
      { name: 'Jobs', description: 'Background job status and retries' },
    ],

    servers: [
      {
        url: 'https://cross-cart-local-load-balancer.onrender.com',
        description: 'Production Server',
      },
      {
        url: 'http://localhost:4000',
        description: 'Local Development',
      },
    ],

    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },

    security: [{ bearerAuth: [] }],
  },
});
    await app.register(swaggerUi, {
      routePrefix: '/docs',
    });
  }

  // Middleware — request id + structured access log (pino-http equivalent)
  // + X-Response-Time header for monitoring.
  app.addHook('onRequest', requestContext);
  app.addHook('onRequest', requestStart);
  app.addHook('onSend', responseTimeHeader);
  app.addHook('onResponse', responseLogger);

  // HTTP metrics: in-flight gauge + latency histogram. Route patterns (not
  // raw URLs) are used as labels to keep cardinality bounded.
  app.addHook('onRequest', async (request) => {
    (request as any).__metricsStartedAt = process.hrtime.bigint();
    metrics.addGauge('http_requests_in_flight', 1);
  });
  app.addHook('onResponse', async (request, reply) => {
    metrics.addGauge('http_requests_in_flight', -1);
    const started = (request as any).__metricsStartedAt as bigint | undefined;
    const durationMs = started ? Number(process.hrtime.bigint() - started) / 1e6 : 0;
    const route = (request as any).routeOptions?.url || (request as any).routerPath || 'unmatched';
    metrics.recordHttpRequest(request.method, route, reply.statusCode, durationMs);
  });

  // Capture raw JSON bodies so webhook handlers can verify HMAC signatures
  // over the exact bytes the sender signed.
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (_request, body, done) => {
      const raw = typeof body === 'string' ? body : String(body);
      (_request as any).rawBody = raw;
      if (!raw) {
        const err: any = new Error('Body cannot be empty when content-type is set to application/json');
        err.statusCode = 400;
        done(err, undefined);
        return;
      }
      try {
        done(null, JSON.parse(raw));
      } catch {
        const err: any = new Error('Invalid JSON body');
        err.statusCode = 400;
        done(err, undefined);
      }
    },
  );

  // Error handler — consistent error shape with requestId correlation
  app.setErrorHandler((error: any, request, reply) => {
    logger.error({ error: error.message, stack: error.stack, url: request.url, requestId: request.id }, 'Unhandled error');
    const statusCode = Number(error?.statusCode || error?.status || 500);
    if (statusCode >= 500) {
      void SystemErrorLog.create({
        method: request.method,
        url: request.url,
        statusCode,
        message: error?.message || 'Internal server error',
        stack: error?.stack,
        requestId: request.id,
        userId: (request as any).user?.id,
        metadata: { code: error?.code },
      }).catch(() => undefined);
    }
    handleError(reply, error, request.id);
  });

  // Health check routes
  app.get('/health', {
    schema: {
      tags: ['Health'],
      summary: 'Health check',
      description: 'Basic service health status',
    },
  }, async () => healthCheck());
  app.get('/ready', {
    schema: {
      tags: ['Health'],
      summary: 'Readiness check',
      description: 'Whether the service is ready to accept traffic (DB + Redis)',
    },
  }, async () => {
    const ready = await readinessCheck();
    if (!ready) {
      throw new Error('Service not ready');
    }
    return { status: 'ready', timestamp: new Date().toISOString() };
  });
  app.get('/live', {
    schema: {
      tags: ['Health'],
      summary: 'Liveness check',
      description: 'Whether the process is alive',
    },
  }, async () => {
    return { status: 'alive', timestamp: new Date().toISOString() };
  });

  // Prometheus scrape endpoint. When METRICS_TOKEN is configured, scrapers
  // must send it as a bearer token or X-Metrics-Token header.
  app.get('/metrics', {
    schema: {
      tags: ['Health'],
      summary: 'Prometheus metrics',
      description: 'Prometheus text exposition (HTTP counters, latency histograms, process metrics)',
    },
  }, async (request, reply) => {
    const token = config.monitoring.metricsToken;
    if (token) {
      const header = String(request.headers.authorization || '');
      const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
      const provided = bearer || String(request.headers['x-metrics-token'] || '');
      if (!timingSafeTokenCompare(provided, token)) {
        reply.code(401).type('text/plain').send('Unauthorized');
        return;
      }
    }
    reply.type('text/plain; version=0.0.4; charset=utf-8').send(metrics.render());
  });

  // Health aliases: /health/live, /health/ready and /api/v1/health/*
  await app.register(healthAliasRoutes, { prefix: '/health' });
  await app.register(healthAliasRoutes, { prefix: '/api/v1/health' });

  // Register module routes
  // Routes are served under /api/v1 (and /api/v2 when API_DEFAULT_VERSION=v2).
  // Versioned registration keeps v1 as the stable default; v2 shares the same
  // handlers so existing clients keep working while new versions can be added.
  await app.register(authRoutes, { prefix: '/api/v1/auth' });
  await app.register(userRoutes, { prefix: '/api/v1/users' });
  await app.register(merchantRoutes, { prefix: '/api/v1/merchants' });
  await app.register(publicParcelRoutes, { prefix: '/api/v1/parcels' });
  await app.register(parcelOperationalRoutes, { prefix: '/api/v1/parcels' });
  await app.register(parcelOperationalRoutes, { prefix: '/api/v1/parcel' });
  await app.register(parcelRoutes, { prefix: '/api/v1/parcels' });
  await app.register(riderRoutes, { prefix: '/api/v1/riders' });
  await app.register(attendanceRoutes, { prefix: '/api/v1/attendance' });
  await app.register(pickupRoutes, { prefix: '/api/v1/pickups' });
  await app.register(deliveryExtensionRoutes, { prefix: '/api/v1/deliveries' });
  await app.register(deliveryExtensionRoutes, { prefix: '/api/v1/delivery' });
  await app.register(deliveryRoutes, { prefix: '/api/v1/deliveries' });
  await app.register(hubExtensionRoutes, { prefix: '/api/v1/hubs' });
  await app.register(hubExtensionRoutes, { prefix: '/api/v1/hub' });
  await app.register(hubRoutes, { prefix: '/api/v1/hubs' });
  await app.register(lockerRoutes, { prefix: '/api/v1/lockers' });
  await app.register(lockerKioskRoutes, { prefix: '/api/v1/locker-kiosk' });
  await app.register(lockerBookingRoutes, { prefix: '/api/v1/locker-bookings' });
  await app.register(lockerPaymentRoutes, { prefix: '/api/v1/locker-payments' });
  await app.register(financeRoutes, { prefix: '/api/v1/finance' });
  await app.register(supportRoutes, { prefix: '/api/v1/support' });
  await app.register(notificationRoutes, { prefix: '/api/v1/notifications' });
  await app.register(reportingRoutes, { prefix: '/api/v1/reports' });
  await app.register(pricingExtensionRoutes, { prefix: '/api/v1/pricing' });
  await app.register(pricingRoutes, { prefix: '/api/v1/pricing' });
  await app.register(pricingGovernanceRoutes, { prefix: '/api/v1/pricing-governance' });
  await app.register(routeRoutes, { prefix: '/api/v1/routes' });
  await app.register(customerRoutes, { prefix: '/api/v1/customer' });
  await app.register(publicSettingsRoutes, { prefix: '/api/v1/settings' });
  await app.register(settingsRoutes, { prefix: '/api/v1/settings' });
  await app.register(auditExtensionRoutes, { prefix: '/api/v1/audit' });
  await app.register(auditRoutes, { prefix: '/api/v1/audit' });
  await app.register(returnsRoutes, { prefix: '/api/v1/returns' });
  await app.register(claimExtensionRoutes, { prefix: '/api/v1/claims' });
  await app.register(claimsRoutes, { prefix: '/api/v1/claims' });
  await app.register(vehicleExtensionRoutes, { prefix: '/api/v1/vehicles' });
  await app.register(vehiclesRoutes, { prefix: '/api/v1/vehicles' });
  await app.register(contractsRoutes, { prefix: '/api/v1/contracts' });
  await app.register(paymentsRoutes, { prefix: '/api/v1/payments' });
  await app.register(uploadRoutes, { prefix: '/api/v1/uploads' });
  await app.register(localUploadRoutes, { prefix: '/uploads' });
  await app.register(publicSiteRoutes, { prefix: '/api/v1/public' });
  await app.register(adminSiteRoutes, { prefix: '/api/v1/site' });
  await app.register(publicAddressRoutes, { prefix: '/api/v1/address' });
  await app.register(addressRoutes, { prefix: '/api/v1/address' });
  await app.register(webhookRoutes, { prefix: '/api/v1/webhooks' });
  await app.register(codExtensionRoutes, { prefix: '/api/v1/cod' });
  await app.register(codRoutes, { prefix: '/api/v1/cod' });
  await app.register(settlementRoutes, { prefix: '/api/v1/settlements' });
  await app.register(exceptionRoutes, { prefix: '/api/v1/exceptions' });
  await app.register(pickupShopRoutes, { prefix: '/api/v1/pickup-shops' });
  await app.register(mapsRoutes, { prefix: '/api/v1/maps' });
  await app.register(riderTrackingRoutes, { prefix: '/api/v1/rider/tracking' });
  await app.register(adminTrackingRoutes, { prefix: '/api/v1/admin/tracking' });
  await app.register(walletRoutes, { prefix: '/api/v1/customer/wallet' });
  await app.register(audiencePricingRoutes, { prefix: '/api/v1/pricing' });
  // Public price checker (no auth) — must stay outside the authenticated
  // pricing plugin above.
  await app.register(publicPricingRoutes, { prefix: '/api/v1/public/pricing' });
  await app.register(hubBookingRoutes, { prefix: '/api/v1/hub-bookings' });
  await app.register(locationRoutes, { prefix: '/api/v1/locations' });
  await app.register(integrationsRoutes, { prefix: '/api/v1/integrations' });
  await app.register(smsRoutes, { prefix: '/api/v1/sms' });
  await app.register(searchRoutes, { prefix: '/api/v1/search' });
  await app.register(opsRoutes, { prefix: '/api/v1/ops' });
  await app.register(automationRoutes, { prefix: '/api/v1/automations' });
  await app.register(systemRoutes, { prefix: '/api/v1/system' });
  await app.register(appRoutes, { prefix: '/api/v1/app' });

  // Enterprise network, access, back-office and security modules.
  await app.register(accessRoutes, { prefix: '/api/v1' });
  await app.register(organizationRoutes, { prefix: '/api/v1/organizations' });
  await app.register(franchiseRoutes, { prefix: '/api/v1/franchises' });
  await app.register(branchRoutes, { prefix: '/api/v1/branches' });
  await app.register(transferRoutes, { prefix: '/api/v1/transfers' });
  await app.register(employeeRoutes, { prefix: '/api/v1/employees' });
  await app.register(payrollRoutes, { prefix: '/api/v1/payroll' });
  await app.register(slaRoutes, { prefix: '/api/v1/sla' });
  await app.register(fraudRoutes, { prefix: '/api/v1/fraud' });
  await app.register(inventoryRoutes, { prefix: '/api/v1/inventory' });
  await app.register(developerRoutes, { prefix: '/api/v1/developer' });
  await app.register(securityRoutes, { prefix: '/api/v1/security' });
  await app.register(backupRoutes, { prefix: '/api/v1/backups' });
  await app.register(jobRoutes, { prefix: '/api/v1/jobs' });
  await app.register(systemOpsRoutes, { prefix: '/api/v1/system' });

  // AuthService signs tokens through the app's @fastify/jwt instance. Expose
  // the built app so tests that call buildApp() directly (and the production
  // start path) can sign/verify with the same configuration.
  (globalThis as any).__fastify = app;

  return app;
}

let activeApp: Awaited<ReturnType<typeof buildApp>> | null = null;
let shuttingDown = false;
let trackingRetentionTimer: NodeJS.Timeout | null = null;

async function start() {
  try {
    await connectDatabase();
    await connectRedis();

    // Boot migrations (idempotent + fault-tolerant): legacy index surgery
    // (ApiKey sparse key_1, Parcel duplicate-order backstop, active
    // DeliveryAssignment guard) and the API-key hash backfill. A failed
    // step is logged and never prevents the server from starting.
    const migrationReport = await runBootMigrations();
    if (Object.keys(migrationReport).length > 0) {
      logger.info(migrationReport, 'Boot migrations completed');
    }

    const app = await buildApp();
    activeApp = app;
    (globalThis as any).__fastify = app;

    // Register processors/workers before accepting traffic so a request can
    // never enqueue work that has no consumer.
    await startWorkers();
    initDispatchers();
    initSocket(app);
    // Wire automation retry/run handlers before the scheduler can fire them.
    registerAutomationRunners();

    await app.listen({ port: config.port, host: config.host });
    scheduler.start();

    // Rider location retention/archival sweep (TTL index remains the fallback).
    trackingRetentionTimer = setInterval(() => {
      void riderTrackingService
        .archiveAndCleanupExpiredLocations()
        .then((result) => {
          if (result.archived > 0 || result.deleted > 0) {
            logger.info(result, 'Rider location retention cleanup completed');
          }
        })
        .catch((error: any) => logger.warn({ err: error?.message }, 'Rider location retention cleanup failed'));
    }, 60 * 60 * 1000);
    trackingRetentionTimer.unref?.();

    logger.info({ port: config.port, env: config.nodeEnv }, 'Server started');
  } catch (error: any) {
    logger.error({ err: error, message: error?.message }, 'Failed to start server');
    process.exit(1);
  }
}

/**
 * Ordered graceful shutdown: stop scheduling, drain HTTP, stop sockets and
 * queue workers, flush metrics, then release DB/Redis handles. A hard timeout
 * prevents a stuck connection from keeping a dying container alive.
 */
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, 'Shutting down...');
  const hardTimeout = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 30_000);
  hardTimeout.unref?.();

  try {
    await scheduler.stop();
    if (activeApp) {
      await activeApp.close();
      activeApp = null;
    }
    if (trackingRetentionTimer) {
      clearInterval(trackingRetentionTimer);
      trackingRetentionTimer = null;
    }
    await closeSocket();
    await stopWorkers();
    await closeQueues();
    metrics.destroy();
    await disconnectDatabase();
    await disconnectRedis();
  } catch (error: any) {
    logger.error({ error: error?.message }, 'Error during graceful shutdown');
  } finally {
    clearTimeout(hardTimeout);
    logger.info('Shutdown complete');
    process.exit(0);
  }
}

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (error) => {
  logger.error({ error: error.message, stack: error.stack }, 'Uncaught exception');
});

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

if (config.nodeEnv === 'test') {
  // Integration tests import buildApp() directly. They still need the
  // configured database (MONGODB_URI=memory), but must not open an HTTP
  // listener, start queue workers or run scheduler timers.
  void connectDatabase().catch((error: any) => {
    logger.error({ error: error?.message }, 'Test database connection failed');
  });
} else {
  start();
}
