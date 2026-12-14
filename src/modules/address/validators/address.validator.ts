import { z } from 'zod';

export const createDivisionSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(100),
    nameBn: z.string().min(1).max(100),
    code: z.string().min(2).max(10).toUpperCase(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    sortOrder: z.number().int().min(0).default(0),
  }),
});

export const updateDivisionSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    nameBn: z.string().min(1).max(100).optional(),
    code: z.string().min(2).max(10).toUpperCase().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
  }),
});

export const createDistrictSchema = z.object({
  body: z.object({
    divisionId: z.string().uuid(),
    name: z.string().min(1).max(100),
    nameBn: z.string().min(1).max(100),
    code: z.string().min(2).max(10).toUpperCase(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    sortOrder: z.number().int().min(0).default(0),
  }),
});

export const updateDistrictSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    nameBn: z.string().min(1).max(100).optional(),
    code: z.string().min(2).max(10).toUpperCase().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
  }),
});

export const createUpazilaSchema = z.object({
  body: z.object({
    districtId: z.string().uuid(),
    name: z.string().min(1).max(100),
    nameBn: z.string().min(1).max(100),
    code: z.string().min(2).max(10).toUpperCase(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    sortOrder: z.number().int().min(0).default(0),
  }),
});

export const updateUpazilaSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    nameBn: z.string().min(1).max(100).optional(),
    code: z.string().min(2).max(10).toUpperCase().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
  }),
});

export const createThanaSchema = z.object({
  body: z.object({
    upazilaId: z.string().uuid(),
    name: z.string().min(1).max(100),
    nameBn: z.string().min(1).max(100),
    code: z.string().min(2).max(10).toUpperCase(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    phone: z.string().optional(),
    email: z.string().email().optional(),
    address: z.string().optional(),
    sortOrder: z.number().int().min(0).default(0),
  }),
});

export const updateThanaSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    nameBn: z.string().min(1).max(100).optional(),
    code: z.string().min(2).max(10).toUpperCase().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    phone: z.string().optional(),
    email: z.string().email().optional(),
    address: z.string().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
  }),
});

export const createAreaSchema = z.object({
  body: z.object({
    thanaId: z.string().uuid(),
    name: z.string().min(1).max(100),
    nameBn: z.string().min(1).max(100),
    code: z.string().min(2).max(10).toUpperCase(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    postalCodes: z.array(z.string().regex(/^\d{4}$/)).optional(),
    sortOrder: z.number().int().min(0).default(0),
  }),
});

export const updateAreaSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    nameBn: z.string().min(1).max(100).optional(),
    code: z.string().min(2).max(10).toUpperCase().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    postalCodes: z.array(z.string().regex(/^\d{4}$/)).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
  }),
});

export const createPostalCodeSchema = z.object({
  body: z.object({
    code: z.string().regex(/^\d{4}$/),
    areaId: z.string().uuid().optional(),
    thanaId: z.string().uuid().optional(),
    districtId: z.string().uuid().optional(),
    divisionId: z.string().uuid().optional(),
    officeName: z.string().min(1).max(100),
    officeNameBn: z.string().min(1).max(100),
    deliveryType: z.enum(['DELIVERY', 'NON_DELIVERY']).default('DELIVERY'),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
  }),
});

export const updatePostalCodeSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    officeName: z.string().min(1).max(100).optional(),
    officeNameBn: z.string().min(1).max(100).optional(),
    deliveryType: z.enum(['DELIVERY', 'NON_DELIVERY']).optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    isActive: z.boolean().optional(),
  }),
});

export const createZoneSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(100),
    code: z.string().min(2).max(20).toUpperCase(),
    type: z.enum(['URBAN', 'SUBURBAN', 'RURAL', 'REMOTE']).default('URBAN'),
    divisionIds: z.array(z.string().uuid()).optional(),
    districtIds: z.array(z.string().uuid()).optional(),
    upazilaIds: z.array(z.string().uuid()).optional(),
    thanaIds: z.array(z.string().uuid()).optional(),
    areaIds: z.array(z.string().uuid()).optional(),
    postalCodes: z.array(z.string().regex(/^\d{4}$/)).optional(),
    priority: z.number().int().min(0).default(0),
    description: z.string().optional(),
  }),
});

