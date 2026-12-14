import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { AttendanceController } from '../controllers/attendance.controller.js';
import { ok, created, paginated, paginationQuery, str, query } from '@core/utils/swagger.js';

const controller = new AttendanceController();

/**
 * Staff self-service attendance. Riders keep their own rider endpoints and
 * customers/merchants have no attendance surface.
 */
const STAFF_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.HUB_MANAGER,
  UserRole.HUB_OPERATOR,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
] as const;

/** Oversight of every attendance surface (staff + riders). */
const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN] as const;

const attendanceSchema = { type: 'object', additionalProperties: true };

const userIdParams = {
  type: 'object',
  required: ['userId'],
  properties: { userId: str('User id') },
};

const attendanceQuery = {
  ...paginationQuery,
  properties: {
    ...paginationQuery.properties,
    fromDate: str('Start date (ISO)'),
    toDate: str('End date (ISO)'),
    status: str('Attendance status'),
  },
};

const attendanceBody = {
  type: 'object',
  additionalProperties: false,
  properties: {
    date: str('Attendance date (defaults to today)'),
    location: str('Check-in / check-out location'),
    notes: str(),
  },
};

export async function attendanceRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/me', {
    schema: {
      tags: ['Attendance'],
      summary: 'My attendance',
      description: 'Paginated attendance history of the authenticated staff member',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          fromDate: str('Start date (ISO)'),
          toDate: str('End date (ISO)'),
        },
      },
      response: paginated(attendanceSchema),
    },
    preHandler: [authorize(...STAFF_ROLES)],
  }, controller.getMine.bind(controller));

  app.get('/me/summary', {
    schema: {
      tags: ['Attendance'],
      summary: 'My attendance summary',
      description: 'Attendance rate, worked hours and status counts for a date range',
      query: query({ fromDate: str('Start date (ISO)'), toDate: str('End date (ISO)') }),
      response: ok(attendanceSchema),
    },
    preHandler: [authorize(...STAFF_ROLES)],
  }, controller.getMySummary.bind(controller));

  app.post('/me/check-in', {
    schema: {
      tags: ['Attendance'],
      summary: 'Check in',
      description: "Record today's attendance check-in for the authenticated staff member",
      body: attendanceBody,
      response: created(attendanceSchema),
    },
    preHandler: [authorize(...STAFF_ROLES)],
  }, controller.checkIn.bind(controller));

  app.post('/me/check-out', {
    schema: {
      tags: ['Attendance'],
      summary: 'Check out',
      description: "Record the check-out time for today's attendance",
      body: attendanceBody,
      response: ok(attendanceSchema),
    },
    preHandler: [authorize(...STAFF_ROLES)],
  }, controller.checkOut.bind(controller));

  app.get('/overview', {
    schema: {
      tags: ['Attendance'],
      summary: 'Attendance overview',
      description:
        'Paginated attendance for every staff member and rider. Customers and merchants are never included.',
      query: {
        ...attendanceQuery,
        properties: {
          ...attendanceQuery.properties,
          role: str('Filter by role (staff role or RIDER)'),
          search: str('Search by name, phone, or email'),
        },
      },
      response: paginated(attendanceSchema),
    },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, controller.getOverview.bind(controller));

  app.get('/users/:userId', {
    schema: {
      tags: ['Attendance'],
      summary: 'User attendance history',
      description: 'Attendance history for one staff member or rider (customers/merchants excluded)',
      params: userIdParams,
      query: attendanceQuery,
      response: paginated(attendanceSchema),
    },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, controller.getUserAttendance.bind(controller));

  app.get('/users/:userId/summary', {
    schema: {
      tags: ['Attendance'],
      summary: 'User attendance summary',
      description: 'Attendance rate, worked hours and status counts for one staff member or rider',
      params: userIdParams,
      query: query({ fromDate: str('Start date (ISO)'), toDate: str('End date (ISO)') }),
      response: ok(attendanceSchema),
    },
    preHandler: [authorize(...ADMIN_ROLES)],
  }, controller.getUserSummary.bind(controller));
}
