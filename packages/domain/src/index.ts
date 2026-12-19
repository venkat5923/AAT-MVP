import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseClient } from '@aat/database';
import { config } from '@aat/config';
import { logger } from '@aat/observability';
import {
  ALLOWED_BOOKING_TRANSITIONS,
  BookingStatus,
  DomainError,
  PaymentCondition,
  QuotationStatus,
  ServiceRequestStatus,
  SubmitQuotationLineDto,
} from '@aat/contracts';

// Shared Secret/OTP Crypto Helpers
export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpValue(otp: string): string {
  return crypto.createHmac('sha256', config.auth.jwtSecret).update(otp.trim()).digest('hex');
}

export function encryptOtpForOwner(otp: string): string {
  const key = crypto.createHash('sha256').update(config.auth.jwtSecret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(otp, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptOtpForOwner(payload: string | null | undefined): string | null {
  if (!payload) return null;
  try {
    const [ivHex, tagHex, dataHex] = payload.split(':');
    if (!ivHex || !tagHex || !dataHex) return null;
    const key = crypto.createHash('sha256').update(config.auth.jwtSecret).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function safeTimingEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// 1. Geospatial Haversine Distance (km)
export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

// 2. Matching Engine (Idempotent, real phone numbers, PG-compatible)
export interface MatchingResult {
  requestId: string;
  invitedCount: number;
  status: 'OFFER_WINDOW_OPEN' | 'STAFF_QUEUE';
  invitedProviders: Array<{
    providerId: string;
    businessName: string;
    distanceKm: number;
    invitationId: string;
  }>;
}

export async function matchProvidersForRequest(
  db: DatabaseClient,
  requestId: string
): Promise<MatchingResult> {
  logger.info(`Running matching engine for request: ${requestId}`);

  const req = await db.queryOne<{
    id: string;
    service_id: string;
    latitude: number;
    longitude: number;
  }>(
    `SELECT r.id, r.service_id, f.latitude, f.longitude
     FROM service_requests r
     JOIN farms f ON r.farm_id = f.id
     WHERE r.id = ?`,
    [requestId]
  );

  if (!req) {
    throw new DomainError(404, 'REQUEST_NOT_FOUND', `Request not found: ${requestId}`);
  }

  const providers = await db.query<{
    provider_id: string;
    user_id: string;
    business_name: string;
    phone: string;
    base_latitude: number;
    base_longitude: number;
    service_radius_km: number;
    capacity: number;
  }>(
    `SELECT p.id as provider_id, p.user_id, p.business_name, u.phone,
            ps.base_latitude, ps.base_longitude, ps.service_radius_km, ps.capacity
     FROM provider_profiles p
     JOIN users u ON p.user_id = u.id
     JOIN provider_services ps ON p.id = ps.provider_id
     WHERE p.is_verified = 1
       AND ps.is_available = 1
       AND ps.service_id = ?`,
    [req.service_id]
  );

  const eligible = providers
    .map(p => ({
      ...p,
      distanceKm: calculateDistanceKm(req.latitude, req.longitude, p.base_latitude, p.base_longitude),
    }))
    .filter(p => p.distanceKm <= p.service_radius_km)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, config.marketplace.providerLimit);

  const nowIso = new Date().toISOString();

  if (eligible.length === 0) {
    logger.warn(`No eligible providers within radius for request ${requestId}. Routing to STAFF_QUEUE.`);
    await db.execute(
      `UPDATE service_requests SET status = 'STAFF_QUEUE', updated_at = ? WHERE id = ?`,
      [nowIso, requestId]
    );
    return { requestId, invitedCount: 0, status: 'STAFF_QUEUE', invitedProviders: [] };
  }

  const expiresAt = new Date(Date.now() + config.marketplace.offerWindowMinutes * 60 * 1000).toISOString();
  const invitedList = [];

  for (const prov of eligible) {
    // Check if invitation already exists (idempotent matching!)
    const existingInv = await db.queryOne<{ id: string }>(
      `SELECT id FROM provider_invitations WHERE request_id = ? AND provider_id = ?`,
      [requestId, prov.provider_id]
    );

    if (existingInv) {
      invitedList.push({
        providerId: prov.provider_id,
        businessName: prov.business_name,
        distanceKm: prov.distanceKm,
        invitationId: existingInv.id,
      });
      continue;
    }

    const invitationId = `inv-${uuidv4().substring(0, 8)}`;
    await db.execute(
      `INSERT INTO provider_invitations (id, request_id, provider_id, status, distance_km, offer_expires_at)
       VALUES (?, ?, ?, 'PENDING', ?, ?)
       ON CONFLICT (request_id, provider_id) DO NOTHING`,
      [invitationId, requestId, prov.provider_id, prov.distanceKm, expiresAt]
    );

    await db.execute(
      `INSERT INTO notification_intents (id, recipient_phone, channel, message, status)
       VALUES (?, ?, 'SMS', ?, 'PENDING')`,
      [
        `notif-${uuidv4().substring(0, 8)}`,
        prov.phone,
        `New service request (${prov.distanceKm} km away). Submit your quote within ${config.marketplace.offerWindowMinutes} mins.`,
      ]
    );

    await db.execute(
      `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read)
       VALUES (?, ?, 'New Service Invitation', 'కొత్త సేవా అభ్యర్థన', ?, ?, 'invitation', '/provider', 0)`,
      [
        `unotif-${uuidv4().substring(0, 8)}`,
        prov.user_id,
        `New job request ${prov.distanceKm} km away. Submit your itemized quotation.`,
        `${prov.distanceKm} కి.మీ దూరంలో కొత్త సేవా అభ్యర్థన వచ్చింది. మీ కొటేషన్ పంపండి.`,
      ]
    );

    invitedList.push({
      providerId: prov.provider_id,
      businessName: prov.business_name,
      distanceKm: prov.distanceKm,
      invitationId,
    });
  }

  await db.execute(
    `UPDATE service_requests SET status = 'OFFER_WINDOW_OPEN', updated_at = ? WHERE id = ?`,
    [nowIso, requestId]
  );

  return {
    requestId,
    invitedCount: invitedList.length,
    status: 'OFFER_WINDOW_OPEN',
    invitedProviders: invitedList,
  };
}

// 3. Price Calculation
export function calculateQuotationTotals(lines: SubmitQuotationLineDto[]): {
  totalAmount: number;
  calculatedLines: Array<SubmitQuotationLineDto & { lineTotal: number }>;
} {
  let grandTotal = 0;
  const calculatedLines = lines.map(line => {
    const subtotal = line.quantity * line.unitRate;
    const lineTotal =
      subtotal + (line.mobilizationCharge || 0) + (line.materialCharge || 0) + (line.taxAmount || 0);
    grandTotal += lineTotal;
    return {
      ...line,
      lineTotal: Math.round(lineTotal * 100) / 100,
    };
  });

  return {
    totalAmount: Math.round(grandTotal * 100) / 100,
    calculatedLines,
  };
}

// 4. Atomic Quotation Selection & Booking Creation (with Ownership Enforcement!)
export interface SelectionResult {
  bookingId: string;
  status: BookingStatus;
  paymentType: PaymentCondition;
  totalAmount: number;
  completionOtp: string;
}

export async function selectQuotationAtomic(
  db: DatabaseClient,
  quotationId: string,
  farmerUserId: string,
  paymentCondition: PaymentCondition = 'CASH'
): Promise<SelectionResult> {
  return await db.transaction(async tx => {
    const quote = await tx.queryOne<{
      id: string;
      request_id: string;
      provider_id: string;
      status: QuotationStatus;
      total_amount: number;
      valid_until: string;
      farmer_id: string;
      farmer_user_id: string;
      farmer_phone: string;
      farm_address: string;
      scheduled_date: string;
      time_window: string;
      estimated_units: number;
      unit_type: string;
      service_name: string;
      request_status: ServiceRequestStatus;
    }>(
      `SELECT q.id, q.request_id, q.provider_id, q.status, q.total_amount, q.valid_until,
              r.farmer_id, fp.user_id as farmer_user_id, u.phone as farmer_phone,
              f.address as farm_address, r.scheduled_date, r.time_window,
              r.estimated_units, r.unit_type, s.name as service_name, r.status as request_status
       FROM quotations q
       JOIN service_requests r ON q.request_id = r.id
       JOIN farmer_profiles fp ON r.farmer_id = fp.id
       JOIN users u ON fp.user_id = u.id
       JOIN farms f ON r.farm_id = f.id
       JOIN services s ON r.service_id = s.id
       WHERE q.id = ?`,
      [quotationId]
    );

    if (!quote) {
      throw new DomainError(404, 'QUOTATION_NOT_FOUND', 'Quotation not found.');
    }

    if (quote.farmer_user_id !== farmerUserId) {
      throw new DomainError(403, 'FORBIDDEN', 'You do not have permission to select this quotation.');
    }

    if (quote.status !== 'APPROVED') {
      throw new DomainError(409, 'QUOTATION_NOT_APPROVED', `Quotation is not approved for selection. Current status: ${quote.status}`);
    }

    if (new Date(quote.valid_until).getTime() < Date.now()) {
      throw new DomainError(409, 'QUOTATION_EXPIRED', 'Quotation has expired.');
    }

    const existingBooking = await tx.queryOne(`SELECT id FROM bookings WHERE request_id = ?`, [quote.request_id]);
    if (existingBooking) {
      throw new DomainError(409, 'ALREADY_BOOKED', 'This request has already been booked.');
    }

    const rawCompletionOtp = generateSixDigitOtp();
    const completionOtpHash = hashOtpValue(rawCompletionOtp);
    const completionOtpEncrypted = encryptOtpForOwner(rawCompletionOtp);

    const bookingId = `book-${uuidv4().substring(0, 8)}`;
    const bookingStatus: BookingStatus = 'CONFIRMED';
    const nowIso = new Date().toISOString();

    await tx.execute(
      `INSERT INTO bookings
        (id, request_id, quotation_id, farmer_id, provider_id, booking_type, title, title_te, details, details_te,
         scheduled_date, time_window, address, acres, status, payment_type, payment_status, total_amount,
         completion_otp_hash, completion_otp_encrypted, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'tractor', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bookingId,
        quote.request_id,
        quote.id,
        quote.farmer_id,
        quote.provider_id,
        quote.service_name,
        'ట్రాక్టర్ సేవలు',
        `${quote.estimated_units} ${quote.unit_type} • Selected Quotation`,
        `${quote.estimated_units} ${quote.unit_type} • ఎంచుకున్న కొటేషన్`,
        quote.scheduled_date,
        quote.time_window,
        quote.farm_address,
        quote.unit_type === 'acre' ? quote.estimated_units : null,
        bookingStatus,
        paymentCondition,
        paymentCondition === 'ONLINE' ? 'PENDING' : 'PENDING',
        quote.total_amount,
        completionOtpHash,
        completionOtpEncrypted,
        nowIso,
        nowIso,
      ]
    );

    await tx.execute(
      `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by_user_id, note, created_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?)`,
      [
        `bsh-${uuidv4().substring(0, 8)}`,
        bookingId,
        bookingStatus,
        farmerUserId,
        `Booking confirmed with ${paymentCondition} payment.`,
        nowIso,
      ]
    );

    await tx.execute(`UPDATE quotations SET status = 'SELECTED' WHERE id = ?`, [quote.id]);
    await tx.execute(`UPDATE quotations SET status = 'EXPIRED' WHERE request_id = ? AND id != ?`, [
      quote.request_id,
      quote.id,
    ]);
    await tx.execute(`UPDATE service_requests SET status = 'QUOTATION_SELECTED', updated_at = ? WHERE id = ?`, [
      nowIso,
      quote.request_id,
    ]);

    await tx.execute(
      `INSERT INTO outbox_events (id, event_name, payload_json) VALUES (?, 'booking.confirmed', ?)`,
      [
        `evt-${uuidv4().substring(0, 8)}`,
        JSON.stringify({
          bookingId,
          requestId: quote.request_id,
          farmerId: quote.farmer_id,
          farmerUserId: quote.farmer_user_id,
          providerId: quote.provider_id,
          totalAmount: quote.total_amount,
          paymentCondition,
        }),
      ]
    );

    await tx.execute(
      `INSERT INTO notification_intents (id, recipient_phone, channel, message) VALUES (?, ?, 'SMS', ?)`,
      [
        `notif-${uuidv4().substring(0, 8)}`,
        quote.farmer_phone,
        `Your booking #${bookingId} is confirmed! Share your completion OTP only after inspecting satisfactory work.`,
      ]
    );

    await tx.execute(
      `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read)
       VALUES (?, ?, 'Booking Confirmed', 'బుకింగ్ నిర్ధారించబడింది', ?, ?, 'booking', ?, 0)`,
      [
        `unotif-${uuidv4().substring(0, 8)}`,
        quote.farmer_user_id,
        `Booking #${bookingId} confirmed for ₹${quote.total_amount}.`,
        `బుకింగ్ #${bookingId} ₹${quote.total_amount}కు నిర్ధారించబడింది.`,
        `/bookings/${bookingId}/tracking`,
      ]
    );

    return {
      bookingId,
      status: bookingStatus,
      paymentType: paymentCondition,
      totalAmount: quote.total_amount,
      completionOtp: rawCompletionOtp,
    };
  });
}

// 5. Transition Guard Helper
export function assertBookingTransitionAllowed(fromStatus: string, toStatus: string): void {
  const allowed = ALLOWED_BOOKING_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus as BookingStatus)) {
    throw new DomainError(
      409,
      'INVALID_STATE_TRANSITION',
      `Cannot transition booking from ${fromStatus} to ${toStatus}.`
    );
  }
}

