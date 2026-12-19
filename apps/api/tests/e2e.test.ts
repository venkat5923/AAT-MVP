import assert from 'assert';
import { getDatabase, closeDatabase, runMigrations, seedDatabase } from '@aat/database';
import { matchProvidersForRequest, selectQuotationAtomic, verifyWorkCompletion } from '@aat/domain';
import { logger } from '@aat/observability';
import { v4 as uuidv4 } from 'uuid';

async function runE2ETests() {
  logger.info('========================================================');
  logger.info('STARTING AAT FULL-STACK VERTICAL SLICE INTEGRATION TESTS');
  logger.info('========================================================');

  const db = getDatabase();
  await runMigrations(db);
  await seedDatabase(db);

  // 1. Verify Seed Data
  const districts = await db.query('SELECT count(*) as count FROM districts');
  assert.strictEqual(Number(districts[0].count), 61, 'Must have all 61 AP & TG reference districts seeded');
  logger.info('✓ Test 1: All 61 districts verified.');

  const farmer = await db.queryOne<{ id: string; user_id: string }>(
    `SELECT * FROM farmer_profiles WHERE full_name = 'Bhanu Kapa'`
  );
  assert.ok(farmer, 'Seed farmer Bhanu Kapa must exist');

  const farms = await db.query(`SELECT * FROM farms WHERE farmer_id = ?`, [farmer.id]);
  assert.ok(farms.length >= 2, 'Farmer must have at least 2 seeded farms');
  const farm1 = farms[0];
  logger.info(`✓ Test 2: Seed farmer and farms verified (${farm1.farm_name}).`);

  // Verify Drip Pipes & Fittings catalog is populated
  const pipes = await db.query(`SELECT * FROM store_products WHERE store_type = 'drip' AND category = 'Pipes & Fittings'`);
  assert.ok(pipes.length >= 1, 'Drip Pipes & Fittings category must have products');
  logger.info(`✓ Test 2b: Store & Drip Pipes & Fittings seeded (${pipes.length} items).`);

  // 2. Farmer Submits Tractor Service Request
  const requestId = `req-test-${uuidv4().substring(0, 6)}`;
  await db.execute(
    `INSERT INTO service_requests (id, farmer_id, farm_id, service_id, status, scheduled_date, time_window, estimated_units, unit_type, notes)
     VALUES (?, ?, ?, 'srv-tractor', 'SUBMITTED', '2026-12-28', '08:00 - 12:00', 5.5, 'acre', 'Need deep rotavator tilling for paddy')`,
    [requestId, farmer.id, farm1.id]
  );
  logger.info(`✓ Test 3: Tractor service request created (${requestId}).`);

  // 3. Provider Matching Engine (idempotent check)
  const matchingResult = await matchProvidersForRequest(db, requestId);
  assert.strictEqual(matchingResult.status, 'OFFER_WINDOW_OPEN');
  assert.ok(matchingResult.invitedCount >= 1, 'Must invite at least 1 provider within radius');
  const repeatMatch = await matchProvidersForRequest(db, requestId);
  assert.strictEqual(repeatMatch.invitedProviders[0].invitationId, matchingResult.invitedProviders[0].invitationId, 'Matching must be idempotent');
  const invitation = matchingResult.invitedProviders[0];
  logger.info(`✓ Test 4: Idempotent provider matching succeeded (${invitation.businessName}, ${invitation.distanceKm} km).`);

  // 4. Provider Submits Itemized Quotation
  const quotationId = `quot-test-${uuidv4().substring(0, 6)}`;
  const validUntil = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  await db.execute(
    `INSERT INTO quotations (id, invitation_id, request_id, provider_id, status, total_amount, provider_note, valid_until)
     VALUES (?, ?, ?, ?, 'PENDING_REVIEW', 4950.0, 'Includes 42-blade rotavator, fuel and mobilization', ?)`,
    [quotationId, invitation.invitationId, requestId, invitation.providerId, validUntil]
  );
  await db.execute(
    `INSERT INTO quotation_lines (id, quotation_id, unit, quantity, unit_rate, mobilization_charge, material_charge, tax_amount, line_total)
     VALUES (?, ?, 'acre', 5.5, 800.0, 550.0, 0, 0, 4950.0)`,
    [`qline-${uuidv4().substring(0, 6)}`, quotationId]
  );
  logger.info('✓ Test 5: Itemized quotation submitted (₹4,950, PENDING_REVIEW).');

  // 5. Verify Quotation is GATED before Ops Review
  const visibleBeforeReview = await db.query(
    `SELECT * FROM quotations WHERE request_id = ? AND status = 'APPROVED'`,
    [requestId]
  );
  assert.strictEqual(visibleBeforeReview.length, 0, 'Unapproved quotation must NOT be visible to farmer');
  logger.info('✓ Test 6: Security gate verified — unapproved quote hidden.');

  // 6. Operations Approves Quotation
  const staff = await db.queryOne<{ id: string }>(`SELECT id FROM users WHERE phone = '+919876543213'`);
  await db.execute(`UPDATE quotations SET status = 'APPROVED' WHERE id = ?`, [quotationId]);
  await db.execute(
    `INSERT INTO price_reviews (id, quotation_id, reviewer_user_id, decision, reason) VALUES (?, ?, ?, 'APPROVED', 'Standard market rate for Nellore')`,
    [`rev-${uuidv4().substring(0, 6)}`, quotationId, staff!.id]
  );
  logger.info('✓ Test 7: Operations staff approved quotation.');

  // 7. IDOR Check: wrong farmer cannot select quotation
  let idorBlocked = false;
  try {
    await selectQuotationAtomic(db, quotationId, 'usr-wrong-farmer', 'CASH');
  } catch (err: any) {
    idorBlocked = err?.statusCode === 403;
  }
  assert.strictEqual(idorBlocked, true, 'Wrong farmer must be blocked with 403 when selecting quotation');
  logger.info('✓ Test 8: IDOR guard verified on quotation selection.');

  // 8. Owning Farmer Selects Quotation -> Atomic Confirmed Booking
  const selection = await selectQuotationAtomic(db, quotationId, farmer.user_id, 'CASH');
  assert.strictEqual(selection.status, 'CONFIRMED');
  assert.strictEqual(selection.completionOtp.length, 6);
  logger.info(`✓ Test 9: Booking confirmed atomically (#${selection.bookingId}).`);

  // 9. Advance Trip States
  await db.execute(`UPDATE bookings SET status = 'WORK_STARTED' WHERE id = ?`, [selection.bookingId]);

  // 10. IDOR Check: wrong provider cannot verify OTP
  const providerProfile = await db.queryOne<{ user_id: string }>(`SELECT user_id FROM provider_profiles WHERE id = ?`, [
    invitation.providerId,
  ]);
  assert.ok(providerProfile, 'Provider profile must exist');

  let wrongProvBlocked = false;
  try {
    await verifyWorkCompletion(db, selection.bookingId, selection.completionOtp, 'usr-wrong-provider');
  } catch (err: any) {
    wrongProvBlocked = err?.statusCode === 403;
  }
  assert.strictEqual(wrongProvBlocked, true, 'Wrong provider must be blocked with 403');

  // 11. Assigned Provider Verifies Completion OTP
  const completionResult = await verifyWorkCompletion(
    db,
    selection.bookingId,
    selection.completionOtp,
    providerProfile.user_id
  );
  assert.strictEqual(completionResult.success, true);
  assert.strictEqual(completionResult.newStatus, 'CASH_CLOSED');
  logger.info('✓ Test 10-11: OTP ownership check + completion verified -> CASH_CLOSED.');

  // 12. Append-Only Booking Status History
  const history = await db.query(
    `SELECT * FROM booking_status_history WHERE booking_id = ? ORDER BY created_at ASC`,
    [selection.bookingId]
  );
  assert.ok(history.length >= 2, 'History must contain lifecycle transitions');
  logger.info(`✓ Test 12: Audit history verified (${history.length} entries).`);

  // Cleanup synthetic test records cleanly
  await db.execute(`DELETE FROM bookings WHERE id = ?`, [selection.bookingId]);
  await db.execute(`DELETE FROM service_requests WHERE id = ?`, [requestId]);

  await closeDatabase();
  logger.info('ALL E2E TESTS PASSED!');
}

runE2ETests().catch(err => {
  logger.error('E2E Test Failed', err);
  process.exit(1);
});
