import { FastifyReply } from 'fastify';
import { zodErrorToUserMessages } from '@core/utils/validation.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;
  public readonly errors?: Record<string, string[]>;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR', isOperational = true, errors?: Record<string, string[]>) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.errors = errors;
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', errors?: Record<string, string[]>) {
    super(message, 400, 'BAD_REQUEST', true, errors);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super(message, 409, 'CONFLICT');
  }
}

export class ValidationError extends AppError {
  constructor(errors: Record<string, string[]>) {
    super('Validation failed', 422, 'VALIDATION_ERROR', true, errors);
  }
}

export function handleError(reply: FastifyReply, error: Error, requestId?: string): void {
  // Fastify built-in JSON Schema validation errors (from zod request schemas)
  if ((error as any).validation || (error as any).code === 'FST_ERR_VALIDATION') {
    const validation = (error as any).validation ?? [];
    const errors: Record<string, string[]> = {};

    for (const v of validation) {
      const field = v.instancePath?.replace(/^\//, '') || 'general';
      const message = v.message || 'Invalid value';
      if (!errors[field]) errors[field] = [];
      errors[field].push(message);
    }

    reply.status(400).send({
      success: false,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      errors,
      timestamp: new Date().toISOString(),
      requestId: requestId || (reply as any).getHeader?.('X-Request-Id') || '',
    });
    return;
  }

  // Mongoose schema validation is used by the address admin CRUD routes (and
  // other models that do not have a Fastify body schema). Surface it as a
  // field-level 422 instead of a generic 500.
  if ((error as any).name === 'ValidationError' && (error as any).errors) {
    const errors: Record<string, string[]> = {};
    for (const [field, detail] of Object.entries((error as any).errors as Record<string, any>)) {
      errors[field] = [String(detail?.message || 'Invalid value')];
    }
    reply.status(422).send({
      success: false,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      errors,
      timestamp: new Date().toISOString(),
      requestId: requestId || (reply as any).getHeader?.('X-Request-Id') || '',
    });
    return;
  }

  // Duplicate unique keys (division/district/area/postal code, registration
  // number, etc.) should be a 409, not an opaque 500.
  if ((error as any).code === 11000) {
    const field = Object.keys((error as any).keyPattern || (error as any).keyValue || {})[0] || 'field';
    reply.status(409).send({
      success: false,
      message: `${field} already exists`,
      code: 'DUPLICATE_KEY',
      errors: { [field]: [`${field} already exists`] },
      timestamp: new Date().toISOString(),
      requestId: requestId || (reply as any).getHeader?.('X-Request-Id') || '',
    });
    return;
  }

  if (error instanceof AppError) {
    reply.status(error.statusCode).send({
      success: false,
      message: error.message,
      code: error.code,
      errors: error.errors,
      timestamp: new Date().toISOString(),
      requestId: requestId || (reply as any).getHeader?.('X-Request-Id') || '',
    });
    return;
  }

  reply.status(500).send({
    success: false,
    message: 'Internal server error',
    code: 'INTERNAL_ERROR',
    timestamp: new Date().toISOString(),
    requestId: requestId || (reply as any).getHeader?.('X-Request-Id') || '',
  });
}
