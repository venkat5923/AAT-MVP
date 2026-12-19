import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDatabase } from '@aat/database';
import {
  assertBookingTransitionAllowed,
  decryptOtpForOwner,
  encryptOtpForOwner,
  generateSixDigitOtp,
  hashOtpValue,
  selectQuotationAtomic,
  verifyWorkCompletion,
} from '@aat/domain';
import { BookingStatus } from '@aat/contracts';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { validateBody } from '../middleware/validate';

const router = Router();

const selectQuoteSchema = z.object({
  paymentCondition: z.enum(['CASH', 'ONLINE', 'WALLET']).default('CASH'),
});

const directBookingSchema = z.object({
  bookingType: z.enum(['tractor', 'drone', 'machine', 'package']).default('tractor'),
  cropName: z.string().trim().min(1).max(100),
  cropNameTe: z.string().trim().max(100).optional(),
  acres: z.number().positive().max(1000),
  services: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        nameTe: z.string().optional(),
        unitRate: z.number().min(0),
        unitType: z.string().min(1),
        quantity: z.number().positive(),
      })
    )
    .min(1),
  scheduledDate: z.string().trim().min(8).max(30),
  timeWindow: z.string().trim().min(2).max(40),
  address: z.string().trim().min(3).max(300),
  notes: z.string().trim().max(500).optional(),
  couponCode: z.string().trim().max(40).optional(),
  paymentMethod: z.enum(['upi', 'card', 'netbanking', 'wallet', 'cash']),
  paymentRef: z.string().trim().max(120).optional(),
});

const tripUpdateSchema = z.object({
  newStatus: z.enum([
    'TRAVEL_READY',
    'IN_PROGRESS',
    'ARRIVED',
    'WORK_STARTED',
    'COMPLETION_PENDING_OTP',
    'COMPLETED',
  ]),
  note: z.string().trim().max(300).optional(),
});

const locationUpdateSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  etaMinutes: z.number().int().min(0).max(600).optional(),
});

const messageSchema = z.object({
  message: z.string().trim().min(1).max(600),
});

const verifyCompletionSchema = z.object({
  completionOtp: z.string().trim().regex(/^\d{6}$/, 'Completion OTP must be 6 digits.'),
});

function sanitizeBookingForClient(booking: any, viewerIsFarmer: boolean, viewerIsStaffOrAdmin: boolean) {
  const { completion_otp_hash: _hash, completion_otp_encrypted: encOtp, ...safe } = booking;
  if (viewerIsFarmer || viewerIsStaffOrAdmin) {
    safe.completionOtp = decryptOtpForOwner(encOtp);
  }
  return safe;
}

