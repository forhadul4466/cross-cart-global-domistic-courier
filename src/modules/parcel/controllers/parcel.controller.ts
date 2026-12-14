import { FastifyRequest, FastifyReply } from 'fastify';
import { ParcelService } from '../services/parcel.service.js';
import { scanCaptureService } from '@modules/hub/services/scan-capture.service.js';
import { TrackingService } from '../submodules/tracking/services/tracking.service.js';
import { sendSuccess, sendCreated, sendPaginated } from '@core/utils/response.js';
import { BadRequestError } from '@core/errors/index.js';

const parcelService = new ParcelService();
const trackingService = new TrackingService();

export class ParcelController {
  async create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await parcelService.create(request.body as any, request.user!);
    sendCreated(reply, data, 'Parcel created');
  }

  async bulkCreate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const items = request.body as any[];
    const result = await parcelService.bulkCreate(items, request.user!);
    sendCreated(reply, result, `${result.created} parcels created`);
  }

  async bulkCreateFile(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    let buffer: Buffer | null = null;
    let filename = '';
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'file') {
        buffer = await part.toBuffer();
        filename = part.filename || '';
        break;
      }
    }
    if (!buffer || buffer.length === 0) throw new BadRequestError('No file uploaded');
    const result = await parcelService.bulkCreateFromFile(buffer, filename, request.user!);
    sendCreated(reply, result, `${result.created} parcels created from file`);
  }

  async downloadBulkTemplate(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const buffer = await parcelService.buildBulkTemplate();
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', 'attachment; filename="crosscart-parcel-import-template.xlsx"')
      .send(buffer);
  }

  async myDeliveries(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await parcelService.myDeliveries(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }

  async receiverHistory(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = request.query as { phone?: string; name?: string; limit?: string };
    const data = await parcelService.receiverHistory(String(query.phone || ''), {
      name: query.name,
      limit: query.limit ? Number(query.limit) : undefined,
    });
    sendSuccess(reply, data);
  }

  async getById(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const parcel = await parcelService.getById(id, request.user!);
    sendSuccess(reply, parcel);
  }

  async getLive(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const parcel: any = await parcelService.getById(id, request.user!);
    sendSuccess(reply, {
      parcelId: id,
      trackingNumber: parcel.trackingNumber,
      status: parcel.status,
      store: parcel.store ?? null,
      pickupLocation: parcel.pickupLocation ?? null,
      dropoffLocation: parcel.dropoffLocation ?? null,
      riderLocation: parcel.riderLocation ?? null,
      rider: parcel.rider
        ? {
            id: parcel.rider.id,
            name: parcel.rider.name,
            phone: parcel.rider.phone,
            status: parcel.rider.status,
          }
        : null,
      deliveryProof: parcel.deliveryProof ?? null,
      updatedAt: new Date().toISOString(),
    });
  }

  async getByTracking(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { trackingNumber } = request.params as { trackingNumber: string };
    const parcel = await parcelService.getByTracking(trackingNumber);
    sendSuccess(reply, parcel);
  }

  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await parcelService.list(request.query as any, request.user!);
    sendPaginated(reply, result.data, result.meta);
  }

  async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const parcel = await parcelService.update(id, request.body as any, request.user!);
    sendSuccess(reply, parcel, 'Parcel updated');
  }

  async getDeliveryOptions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const data = await parcelService.getDeliveryOptions(id, request.user!);
    sendSuccess(reply, data);
  }

  async updateDeliveryOptions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const parcel = await parcelService.updateDeliveryOptions(id, request.body as any, request.user!);
    sendSuccess(reply, parcel, 'Delivery options updated');
  }

  async updateStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await parcelService.updateStatus(id, request.body as any, request.user!);
    sendSuccess(reply, result, 'Parcel status updated');
  }

  async updatePriority(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await parcelService.updatePriority(id, request.body as any, request.user!);
    sendSuccess(reply, result, 'Parcel priority updated');
  }

  async cancel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const parcel = await parcelService.cancel(id, request.user!);
    sendSuccess(reply, parcel, 'Parcel cancelled');
  }

  async requestReturn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await parcelService.requestReturn(id, request.body as any, request.user!);
    sendSuccess(reply, result, 'Return requested');
  }

  async getTracking(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { trackingNumber } = request.params as { trackingNumber: string };
    const tracking = await trackingService.getTrackingByNumber(trackingNumber);
    sendSuccess(reply, tracking);
  }

  async getTimeline(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { trackingNumber } = request.params as { trackingNumber: string };
    const timeline = await trackingService.getTimeline(trackingNumber);
    sendSuccess(reply, timeline);
  }

  async getScanHistory(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    // Enforce the same tenant/ownership boundary as getById before exposing scans.
    await parcelService.getById(id, request.user!);
    const history = await trackingService.getScanHistory(id);
    sendSuccess(reply, history);
  }

  async getScanCaptures(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await parcelService.getById(id, request.user!);
    const captures = await scanCaptureService.listForParcel(id);
    sendSuccess(reply, captures);
  }

  async getActivity(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await parcelService.getById(id, request.user!);
    const activity = await trackingService.getActivity(id);
    sendSuccess(reply, activity);
  }

  async getParcelTimeline(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    await parcelService.getById(id, request.user!);
    const timeline = await trackingService.getParcelTimeline(id);
    sendSuccess(reply, timeline);
  }

  async mergeParcels(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await parcelService.merge(request.body as any, request.user!);
    sendSuccess(reply, result, 'Parcels merged');
  }

  async splitParcel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const result = await parcelService.split(id, request.body as any, request.user!);
    sendCreated(reply, result, 'Parcel split');
  }

  async generateLabel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const label = await parcelService.generateLabel(id, request.user!);
    sendSuccess(reply, label);
  }

  async bulkLabels(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await parcelService.bulkLabels((request.body as any)?.parcelIds, request.user!);
    sendSuccess(reply, data, `${data.count} labels generated`);
  }

  async getInvoice(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const { format } = (request.query || {}) as { format?: string };
    const invoice = await parcelService.getBookingInvoice(id, request.user!, format);
    if (invoice.format === 'pdf' && invoice.pdf) {
      reply.type('application/pdf').send(Buffer.from(invoice.pdf));
      return;
    }
    sendSuccess(reply, { trackingNumber: invoice.trackingNumber, format: 'html', html: invoice.html });
  }

  async bulkInvoices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await parcelService.getBookingInvoicesBulk((request.body as any)?.parcelIds, request.user!);
    sendSuccess(reply, result, `${result.count} invoices generated`);
  }

  async getPod(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    const pod = await parcelService.getPod(id, request.user!);
    sendSuccess(reply, pod);
  }

  async getReview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { trackingNumber } = request.params as { trackingNumber: string };
    const review = await parcelService.getReviewByTracking(trackingNumber);
    sendSuccess(reply, review);
  }

  async submitReview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { trackingNumber } = request.params as { trackingNumber: string };
    const body = request.body as any;
    const review = await parcelService.submitReview(trackingNumber, body);
    sendSuccess(reply, review, 'Review submitted successfully');
  }

  async getDeliveryStats(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const stats = await parcelService.getDeliveryStats(request.query as any, request.user!);
    sendSuccess(reply, stats);
  }
}
