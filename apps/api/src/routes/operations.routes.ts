import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDatabase } from '@aat/database';
import { logger } from '@aat/observability';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { validateBody } from '../middleware/validate';

const router = Router();

const reviewSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().trim().min(3, 'Please provide a review reason (min 3 characters).').max(500),
});

const kycSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED', 'PENDING']),
  reason: z.string().trim().max(300).optional(),
});

const districtStatusSchema = z.object({
  districtId: z.string().min(1),
  serviceId: z.string().min(1).default('srv-tractor'),
  status: z.enum(['BOOKABLE', 'WAITLIST', 'UNAVAILABLE']),
});

const assignStaffQueueSchema = z.object({
  providerId: z.string().min(1),
});

const productUpsertSchema = z.object({
  storeType: z.enum(['agri', 'drip']),
  name: z.string().trim().min(2).max(160),
  nameTe: z.string().trim().min(1).max(160).default(''),
  category: z.string().trim().min(2).max(80),
  price: z.number().positive(),
  unit: z.string().trim().min(1).max(40),
  unitTe: z.string().trim().max(40).default(''),
  description: z.string().trim().max(500).default(''),
  subsidyEligible: z.boolean().default(false),
  stockQty: z.number().int().min(0).default(100),
  isActive: z.boolean().default(true),
});

