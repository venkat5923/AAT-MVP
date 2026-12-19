import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logger } from '@aat/observability';
import { ApiErrorResponse, DomainError } from '@aat/contracts';

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 400,
    public details: Array<{ field?: string; issue: string }> = []
  ) {
    super(message);
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function errorMiddleware(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const correlationId = req.correlationId || 'aat-unknown';

  if (err instanceof AppError || err instanceof DomainError) {
    logger.warn(`Handled application error: ${err.message}`, {
      correlationId,
      code: err.code,
      statusCode: err.statusCode,
    });

    const response: ApiErrorResponse = {
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        correlationId,
      },
    };
    res.status(err.statusCode).json(response);
    return;
  }

  if (err instanceof ZodError) {
    const response: ApiErrorResponse = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'One or more request fields are invalid.',
        details: err.issues.map(i => ({
          field: i.path.join('.'),
          issue: i.message,
        })),
        correlationId,
      },
    };
    res.status(400).json(response);
    return;
  }

  if (err?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'Uploaded file exceeds the maximum allowed size (5 MB).',
        details: [],
        correlationId,
      },
    });
    return;
  }

  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
        details: [],
        correlationId,
      },
    });
    return;
  }

  logger.error(`Unhandled error processing request ${req.method} ${req.url}`, err, {
    correlationId,
  });

  const response: ApiErrorResponse = {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred. Please contact support.',
      details: [],
      correlationId,
    },
  };
  res.status(500).json(response);
}