// GET /api/v1/requests/:requestId/quotations (FIXED IDOR + NO N+1)
router.get('/requests/:requestId/quotations', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const requestRow = await db.queryOne<{ id: string; farmer_user_id: string }>(
      `SELECT r.id, fp.user_id as farmer_user_id
       FROM service_requests r
       JOIN farmer_profiles fp ON r.farmer_id = fp.id
       WHERE r.id = ?`,
      [req.params.requestId]
    );
    if (!requestRow) {
      throw new AppError('NOT_FOUND', 'Service request not found.', 404);
    }

    const isStaffOrAdmin = req.user!.roles.some(r => r === 'staff' || r === 'admin');
    const isOwner = requestRow.farmer_user_id === req.user!.userId;
    if (!isStaffOrAdmin && !isOwner) {
      throw new AppError('FORBIDDEN', 'You do not have permission to view quotations for this request.', 403);
    }

    const quotes = await db.query<any>(
      `SELECT q.*, p.business_name as provider_name, p.contact_person, p.rating as provider_rating,
              pi.distance_km
       FROM quotations q
       JOIN provider_profiles p ON q.provider_id = p.id
       JOIN provider_invitations pi ON q.invitation_id = pi.id
       WHERE q.request_id = ? AND q.status IN ('APPROVED', 'SELECTED')
       ORDER BY q.total_amount ASC`,
      [req.params.requestId]
    );

    if (quotes.length === 0) {
      res.status(200).json({ success: true, data: [], correlationId: req.correlationId });
      return;
    }

    const ids = quotes.map(q => q.id);
    const placeholders = ids.map(() => '?').join(',');
    const allLines = await db.query<any>(`SELECT * FROM quotation_lines WHERE quotation_id IN (${placeholders})`, ids);
    const linesByQuote: Record<string, any[]> = {};
    for (const l of allLines) {
      if (!linesByQuote[l.quotation_id]) linesByQuote[l.quotation_id] = [];
      linesByQuote[l.quotation_id].push(l);
    }

    res.status(200).json({
      success: true,
      data: quotes.map(q => ({ ...q, lines: linesByQuote[q.id] || [] })),
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/quotations/:id/select
router.post('/quotations/:id/select', requireAuth, requireRole('farmer'), validateBody(selectQuoteSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const result = await selectQuotationAtomic(db, req.params.id, req.user!.userId, req.body.paymentCondition);
    res.status(201).json({
      success: true,
      data: {
        ...result,
        message: 'Booking confirmed! Save your completion OTP and share it only after work is done.',
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/bookings?status=
router.get('/bookings', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const statusFilter = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : null;
    const isStaffOrAdmin = req.user!.roles.some(r => r === 'staff' || r === 'admin');

    let where = '';
    const params: any[] = [];

    if (isStaffOrAdmin) {
      where = '1=1';
    } else if (req.user!.roles.includes('farmer') && req.user!.farmerProfileId) {
      where = 'b.farmer_id = ?';
      params.push(req.user!.farmerProfileId);
    } else if (req.user!.roles.includes('provider') && req.user!.providerProfileId) {
      where = 'b.provider_id = ?';
      params.push(req.user!.providerProfileId);
    } else {
      res.status(200).json({ success: true, data: [], correlationId: req.correlationId });
      return;
    }

    if (statusFilter === 'ONGOING') {
      where += ` AND b.status IN ('CONFIRMED','AWAITING_PAYMENT','TRAVEL_READY','IN_PROGRESS','ARRIVED','WORK_STARTED','COMPLETION_PENDING_OTP')`;
    } else if (statusFilter === 'COMPLETED') {
      where += ` AND b.status IN ('COMPLETED','CASH_CLOSED','SETTLEMENT_RELEASED')`;
    } else if (statusFilter === 'CANCELLED') {
      where += ` AND b.status IN ('CANCELLED','REFUND_PENDING','REFUNDED')`;
    }

    const rows = await db.query<any>(
      `SELECT b.*, fp.full_name as farmer_name, fp.user_id as farmer_user_id,
              pp.business_name as provider_business, pp.contact_person as driver_name, pp.rating as provider_rating,
              pu.phone as driver_phone
       FROM bookings b
       JOIN farmer_profiles fp ON b.farmer_id = fp.id
       JOIN provider_profiles pp ON b.provider_id = pp.id
       JOIN users pu ON pp.user_id = pu.id
       WHERE ${where}
       ORDER BY b.created_at DESC`,
      params
    );

    res.status(200).json({
      success: true,
      data: rows.map(r => sanitizeBookingForClient(r, r.farmer_user_id === req.user!.userId, isStaffOrAdmin)),
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/bookings/direct (Direct catalog booking flow with real DB + wallet + coupon!)
router.post('/bookings/direct', requireAuth, requireRole('farmer'), validateBody(directBookingSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const b = req.body;

    const farmer = await db.queryOne<{ id: string; full_name: string }>(
      `SELECT id, full_name FROM farmer_profiles WHERE user_id = ?`,
      [req.user!.userId]
    );
    if (!farmer) throw new AppError('PROFILE_NOT_FOUND', 'Farmer profile not found.', 404);

    // Choose a verified provider matching booking type (fallback to any verified provider)
    const provider =
      (await db.queryOne<any>(
        `SELECT id, business_name, contact_person, rating FROM provider_profiles
         WHERE is_verified = 1 AND provider_type = ? ORDER BY is_online DESC, rating DESC LIMIT 1`,
        [b.bookingType === 'drone' ? 'drone' : 'tractor']
      )) ||
      (await db.queryOne<any>(
        `SELECT id, business_name, contact_person, rating FROM provider_profiles WHERE is_verified = 1 LIMIT 1`
      ));
    if (!provider) {
      throw new AppError('NO_PROVIDER', 'No verified service provider is currently available.', 503);
    }

    // Server-side total calculation
    let subtotal = 0;
    for (const s of b.services) {
      subtotal += s.unitRate * s.quantity;
    }
    subtotal = Math.round(subtotal * 100) / 100;

    let discountAmount = 0;
    let appliedCouponId: string | null = null;
    let appliedCouponCode: string | null = null;
    if (b.couponCode) {
      const coupon = await db.queryOne<any>(
        `SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1`,
        [b.couponCode.toUpperCase()]
      );
      if (coupon && subtotal >= Number(coupon.min_order_amount)) {
        let d =
          coupon.discount_type === 'PERCENT'
            ? (subtotal * Number(coupon.discount_value)) / 100
            : Number(coupon.discount_value);
        if (coupon.max_discount) d = Math.min(d, Number(coupon.max_discount));
        discountAmount = Math.round(Math.min(d, subtotal) * 100) / 100;
        appliedCouponId = coupon.id;
        appliedCouponCode = coupon.code;
      }
    }

    const totalAmount = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
    const paymentType = b.paymentMethod === 'cash' ? 'CASH' : b.paymentMethod === 'wallet' ? 'WALLET' : 'ONLINE';
    const paymentStatus = b.paymentMethod === 'cash' ? 'PENDING' : 'PAID';

    const bookingId = `SVAG${Date.now().toString().slice(-8)}`;
    const rawOtp = generateSixDigitOtp();
    const otpHash = hashOtpValue(rawOtp);
    const otpEnc = encryptOtpForOwner(rawOtp);
    const nowIso = new Date().toISOString();

    const title = `${b.cropName} — ${b.services.map((s: any) => s.name).slice(0, 2).join(', ')}`;
    const titleTe = `${b.cropNameTe || b.cropName} — ${b.services.map((s: any) => s.nameTe || s.name).slice(0, 2).join(', ')}`;
    const details = `${b.acres} Acres • ${b.services.map((s: any) => `${s.name} (${s.quantity} ${s.unitType})`).join(', ')}`;
    const detailsTe = `${b.acres} ఎకరాలు • ${b.services.map((s: any) => s.nameTe || s.name).join(', ')}`;

    await db.transaction(async tx => {
      if (b.paymentMethod === 'wallet') {
        const wallet = await tx.queryOne<{ id: string; balance: number }>(
          `SELECT id, balance FROM wallet_accounts WHERE user_id = ?`,
          [req.user!.userId]
        );
        if (!wallet || Number(wallet.balance) < totalAmount) {
          throw new AppError('INSUFFICIENT_BALANCE', 'Insufficient wallet balance for this booking.', 400);
        }
        await tx.execute(
          `UPDATE wallet_accounts SET balance = balance - ?, updated_at = ? WHERE id = ?`,
          [totalAmount, nowIso, wallet.id]
        );
        await tx.execute(
          `INSERT INTO wallet_transactions (id, wallet_id, title, title_te, amount, txn_type, category, reference_id, created_at)
           VALUES (?, ?, ?, ?, ?, 'debit', 'Booking', ?, ?)`,
          [
            `TXN-${uuidv4().substring(0, 6).toUpperCase()}`,
            wallet.id,
            `${b.cropName} Mechanization Booking`,
            `${b.cropNameTe || b.cropName} బుకింగ్ చెల్లింపు`,
            totalAmount,
            bookingId,
            nowIso,
          ]
        );
      }

      await tx.execute(
        `INSERT INTO bookings
          (id, farmer_id, provider_id, booking_type, title, title_te, details, details_te,
           scheduled_date, time_window, address, crop_name, acres, equipment_plate, eta_minutes,
           driver_lat, driver_lng, coupon_code, discount_amount, status, payment_type, payment_status,
           total_amount, completion_otp_hash, completion_otp_encrypted, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 20, 14.444, 79.987, ?, ?, 'IN_PROGRESS', ?, ?, ?, ?, ?, ?, ?)`,
        [
          bookingId,
          farmer.id,
          provider.id,
          b.bookingType,
          title,
          titleTe,
          details,
          detailsTe,
          b.scheduledDate,
          b.timeWindow,
          b.address,
          b.cropName,
          b.acres,
          b.bookingType === 'drone' ? 'DRN-AP-401' : 'AP 26 AB 1234',
          appliedCouponCode,
          discountAmount,
          paymentType,
          paymentStatus,
          totalAmount,
          otpHash,
          otpEnc,
          nowIso,
          nowIso,
        ]
      );

      await tx.execute(
        `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by_user_id, note, created_at)
         VALUES (?, ?, NULL, 'CONFIRMED', ?, 'Booking confirmed.', ?)`,
        [`bsh-${uuidv4().substring(0, 8)}`, bookingId, req.user!.userId, nowIso]
      );
      await tx.execute(
        `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by_user_id, note, created_at)
         VALUES (?, ?, 'CONFIRMED', 'IN_PROGRESS', ?, 'Provider dispatched.', ?)`,
        [`bsh-${uuidv4().substring(0, 8)}`, bookingId, req.user!.userId, nowIso]
      );

      await tx.execute(
        `INSERT INTO payments (id, user_id, purpose, reference_id, amount, method, method_ref, status, provider)
         VALUES (?, ?, 'BOOKING', ?, ?, ?, ?, ?, 'simulated')`,
        [
          `pay-${uuidv4().substring(0, 8)}`,
          req.user!.userId,
          bookingId,
          totalAmount,
          b.paymentMethod,
          b.paymentRef || null,
          b.paymentMethod === 'cash' ? 'PENDING' : 'PAID',
        ]
      );

      if (appliedCouponId) {
        await tx.execute(
          `INSERT INTO coupon_redemptions (id, coupon_id, user_id, reference_type, reference_id, discount_amount)
           VALUES (?, ?, ?, 'BOOKING', ?, ?)`,
          [`crd-${uuidv4().substring(0, 8)}`, appliedCouponId, req.user!.userId, bookingId, discountAmount]
        );
      }

      await tx.execute(
        `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read)
         VALUES (?, ?, 'Booking Confirmed', 'బుకింగ్ నిర్ధారించబడింది', ?, ?, 'booking', ?, 0)`,
        [
          `unotif-${uuidv4().substring(0, 8)}`,
          req.user!.userId,
          `${provider.contact_person} has been assigned to booking #${bookingId}.`,
          `బుకింగ్ #${bookingId}కు ${provider.contact_person} కేటాయించబడ్డారు.`,
          `/bookings/${bookingId}/tracking`,
        ]
      );
    });

    const created = await db.queryOne<any>(
      `SELECT b.*, pp.business_name as provider_business, pp.contact_person as driver_name,
              pp.rating as provider_rating, pu.phone as driver_phone
       FROM bookings b
       JOIN provider_profiles pp ON b.provider_id = pp.id
       JOIN users pu ON pp.user_id = pu.id
       WHERE b.id = ?`,
      [bookingId]
    );

    res.status(201).json({
      success: true,
      data: sanitizeBookingForClient(created, true, false),
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/bookings/:id (FIXED IDOR + strips completion_otp_hash!)
router.get('/bookings/:id', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const booking = await db.queryOne<any>(
      `SELECT b.*, fp.full_name as farmer_name, fp.user_id as farmer_user_id, fu.phone as farmer_phone,
              pp.business_name as provider_business, pp.contact_person as driver_name, pp.user_id as provider_user_id,
              pp.rating as provider_rating, pu.phone as driver_phone
       FROM bookings b
       JOIN farmer_profiles fp ON b.farmer_id = fp.id
       JOIN users fu ON fp.user_id = fu.id
       JOIN provider_profiles pp ON b.provider_id = pp.id
       JOIN users pu ON pp.user_id = pu.id
       WHERE b.id = ?`,
      [req.params.id]
    );

    if (!booking) {
      throw new AppError('NOT_FOUND', 'Booking not found.', 404);
    }

    const isStaffOrAdmin = req.user!.roles.some(r => r === 'staff' || r === 'admin');
    const isFarmer = booking.farmer_user_id === req.user!.userId;
    const isProvider = booking.provider_user_id === req.user!.userId;

    if (!isStaffOrAdmin && !isFarmer && !isProvider) {
      throw new AppError('FORBIDDEN', 'You do not have permission to view this booking.', 403);
    }

    const history = await db.query(
      `SELECT id, from_status, to_status, note, created_at FROM booking_status_history WHERE booking_id = ? ORDER BY created_at ASC`,
      [booking.id]
    );
    const quotationLines = booking.quotation_id
      ? await db.query(`SELECT * FROM quotation_lines WHERE quotation_id = ?`, [booking.quotation_id])
      : [];

    const safe = sanitizeBookingForClient(booking, isFarmer, isStaffOrAdmin);
    res.status(200).json({
      success: true,
      data: { ...safe, history, quotationLines },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/bookings/:id/cancel
router.post('/bookings/:id/cancel', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const booking = await db.queryOne<any>(
      `SELECT b.*, fp.user_id as farmer_user_id
       FROM bookings b JOIN farmer_profiles fp ON b.farmer_id = fp.id WHERE b.id = ?`,
      [req.params.id]
    );
    if (!booking) throw new AppError('NOT_FOUND', 'Booking not found.', 404);
    const isStaffOrAdmin = req.user!.roles.some(r => r === 'staff' || r === 'admin');
    if (!isStaffOrAdmin && booking.farmer_user_id !== req.user!.userId) {
      throw new AppError('FORBIDDEN', 'Only the booking owner can cancel this booking.', 403);
    }

    assertBookingTransitionAllowed(booking.status, 'CANCELLED');
    const nowIso = new Date().toISOString();
    const nextPaymentStatus = booking.payment_status === 'PAID' ? 'REFUNDED' : 'CANCELLED';

    await db.transaction(async tx => {
      await tx.execute(
        `UPDATE bookings SET status = 'CANCELLED', payment_status = ?, updated_at = ? WHERE id = ?`,
        [nextPaymentStatus, nowIso, booking.id]
      );
      await tx.execute(
        `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by_user_id, note, created_at)
         VALUES (?, ?, ?, 'CANCELLED', ?, ?, ?)`,
        [`bsh-${uuidv4().substring(0, 8)}`, booking.id, booking.status, req.user!.userId, req.body?.reason || 'Cancelled by user.', nowIso]
      );
      if (booking.payment_status === 'PAID' && Number(booking.total_amount) > 0) {
        const wallet = await tx.queryOne<{ id: string }>(`SELECT id FROM wallet_accounts WHERE user_id = ?`, [booking.farmer_user_id]);
        if (wallet) {
          await tx.execute(`UPDATE wallet_accounts SET balance = balance + ?, updated_at = ? WHERE id = ?`, [
            booking.total_amount,
            nowIso,
            wallet.id,
          ]);
          await tx.execute(
            `INSERT INTO wallet_transactions (id, wallet_id, title, title_te, amount, txn_type, category, reference_id, created_at)
             VALUES (?, ?, ?, ?, ?, 'credit', 'Refund', ?, ?)`,
            [`TXN-${uuidv4().substring(0, 6).toUpperCase()}`, wallet.id, `Refund for #${booking.id}`, `బుకింగ్ #${booking.id} రీఫండ్`, booking.total_amount, booking.id, nowIso]
          );
        }
      }
    });

    res.status(200).json({
      success: true,
      data: { bookingId: booking.id, status: 'CANCELLED', paymentStatus: nextPaymentStatus },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/bookings/:id/receipt
router.get('/bookings/:id/receipt', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const booking = await db.queryOne<any>(
      `SELECT b.id, b.title, b.title_te, b.details, b.scheduled_date, b.time_window, b.address,
              b.status, b.payment_type, b.payment_status, b.total_amount, b.discount_amount, b.coupon_code,
              b.created_at, fp.full_name as farmer_name, fp.user_id as farmer_user_id,
              pp.business_name as provider_business, pp.user_id as provider_user_id
       FROM bookings b
       JOIN farmer_profiles fp ON b.farmer_id = fp.id
       JOIN provider_profiles pp ON b.provider_id = pp.id
       WHERE b.id = ?`,
      [req.params.id]
    );
    if (!booking) throw new AppError('NOT_FOUND', 'Booking not found.', 404);
    const isStaffOrAdmin = req.user!.roles.some(r => r === 'staff' || r === 'admin');
    if (!isStaffOrAdmin && booking.farmer_user_id !== req.user!.userId && booking.provider_user_id !== req.user!.userId) {
      throw new AppError('FORBIDDEN', 'Access denied.', 403);
    }
    res.status(200).json({ success: true, data: booking, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/bookings/:id/trip-update (FIXED IDOR + transition graph + outbox!)
router.post('/bookings/:id/trip-update', requireAuth, requireRole('provider'), validateBody(tripUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { newStatus, note } = req.body;
    const db = getDatabase();

    const booking = await db.queryOne<any>(
      `SELECT b.id, b.status, pp.user_id as provider_user_id, fp.user_id as farmer_user_id
       FROM bookings b
       JOIN provider_profiles pp ON b.provider_id = pp.id
       JOIN farmer_profiles fp ON b.farmer_id = fp.id
       WHERE b.id = ?`,
      [req.params.id]
    );

    if (!booking) throw new AppError('NOT_FOUND', 'Booking not found.', 404);
    if (booking.provider_user_id !== req.user!.userId) {
      throw new AppError('FORBIDDEN', 'Only the assigned provider can update trip status.', 403);
    }

    assertBookingTransitionAllowed(booking.status, newStatus);
    const nowIso = new Date().toISOString();

    await db.transaction(async tx => {
      await tx.execute(`UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?`, [newStatus, nowIso, booking.id]);
      await tx.execute(
        `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by_user_id, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `bsh-${uuidv4().substring(0, 8)}`,
          booking.id,
          booking.status,
          newStatus as BookingStatus,
          req.user!.userId,
          note || `Provider updated status to ${newStatus}`,
          nowIso,
        ]
      );
      await tx.execute(
        `INSERT INTO outbox_events (id, event_name, payload_json) VALUES (?, 'booking.status_changed', ?)`,
        [
          `evt-${uuidv4().substring(0, 8)}`,
          JSON.stringify({ bookingId: booking.id, farmerUserId: booking.farmer_user_id, newStatus }),
        ]
      );
    });

    res.status(200).json({
      success: true,
      data: { bookingId: booking.id, previousStatus: booking.status, newStatus },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/bookings/:id/location
router.patch('/bookings/:id/location', requireAuth, requireRole('provider'), validateBody(locationUpdateSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const booking = await db.queryOne<any>(
      `SELECT b.id, pp.user_id as provider_user_id
       FROM bookings b JOIN provider_profiles pp ON b.provider_id = pp.id WHERE b.id = ?`,
      [req.params.id]
    );
    if (!booking) throw new AppError('NOT_FOUND', 'Booking not found.', 404);
    if (booking.provider_user_id !== req.user!.userId) {
      throw new AppError('FORBIDDEN', 'Only the assigned provider can update location.', 403);
    }
    await db.execute(
      `UPDATE bookings SET driver_lat = ?, driver_lng = ?, eta_minutes = COALESCE(?, eta_minutes), updated_at = ? WHERE id = ?`,
      [req.body.lat, req.body.lng, req.body.etaMinutes ?? null, new Date().toISOString(), booking.id]
    );
    res.status(200).json({ success: true, data: req.body, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/bookings/:id/messages
router.get('/bookings/:id/messages', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const booking = await db.queryOne<any>(
      `SELECT b.id, fp.user_id as farmer_user_id, pp.user_id as provider_user_id
       FROM bookings b
       JOIN farmer_profiles fp ON b.farmer_id = fp.id
       JOIN provider_profiles pp ON b.provider_id = pp.id
       WHERE b.id = ?`,
      [req.params.id]
    );
    if (!booking) throw new AppError('NOT_FOUND', 'Booking not found.', 404);
    const isStaffOrAdmin = req.user!.roles.some(r => r === 'staff' || r === 'admin');
    if (!isStaffOrAdmin && booking.farmer_user_id !== req.user!.userId && booking.provider_user_id !== req.user!.userId) {
      throw new AppError('FORBIDDEN', 'Access denied.', 403);
    }
    const messages = await db.query(
      `SELECT * FROM booking_messages WHERE booking_id = ? ORDER BY created_at ASC`,
      [booking.id]
    );
    res.status(200).json({ success: true, data: messages, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/bookings/:id/messages
router.post('/bookings/:id/messages', requireAuth, validateBody(messageSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const booking = await db.queryOne<any>(
      `SELECT b.id, fp.user_id as farmer_user_id, pp.user_id as provider_user_id
       FROM bookings b
       JOIN farmer_profiles fp ON b.farmer_id = fp.id
       JOIN provider_profiles pp ON b.provider_id = pp.id
       WHERE b.id = ?`,
      [req.params.id]
    );
    if (!booking) throw new AppError('NOT_FOUND', 'Booking not found.', 404);
    const isFarmer = booking.farmer_user_id === req.user!.userId;
    const isProvider = booking.provider_user_id === req.user!.userId;
    if (!isFarmer && !isProvider) {
      throw new AppError('FORBIDDEN', 'Access denied.', 403);
    }
    const id = `bmsg-${uuidv4().substring(0, 8)}`;
    const senderRole = isProvider ? 'provider' : 'farmer';
    await db.execute(
      `INSERT INTO booking_messages (id, booking_id, sender_user_id, sender_role, message) VALUES (?, ?, ?, ?, ?)`,
      [id, booking.id, req.user!.userId, senderRole, req.body.message]
    );
    const created = await db.queryOne(`SELECT * FROM booking_messages WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: created, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/bookings/:id/verify-completion
router.post('/bookings/:id/verify-completion', requireAuth, requireRole('provider'), validateBody(verifyCompletionSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const result = await verifyWorkCompletion(db, req.params.id, req.body.completionOtp, req.user!.userId);
    res.status(200).json({
      success: true,
      data: {
        bookingId: req.params.id,
        finalStatus: result.newStatus,
        message: 'Completion OTP verified successfully! Service closed.',
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
