import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { getDatabase } from '@aat/database';
import { config } from '@aat/config';
import { AppError } from '../middleware/error';
import { validateBody } from '../middleware/validate';

const router = Router();

// GET /api/v1/districts
router.get('/districts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const { state, search } = req.query;

    let sql = `SELECT * FROM districts WHERE 1=1`;
    const params: any[] = [];

    if (state && typeof state === 'string') {
      sql += ` AND state = ?`;
      params.push(state);
    }
    if (search && typeof search === 'string') {
      sql += ` AND LOWER(district_name) LIKE ?`;
      params.push(`%${search.trim().toLowerCase()}%`);
    }
    sql += ` ORDER BY state ASC, district_name ASC`;

    const districts = await db.query(sql, params);
    res.status(200).json({
      success: true,
      data: districts,
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/services
router.get('/services', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const services = await db.query(`SELECT * FROM services WHERE is_active = 1 ORDER BY id ASC`);
    res.status(200).json({
      success: true,
      data: services,
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/services/:id
router.get('/services/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const service = await db.queryOne(`SELECT * FROM services WHERE id = ? AND is_active = 1`, [
      req.params.id,
    ]);
    if (!service) {
      throw new AppError('NOT_FOUND', 'Service not found', 404);
    }
    const fields = await db.query(
      `SELECT * FROM service_fields WHERE service_id = ? ORDER BY display_order ASC`,
      [req.params.id]
    );
    const parsedFields = fields.map((f: any) => ({
      ...f,
      options: f.options_json ? JSON.parse(f.options_json) : [],
    }));
    res.status(200).json({
      success: true,
      data: { ...service, fields: parsedFields },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/crops
router.get('/crops', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    let sql = `SELECT * FROM crops WHERE is_active = 1`;
    const params: any[] = [];
    if (search) {
      sql += ` AND (LOWER(name) LIKE ? OR LOWER(name_te) LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
    }
    sql += ` ORDER BY display_order ASC, name ASC`;
    const rows = await db.query(sql, params);
    res.status(200).json({ success: true, data: rows, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/equipment?type=tractor|machine|drone|addon&category=&search=
router.get('/equipment', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const { type, category, search, withOperator } = req.query;
    let sql = `SELECT * FROM equipment_catalog WHERE is_active = 1`;
    const params: any[] = [];
    if (type && typeof type === 'string') {
      sql += ` AND equipment_type = ?`;
      params.push(type);
    }
    if (category && typeof category === 'string' && category !== 'All') {
      sql += ` AND LOWER(category) = ?`;
      params.push(category.trim().toLowerCase());
    }
    if (withOperator === 'true') {
      sql += ` AND with_operator = 1`;
    }
    if (search && typeof search === 'string') {
      const q = `%${search.trim().toLowerCase()}%`;
      sql += ` AND (LOWER(name) LIKE ? OR LOWER(name_te) LIKE ? OR LOWER(description) LIKE ?)`;
      params.push(q, q, q);
    }
    sql += ` ORDER BY display_order ASC, name ASC`;
    const rows = await db.query(sql, params);
    res.status(200).json({ success: true, data: rows, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/products?store=agri|drip&category=&search=
router.get('/products', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const { store, category, search } = req.query;
    let sql = `SELECT * FROM store_products WHERE is_active = 1`;
    const params: any[] = [];
    if (store && typeof store === 'string') {
      sql += ` AND store_type = ?`;
      params.push(store);
    }
    if (category && typeof category === 'string' && category !== 'All') {
      sql += ` AND LOWER(category) = ?`;
      params.push(category.trim().toLowerCase());
    }
    if (search && typeof search === 'string') {
      const q = `%${search.trim().toLowerCase()}%`;
      sql += ` AND (LOWER(name) LIKE ? OR LOWER(name_te) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ?)`;
      params.push(q, q, q, q);
    }
    sql += ` ORDER BY display_order ASC, name ASC`;
    const rows = await db.query(sql, params);
    res.status(200).json({ success: true, data: rows, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/search?q=
router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const qRaw = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!qRaw) {
      res.status(200).json({
        success: true,
        data: { equipment: [], products: [], crops: [] },
        correlationId: req.correlationId,
      });
      return;
    }
    const q = `%${qRaw.toLowerCase()}%`;
    const db = getDatabase();
    const [equipment, products, crops] = await Promise.all([
      db.query(
        `SELECT * FROM equipment_catalog WHERE is_active = 1 AND (LOWER(name) LIKE ? OR LOWER(name_te) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ?) LIMIT 10`,
        [q, q, q, q]
      ),
      db.query(
        `SELECT * FROM store_products WHERE is_active = 1 AND (LOWER(name) LIKE ? OR LOWER(name_te) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ?) LIMIT 10`,
        [q, q, q, q]
      ),
      db.query(
        `SELECT * FROM crops WHERE is_active = 1 AND (LOWER(name) LIKE ? OR LOWER(name_te) LIKE ?) LIMIT 6`,
        [q, q]
      ),
    ]);
    res.status(200).json({
      success: true,
      data: { equipment, products, crops },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// Simple weather cache (15 min) powered by Open-Meteo (free, no key needed)
let weatherCache: { key: string; expiresAt: number; data: any } | null = null;
function mapWmoCode(code: number): { condition: string; conditionTe: string } {
  if (code === 0) return { condition: 'Clear Sky', conditionTe: 'నిర్మలమైన ఆకాశం' };
  if (code <= 3) return { condition: 'Partly Cloudy', conditionTe: 'పాక్షికంగా మేఘావృతం' };
  if (code <= 48) return { condition: 'Foggy / Hazy', conditionTe: 'పొగమంచు' };
  if (code <= 67) return { condition: 'Rain Expected', conditionTe: 'వర్షం సూచన' };
  if (code <= 82) return { condition: 'Showers', conditionTe: 'జల్లులు' };
  return { condition: 'Thunderstorm', conditionTe: 'ఉరుములతో వర్షం' };
}

// GET /api/v1/weather?lat=14.4426&lng=79.9865&location=Nellore
router.get('/weather', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lat = Number(req.query.lat) || 14.4426;
    const lng = Number(req.query.lng) || 79.9865;
    const location = typeof req.query.location === 'string' ? req.query.location : 'Nellore, AP';
    const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;

    if (weatherCache && weatherCache.key === key && weatherCache.expiresAt > Date.now()) {
      res.status(200).json({ success: true, data: weatherCache.data, correlationId: req.correlationId });
      return;
    }

    try {
      const url = `${config.weatherApiUrl}?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=Asia%2FKolkata`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);

      if (response.ok) {
        const json: any = await response.json();
        const cur = json.current || {};
        const desc = mapWmoCode(Number(cur.weather_code ?? 1));
        const data = {
          temperatureC: Math.round(Number(cur.temperature_2m ?? 28)),
          humidityPercent: Math.round(Number(cur.relative_humidity_2m ?? 65)),
          windSpeedKmh: Math.round(Number(cur.wind_speed_10m ?? 12)),
          condition: desc.condition,
          conditionTe: desc.conditionTe,
          location,
          source: 'open-meteo',
          isLive: true,
          updatedAt: new Date().toISOString(),
        };
        weatherCache = { key, expiresAt: Date.now() + 15 * 60 * 1000, data };
        res.status(200).json({ success: true, data, correlationId: req.correlationId });
        return;
      }
    } catch {
      // Offline / sandbox fallback with honest source flag
    }

    res.status(200).json({
      success: true,
      data: {
        temperatureC: 28,
        humidityPercent: 65,
        windSpeedKmh: 12,
        condition: 'Partly Cloudy',
        conditionTe: 'పాక్షికంగా మేఘావృతం',
        location,
        source: 'estimated',
        isLive: false,
        updatedAt: new Date().toISOString(),
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/coupons/validate
const couponValidateSchema = z.object({
  code: z.string().trim().min(2).max(40),
  amount: z.number().positive(),
  appliesTo: z.enum(['ALL', 'STORE', 'BOOKING', 'DRONE']).optional(),
});

router.post('/coupons/validate', validateBody(couponValidateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const code = req.body.code.toUpperCase();
    const coupon = await db.queryOne<any>(
      `SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1`,
      [code]
    );
    if (!coupon) {
      throw new AppError('INVALID_COUPON', `Coupon code "${code}" is invalid or inactive.`, 404);
    }
    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
      throw new AppError('COUPON_EXPIRED', 'This coupon has expired.', 400);
    }
    if (req.body.amount < Number(coupon.min_order_amount)) {
      throw new AppError(
        'MIN_ORDER_NOT_MET',
        `Minimum amount of ₹${coupon.min_order_amount} required for coupon ${code}.`,
        400
      );
    }

    let discount =
      coupon.discount_type === 'PERCENT'
        ? (req.body.amount * Number(coupon.discount_value)) / 100
        : Number(coupon.discount_value);
    if (coupon.max_discount) {
      discount = Math.min(discount, Number(coupon.max_discount));
    }
    discount = Math.round(Math.min(discount, req.body.amount) * 100) / 100;

    res.status(200).json({
      success: true,
      data: {
        code: coupon.code,
        description: coupon.description,
        descriptionTe: coupon.description_te,
        discountAmount: discount,
        finalAmount: Math.round((req.body.amount - discount) * 100) / 100,
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