// 6. Completion OTP Verification (Ownership + Status + Attempt Lockout!)
export async function verifyWorkCompletion(
  db: DatabaseClient,
  bookingId: string,
  completionOtp: string,
  providerUserId: string
): Promise<{ success: boolean; newStatus: BookingStatus }> {
  const booking = await db.queryOne<{
    id: string;
    completion_otp_hash: string;
    completion_otp_attempts: number;
    status: BookingStatus;
    payment_type: PaymentCondition;
    payment_status: string;
    provider_user_id: string;
    farmer_user_id: string;
  }>(
    `SELECT b.id, b.completion_otp_hash, b.completion_otp_attempts, b.status, b.payment_type, b.payment_status,
            pp.user_id as provider_user_id, fp.user_id as farmer_user_id
     FROM bookings b
     JOIN provider_profiles pp ON b.provider_id = pp.id
     JOIN farmer_profiles fp ON b.farmer_id = fp.id
     WHERE b.id = ?`,
    [bookingId]
  );

  if (!booking) {
    throw new DomainError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
  }

  if (booking.provider_user_id !== providerUserId) {
    throw new DomainError(403, 'FORBIDDEN', 'Only the assigned provider can verify completion OTP.');
  }

  const closedStatuses: BookingStatus[] = ['CASH_CLOSED', 'SETTLEMENT_RELEASED', 'CANCELLED', 'REFUNDED'];
  if (closedStatuses.includes(booking.status)) {
    throw new DomainError(409, 'BOOKING_ALREADY_CLOSED', `Booking is already in final state: ${booking.status}.`);
  }

  if (booking.completion_otp_attempts >= config.auth.completionOtpMaxAttempts) {
    throw new DomainError(429, 'OTP_LOCKED', 'Maximum completion OTP attempts exceeded. Contact Operations Support.');
  }

  const inputHash = hashOtpValue(completionOtp);
  if (!safeTimingEqualHex(inputHash, booking.completion_otp_hash)) {
    await db.execute(
      `UPDATE bookings SET completion_otp_attempts = completion_otp_attempts + 1, updated_at = ? WHERE id = ?`,
      [new Date().toISOString(), bookingId]
    );
    throw new DomainError(400, 'INVALID_OTP', 'Invalid completion OTP. Please verify the 6-digit code with the farmer.');
  }

  const finalStatus: BookingStatus =
    booking.payment_type === 'CASH' ? 'CASH_CLOSED' : 'SETTLEMENT_RELEASED';
  const nextPaymentStatus =
    booking.payment_type === 'CASH' || booking.payment_status === 'PAID'
      ? 'PAID'
      : booking.payment_status;
  const nowIso = new Date().toISOString();

  await db.transaction(async tx => {
    await tx.execute(
      `UPDATE bookings SET status = ?, payment_status = ?, updated_at = ? WHERE id = ?`,
      [finalStatus, nextPaymentStatus, nowIso, bookingId]
    );

    await tx.execute(
      `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by_user_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        `bsh-${uuidv4().substring(0, 8)}`,
        bookingId,
        booking.status,
        finalStatus,
        providerUserId,
        'Farmer completion OTP verified. Service closed successfully.',
        nowIso,
      ]
    );

    await tx.execute(
      `INSERT INTO outbox_events (id, event_name, payload_json) VALUES (?, 'booking.completed', ?)`,
      [
        `evt-${uuidv4().substring(0, 8)}`,
        JSON.stringify({
          bookingId,
          finalStatus,
          farmerUserId: booking.farmer_user_id,
          providerUserId: booking.provider_user_id,
          timestamp: nowIso,
        }),
      ]
    );
  });

  return { success: true, newStatus: finalStatus };
}
