import { BadRequestError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';
import { resolveIntegrationReports } from '@infra/sandbox/integration-mode.js';
import { SANDBOX_CHANNELS, SandboxMessage } from '@infra/sandbox/sandbox-message.model.js';

interface OutboxRow {
  _id: string;
  channel: string;
  to: string;
  subject?: string;
  body: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
}

function toOutboxView(row: OutboxRow) {
  return {
    id: row._id,
    channel: row.channel,
    to: row.to,
    subject: row.subject,
    body: row.body,
    meta: row.meta ?? {},
    createdAt: row.createdAt,
  };
}

export const systemService = {
  /** Modes are computed from the current env on every call, never stored. */
  integrations() {
    return { integrations: resolveIntegrationReports() };
  },

  async listSandboxOutbox(query: Record<string, any>) {
    const filter: Record<string, unknown> = {};
    if (query.channel) {
      const channel = String(query.channel).toLowerCase();
      if (!(SANDBOX_CHANNELS as readonly string[]).includes(channel)) {
        throw new BadRequestError(`channel must be one of ${SANDBOX_CHANNELS.join(', ')}`);
      }
      filter.channel = channel;
    }

    const { page, limit, skip } = parsePagination(query);
    const [rows, total] = await Promise.all([
      SandboxMessage.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      SandboxMessage.countDocuments(filter),
    ]);

    return {
      data: (rows as unknown as OutboxRow[]).map(toOutboxView),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  },

  async clearSandboxOutbox() {
    const result = await SandboxMessage.deleteMany({});
    return { deleted: result.deletedCount ?? 0 };
  },
};
