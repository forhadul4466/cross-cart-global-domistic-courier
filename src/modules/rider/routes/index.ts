import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { UserRole } from '@core/types/index.js';
import { RiderController } from '../controllers/rider.controller.js';
import { ok, created, paginated, idParam, paginationQuery, str, num, int, bool, query, deliveryArea, anyData } from '@core/utils/swagger.js';

const controller = new RiderController();

const riderSchema = {
  type: 'object',
  properties: {
    id: str('Rider ID'),
    userId: str('Linked user account ID'),
    hubId: str('Assigned hub ID'),
    name: str(),
    phone: str(),
    alternatePhone: str(),
    vehicleType: str(),
    vehicleRegNo: str(),
    drivingLicense: str(),
    nidNumber: str(),
    emergencyContact: str(),
    dateOfBirth: str(),
    status: { type: 'string', enum: ['OFFLINE', 'ONLINE', 'BUSY', 'ON_DELIVERY', 'ON_BREAK'] },
    isVerified: bool(),
    isActive: bool(),
    currentLatitude: num(),
    currentLongitude: num(),
    lastLocationUpdate: str(),
    createdAt: str(),
    profilePhoto: str(),
    gender: str(),
    bloodGroup: str(),
    division: str(),
    district: str(),
    thana: str(),
    area: str(),
    permanentAddress: str(),
    deliveryArea,
    kycStatus: str(),
    kycSubmittedAt: str(),
    kycRejectedReason: str(),
    nidPhoto: str(),
    nidExpiry: str(),
    licensePhoto: str(),
    licenseExpiry: str(),
    backgroundCheckStatus: str(),
    onboardingDate: str(),
    contractAccepted: bool(),
    vehicleBrand: str(),
    vehicleModel: str(),
    vehicleColor: str(),
    vehiclePhoto: str(),
    vehicleInsuranceExpiry: str(),
    helmetProvided: bool(),
    deliveryBagProvided: bool(),
    bKashNumber: str(),
    nagadNumber: str(),
    bankAccountHolder: str(),
    bankName: str(),
    bankAccountNo: str(),
    bankBranch: str(),
    bankRoutingNo: str(),
    preferredPayoutMethod: str(),
    payoutDay: str(),
    serviceDistricts: { type: 'array', items: str() },
    preferredHubIds: { type: 'array', items: str() },
    shift: str(),
    maxDailyDeliveries: num(),
    deliveryRadiusKm: num(),
    user: { type: 'object', additionalProperties: true },
    wallet: { type: 'object', additionalProperties: true },
    performance: { type: 'object', additionalProperties: true },
    settings: { type: 'object', additionalProperties: true },
  },
};

const withdrawalSchema = {
  type: 'object',
  properties: {
    id: str('Withdrawal request ID'),
    riderId: str('Rider ID'),
    rider: { type: 'object', additionalProperties: true },
    amount: num('Withdrawal amount'),
    method: str('BKASH / NAGAD / BANK'),
    account: str('Withdrawal account number'),
    status: str('PENDING / APPROVED / REJECTED / PROCESSED'),
    note: str(),
    processedAt: str(),
    createdAt: str(),
  },
};

const riderPreHandler = authorize(UserRole.RIDER);

