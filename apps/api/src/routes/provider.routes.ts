import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDatabase } from '@aat/database';
import { calculateQuotationTotals } from '@aat/domain';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { validateBody } from '../middleware/validate';

const router = Router();

async function getProviderProfile(userId: string) {
  const db = getDatabase();
  const profile = await db.queryOne<any>(
    `SELECT * FROM provider_profiles WHERE user_id = ?`,
    [userId]
  );
  if (!profile) {
    throw new AppError('PROFILE_NOT_FOUND', 'Provider profile not found for this user.', 404);
  }
  return profile;
}

const availabilitySchema = z.object({
  isOnline: z.boolean(),
});

const quotationLineSchema = z.object({
  unit: z.enum(['hour', 'acre', 'trip']),
  quantity: z.number().positive().max(10000),
  unitRate: z.number().min(0).max(1000000),
  mobilizationCharge: z.number().min(0).max(500000).default(0),
  materialCharge: z.number().min(0).max(500000).default(0),
  taxAmount: z.number().min(0).max(500000).default(0),
});

const submitQuotationSchema = z.object({
  lines: z.array(quotationLineSchema).min(1).max(20),
  providerNote: z.string().trim().max(500).optional(),
  validHours: z.number().int().min(1).max(168).default(24),
});

// GET /api/v1/provider/profile
router.get('/profile', requireAuth, requireRole('provider'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await getProviderProfile(req.user!.userId);
    const db = getDatabase();
    const services = await db.query(
      `SELECT ps.*, s.name as service_name, s.code as service_code
       FROM provider_services ps
       JOIN services s ON ps.service_id = s.id
       WHERE ps.provider_id = ?`,
      [profile.id]
    );
    res.status(200).json({ success: true, data: { ...profile, services }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/provider/availability
router.patch('/availability', requireAuth, requireRole('provider'), validateBody(availabilitySchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await getProviderProfile(req.user!.userId);
    const db = getDatabase();
    const onlineInt = req.body.isOnline ? 1 : 0;
    await db.execute(`UPDATE provider_profiles SET is_online = ? WHERE id = ?`, [onlineInt, profile.id]);
    await db.execute(`UPDATE provider_services SET is_available = ? WHERE provider_id = ?`, [onlineInt, profile.id]);
    res.status(200).json({
      success: true,
      data: { isOnline: req.body.isOnline },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/provider/dashboard
router.get('/dashboard', requireAuth, requireRole('provider'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await getProviderProfile(req.user!.userId);
    const db = getDatabase();

    const [invCounts, bookingStats, bookings] = await Promise.all([
      db.query<{ status: string; cnt: number }>(
        `SELECT status, COUNT(*) as cnt FROM provider_invitations WHERE provider_id = ? GROUP BY status`,
        [profile.id]
      ),
      db.queryOne<{ total_earnings: number; completed_count: number; active_count: number }>(
        `SELECT
           COALESCE(SUM(CASE WHEN status IN ('COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED') THEN total_amount ELSE 0 END), 0) as total_earnings,
           SUM(CASE WHEN status IN ('COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED') THEN 1 ELSE 0 END) as completed_count,
           SUM(CASE WHEN status IN ('CONFIRMED', 'TRAVEL_READY', 'IN_PROGRESS', 'ARRIVED', 'WORK_STARTED', 'COMPLETION_PENDING_OTP') THEN 1 ELSE 0 END) as active_count
         FROM bookings WHERE provider_id = ?`,
        [profile.id]
      ),
      db.query(
        `SELECT b.id, b.booking_type, b.title, b.title_te, b.details, b.scheduled_date, b.time_window,
                b.address, b.status, b.payment_type, b.payment_status, b.total_amount, b.eta_minutes,
                fp.full_name as farmer_name, u.phone as farmer_phone
         FROM bookings b
         JOIN farmer_profiles fp ON b.farmer_id = fp.id
         JOIN users u ON fp.user_id = u.id
         WHERE b.provider_id = ?
         ORDER BY b.created_at DESC`,
        [profile.id]
      ),
    ]);

    const invMap: Record<string, number> = {};
    invCounts.forEach(r => {
      invMap[r.status] = Number(r.cnt);
    });

    res.status(200).json({
      success: true,
      data: {
        profile: {
          id: profile.id,
          businessName: profile.business_name,
          contactPerson: profile.contact_person,
          providerType: profile.provider_type,
          isOnline: Boolean(profile.is_online),
          isVerified: Boolean(profile.is_verified),
          kycStatus: profile.kyc_status,
          rating: Number(profile.rating || 5),
        },
        kpis: {
          totalEarnings: Number(bookingStats?.total_earnings || 0),
          completedJobs: Number(bookingStats?.completed_count || 0),
          activeJobs: Number(bookingStats?.active_count || 0),
          pendingInvitations: invMap.PENDING || 0,
          quotedInvitations: invMap.QUOTED || 0,
        },
        bookings,
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/provider/invitations?status=
router.get('/invitations', requireAuth, requireRole('provider'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await getProviderProfile(req.user!.userId);
    const db = getDatabase();
    const statusFilter = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : null;

    let sql = `
      SELECT pi.id, pi.request_id, pi.status, pi.distance_km, pi.offer_expires_at, pi.created_at,
             r.scheduled_date, r.time_window, r.estimated_units, r.unit_type, r.notes,
             f.farm_name, f.address as farm_address, d.district_name, s.name as service_name,
             q.id as quotation_id, q.status as quotation_status, q.total_amount as quotation_amount, q.provider_note
      FROM provider_invitations pi
      JOIN service_requests r ON pi.request_id = r.id
      JOIN farms f ON r.farm_id = f.id
      LEFT JOIN districts d ON f.district_id = d.id
      JOIN services s ON r.service_id = s.id
      LEFT JOIN quotations q ON pi.id = q.invitation_id
      WHERE pi.provider_id = ?`;
    const params: any[] = [profile.id];

    if (statusFilter) {
      sql += ` AND pi.status = ?`;
      params.push(statusFilter);
    }
    sql += ` ORDER BY pi.created_at DESC`;

    const invitations = await db.query(sql, params);
    res.status(200).json({ success: true, data: invitations, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/provider/invitations/:id/decline
router.post('/invitations/:id/decline', requireAuth, requireRole('provider'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await getProviderProfile(req.user!.userId);
    const db = getDatabase();
    const inv = await db.queryOne<{ id: string; status: string }>(
      `SELECT id, status FROM provider_invitations WHERE id = ? AND provider_id = ?`,
      [req.params.id, profile.id]
    );
    if (!inv) {
      throw new AppError('NOT_FOUND', 'Invitation not found.', 404);
    }
    if (inv.status !== 'PENDING') {
      throw new AppError('INVALID_STATUS', `Cannot decline invitation in status ${inv.status}.`, 409);
    }
    await db.execute(`UPDATE provider_invitations SET status = 'DECLINED' WHERE id = ?`, [inv.id]);
    res.status(200).json({ success: true, data: { invitationId: inv.id, status: 'DECLINED' }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/provider/invitations/:id/quotation
router.post('/invitations/:id/quotation', requireAuth, requireRole('provider'), validateBody(submitQuotationSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await getProviderProfile(req.user!.userId);
    const db = getDatabase();
    const { lines, providerNote, validHours } = req.body;

    const invitation = await db.queryOne<{
      id: string;
      request_id: string;
      status: string;
      offer_expires_at: string;
    }>(
      `SELECT id, request_id, status, offer_expires_at FROM provider_invitations WHERE id = ? AND provider_id = ?`,
      [req.params.id, profile.id]
    );

    if (!invitation) {
      throw new AppError('NOT_FOUND', 'Invitation not found or does not belong to you.', 404);
    }

    if (invitation.status !== 'PENDING') {
      throw new AppError('INVITATION_CLOSED', `Cannot submit quote for invitation with status: ${invitation.status}.`, 409);
    }

    if (new Date(invitation.offer_expires_at).getTime() < Date.now()) {
      throw new AppError('OFFER_EXPIRED', 'The offer window for this invitation has expired.', 409);
    }

    const existingQuote = await db.queryOne(`SELECT id FROM quotations WHERE invitation_id = ?`, [invitation.id]);
    if (existingQuote) {
      throw new AppError('QUOTE_EXISTS', 'A quotation has already been submitted for this invitation.', 409);
    }

    const { totalAmount, calculatedLines } = calculateQuotationTotals(lines);
    const quotationId = `quote-${uuidv4().substring(0, 8)}`;
    const validUntil = new Date(Date.now() + validHours * 3600 * 1000).toISOString();
    const nowIso = new Date().toISOString();

    await db.transaction(async tx => {
      await tx.execute(
        `INSERT INTO quotations (id, invitation_id, request_id, provider_id, status, total_amount, provider_note, valid_until, created_at)
         VALUES (?, ?, ?, ?, 'PENDING_REVIEW', ?, ?, ?, ?)`,
        [quotationId, invitation.id, invitation.request_id, profile.id, totalAmount, providerNote || null, validUntil, nowIso]
      );

      for (const line of calculatedLines) {
        await tx.execute(
          `INSERT INTO quotation_lines (id, quotation_id, unit, quantity, unit_rate, mobilization_charge, material_charge, tax_amount, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `ql-${uuidv4().substring(0, 8)}`,
            quotationId,
            line.unit,
            line.quantity,
            line.unitRate,
            line.mobilizationCharge || 0,
            line.materialCharge || 0,
            line.taxAmount || 0,
            line.lineTotal,
          ]
        );
      }

      await tx.execute(`UPDATE provider_invitations SET status = 'QUOTED' WHERE id = ?`, [invitation.id]);
      await tx.execute(`UPDATE service_requests SET status = 'QUOTATIONS_RECEIVED', updated_at = ? WHERE id = ?`, [
        nowIso,
        invitation.request_id,
      ]);

      await tx.execute(
        `INSERT INTO outbox_events (id, event_name, payload_json) VALUES (?, 'quotation.submitted', ?)`,
        [
          `evt-${uuidv4().substring(0, 8)}`,
          JSON.stringify({ quotationId, requestId: invitation.request_id, providerId: profile.id, totalAmount }),
        ]
      );
    });

    res.status(201).json({
      success: true,
      data: {
        quotationId,
        totalAmount,
        status: 'PENDING_REVIEW',
        message: 'Quotation submitted and routed to Operations Team for price review.',
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
