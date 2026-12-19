import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { getDatabase } from '@aat/database';
import { config } from '@aat/config';
import { UserRole } from '@aat/contracts';
import { generateSixDigitOtp, hashOtpValue, safeTimingEqualHex } from '@aat/domain';
import { logger } from '@aat/observability';
import { AppError } from '../middleware/error';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

const phoneSchema = z
  .string()
  .trim()
  .regex(/^(\+?91)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.');

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const last10 = digits.slice(-10);
  return `+91${last10}`;
}

function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseDurationMs(duration: string, fallbackMs: number): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) return fallbackMs;
  const val = parseInt(match[1], 10);
  const unit = match[2];
  const mult = unit === 's' ? 1000 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 86400000;
  return val * mult;
}

const requestOtpSchema = z.object({
  phone: phoneSchema,
});

const verifyOtpSchema = z.object({
  phone: phoneSchema,
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code.'),
  role: z.enum(['farmer', 'provider']).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  businessName: z.string().trim().min(2).max(150).optional(),
  districtId: z.string().trim().optional(),
  preferredLanguage: z.enum(['en', 'te']).optional(),
  acceptTerms: z.boolean().optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(20),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  preferredLanguage: z.enum(['en', 'te']).optional(),
  districtId: z.string().trim().nullable().optional(),
});

const consentSchema = z.object({
  consentType: z.enum(['TERMS_OF_SERVICE', 'PRIVACY_POLICY', 'SMS_ALERTS']),
});

async function issueTokens(
  db: ReturnType<typeof getDatabase>,
  userId: string,
  phone: string,
  roles: UserRole[]
) {
  const farmerProfile = await db.queryOne<{ id: string }>(
    `SELECT id FROM farmer_profiles WHERE user_id = ?`,
    [userId]
  );
  const providerProfile = await db.queryOne<{ id: string }>(
    `SELECT id FROM provider_profiles WHERE user_id = ?`,
    [userId]
  );

  const primaryProfileId = farmerProfile?.id || providerProfile?.id;
  const sessionId = `sess-${uuidv4().substring(0, 12)}`;
  const rawRefreshToken = crypto.randomBytes(48).toString('hex');
  const refreshHash = hashRefreshToken(rawRefreshToken);
  const refreshExpiresMs = parseDurationMs(config.auth.refreshTokenExpiresIn, 7 * 24 * 3600000);
  const refreshExpiresAt = new Date(Date.now() + refreshExpiresMs).toISOString();

  await db.execute(
    `INSERT INTO sessions (id, user_id, refresh_token_hash, expires_at) VALUES (?, ?, ?, ?)`,
    [sessionId, userId, refreshHash, refreshExpiresAt]
  );

  const token = jwt.sign(
    {
      userId,
      sessionId,
      phone,
      roles,
      profileId: primaryProfileId,
      farmerProfileId: farmerProfile?.id,
      providerProfileId: providerProfile?.id,
    },
    config.auth.jwtSecret,
    { expiresIn: config.auth.jwtExpiresIn as any }
  );

  return {
    token,
    refreshToken: rawRefreshToken,
    expiresIn: config.auth.jwtExpiresIn,
    farmerProfileId: farmerProfile?.id,
    providerProfileId: providerProfile?.id,
    profileId: primaryProfileId,
  };
}