export const updateZoneSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    code: z.string().min(2).max(20).toUpperCase().optional(),
    type: z.enum(['URBAN', 'SUBURBAN', 'RURAL', 'REMOTE']).optional(),
    divisionIds: z.array(z.string().uuid()).optional(),
    districtIds: z.array(z.string().uuid()).optional(),
    upazilaIds: z.array(z.string().uuid()).optional(),
    thanaIds: z.array(z.string().uuid()).optional(),
    areaIds: z.array(z.string().uuid()).optional(),
    postalCodes: z.array(z.string().regex(/^\d{4}$/)).optional(),
    isActive: z.boolean().optional(),
    priority: z.number().int().min(0).optional(),
    description: z.string().optional(),
  }),
});

export const createServicePointSchema = z.object({
  body: z.object({
    code: z.string().min(2).max(20).toUpperCase(),
    name: z.string().min(1).max(100),
    type: z.enum(['HUB', 'SORTING_CENTER', 'DELIVERY_STATION', 'LOCKER', 'PICKUP_POINT', 'SERVICE_CENTER']),
    hubId: z.string().uuid().optional(),
    address: z.string().min(1).max(500),
    divisionId: z.string().uuid(),
    districtId: z.string().uuid(),
    upazilaId: z.string().uuid().optional(),
    thanaId: z.string().uuid().optional(),
    areaId: z.string().uuid().optional(),
    postalCode: z.string().regex(/^\d{4}$/).optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    phone: z.string().optional(),
    email: z.string().email().optional(),
    managerId: z.string().uuid().optional(),
    hours: z.object({
      open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('08:00'),
      close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('20:00'),
      timezone: z.string().default('Asia/Dhaka'),
      closedDays: z.array(z.number().int().min(0).max(6)).optional(),
    }).optional(),
    capacity: z.number().int().positive().optional(),
    facilities: z.array(z.string()).optional(),
    acceptsPickup: z.boolean().default(true),
    acceptsDelivery: z.boolean().default(true),
    acceptsReturn: z.boolean().default(true),
  }),
});

export const updateServicePointSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    type: z.enum(['HUB', 'SORTING_CENTER', 'DELIVERY_STATION', 'LOCKER', 'PICKUP_POINT', 'SERVICE_CENTER']).optional(),
    address: z.string().min(1).max(500).optional(),
    divisionId: z.string().uuid().optional(),
    districtId: z.string().uuid().optional(),
    upazilaId: z.string().uuid().optional(),
    thanaId: z.string().uuid().optional(),
    areaId: z.string().uuid().optional(),
    postalCode: z.string().regex(/^\d{4}$/).optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    phone: z.string().optional(),
    email: z.string().email().optional(),
    managerId: z.string().uuid().optional(),
    hours: z.object({
      open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      timezone: z.string(),
      closedDays: z.array(z.number().int().min(0).max(6)),
    }).optional(),
    capacity: z.number().int().positive().optional(),
    facilities: z.array(z.string()).optional(),
    isActive: z.boolean().optional(),
    acceptsPickup: z.boolean().optional(),
    acceptsDelivery: z.boolean().optional(),
    acceptsReturn: z.boolean().optional(),
  }),
});

export const createHolidaySchema = z.object({
  body: z.object({
    name: z.string().min(1).max(100),
    nameBn: z.string().min(1).max(100),
    date: z.string().datetime(),
    type: z.enum(['NATIONAL', 'RELIGIOUS', 'REGIONAL', 'COMPANY']).default('NATIONAL'),
    affectedDivisionIds: z.array(z.string().uuid()).optional(),
    affectedDistrictIds: z.array(z.string().uuid()).optional(),
    deliveryAllowed: z.boolean().default(false),
    pickupAllowed: z.boolean().default(false),
    isRecurring: z.boolean().default(false),
    recurringPattern: z.enum(['YEARLY', 'LUNAR']).optional(),
  }),
});

