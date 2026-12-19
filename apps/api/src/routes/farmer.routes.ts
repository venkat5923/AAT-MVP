import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDatabase } from '@aat/database';
import { matchProvidersForRequest } from '@aat/domain';
import { logger } from '@aat/observability';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { validateBody } from '../middleware/validate';

const router = Router();

async function getFarmerProfileId(userId: string): Promise<string> {
  const db = getDatabase();
  const profile = await db.queryOne<{ id: string }>(
    `SELECT id FROM farmer_profiles WHERE user_id = ?`,
    [userId]
  );
  if (!profile) {
    throw new AppError('PROFILE_NOT_FOUND', 'Farmer profile not found for this user.', 404);
  }
  return profile.id;
}

const createFarmSchema = z.object({
  farmName: z.string().trim().min(2).max(120),
  districtId: z.string().trim().min(1),
  address: z.string().trim().min(3).max(300),
  latitude: z.number().min(-90).max(90).default(14.4426),
  longitude: z.number().min(-180).max(180).default(79.9865),
  surveyNumber: z.string().trim().max(80).optional(),
  sizeAcres: z.number().positive().max(10000),
  soilType: z.string().trim().max(80).optional(),
});

const updateFarmSchema = createFarmSchema.partial();

const createRequestSchema = z.object({
  farmId: z.string().trim().min(1),
  serviceId: z.string().trim().default('srv-tractor'),
  scheduledDate: z.string().trim().min(8).max(30),
  timeWindow: z.string().trim().min(3).max(40).default('08:00 - 12:00'),
  estimatedUnits: z.number().positive().max(1000),
  unitType: z.enum(['acre', 'hour', 'trip']).default('acre'),
  implementRequired: z.string().trim().min(2).max(80),
  soilCondition: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(500).optional(),
});