export async function riderRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', {
    schema: {
      tags: ['Riders'],
      summary: 'List riders',
      description: 'Paginated list of riders (admin / hub manager). Filter by hub, district (home city / service area) or search by name, phone, email, vehicle or city.',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          hubId: str('Filter by hub'),
          district: str('Filter by home city / serviced district'),
          status: str('Filter by rider status'),
          isActive: bool('Filter by active status'),
          isVerified: bool('Filter by verification status'),
          search: str('Search by name, phone, email, vehicle reg or city'),
        },
      },
      response: paginated(riderSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.list.bind(controller));

  // ===== Rider self-service =====
  app.get('/me', {
    schema: {
      tags: ['Riders'],
      summary: 'Get my rider profile',
      description: 'Get the authenticated rider profile with wallet and performance (rider only)',
      response: ok({ rider: riderSchema }),
    },
    preHandler: [riderPreHandler],
  }, controller.getMe.bind(controller));

  app.get('/me/attendance', {
    schema: {
      tags: ['Riders'],
      summary: 'My attendance',
      description: 'Paginated attendance history of the authenticated rider',
      query: {
        ...paginationQuery,
        properties: {
          ...paginationQuery.properties,
          fromDate: str('Start date (ISO)'),
          toDate: str('End date (ISO)'),
        },
      },
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [riderPreHandler],
  }, controller.getMyAttendance.bind(controller));

  app.get('/me/attendance/summary', {
    schema: {
      tags: ['Riders'],
      summary: 'My attendance summary',
      description: 'Attendance rate, worked hours and status counts for a date range',
      query: query({ fromDate: str('Start date (ISO)'), toDate: str('End date (ISO)') }),
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [riderPreHandler],
  }, controller.getMyAttendanceSummary.bind(controller));

  app.post('/me/attendance/check-in', {
    schema: {
      tags: ['Riders'],
      summary: 'Check in',
      description: 'Record today\'s attendance check-in for the authenticated rider',
      body: {
        type: 'object',
        additionalProperties: false,
        properties: {
          date: str('Attendance date (defaults to today)'),
          location: str('Check-in location'),
          notes: str(),
        },
      },
      response: created({ type: 'object', additionalProperties: true }),
    },
    preHandler: [riderPreHandler],
  }, controller.checkIn.bind(controller));

  app.post('/me/attendance/check-out', {
    schema: {
      tags: ['Riders'],
      summary: 'Check out',
      description: 'Record the check-out time for today\'s attendance',
      body: {
        type: 'object',
        additionalProperties: false,
        properties: {
          date: str('Attendance date (defaults to today)'),
          location: str('Check-out location'),
          notes: str(),
        },
      },
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [riderPreHandler],
  }, controller.checkOut.bind(controller));

  app.patch('/me', {
    schema: {
      tags: ['Riders'],
      summary: 'Update my profile',
      description: 'Update the authenticated rider profile fields (rider only)',
      body: {
        type: 'object',
        properties: {
          fullName: str(),
          phone: str(),
          email: str(),
          alternatePhone: str(),
          vehicleType: str('e.g. BIKE / CYCLE / VAN'),
          vehicleRegNo: str(),
          drivingLicense: str(),
          nidNumber: str(),
          dateOfBirth: str('ISO date'),
          emergencyContact: str(),
          profilePhoto: str(),
          gender: str('MALE / FEMALE / OTHER'),
          bloodGroup: str('e.g. O+'),
          division: str(),
          district: str(),
          thana: str(),
          area: str(),
          permanentAddress: str(),
          deliveryArea,
          nidPhoto: str(),
          nidExpiry: str('ISO date'),
          licensePhoto: str(),
          licenseExpiry: str('ISO date'),
          vehicleBrand: str(),
          vehicleModel: str(),
          vehicleColor: str(),
          vehiclePhoto: str(),
          vehicleInsuranceExpiry: str('ISO date'),
          helmetProvided: bool(),
          deliveryBagProvided: bool(),
          bKashNumber: str(),
          nagadNumber: str(),
          bankAccountHolder: str(),
          bankName: str(),
          bankAccountNo: str(),
          bankBranch: str(),
          bankRoutingNo: str(),
          preferredPayoutMethod: str('BKASH / NAGAD / BANK'),
          payoutDay: str(),
          serviceDistricts: { type: 'array', items: str() },
          preferredHubIds: { type: 'array', items: str() },
          shift: str('FULL_TIME / PART_TIME / FLEXIBLE'),
          maxDailyDeliveries: num(),
          deliveryRadiusKm: num(),
        },
        additionalProperties: false,
      },
      response: ok({ rider: riderSchema }),
    },
    preHandler: [riderPreHandler],
  }, controller.updateMe.bind(controller));

  app.post('/me/documents', {
    schema: {
      tags: ['Riders'],
      summary: 'Upload document',
      description: 'Upload NID or license photo (multipart/form-data, field: documentType + file). Saves URL to profile and marks KYC as submitted (rider only)',
      consumes: ['multipart/form-data'],
      response: ok({ rider: riderSchema }),
    },
    preHandler: [riderPreHandler],
  }, controller.uploadDocument.bind(controller));

  app.post('/me/photo', {
    schema: {
      tags: ['Riders'],
      summary: 'Upload profile photo',
      description: 'Upload a profile photo (multipart/form-data, field: file). Saves to rider profile and user avatar (rider only)',
      consumes: ['multipart/form-data'],
      response: ok({ rider: riderSchema }),
    },
    preHandler: [riderPreHandler],
  }, controller.uploadPhoto.bind(controller));

  app.put('/me/settings', {
    schema: {
      tags: ['Riders'],
      summary: 'Update my settings',
      description: 'Update notification / app preferences of the authenticated rider (rider only)',
      body: {
        type: 'object',
        required: ['settings'],
        properties: {
          settings: { type: 'object', additionalProperties: true },
        },
      },
      response: ok({ settings: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [riderPreHandler],
  }, controller.updateSettings.bind(controller));

  app.patch('/me/status', {
    schema: {
      tags: ['Riders'],
      summary: 'Update my status',
      description: 'Toggle the authenticated rider online/offline status (rider only)',
      body: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['OFFLINE', 'ONLINE', 'BUSY', 'ON_DELIVERY', 'ON_BREAK'] },
        },
      },
      response: ok({ rider: riderSchema }),
    },
    preHandler: [riderPreHandler],
  }, controller.setStatus.bind(controller));

  app.put('/me/location', {
    schema: {
      tags: ['Riders'],
      summary: 'Update my location',
      description: 'Update the authenticated rider GPS location (rider only)',
      body: { type: 'object', required: ['latitude', 'longitude'], properties: { latitude: num(), longitude: num() } },
      response: ok({ latitude: num(), longitude: num() }),
    },
    preHandler: [riderPreHandler],
  }, controller.updateMyLocation.bind(controller));

  app.get('/me/wallet', {
    schema: {
      tags: ['Riders'],
      summary: 'Get my wallet',
      description: 'Get the authenticated rider wallet balance (rider only)',
      response: ok({ wallet: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [riderPreHandler],
  }, controller.getWallet.bind(controller));

  app.post('/me/withdraw', {
    schema: {
      tags: ['Riders'],
      summary: 'Request withdrawal',
      description: 'Submit a withdrawal request against the authenticated rider wallet (rider only)',
      body: {
        type: 'object',
        required: ['amount', 'method', 'account'],
        properties: {
          amount: num('Amount to withdraw'),
          method: str('BKASH / NAGAD / BANK'),
          account: str('Withdrawal account number'),
        },
      },
      response: created({ withdrawal: withdrawalSchema }),
    },
    preHandler: [riderPreHandler],
  }, controller.withdraw.bind(controller));

  app.get('/me/withdrawals', {
    schema: {
      tags: ['Riders'],
      summary: 'My withdrawal history',
      description: 'Paginated list of the authenticated rider withdrawal requests (rider only)',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by status (PENDING / APPROVED / REJECTED / PROCESSED)') },
      },
      response: paginated(withdrawalSchema),
    },
    preHandler: [riderPreHandler],
  }, controller.getWithdrawals.bind(controller));

  // ===== Withdrawal management (finance / admin) =====
  app.get('/withdrawals', {
    schema: {
      tags: ['Riders'],
      summary: 'List all withdrawals',
      description: 'Paginated list of rider withdrawal requests with rider info (finance / admin)',
      query: {
        ...paginationQuery,
        properties: { ...paginationQuery.properties, status: str('Filter by status (PENDING / APPROVED / REJECTED / PROCESSED)') },
      },
      response: paginated(withdrawalSchema),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, controller.listAllWithdrawals.bind(controller));

  app.post('/withdrawals/:id/approve', {
    schema: {
      tags: ['Riders'],
      summary: 'Approve withdrawal',
      description: 'Approve a pending rider withdrawal and debit the rider wallet (finance manager)',
      params: idParam,
      response: ok({ withdrawal: withdrawalSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.approveWithdrawal.bind(controller));

  app.post('/withdrawals/:id/reject', {
    schema: {
      tags: ['Riders'],
      summary: 'Reject withdrawal',
      description: 'Reject a pending rider withdrawal with a reason (finance manager)',
      params: idParam,
      body: { type: 'object', properties: { note: str('Rejection reason') } },
      response: ok({ withdrawal: withdrawalSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.rejectWithdrawal.bind(controller));

  app.post('/withdrawals/:id/process', {
    schema: {
      tags: ['Riders'],
      summary: 'Process withdrawal',
      description: 'Mark an approved withdrawal as paid out (finance manager)',
      params: idParam,
      response: ok({ withdrawal: withdrawalSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER)],
  }, controller.processWithdrawal.bind(controller));

  app.get('/withdrawals/:id', {
    schema: {
      tags: ['Riders'],
      summary: 'Get withdrawal',
      description: 'Get a single rider withdrawal request with rider info',
      params: idParam,
      response: ok({ withdrawal: withdrawalSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT)],
  }, controller.getWithdrawalById.bind(controller));

  app.get('/:id', {
    schema: {
      tags: ['Riders'],
      summary: 'Get rider',
      description: 'Get a single rider profile',
      params: idParam,
      response: ok({ rider: riderSchema }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.RIDER,
    )],
  }, controller.getById.bind(controller));

  app.post('/', {
    schema: {
      tags: ['Riders'],
      summary: 'Create rider',
      description: 'Register a new rider (admin / hub manager). Service area fields (district / deliveryArea / serviceDistricts) drive city & zipcode based auto-assignment.',
      body: {
        type: 'object',
        properties: {
          userId: str('Existing user account ID'),
          hubId: str('Assigned hub ID'),
          phone: str('Rider phone number'),
          alternatePhone: str(),
          vehicleType: str('e.g. BIKE / CYCLE / VAN'),
          vehicleRegNo: str(),
          drivingLicense: str(),
          nidNumber: str(),
          emergencyContact: str(),
          division: str('Rider home division'),
          district: str('Rider home city / district'),
          thana: str(),
          area: str(),
          deliveryArea,
          serviceDistricts: { type: 'array', items: str('District name or ID the rider serves') },
          preferredHubIds: { type: 'array', items: str() },
          shift: str('FULL_TIME / PART_TIME / FLEXIBLE'),
          maxDailyDeliveries: num(),
          deliveryRadiusKm: num(),
          user: {
            type: 'object',
            description: 'Create a login account for this rider (fullName + password required)',
            properties: {
              fullName: str('Rider full name'),
              password: str('At least 8 characters'),
              email: str('Optional email'),
            },
          },
        },
      },
      response: created({ rider: riderSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER)],
  }, controller.create.bind(controller));

  app.put('/:id', {
    schema: {
      tags: ['Riders'],
      summary: 'Update rider',
      description: 'Update a rider profile, including the service area used for city & zipcode based auto-assignment',
      params: idParam,
      body: {
        type: 'object',
        properties: {
          hubId: str(),
          alternatePhone: str(),
          vehicleType: str(),
          vehicleRegNo: str(),
          drivingLicense: str(),
          emergencyContact: str(),
          isActive: bool(),
          division: str('Rider home division'),
          district: str('Rider home city / district'),
          thana: str(),
          area: str(),
          deliveryArea,
          serviceDistricts: { type: 'array', items: str('District name or ID the rider serves') },
          preferredHubIds: { type: 'array', items: str() },
          shift: str('FULL_TIME / PART_TIME / FLEXIBLE'),
          maxDailyDeliveries: num(),
          deliveryRadiusKm: num(),
          bKashNumber: str(),
          nagadNumber: str(),
          bankAccountHolder: str(),
          bankName: str(),
          bankAccountNo: str(),
          bankBranch: str(),
          bankRoutingNo: str(),
          preferredPayoutMethod: str('BKASH / NAGAD / BANK'),
          payoutDay: str(),
        },
      },
      response: ok({ rider: riderSchema }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER)],
  }, controller.update.bind(controller));

  app.patch('/:id/verify', {
    schema: {
      tags: ['Riders'],
      summary: 'Verify rider',
      description: 'Approve / verify a rider (admin)',
      params: idParam,
      response: ok({ rider: riderSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.verify.bind(controller));

  app.patch('/:id/reject', {
    schema: {
      tags: ['Riders'],
      summary: 'Reject rider KYC',
      description: 'Reject a rider KYC / verification with an optional reason (admin)',
      params: idParam,
      body: { type: 'object', additionalProperties: false, properties: { reason: { type: 'string', maxLength: 500 } } },
      response: ok({ rider: riderSchema }),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.reject.bind(controller));

  app.delete('/:id', {
    schema: {
      tags: ['Riders'],
      summary: 'Delete rider',
      description: 'Soft-delete a rider and deactivate their linked account (admin)',
      params: idParam,
      response: ok(),
    },
    preHandler: [authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN)],
  }, controller.remove.bind(controller));

  app.get('/:id/performance', {
    schema: {
      tags: ['Riders'],
      summary: 'Rider performance',
      description: 'Get delivery performance metrics for a rider',
      params: idParam,
      response: ok({
        totalDeliveries: int(),
        successfulDeliveries: int(),
        failedDeliveries: int(),
        onTimeRate: num('Percentage of on-time deliveries'),
        avgDeliveryTimeMin: num(),
        rating: num(),
      }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.RIDER,
    )],
  }, controller.getPerformance.bind(controller));

  app.get('/:id/earnings', {
    schema: {
      tags: ['Riders'],
      summary: 'Rider earnings',
      description: 'Paginated list of earnings for a rider',
      params: idParam,
      query: paginationQuery,
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.RIDER,
    )],
  }, controller.getEarnings.bind(controller));

  app.get('/:id/cash-ledger', {
    schema: {
      tags: ['Riders'],
      summary: 'Rider cash ledger',
      description: 'COD collected vs handed over, wallet balances, parcel-level COD rows, deposits and wallet transactions.',
      params: idParam,
      response: ok({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(
      UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.RIDER,
    )],
  }, controller.getCashLedger.bind(controller));

  app.put('/:id/location', {
    schema: {
      tags: ['Riders'],
      summary: 'Update location',
      description: 'Update the live GPS location of a rider',
      params: idParam,
      body: { type: 'object', required: ['latitude', 'longitude'], properties: { latitude: num(), longitude: num() } },
      response: ok({ latitude: num(), longitude: num() }),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER)],
  }, controller.updateLocation.bind(controller));

  app.get('/:id/attendance', {
    schema: {
      tags: ['Riders'],
      summary: 'Rider attendance',
      description: 'Paginated list of attendance records for a rider',
      params: idParam,
      query: paginationQuery,
      response: paginated({ type: 'object', additionalProperties: true }),
    },
    preHandler: [authorize(
      UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
      UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.RIDER,
    )],
  }, controller.getAttendance.bind(controller));

  // Live tracking
  app.get('/heatmap', {
    schema: {
      tags: ['Riders'],
      summary: 'Rider heatmap',
      description: 'Live positions of all active riders for the dispatch heatmap',
      query: query({
        hubId: str('Filter by hub'),
        district: str('Filter by district'),
        radius: num('Search radius in km'),
        lat: num('Center latitude'),
        lng: num('Center longitude'),
      }),
      response: ok(anyData),
    },
    preHandler: [authorize(UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR)],
  }, controller.getHeatmap.bind(controller));
}
