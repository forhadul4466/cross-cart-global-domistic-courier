// Shared OpenAPI / JSON Schema fragments used to document every route in Swagger.

export const str = (description?: string, example?: string) => ({
  type: 'string',
  ...(description ? { description } : {}),
  ...(example ? { example } : {}),
});

export const num = (description?: string) => ({
  type: 'number',
  ...(description ? { description } : {}),
});

export const int = (description?: string) => ({
  type: 'integer',
  ...(description ? { description } : {}),
});

export const bool = (description?: string) => ({
  type: 'boolean',
  ...(description ? { description } : {}),
});

/**
 * Verified delivery-area snapshot emitted by the smart recipient address field.
 * Persisted next to the flat address fields so the selection can be restored on
 * edit and reused for routing without resolving the address again.
 */
export const deliveryArea = {
  type: 'object',
  description: 'Verified delivery area selected in the smart address field',
  additionalProperties: true,
  required: ['areaId', 'areaName', 'breadcrumb'],
  properties: {
    areaId: str('Area ID'),
    areaName: str(),
    areaNameBn: str(),
    thanaId: str(),
    thanaName: str(),
    thanaNameBn: str(),
    upazilaId: str(),
    upazilaName: str(),
    upazilaNameBn: str(),
    districtId: str(),
    districtName: str(),
    districtNameBn: str(),
    divisionId: str(),
    divisionName: str(),
    divisionNameBn: str(),
    postalCode: str(),
    postalCodes: { type: 'array', items: str() },
    breadcrumb: str('e.g. Dhaka > Dhaka Cantonment-TSO'),
    label: str(),
    deliveryAvailable: bool(),
    zoneId: str(),
    zoneCode: str(),
    zoneType: str(),
    latitude: num(),
    longitude: num(),
  },
};

/**
 * Default `data` schema: nullable, array or object, and open.
 * Keeps responses byte-identical to the pre-schema output (no field stripping,
 * no null->{} coercion) while still being documented.
 *
 * NOTE: fast-json-stringify checks union members in order. `array` MUST come
 * before `object`, otherwise an array is serialized as a plain object ({}).
 */
export const anyData = {
  type: ['null', 'array', 'object'],
  additionalProperties: true,
  items: {},
};

/**
 * Recursively add `additionalProperties: true` to every object schema that has
 * `properties`. Fastify serializes replies with fast-json-stringify, which by
 * default DROPS fields that are not described in the schema. This guard keeps
 * the API responses unchanged while the docs still show the known fields.
 */
function openSchema(schema: any): any {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map((s) => openSchema(s));
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'properties' && v && typeof v === 'object') {
      const props: Record<string, any> = {};
      for (const [pk, pv] of Object.entries(v as any)) props[pk] = openSchema(pv);
      out[k] = props;
    } else if (k === 'items' || k === 'additionalProperties' || k === 'allOf' || k === 'anyOf' || k === 'oneOf') {
      out[k] = openSchema(v);
    } else {
      out[k] = v;
    }
  }
  if (out.type === 'object' && out.properties) {
    out.additionalProperties = true;
  }
  return out;
}

const errorShape = {
  type: 'object',
  description: 'Standard error envelope',
  additionalProperties: true,
  properties: {
    success: { type: 'boolean', description: 'Always false on error' },
    message: str('Human-readable error message'),
    code: str('Machine-readable error code'),
    errors: {
      type: 'object',
      description: 'Field-level validation errors',
      additionalProperties: { type: 'array', items: { type: 'string' } },
    },
    timestamp: str('ISO timestamp'),
  },
};

export const errors = {
  400: { ...errorShape, description: 'Bad request - validation or business rule error' },
  401: { ...errorShape, description: 'Unauthorized - missing or invalid token' },
  403: { ...errorShape, description: 'Forbidden - insufficient permissions' },
  404: { ...errorShape, description: 'Resource not found' },
  409: { ...errorShape, description: 'Conflict - resource already exists' },
  422: { ...errorShape, description: 'Unprocessable entity - validation failed' },
  429: { ...errorShape, description: 'Too many requests - rate limited' },
  500: { ...errorShape, description: 'Internal server error' },
};

function envelope(dataSchema: Record<string, any>): Record<string, any> {
  return {
    type: 'object',
    description: 'Standard success envelope',
    properties: {
      success: { type: 'boolean', description: 'Always true on success' },
      message: str('Human-readable success message'),
      data: openSchema(dataSchema),
      timestamp: str('ISO timestamp'),
      requestId: str('Correlation request id'),
    },
  };
}

/** Response map for a 200 OK endpoint. `dataSchema` describes the `data` field. */
export function ok(dataSchema: Record<string, any> = anyData): Record<string, any> {
  return { 200: { description: 'Successful response', ...envelope(dataSchema) }, ...errors };
}

/** Response map for a 201 Created endpoint. */
export function created(dataSchema: Record<string, any> = anyData): Record<string, any> {
  return { 201: { description: 'Resource created', ...envelope(dataSchema) }, ...errors };
}

/** Response map for a 204 No Content endpoint. */
export function noContent(): Record<string, any> {
  return { 204: { description: 'No content', type: 'null' }, ...errors };
}

/** Response map for a paginated list endpoint. */
export function paginated(itemSchema: Record<string, any> = anyData): Record<string, any> {
  return {
    200: openSchema({
      description: 'Paginated list',
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: str(),
        data: { type: 'array', description: 'Page of items', items: itemSchema },
        meta: {
          type: 'object',
          properties: {
            total: int('Total number of items'),
            page: int('Current page (1-based)'),
            limit: int('Items per page'),
            totalPages: int('Total number of pages'),
            hasNext: bool('Whether a next page exists'),
            hasPrev: bool('Whether a previous page exists'),
          },
        },
        timestamp: str(),
        requestId: str(),
        summary: {
          type: 'object',
          description: 'Optional aggregate stats for the filtered set',
          additionalProperties: true,
        },
      },
    }),
    ...errors,
  };
}

/** Path parameter helpers. */
export const idParam = {
  type: 'object',
  properties: { id: str('Resource ID') },
  required: ['id'],
};

export const twoParams = {
  type: 'object',
  properties: {
    id: str('Parent resource ID'),
    subId: str('Child resource ID'),
  },
  required: ['id', 'subId'],
};

export function params(properties: Record<string, any>, required: string[]): Record<string, any> {
  return { type: 'object', properties, required };
}

/** Common pagination query parameters. */
export const paginationQuery = {
  type: 'object',
  properties: {
    page: int('Page number (starts at 1)'),
    limit: int('Items per page (max 100)'),
    sortBy: str('Field to sort by'),
    sortOrder: { type: 'string', enum: ['asc', 'desc'], description: 'Sort direction' },
  },
};

export function query(properties: Record<string, any>): Record<string, any> {
  return { type: 'object', properties };
}