// POST /api/v1/auth/otp/request
router.post('/otp/request', validateBody(requestOtpSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cleanPhone = normalizePhone(req.body.phone);
    const db = getDatabase();

    // Rate limit: max N OTP requests per phone in 5 minutes
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const recent = await db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM otp_challenges WHERE phone = ? AND created_at > ?`,
      [cleanPhone, fiveMinAgo]
    );

    if (recent && Number(recent.cnt) >= config.auth.otpRateLimitPer5Min) {
      throw new AppError(
        'RATE_LIMIT_EXCEEDED',
        'Too many OTP requests. Please wait 5 minutes before trying again.',
        429
      );
    }

    const rawOtp = config.auth.devOtpAutoApprove
      ? config.auth.devOtpCode
      : generateSixDigitOtp();
    const challengeHash = hashOtpValue(rawOtp);
    const expiresAt = new Date(Date.now() + config.auth.otpExpiresInMinutes * 60 * 1000).toISOString();
    const challengeId = `otp-${uuidv4().substring(0, 8)}`;

    await db.execute(
      `INSERT INTO otp_challenges (id, phone, challenge_hash, attempts_count, max_attempts, expires_at, created_at)
       VALUES (?, ?, ?, 0, ?, ?, ?)`,
      [challengeId, cleanPhone, challengeHash, config.auth.otpMaxAttempts, expiresAt, new Date().toISOString()]
    );

    await db.execute(
      `INSERT INTO notification_intents (id, recipient_phone, channel, message, status)
       VALUES (?, ?, 'SMS', ?, 'PENDING')`,
      [
        `notif-${uuidv4().substring(0, 8)}`,
        cleanPhone,
        `Your Akanksha Agree Tech verification code is ${rawOtp}. Valid for ${config.auth.otpExpiresInMinutes} minutes.`,
      ]
    );

    logger.info('OTP challenge created', { correlationId: req.correlationId, phone: cleanPhone });

    res.status(200).json({
      success: true,
      data: {
        message: 'OTP sent successfully to your mobile number.',
        phone: cleanPhone,
        expiresInMinutes: config.auth.otpExpiresInMinutes,
        ...(config.auth.devOtpAutoApprove ? { devOtp: rawOtp } : {}),
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/otp/verify
router.post('/otp/verify', validateBody(verifyOtpSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cleanPhone = normalizePhone(req.body.phone);
    const cleanOtp = req.body.otp;
    const requestedSignupRole: 'farmer' | 'provider' = req.body.role || 'farmer';
    const db = getDatabase();

    // Check challenge first; allow devOtp bypass ONLY outside production when explicitly enabled
    const devOtpBypass = config.auth.devOtpAutoApprove && cleanOtp === config.auth.devOtpCode;

    if (!devOtpBypass) {
      const challenge = await db.queryOne<{
        id: string;
        challenge_hash: string;
        attempts_count: number;
        max_attempts: number;
        expires_at: string;
        verified_at: string | null;
      }>(
        `SELECT * FROM otp_challenges WHERE phone = ? AND verified_at IS NULL ORDER BY created_at DESC LIMIT 1`,
        [cleanPhone]
      );

      if (!challenge) {
        throw new AppError('OTP_NOT_FOUND', 'No active OTP challenge found. Please request a new OTP.', 400);
      }

      if (new Date(challenge.expires_at).getTime() < Date.now()) {
        throw new AppError('OTP_EXPIRED', 'OTP has expired. Please request a new OTP.', 400);
      }

      if (challenge.attempts_count >= challenge.max_attempts) {
        throw new AppError('MAX_ATTEMPTS_EXCEEDED', 'Maximum OTP verification attempts exceeded.', 429);
      }

      const inputHash = hashOtpValue(cleanOtp);
      if (!safeTimingEqualHex(inputHash, challenge.challenge_hash)) {
        await db.execute(
          `UPDATE otp_challenges SET attempts_count = attempts_count + 1 WHERE id = ?`,
          [challenge.id]
        );
        throw new AppError('INVALID_OTP', 'Invalid verification code. Please check and try again.', 400);
      }

      await db.execute(`UPDATE otp_challenges SET verified_at = ? WHERE id = ?`, [
        new Date().toISOString(),
        challenge.id,
      ]);
    }

    // Lookup or create user (NEVER allow self-signup as staff/admin!)
    let user = await db.queryOne<{ id: string; phone: string; status: string }>(
      `SELECT id, phone, status FROM users WHERE phone = ?`,
      [cleanPhone]
    );
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const userId = `usr-${uuidv4().substring(0, 8)}`;
      const nowIso = new Date().toISOString();
      await db.execute(`INSERT INTO users (id, phone, status, created_at, updated_at) VALUES (?, ?, 'ACTIVE', ?, ?)`, [
        userId,
        cleanPhone,
        nowIso,
        nowIso,
      ]);
      user = { id: userId, phone: cleanPhone, status: 'ACTIVE' };

      const roleRecord = await db.queryOne<{ id: string }>(`SELECT id FROM roles WHERE name = ?`, [
        requestedSignupRole,
      ]);
      if (roleRecord) {
        await db.execute(
          `INSERT INTO user_roles (user_id, role_id) VALUES (?, ?) ON CONFLICT (user_id, role_id) DO NOTHING`,
          [userId, roleRecord.id]
        );
      }

      if (requestedSignupRole === 'farmer') {
        const displayName = req.body.fullName || `Farmer ${cleanPhone.slice(-4)}`;
        await db.execute(
          `INSERT INTO farmer_profiles (id, user_id, full_name, preferred_language, district_id)
           VALUES (?, ?, ?, ?, ?)`,
          [
            `prof-farmer-${uuidv4().substring(0, 8)}`,
            userId,
            displayName,
            req.body.preferredLanguage || 'en',
            req.body.districtId || null,
          ]
        );
        await db.execute(
          `INSERT INTO wallet_accounts (id, user_id, balance, currency) VALUES (?, ?, 0, 'INR') ON CONFLICT (user_id) DO NOTHING`,
          [`wal-${uuidv4().substring(0, 8)}`, userId]
        );
      } else {
        // New providers start UNVERIFIED pending ops KYC review
        await db.execute(
          `INSERT INTO provider_profiles (id, user_id, business_name, contact_person, provider_type, is_verified, is_online, kyc_status, rating)
           VALUES (?, ?, ?, ?, 'tractor', 0, 0, 'PENDING', 5.0)`,
          [
            `prof-prov-${uuidv4().substring(0, 8)}`,
            userId,
            req.body.businessName || `Provider ${cleanPhone.slice(-4)}`,
            req.body.fullName || 'Equipment Operator',
          ]
        );
      }

      if (req.body.acceptTerms) {
        for (const ctype of ['TERMS_OF_SERVICE', 'PRIVACY_POLICY']) {
          await db.execute(
            `INSERT INTO consents (id, user_id, consent_type, ip_address, user_agent) VALUES (?, ?, ?, ?, ?)`,
            [
              `cns-${uuidv4().substring(0, 8)}`,
              userId,
              ctype,
              req.ip || null,
              (req.headers['user-agent'] || '').slice(0, 250),
            ]
          );
        }
      }
    } else if (user.status !== 'ACTIVE') {
      throw new AppError('ACCOUNT_DISABLED', 'Your account is currently suspended. Please contact support.', 403);
    }

    const roleRows = await db.query<{ name: UserRole }>(
      `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
      [user.id]
    );
    const roles = roleRows.map(r => r.name);

    const tokenData = await issueTokens(db, user.id, user.phone, roles);

    logger.audit('USER_AUTHENTICATED', {
      correlationId: req.correlationId,
      actorId: user.id,
      actorRole: roles.join(','),
      phone: user.phone,
    });

    res.status(200).json({
      success: true,
      data: {
        token: tokenData.token,
        refreshToken: tokenData.refreshToken,
        expiresIn: tokenData.expiresIn,
        isNewUser,
        user: {
          id: user.id,
          phone: user.phone,
          roles,
          profileId: tokenData.profileId,
          farmerProfileId: tokenData.farmerProfileId,
          providerProfileId: tokenData.providerProfileId,
        },
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/refresh
router.post('/refresh', validateBody(refreshSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const tokenHash = hashRefreshToken(req.body.refreshToken);

    const session = await db.queryOne<{
      id: string;
      user_id: string;
      expires_at: string;
      revoked_at: string | null;
    }>(`SELECT * FROM sessions WHERE refresh_token_hash = ?`, [tokenHash]);

    if (!session || session.revoked_at || new Date(session.expires_at).getTime() < Date.now()) {
      throw new AppError('INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired. Please sign in again.', 401);
    }

    const user = await db.queryOne<{ id: string; phone: string; status: string }>(
      `SELECT id, phone, status FROM users WHERE id = ?`,
      [session.user_id]
    );
    if (!user || user.status !== 'ACTIVE') {
      throw new AppError('ACCOUNT_DISABLED', 'User account is unavailable.', 401);
    }

    // Rotate session (revoke old, issue new)
    await db.execute(`UPDATE sessions SET revoked_at = ? WHERE id = ?`, [new Date().toISOString(), session.id]);

    const roleRows = await db.query<{ name: UserRole }>(
      `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
      [user.id]
    );
    const roles = roleRows.map(r => r.name);

    const tokenData = await issueTokens(db, user.id, user.phone, roles);

    res.status(200).json({
      success: true,
      data: {
        token: tokenData.token,
        refreshToken: tokenData.refreshToken,
        expiresIn: tokenData.expiresIn,
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/logout
router.post('/logout', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    if (req.user?.sessionId) {
      await db.execute(`UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?`, [
        new Date().toISOString(),
        req.user.sessionId,
        req.user.userId,
      ]);
    }
    res.status(200).json({
      success: true,
      data: { message: 'Logged out successfully.' },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/me
router.get('/me', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const user = await db.queryOne<{ id: string; phone: string; status: string; created_at: string }>(
      `SELECT id, phone, status, created_at FROM users WHERE id = ?`,
      [req.user!.userId]
    );
    if (!user) {
      throw new AppError('AUTHENTICATION_REQUIRED', 'User no longer exists.', 401);
    }

    const farmerProfile = await db.queryOne(
      `SELECT fp.*, d.district_name, d.state
       FROM farmer_profiles fp
       LEFT JOIN districts d ON fp.district_id = d.id
       WHERE fp.user_id = ?`,
      [user.id]
    );
    const providerProfile = await db.queryOne(
      `SELECT * FROM provider_profiles WHERE user_id = ?`,
      [user.id]
    );

    res.status(200).json({
      success: true,
      data: {
        ...user,
        roles: req.user!.roles,
        profile: farmerProfile || providerProfile || null,
        farmerProfile: farmerProfile || null,
        providerProfile: providerProfile || null,
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/auth/me
router.patch('/me', requireAuth, validateBody(updateProfileSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const { fullName, preferredLanguage, districtId } = req.body;

    if (districtId) {
      const dist = await db.queryOne(`SELECT id FROM districts WHERE id = ?`, [districtId]);
      if (!dist) throw new AppError('INVALID_DISTRICT', 'Selected district does not exist.', 400);
    }

    const farmerProfile = await db.queryOne<{ id: string; full_name: string; preferred_language: string; district_id: string | null }>(
      `SELECT id, full_name, preferred_language, district_id FROM farmer_profiles WHERE user_id = ?`,
      [req.user!.userId]
    );

    if (farmerProfile) {
      await db.execute(
        `UPDATE farmer_profiles SET full_name = ?, preferred_language = ?, district_id = ? WHERE id = ?`,
        [
          fullName ?? farmerProfile.full_name,
          preferredLanguage ?? farmerProfile.preferred_language,
          districtId !== undefined ? districtId : farmerProfile.district_id,
          farmerProfile.id,
        ]
      );
    }

    const providerProfile = await db.queryOne<{ id: string; contact_person: string }>(
      `SELECT id, contact_person FROM provider_profiles WHERE user_id = ?`,
      [req.user!.userId]
    );
    if (providerProfile && fullName) {
      await db.execute(`UPDATE provider_profiles SET contact_person = ? WHERE id = ?`, [
        fullName,
        providerProfile.id,
      ]);
    }

    const updatedFarmer = await db.queryOne(
      `SELECT fp.*, d.district_name, d.state FROM farmer_profiles fp LEFT JOIN districts d ON fp.district_id = d.id WHERE fp.user_id = ?`,
      [req.user!.userId]
    );

    res.status(200).json({
      success: true,
      data: { message: 'Profile updated.', farmerProfile: updatedFarmer },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/consents
router.post('/consents', requireAuth, validateBody(consentSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const id = `cns-${uuidv4().substring(0, 8)}`;
    await db.execute(
      `INSERT INTO consents (id, user_id, consent_type, ip_address, user_agent) VALUES (?, ?, ?, ?, ?)`,
      [id, req.user!.userId, req.body.consentType, req.ip || null, (req.headers['user-agent'] || '').slice(0, 250)]
    );
    res.status(201).json({
      success: true,
      data: { id, consentType: req.body.consentType },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/me/permissions
router.get('/me/permissions', requireAuth, (req: Request, res: Response) => {
  const roles = req.user!.roles;
  res.status(200).json({
    success: true,
    data: {
      userId: req.user!.userId,
      roles,
      canRequestTractor: roles.includes('farmer'),
      canSubmitQuotation: roles.includes('provider'),
      canReviewPrices: roles.includes('staff') || roles.includes('admin'),
      canManageCatalog: roles.includes('admin'),
    },
    correlationId: req.correlationId,
  });
});

export default router;
