import { FastifyRequest, FastifyReply } from 'fastify';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { AuthUser } from '@core/types/index.js';
import { integrationConnectionService } from '../services/connections.service.js';
import { courierAdapterService } from '../couriers/courier.service.js';

/**
 * Controller for the integrations module. Every handler authorizes through the
 * route preHandlers (authenticate + authorize) and the service-level ownership
 * guards (merchant scoping), mirroring the other modules of this codebase.
 */

export class IntegrationsController {
  /** POST /integrations/shopify — merchant-only. */
  async connectShopify(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = (request.body || {}) as Record<string, any>;
    const connection = await integrationConnectionService.connect(
      {
        provider: 'SHOPIFY',
        storeUrl: body.storeUrl,
        accessToken: body.accessToken,
        ...(body.webhookSecret ? { webhookSecret: body.webhookSecret } : {}),
      },
      request.user as AuthUser,
    );
    sendCreated(reply, sanitizeConnection(connection), 'Shopify store connected');
  }

  /** POST /integrations/woocommerce — merchant-only. */
  async connectWooCommerce(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const body = (request.body || {}) as Record<string, any>;
    const connection = await integrationConnectionService.connect(
      {
        provider: 'WOOCOMMERCE',
        storeUrl: body.storeUrl,
        accessToken: body.consumerKey,
        consumerSecret: body.consumerSecret,
        ...(body.webhookSecret ? { webhookSecret: body.webhookSecret } : {}),
      },
      request.user as AuthUser,
    );
    sendCreated(reply, sanitizeConnection(connection), 'WooCommerce store connected');
  }

  /** GET /integrations — merchant's own connections. */
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const connections = await integrationConnectionService.listOwn(request.user as AuthUser);
    sendSuccess(reply, connections.map(sanitizeConnection));
  }

  /** GET /integrations/admin — ADMIN/SUPER_ADMIN listing (paginated). */
  async adminList(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await integrationConnectionService.listAll(request.query as Record<string, any>);
    sendPaginated(reply, result.data.map(sanitizeConnection), result.meta as any);
  }

  /** GET /integrations/:id — one connection (owner/admin). */
  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const connection = await integrationConnectionService.getByIdForUser(id, request.user as AuthUser);
    sendSuccess(reply, sanitizeConnection(connection));
  }

  /** DELETE /integrations/:id — owner/admin. */
  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await integrationConnectionService.remove(id, request.user as AuthUser);
    sendSuccess(reply, { id, deleted: true }, 'Connection deleted');
  }

  /** POST /integrations/:id/sync — manual trigger (owner/admin). */
  async sync(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const connection = await integrationConnectionService.getByIdForUser(id, request.user as AuthUser);
    const result = await integrationConnectionService.runSync(connection);
    sendSuccess(reply, { connectionId: id, ...result }, 'Sync finished');
  }

  /** GET /integrations/:id/sync-logs — owner/admin, paginated. */
  async syncLogs(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const connection = await integrationConnectionService.getByIdForUser(id, request.user as AuthUser);
    const result = await integrationConnectionService.listSyncLogs(connection, request.query as Record<string, any>);
    sendPaginated(reply, result.data, result.meta as any);
  }

  // ---- courier bookings -------------------------------------------------

  /** POST /integrations/couriers/:provider/book { parcelId }. */
  async bookCourier(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { provider } = request.params as { provider: string };
    const parcelId = String((request.body as any)?.parcelId || '');
    const link = await courierAdapterService.book(provider, parcelId, request.user as AuthUser);
    sendCreated(reply, link, 'Courier booking created');
  }

  /** POST /integrations/couriers/:provider/status { parcelId }. */
  async courierStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { provider } = request.params as { provider: string };
    const parcelId = String((request.body as any)?.parcelId || '');
    const result = await courierAdapterService.status(provider, parcelId, request.user as AuthUser);
    sendSuccess(reply, result, 'Courier status refreshed');
  }

  /** GET /integrations/couriers/links?parcelId= — link list (paginated). */
  async courierLinks(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = (request.query || {}) as Record<string, any>;
    const parcelId = String(query.parcelId || '');
    const result = await courierAdapterService.links(parcelId, request.user as AuthUser, query);
    sendPaginated(reply, result.data, result.meta as any);
  }

  /** GET /integrations/couriers/providers — configuration matrix for the UI. */
  async courierProviders(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    sendSuccess(reply, {
      PATHAO: courierAdapterService.courierConfigured('PATHAO'),
      STEADFAST: courierAdapterService.courierConfigured('STEADFAST'),
      REDX: courierAdapterService.courierConfigured('REDX'),
    });
  }
}

/** Strip the encrypted credential fields before any response leaves. */
export function sanitizeConnection(connection: any): Record<string, any> {
  if (!connection || typeof connection !== 'object') return connection;
  const { accessTokenEnc, consumerSecretEnc, webhookSecret, ...rest } = connection;
  return rest;
}