export const updateHolidaySchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    nameBn: z.string().min(1).max(100).optional(),
    date: z.string().datetime().optional(),
    type: z.enum(['NATIONAL', 'RELIGIOUS', 'REGIONAL', 'COMPANY']).optional(),
    affectedDivisionIds: z.array(z.string().uuid()).optional(),
    affectedDistrictIds: z.array(z.string().uuid()).optional(),
    deliveryAllowed: z.boolean().optional(),
    pickupAllowed: z.boolean().optional(),
    isRecurring: z.boolean().optional(),
    recurringPattern: z.enum(['YEARLY', 'LUNAR']).optional(),
  }),
});

export const createWorkingHoursConfigSchema = z.object({
  body: z.object({
    zoneId: z.string().uuid().optional(),
    hubId: z.string().uuid().optional(),
    serviceType: z.string().min(1).max(50),
    days: z.array(z.number().int().min(0).max(6)),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    cutoffTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    slaHours: z.number().int().min(1),
  }),
}).refine(data => data.body.zoneId || data.body.hubId, {
  message: 'Either zoneId or hubId is required',
});

export const updateWorkingHoursConfigSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    serviceType: z.string().min(1).max(50).optional(),
    days: z.array(z.number().int().min(0).max(6)).optional(),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    cutoffTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    slaHours: z.number().int().min(1).optional(),
    isActive: z.boolean().optional(),
  }),
});

export const listQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    isActive: z.coerce.boolean().optional(),
    search: z.string().optional(),
    divisionId: z.string().uuid().optional(),
    districtId: z.string().uuid().optional(),
    upazilaId: z.string().uuid().optional(),
    thanaId: z.string().uuid().optional(),
    areaId: z.string().uuid().optional(),
    type: z.string().optional(),
  }),
});

export const idParamSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
});

export const hierarchyQuerySchema = z.object({
  query: z.object({
    divisionId: z.string().uuid().optional(),
    districtId: z.string().uuid().optional(),
    upazilaId: z.string().uuid().optional(),
    thanaId: z.string().uuid().optional(),
    isActive: z.coerce.boolean().default(true),
  }),
});

export type CreateDivisionInput = z.infer<typeof createDivisionSchema>['body'];
export type UpdateDivisionInput = z.infer<typeof updateDivisionSchema>['body'];
export type CreateDistrictInput = z.infer<typeof createDistrictSchema>['body'];
export type UpdateDistrictInput = z.infer<typeof updateDistrictSchema>['body'];
export type CreateUpazilaInput = z.infer<typeof createUpazilaSchema>['body'];
export type UpdateUpazilaInput = z.infer<typeof updateUpazilaSchema>['body'];
export type CreateThanaInput = z.infer<typeof createThanaSchema>['body'];
export type UpdateThanaInput = z.infer<typeof updateThanaSchema>['body'];
export type CreateAreaInput = z.infer<typeof createAreaSchema>['body'];
export type UpdateAreaInput = z.infer<typeof updateAreaSchema>['body'];
export type CreatePostalCodeInput = z.infer<typeof createPostalCodeSchema>['body'];
export type UpdatePostalCodeInput = z.infer<typeof updatePostalCodeSchema>['body'];
export type CreateZoneInput = z.infer<typeof createZoneSchema>['body'];
export type UpdateZoneInput = z.infer<typeof updateZoneSchema>['body'];
export type CreateServicePointInput = z.infer<typeof createServicePointSchema>['body'];
export type UpdateServicePointInput = z.infer<typeof updateServicePointSchema>['body'];
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>['body'];
export type UpdateHolidayInput = z.infer<typeof updateHolidaySchema>['body'];
export type CreateWorkingHoursConfigInput = z.infer<typeof createWorkingHoursConfigSchema>['body'];
export type UpdateWorkingHoursConfigInput = z.infer<typeof updateWorkingHoursConfigSchema>['body'];