// GET /api/v1/farms
router.get('/farms', requireAuth, requireRole('farmer'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const farmerId = await getFarmerProfileId(req.user!.userId);
    const db = getDatabase();
    const farms = await db.query(
      `SELECT f.*, d.district_name, d.state
       FROM farms f
       LEFT JOIN districts d ON f.district_id = d.id
       WHERE f.farmer_id = ?
       ORDER BY f.created_at DESC`,
      [farmerId]
    );
    res.status(200).json({ success: true, data: farms, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/farms
router.post('/farms', requireAuth, requireRole('farmer'), validateBody(createFarmSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const farmerId = await getFarmerProfileId(req.user!.userId);
    const db = getDatabase();
    const { farmName, districtId, address, latitude, longitude, surveyNumber, sizeAcres, soilType } = req.body;

    const district = await db.queryOne(`SELECT id FROM districts WHERE id = ?`, [districtId]);
    if (!district) {
      throw new AppError('INVALID_DISTRICT', 'Selected district does not exist.', 400);
    }

    const farmId = `farm-${uuidv4().substring(0, 8)}`;
    await db.execute(
      `INSERT INTO farms (id, farmer_id, farm_name, district_id, address, latitude, longitude, survey_number, size_acres, soil_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [farmId, farmerId, farmName, districtId, address, latitude, longitude, surveyNumber || null, sizeAcres, soilType || null]
    );

    const farm = await db.queryOne(
      `SELECT f.*, d.district_name, d.state FROM farms f LEFT JOIN districts d ON f.district_id = d.id WHERE f.id = ?`,
      [farmId]
    );

    res.status(201).json({ success: true, data: farm, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/farms/:id
router.patch('/farms/:id', requireAuth, requireRole('farmer'), validateBody(updateFarmSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const farmerId = await getFarmerProfileId(req.user!.userId);
    const db = getDatabase();
    const existing = await db.queryOne<any>(
      `SELECT * FROM farms WHERE id = ? AND farmer_id = ?`,
      [req.params.id, farmerId]
    );
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Farm not found or access denied.', 404);
    }

    if (req.body.districtId) {
      const dist = await db.queryOne(`SELECT id FROM districts WHERE id = ?`, [req.body.districtId]);
      if (!dist) throw new AppError('INVALID_DISTRICT', 'Selected district does not exist.', 400);
    }

    await db.execute(
      `UPDATE farms SET farm_name = ?, district_id = ?, address = ?, latitude = ?, longitude = ?, survey_number = ?, size_acres = ?, soil_type = ?
       WHERE id = ? AND farmer_id = ?`,
      [
        req.body.farmName ?? existing.farm_name,
        req.body.districtId ?? existing.district_id,
        req.body.address ?? existing.address,
        req.body.latitude ?? existing.latitude,
        req.body.longitude ?? existing.longitude,
        req.body.surveyNumber !== undefined ? req.body.surveyNumber : existing.survey_number,
        req.body.sizeAcres ?? existing.size_acres,
        req.body.soilType !== undefined ? req.body.soilType : existing.soil_type,
        req.params.id,
        farmerId,
      ]
    );

    const updated = await db.queryOne(
      `SELECT f.*, d.district_name, d.state FROM farms f LEFT JOIN districts d ON f.district_id = d.id WHERE f.id = ?`,
      [req.params.id]
    );
    res.status(200).json({ success: true, data: updated, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/farms/:id
router.delete('/farms/:id', requireAuth, requireRole('farmer'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const farmerId = await getFarmerProfileId(req.user!.userId);
    const db = getDatabase();
    const resDel = await db.execute(`DELETE FROM farms WHERE id = ? AND farmer_id = ?`, [req.params.id, farmerId]);
    if (resDel.changes === 0) {
      throw new AppError('NOT_FOUND', 'Farm not found or access denied.', 404);
    }
    res.status(200).json({ success: true, data: { deleted: true, id: req.params.id }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/requests
router.post('/requests', requireAuth, requireRole('farmer'), validateBody(createRequestSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const farmerId = await getFarmerProfileId(req.user!.userId);
    const db = getDatabase();
    const { farmId, serviceId, scheduledDate, timeWindow, estimatedUnits, unitType, implementRequired, soilCondition, notes } = req.body;

    const farm = await db.queryOne(`SELECT id FROM farms WHERE id = ? AND farmer_id = ?`, [farmId, farmerId]);
    if (!farm) {
      throw new AppError('INVALID_FARM', 'Farm not found or does not belong to your account.', 404);
    }

    const service = await db.queryOne(`SELECT id FROM services WHERE id = ? AND is_active = 1`, [serviceId]);
    if (!service) {
      throw new AppError('INVALID_SERVICE', 'Requested service does not exist.', 400);
    }

    const requestId = `req-${uuidv4().substring(0, 8)}`;
    const nowIso = new Date().toISOString();

    await db.transaction(async tx => {
      await tx.execute(
        `INSERT INTO service_requests
          (id, farmer_id, farm_id, service_id, status, scheduled_date, time_window, estimated_units, unit_type, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'SUBMITTED', ?, ?, ?, ?, ?, ?, ?)`,
        [requestId, farmerId, farmId, serviceId, scheduledDate, timeWindow, estimatedUnits, unitType, notes || null, nowIso, nowIso]
      );

      await tx.execute(
        `INSERT INTO request_field_values (id, request_id, field_name, field_value) VALUES (?, ?, 'implementRequired', ?)`,
        [`rfv-${uuidv4().substring(0, 8)}`, requestId, implementRequired]
      );
      if (soilCondition) {
        await tx.execute(
          `INSERT INTO request_field_values (id, request_id, field_name, field_value) VALUES (?, ?, 'soilCondition', ?)`,
          [`rfv-${uuidv4().substring(0, 8)}`, requestId, soilCondition]
        );
      }
    });

    // Run idempotent matching synchronously for immediate UX feedback (no duplicate worker trigger!)
    let matchResult = null;
    try {
      matchResult = await matchProvidersForRequest(db, requestId);
    } catch (matchErr) {
      logger.error('Synchronous matching failed; queuing outbox retry', matchErr, { requestId });
      await db.execute(
        `INSERT INTO outbox_events (id, event_name, payload_json) VALUES (?, 'request.submitted', ?)`,
        [`evt-${uuidv4().substring(0, 8)}`, JSON.stringify({ requestId, farmerId, serviceId })]
      );
    }

    const createdRequest = await db.queryOne(
      `SELECT r.*, f.farm_name, f.address as farm_address, s.name as service_name
       FROM service_requests r
       JOIN farms f ON r.farm_id = f.id
       JOIN services s ON r.service_id = s.id
       WHERE r.id = ?`,
      [requestId]
    );

    res.status(201).json({
      success: true,
      data: { ...createdRequest, matchResult },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/requests
router.get('/requests', requireAuth, requireRole('farmer'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const farmerId = await getFarmerProfileId(req.user!.userId);
    const db = getDatabase();
    const requests = await db.query(
      `SELECT r.*, f.farm_name, f.address as farm_address, s.name as service_name,
              (SELECT COUNT(*) FROM provider_invitations pi WHERE pi.request_id = r.id) as invitations_count,
              (SELECT COUNT(*) FROM quotations q WHERE q.request_id = r.id AND q.status = 'APPROVED') as approved_quotes_count
       FROM service_requests r
       JOIN farms f ON r.farm_id = f.id
       JOIN services s ON r.service_id = s.id
       WHERE r.farmer_id = ?
       ORDER BY r.created_at DESC`,
      [farmerId]
    );
    res.status(200).json({ success: true, data: requests, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/requests/:id (FIXED IDOR: owning farmer, invited provider, or staff/admin only)
router.get('/requests/:id', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const request = await db.queryOne<any>(
      `SELECT r.*, f.farm_name, f.address as farm_address, f.latitude, f.longitude,
              s.name as service_name, fp.full_name as farmer_name, fp.user_id as farmer_user_id
       FROM service_requests r
       JOIN farms f ON r.farm_id = f.id
       JOIN services s ON r.service_id = s.id
       JOIN farmer_profiles fp ON r.farmer_id = fp.id
       WHERE r.id = ?`,
      [req.params.id]
    );

    if (!request) {
      throw new AppError('NOT_FOUND', 'Service request not found.', 404);
    }

    const isAdminOrStaff = req.user!.roles.some(r => r === 'admin' || r === 'staff');
    const isOwner = request.farmer_user_id === req.user!.userId;
    let isInvitedProvider = false;
    if (!isAdminOrStaff && !isOwner && req.user!.providerProfileId) {
      const inv = await db.queryOne(
        `SELECT id FROM provider_invitations WHERE request_id = ? AND provider_id = ?`,
        [req.params.id, req.user!.providerProfileId]
      );
      isInvitedProvider = !!inv;
    }

    if (!isAdminOrStaff && !isOwner && !isInvitedProvider) {
      throw new AppError('FORBIDDEN', 'You do not have permission to view this request.', 403);
    }

    const fieldValues = await db.query(
      `SELECT field_name, field_value FROM request_field_values WHERE request_id = ?`,
      [req.params.id]
    );

    res.status(200).json({
      success: true,
      data: { ...request, fieldValues },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
