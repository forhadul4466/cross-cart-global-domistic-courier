import { FastifyRequest, FastifyReply } from 'fastify';
import { HubService } from '../services/hub.service.js';
import { ManifestService } from '../submodules/manifest/services/manifest.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { ForbiddenError } from '@core/errors/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { scanCaptureService } from '../services/scan-capture.service.js';

const hubService = new HubService();
const manifestService = new ManifestService();

export class HubController {
  /**
   * Hub managers/operators may only act on their own hub. Admin and support
   * roles are not hub-scoped.
   */
  private assertHubScope(hubId: string, user: AuthUser): void {
    if ([UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(user.role) && user.hubId) {
      if (String(user.hubId) !== String(hubId)) {
        throw new ForbiddenError('Access denied to this hub');
      }
    }
  }
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await hubService.create(request.body as any, request.user!);
    sendCreated(reply, data, 'Hub created');
  }
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await hubService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }
  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const hub = await hubService.getById(id);
    sendSuccess(reply, hub);
  }
  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const hub = await hubService.update(id, request.body as any);
    sendSuccess(reply, hub, 'Hub updated');
  }
  async remove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const result = await hubService.remove(id);
    sendSuccess(reply, result, 'Hub deleted');
  }
  async scanInbound(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const data = await hubService.scanInbound(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Inbound scanned');
  }
  async scanOutbound(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const data = await hubService.scanOutbound(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Outbound scanned');
  }

  async createScanCapture(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const result = await scanCaptureService.record(id, request.body as any, request.user!);
    if (result.duplicate) sendSuccess(reply, result, 'Scan photo already saved');
    else sendCreated(reply, result, 'Scan photo saved');
  }

  async listScanCaptures(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const { parcelIds = '' } = (request.query || {}) as { parcelIds?: string };
    this.assertHubScope(id, request.user!);
    const rows = await scanCaptureService.listForParcels(id, parcelIds.split(','));
    sendSuccess(reply, rows);
  }
  async getInventory(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const inventory = await hubService.getInventory(id);
    sendSuccess(reply, inventory);
  }
  async getStats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const stats = await hubService.getStats(id);
    sendSuccess(reply, stats);
  }
  async getScans(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const result = await hubService.getScans(id, request.query as any);
    sendPaginated(reply, result.data, result.meta);
  }
  async sortParcels(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const data = await hubService.sortParcels(id, request.body as any, request.user!);
    sendSuccess(reply, data, 'Parcels sorted');
  }
  async getCodSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    const summary = await hubService.getCodSummary(id);
    sendSuccess(reply, summary);
  }
  async listManifests(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await manifestService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }
  /**
   * Manifest destination hubs. The general /hubs list is hub-scoped for hub
   * staff (they only ever see their own hub), which would leave the Create
   * Manifest destination dropdown empty — this endpoint serves exactly the
   * destination choices a manifest needs.
   */
  async listTransferDestinations(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const user = request.user!;
    const query = request.query as { excludeHubId?: string };
    const excludeHubId = query?.excludeHubId || user.hubId || '';
    const hubs = await hubService.listTransferDestinations(excludeHubId);
    sendSuccess(reply, hubs.map((h: any) => ({ ...h, id: h._id })), 'Destination hubs');
  }
  async createManifest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    this.assertHubScope(id, request.user!);
    // The source hub is the hub in the URL, never a client-supplied value.
    const data = await manifestService.create(
      { ...(request.body as any), sourceHubId: id },
      request.user!,
    );
    sendCreated(reply, data, 'Manifest created');
  }
  async getManifest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { manifestId } = request.params as { manifestId: string };
    const manifest = await manifestService.getById(manifestId, request.user!);
    sendSuccess(reply, manifest);
  }
  async dispatchManifest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { manifestId } = request.params as { manifestId: string };
    const data = await manifestService.dispatch(manifestId, request.body as any, request.user!);
    sendSuccess(reply, data, 'Manifest dispatched');
  }
  async receiveManifest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { manifestId } = request.params as { manifestId: string };
    const data = await manifestService.receive(manifestId, request.body as any, request.user!);
    sendSuccess(reply, data, 'Manifest received');
  }
  async verifyManifest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { manifestId } = request.params as { manifestId: string };
    const data = await manifestService.verify(manifestId, request.user!);
    sendSuccess(reply, data, 'Manifest verified');
  }
}