// GET /api/v1/operations/dashboard (Real KPIs & 7-day trend!)
router.get('/dashboard', requireAuth, requireRole('staff', 'admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const [farmers, providers, bookingsAgg, ordersAgg, pendingQuotes, staffQueue, trendRows] = await Promise.all([
      db.queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM farmer_profiles`),
      db.queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM provider_profiles`),
      db.queryOne<{ cnt: number; revenue: number }>(
        `SELECT COUNT(*) as cnt, COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) as revenue FROM bookings`
      ),
      db.queryOne<{ cnt: number; revenue: number }>(
        `SELECT COUNT(*) as cnt, COALESCE(SUM(total_amount), 0) as revenue FROM orders`
      ),
      db.queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM quotations WHERE status = 'PENDING_REVIEW'`),
      db.queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM service_requests WHERE status = 'STAFF_QUEUE'`),
      db.query<{ day: string; bookings: number; revenue: number }>(
        `SELECT SUBSTR(created_at, 1, 10) as day, COUNT(*) as bookings, COALESCE(SUM(total_amount), 0) as revenue
         FROM bookings
         GROUP BY SUBSTR(created_at, 1, 10)
         ORDER BY day DESC
         LIMIT 7`
      ),
    ]);

    res.status(200).json({
      success: true,
      data: {
        kpis: {
          totalFarmers: Number(farmers?.cnt || 0),
          totalProviders: Number(providers?.cnt || 0),
          totalBookings: Number(bookingsAgg?.cnt || 0),
          totalOrders: Number(ordersAgg?.cnt || 0),
          totalRevenue: Number(bookingsAgg?.revenue || 0) + Number(ordersAgg?.revenue || 0),
          pendingPriceReviews: Number(pendingQuotes?.cnt || 0),
          staffQueueCount: Number(staffQueue?.cnt || 0),
        },
        trend: trendRows.reverse(),
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/operations/price-reviews (NO N+1 query!)
router.get('/price-reviews', requireAuth, requireRole('staff', 'admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const statusParam = typeof req.query.status === 'string' ? req.query.status : 'PENDING_REVIEW';

    let sql = `
      SELECT q.*, p.business_name as provider_name, p.rating as provider_rating,
             r.scheduled_date, r.time_window, r.estimated_units, r.unit_type,
             f.farm_name, d.district_name, fp.full_name as farmer_name, fp.user_id as farmer_user_id
      FROM quotations q
      JOIN provider_profiles p ON q.provider_id = p.id
      JOIN service_requests r ON q.request_id = r.id
      JOIN farms f ON r.farm_id = f.id
      LEFT JOIN districts d ON f.district_id = d.id
      JOIN farmer_profiles fp ON r.farmer_id = fp.id`;
    const params: any[] = [];

    if (statusParam !== 'ALL') {
      sql += ` WHERE q.status = ?`;
      params.push(statusParam);
    }
    sql += ` ORDER BY q.created_at DESC`;

    const quotations = await db.query<any>(sql, params);
    if (quotations.length === 0) {
      res.status(200).json({ success: true, data: [], correlationId: req.correlationId });
      return;
    }

    const ids = quotations.map(q => q.id);
    const placeholders = ids.map(() => '?').join(',');
    const allLines = await db.query<any>(
      `SELECT * FROM quotation_lines WHERE quotation_id IN (${placeholders})`,
      ids
    );
    const linesByQuote: Record<string, any[]> = {};
    for (const line of allLines) {
      if (!linesByQuote[line.quotation_id]) linesByQuote[line.quotation_id] = [];
      linesByQuote[line.quotation_id].push(line);
    }

    const enriched = quotations.map(q => ({
      ...q,
      lines: linesByQuote[q.id] || [],
    }));

    res.status(200).json({ success: true, data: enriched, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/operations/quotations/:id/review
router.post('/quotations/:id/review', requireAuth, requireRole('staff', 'admin'), validateBody(reviewSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { decision, reason } = req.body;
    const db = getDatabase();
    const quotation = await db.queryOne<{
      id: string;
      request_id: string;
      status: string;
      total_amount: number;
      farmer_user_id: string;
    }>(
      `SELECT q.id, q.request_id, q.status, q.total_amount, fp.user_id as farmer_user_id
       FROM quotations q
       JOIN service_requests r ON q.request_id = r.id
       JOIN farmer_profiles fp ON r.farmer_id = fp.id
       WHERE q.id = ?`,
      [req.params.id]
    );

    if (!quotation) {
      throw new AppError('NOT_FOUND', 'Quotation not found.', 404);
    }
    if (quotation.status !== 'PENDING_REVIEW') {
      throw new AppError('INVALID_STATUS', `Quotation is already in status: ${quotation.status}`, 409);
    }

    const nowIso = new Date().toISOString();
    await db.transaction(async tx => {
      await tx.execute(`UPDATE quotations SET status = ? WHERE id = ?`, [decision, quotation.id]);
      await tx.execute(
        `INSERT INTO price_reviews (id, quotation_id, reviewer_user_id, decision, reason, reviewed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [`rev-${uuidv4().substring(0, 8)}`, quotation.id, req.user!.userId, decision, reason, nowIso]
      );
      await tx.execute(
        `INSERT INTO audit_events (id, actor_id, actor_role, action, target_type, target_id, reason, correlation_id, metadata_json)
         VALUES (?, ?, ?, ?, 'quotation', ?, ?, ?, ?)`,
        [
          `aud-${uuidv4().substring(0, 8)}`,
          req.user!.userId,
          req.user!.roles.join(','),
          decision === 'APPROVED' ? 'PRICE_REVIEW_APPROVED' : 'PRICE_REVIEW_REJECTED',
          quotation.id,
          reason,
          req.correlationId,
          JSON.stringify({ totalAmount: quotation.total_amount }),
        ]
      );
      await tx.execute(
        `INSERT INTO outbox_events (id, event_name, payload_json) VALUES (?, ?, ?)`,
        [
          `evt-${uuidv4().substring(0, 8)}`,
          decision === 'APPROVED' ? 'quotation.approved' : 'quotation.rejected',
          JSON.stringify({
            quotationId: quotation.id,
            requestId: quotation.request_id,
            farmerUserId: quotation.farmer_user_id,
            totalAmount: quotation.total_amount,
            decision,
            reason,
          }),
        ]
      );
    });

    logger.audit('PRICE_REVIEW_COMPLETED', {
      correlationId: req.correlationId,
      actorId: req.user!.userId,
      targetId: quotation.id,
      decision,
      reason,
    });

    res.status(200).json({
      success: true,
      data: {
        quotationId: quotation.id,
        decision,
        reason,
        message:
          decision === 'APPROVED'
            ? 'Quotation approved and released to farmer.'
            : 'Quotation rejected and held back.',
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/operations/staff-queue
router.get('/staff-queue', requireAuth, requireRole('staff', 'admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const queue = await db.query(
      `SELECT r.*, f.farm_name, f.address as farm_address, d.district_name, fp.full_name as farmer_name
       FROM service_requests r
       JOIN farms f ON r.farm_id = f.id
       LEFT JOIN districts d ON f.district_id = d.id
       JOIN farmer_profiles fp ON r.farmer_id = fp.id
       WHERE r.status = 'STAFF_QUEUE'
       ORDER BY r.created_at ASC`
    );
    res.status(200).json({ success: true, data: queue, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/operations/staff-queue/:requestId/assign
router.post('/staff-queue/:requestId/assign', requireAuth, requireRole('staff', 'admin'), validateBody(assignStaffQueueSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const serviceReq = await db.queryOne(`SELECT id, status FROM service_requests WHERE id = ?`, [req.params.requestId]);
    if (!serviceReq) throw new AppError('NOT_FOUND', 'Service request not found.', 404);

    const provider = await db.queryOne(`SELECT id FROM provider_profiles WHERE id = ?`, [req.body.providerId]);
    if (!provider) throw new AppError('NOT_FOUND', 'Provider not found.', 404);

    const invId = `inv-${uuidv4().substring(0, 8)}`;
    const expiresAt = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    await db.transaction(async tx => {
      await tx.execute(
        `INSERT INTO provider_invitations (id, request_id, provider_id, status, distance_km, offer_expires_at)
         VALUES (?, ?, ?, 'PENDING', 0, ?)
         ON CONFLICT (request_id, provider_id) DO NOTHING`,
        [invId, req.params.requestId, req.body.providerId, expiresAt]
      );
      await tx.execute(
        `UPDATE service_requests SET status = 'OFFER_WINDOW_OPEN', updated_at = ? WHERE id = ?`,
        [new Date().toISOString(), req.params.requestId]
      );
    });

    res.status(200).json({
      success: true,
      data: { requestId: req.params.requestId, providerId: req.body.providerId, invitationId: invId },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/operations/providers
router.get('/providers', requireAuth, requireRole('staff', 'admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const kycFilter = typeof req.query.kycStatus === 'string' && req.query.kycStatus !== 'ALL' ? req.query.kycStatus : null;
    let sql = `
      SELECT p.*, u.phone
      FROM provider_profiles p
      JOIN users u ON p.user_id = u.id`;
    const params: any[] = [];
    if (kycFilter) {
      sql += ` WHERE p.kyc_status = ?`;
      params.push(kycFilter);
    }
    sql += ` ORDER BY p.created_at DESC`;
    const rows = await db.query(sql, params);
    res.status(200).json({ success: true, data: rows, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/operations/providers/:id/kyc
router.patch('/providers/:id/kyc', requireAuth, requireRole('staff', 'admin'), validateBody(kycSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const isVerified = req.body.status === 'VERIFIED' ? 1 : 0;
    const result = await db.execute(
      `UPDATE provider_profiles SET kyc_status = ?, is_verified = ? WHERE id = ?`,
      [req.body.status, isVerified, req.params.id]
    );
    if (result.changes === 0) throw new AppError('NOT_FOUND', 'Provider not found.', 404);

    await db.execute(
      `INSERT INTO audit_events (id, actor_id, actor_role, action, target_type, target_id, reason, correlation_id)
       VALUES (?, ?, ?, 'PROVIDER_KYC_UPDATED', 'provider', ?, ?, ?)`,
      [`aud-${uuidv4().substring(0, 8)}`, req.user!.userId, req.user!.roles.join(','), req.params.id, req.body.reason || req.body.status, req.correlationId]
    );
    res.status(200).json({ success: true, data: { providerId: req.params.id, kycStatus: req.body.status, isVerified: Boolean(isVerified) }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/operations/districts/status
router.get('/districts/status', requireAuth, requireRole('staff', 'admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const rows = await db.query(
      `SELECT d.id as district_id, d.state, d.district_name, d.district_code,
              COALESCE(sas.status, 'BOOKABLE') as status, COALESCE(sas.service_id, 'srv-tractor') as service_id
       FROM districts d
       LEFT JOIN service_area_status sas ON d.id = sas.district_id AND sas.service_id = 'srv-tractor'
       ORDER BY d.state ASC, d.district_name ASC`
    );
    res.status(200).json({ success: true, data: rows, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/operations/districts/status
router.patch('/districts/status', requireAuth, requireRole('admin'), validateBody(districtStatusSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const { districtId, serviceId, status } = req.body;
    await db.execute(
      `INSERT INTO service_area_status (id, district_id, service_id, status)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (district_id, service_id) DO UPDATE SET status = excluded.status`,
      [`area-${districtId}`, districtId, serviceId, status]
    );
    res.status(200).json({ success: true, data: { districtId, serviceId, status }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/operations/products (Admin catalog management)
router.post('/products', requireAuth, requireRole('admin'), validateBody(productUpsertSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const id = `prod-${uuidv4().substring(0, 8)}`;
    const b = req.body;
    await db.execute(
      `INSERT INTO store_products
        (id, store_type, name, name_te, category, price, unit, unit_te, description, subsidy_eligible, stock_qty, is_active, display_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 99)`,
      [id, b.storeType, b.name, b.nameTe || b.name, b.category, b.price, b.unit, b.unitTe || b.unit, b.description, b.subsidyEligible ? 1 : 0, b.stockQty, b.isActive ? 1 : 0]
    );
    const created = await db.queryOne(`SELECT * FROM store_products WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: created, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/operations/audit-events
router.get('/audit-events', requireAuth, requireRole('admin', 'staff'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const events = await db.query(`SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 50`);
    res.status(200).json({ success: true, data: events, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

export default router;
