import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '@aat/config';
import { UserRole, UserSession } from '@aat/contracts';
import { getDatabase } from '@aat/database';
import { logger } from '@aat/observability';

declare global {
  namespace Express {
    interface Request {
      user?: UserSession;
    }
  }
}

export async function authMiddleware(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, config.auth.jwtSecret) as any;
    const db = getDatabase();

    // Ensure user is still ACTIVE
    const user = await db.queryOne<{ id: string; phone: string; status: string }>(
      `SELECT id, phone, status FROM users WHERE id = ?`,
      [decoded.userId]
    );
    if (!user || user.status !== 'ACTIVE') {
      return next();
    }

    // Ensure session has not been revoked
    if (decoded.sessionId) {
      const session = await db.queryOne<{ revoked_at: string | null; expires_at: string }>(
        `SELECT revoked_at, expires_at FROM sessions WHERE id = ? AND user_id = ?`,
        [decoded.sessionId, decoded.userId]
      );
      if (!session || session.revoked_at || new Date(session.expires_at).getTime() < Date.now()) {
        return next();
      }
    }

    req.user = {
      userId: user.id,
      sessionId: decoded.sessionId,
      phone: user.phone,
      roles: decoded.roles || [],
      profileId: decoded.profileId,
      farmerProfileId: decoded.farmerProfileId,
      providerProfileId: decoded.providerProfileId,
    };
  } catch (err: any) {
    logger.warn('Bearer token validation failed', {
      correlationId: req.correlationId,
      reason: err?.name || 'INVALID_TOKEN',
    });
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({
      error: {
        code: 'AUTHENTICATION_REQUIRED',
        message: 'You must provide a valid Bearer token to access this resource.',
        details: [],
        correlationId: req.correlationId,
      },
    });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: {
          code: 'AUTHENTICATION_REQUIRED',
          message: 'You must be authenticated to perform this action.',
          details: [],
          correlationId: req.correlationId,
        },
      });
      return;
    }

    const hasRole = req.user.roles.some(role => allowedRoles.includes(role));
    if (!hasRole) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Access denied. Requires one of roles: [${allowedRoles.join(', ')}]`,
          details: [],
          correlationId: req.correlationId,
        },
      });
      return;
    }

    next();
  };
}
