/**
 * Behavioural tests for Phase 2/3 platform features that require persistence:
 * merchant staff scoping, rider attendance, notification preferences, support
 * SLA, scheduled reports, the transactional outbox and append-only audit logs.
 *
 * Uses the configured in-memory MongoDB (MONGODB_URI=memory in tests/setup.ts).
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../../src/infrastructure/database/mongoose';
import {
  AuditLog,
  Notification,
  OutboxEvent,
  Report,
  Rider,
  RiderAttendance,
  SupportTicket,
  User,
  UserPermission,
} from '../../../src/infrastructure/database/models/index';
import { AuditAction, UserRole } from '../../../src/core/types/index';
import { ROLE_PERMISSIONS } from '../../../src/core/constants/index';
import { MerchantService } from '../../../src/modules/merchant/services/merchant.service';
import { RiderService } from '../../../src/modules/rider/services/rider.service';
import { NotificationService } from '../../../src/modules/notification/services/notification.service';
import { SupportService, computeSlaDeadlines } from '../../../src/modules/support/services/support.service';
import { ReportingService } from '../../../src/modules/reporting/services/reporting.service';
import { outboxService } from '../../../src/core/infrastructure/outbox/outbox.service';

const merchantService = new MerchantService();
const riderService = new RiderService();
const notificationService = new NotificationService();
const supportService = new SupportService();
const reportingService = new ReportingService();

const actor = (overrides: Record<string, any> = {}) => ({
  id: '00000000-0000-4000-8000-000000000001',
  role: UserRole.MERCHANT,
  permissions: [],
  ...overrides,
});

let phoneSeq = 0;
function nextPhone(): string {
  phoneSeq += 1;
  return `+88017${String(10000000 + phoneSeq).slice(-8)}`;
}

beforeAll(async () => {
  await connectDatabase();
}, 60000);

afterAll(async () => {
  await disconnectDatabase();
}, 60000);

beforeEach(async () => {
  await Promise.all([
    OutboxEvent.deleteMany({}),
    Report.deleteMany({}),
    SupportTicket.deleteMany({}),
    RiderAttendance.deleteMany({}),
    Rider.deleteMany({}),
    UserPermission.deleteMany({}),
    User.deleteMany({}),
    Notification.deleteMany({}),
  ]);
  // Audit log middleware intentionally blocks deleteMany; clean up natively.
  await AuditLog.collection.deleteMany({});
});

describe('transactional outbox', () => {
  it('durably stores, claims and publishes an event', async () => {
    await outboxService.enqueue({
      eventName: 'test.something_happened',
      aggregateId: 'aggregate-1',
      aggregateType: 'test',
      payload: { ok: true },
      occurredAt: new Date(),
    });

    expect(await outboxService.stats()).toMatchObject({ PENDING: 1 });

    const published = await outboxService.dispatchPending(10);
    expect(published).toBe(1);

    const stats = await outboxService.stats();
    expect(stats.PUBLISHED).toBe(1);
    expect(stats.PENDING).toBeUndefined();

    const row: any = await OutboxEvent.findOne({ eventName: 'test.something_happened' }).lean();
    expect(row.publishedAt).toBeInstanceOf(Date);
    expect(row.attempts).toBe(1);
  });

  it('expires published events via a TTL index', async () => {
    const indexes = await OutboxEvent.collection.indexes();
    expect(indexes.some((index: any) => index.key?.publishedAt === 1 && index.expireAfterSeconds >= 0)).toBe(true);
  });
});

describe('append-only audit trail', () => {
  it('allows inserts but rejects updates and deletes', async () => {
    const log = await AuditLog.create({
      action: AuditAction.LOGIN,
      actorId: actor().id,
      actorRole: UserRole.MERCHANT,
      resourceType: 'session',
      resourceId: 'resource-1',
    });

    await expect(
      AuditLog.updateOne({ _id: (log as any)._id }, { $set: { action: AuditAction.LOGOUT } }),
    ).rejects.toThrow(/append-only/i);
    await expect(AuditLog.deleteMany({ _id: (log as any)._id })).rejects.toThrow(/append-only/i);

    const stored: any = await AuditLog.findById((log as any)._id).lean();
    expect(stored.action).toBe(AuditAction.LOGIN);
  });
});

describe('merchant staff scoping', () => {
  it('creates staff under the merchant, lists per tenant and revokes access', async () => {
    const owner = actor();
    const merchantId = 'merchant-a';
    const validPermission = ROLE_PERMISSIONS[UserRole.MERCHANT_STAFF][0];

    const staff: any = await merchantService.createStaff(
      merchantId,
      {
        fullName: 'Staff One',
        phone: nextPhone(),
        password: 'strong-password',
        permissions: [validPermission],
      },
      owner,
    );
    expect(staff.role).toBe(UserRole.MERCHANT_STAFF);
    expect(staff.permissions).toEqual([validPermission]);

    const own = await merchantService.listStaff(merchantId);
    expect(own).toHaveLength(1);
    expect(own[0].id).toBe(staff.id);

    // Another merchant can never see or modify the staff member.
    expect(await merchantService.listStaff('merchant-b')).toHaveLength(0);
    await expect(
      merchantService.deleteStaff('merchant-b', staff.id, owner),
    ).rejects.toThrow(/not found/i);

    await merchantService.updateStaff(
      merchantId,
      staff.id,
      { isActive: false, permissions: [validPermission] },
      owner,
    );
    const disabled: any = await User.findById(staff.id).lean();
    expect(disabled.isActive).toBe(false);
    expect(await UserPermission.countDocuments({ userId: staff.id })).toBe(1);
  });

  it('rejects permissions outside the merchant-staff allowlist', async () => {
    await expect(
      merchantService.createStaff(
        'merchant-a',
        {
          fullName: 'Bad Staff',
          phone: nextPhone(),
          password: 'strong-password',
          permissions: ['settings:update'],
        },
        actor(),
      ),
    ).rejects.toThrow(/invalid staff permission/i);
  });
});

describe('rider attendance', () => {
  it('checks in, prevents duplicate check-ins and records a summary', async () => {
    const user: any = await User.create({
      fullName: 'Rider One',
      phone: nextPhone(),
      role: UserRole.RIDER,
      isActive: true,
    });

    const date = new Date('2026-02-10T00:00:00.000Z');
    const first = await riderService.checkIn(user._id, { date: date.toISOString(), location: 'Hub A' });
    expect(first.status).toBe('PRESENT');

    await expect(
      riderService.checkIn(user._id, { date: date.toISOString() }),
    ).rejects.toThrow(/already checked in/i);

    await riderService.checkOut(user._id, { date: date.toISOString(), location: 'Hub A' });

    const summary = await riderService.getMyAttendanceSummary(user._id, {
      fromDate: '2026-02-01T00:00:00.000Z',
      toDate: '2026-02-28T23:59:59.999Z',
    });
    expect(summary.completedDays).toBe(1);
    expect(summary.presentDays).toBe(1);
    expect(summary.attendanceRate).toBeGreaterThan(0);
  });
});

describe('notification preferences', () => {
  it('defaults to all channels and persists updates', async () => {
    const user: any = await User.create({
      fullName: 'Pref User',
      phone: nextPhone(),
      role: UserRole.CUSTOMER,
      isActive: true,
    });

    const defaults = await notificationService.getPreferences(user._id);
    expect(defaults.email).toBe(true);
    expect(defaults.sms).toBe(true);

    const updated = await notificationService.updatePreferences(user._id, {
      email: false,
      push: false,
      quietHours: { enabled: true, start: '22:00', end: '07:00' },
    });
    expect(updated.email).toBe(false);
    expect(updated.push).toBe(false);
    expect(updated.sms).toBe(true);
    expect(updated.quietHours).toEqual({ enabled: true, start: '22:00', end: '07:00' });

    await expect(
      notificationService.updatePreferences(user._id, { quietHours: { start: '25:99' } }),
    ).rejects.toThrow(/HH:mm/i);
  });
});

describe('support SLA clock', () => {
  it('sets deadlines on creation and persists breaches for overdue tickets', async () => {
    const ticket: any = await supportService.createTicket(
      {
        subject: 'Parcel delayed',
        description: 'Where is my parcel?',
        category: 'DELIVERY',
        priority: 'URGENT',
      },
      actor({ id: 'customer-1', role: UserRole.CUSTOMER }),
    );

    expect(ticket.slaResponseDueAt).toBeInstanceOf(Date);
    expect(ticket.slaResolutionDueAt).toBeInstanceOf(Date);
    expect(ticket.slaBreached).toBe(false);

    await SupportTicket.updateOne(
      { _id: ticket.id },
      { $set: { slaResolutionDueAt: new Date(Date.now() - 60_000) } },
    );
    const updated = await supportService.markSlaBreaches();
    expect(updated).toBeGreaterThanOrEqual(1);

    const stored: any = await SupportTicket.findById(ticket.id).lean();
    expect(stored.slaBreached).toBe(true);

    const overview = await supportService.getSlaOverview();
    expect(overview.breached).toBeGreaterThanOrEqual(1);
    expect(overview.totalOpen).toBeGreaterThanOrEqual(1);
  });
});

describe('scheduled reports', () => {
  it('claims due schedules and writes a completed report row', async () => {
    const schedule: any = await reportingService.createScheduledReport(
      { name: 'Daily parcels', type: 'PARCEL', frequency: 'DAILY' },
      actor({ id: 'admin-1', role: UserRole.ADMIN }),
    );
    expect(schedule.scheduled).toBe(true);
    expect(schedule.nextRunAt).toBeInstanceOf(Date);

    await Report.updateOne({ _id: schedule.id }, { $set: { nextRunAt: new Date(Date.now() - 60_000) } });
    const executed = await reportingService.runDueScheduledReports();
    expect(executed).toBe(1);

    const completed = await Report.find({ scheduled: false, 'params.scheduleId': String(schedule.id) }).lean();
    expect(completed).toHaveLength(1);
    expect(completed[0].status).toBe('COMPLETED');

    const refreshed: any = await Report.findById(schedule.id).lean();
    expect(refreshed.lastStatus).toBe('COMPLETED');
    expect(refreshed.nextRunAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('keeps SLA policy deterministic for scheduled breach checks', () => {
    const base = new Date('2026-03-01T00:00:00.000Z');
    expect(computeSlaDeadlines('HIGH', base).slaResolutionDueAt.getTime()).toBe(
      base.getTime() + 12 * 3600_000,
    );
  });
});
