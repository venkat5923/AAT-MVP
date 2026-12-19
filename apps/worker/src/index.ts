import { getDatabase, closeDatabase, runMigrations } from '@aat/database';
import { matchProvidersForRequest } from '@aat/domain';
import { logger } from '@aat/observability';
import { v4 as uuidv4 } from 'uuid';

const POLL_INTERVAL_MS = 3000;
const SWEEP_INTERVAL_MS = 60000;
const MAX_RETRIES = 5;
const WORKER_ID = `worker-${process.pid}-${uuidv4().substring(0, 6)}`;

let isRunning = true;
let activeBatch: Promise<void> | null = null;
let lastSweepAt = 0;

async function handleEvent(db: ReturnType<typeof getDatabase>, eventName: string, payload: any): Promise<void> {
  switch (eventName) {
    case 'request.submitted':
      if (payload.requestId) {
        await matchProvidersForRequest(db, payload.requestId);
      }
      break;

    case 'quotation.submitted':
      logger.info('[Worker] Quotation submitted event processed', {
        quotationId: payload.quotationId,
        requestId: payload.requestId,
      });
      break;

    case 'quotation.approved':
    case 'quotation.rejected':
      if (payload.farmerUserId) {
        await db.execute(
          `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read)
           VALUES (?, ?, ?, ?, ?, ?, 'quotation', '/bookings', 0)`,
          [
            `unotif-${uuidv4().substring(0, 8)}`,
            payload.farmerUserId,
            eventName === 'quotation.approved' ? 'New Quote Approved for You' : 'Quotation Review Update',
            eventName === 'quotation.approved' ? 'కొత్త కొటేషన్ ఆమోదించబడింది' : 'కొటేషన్ సమీక్ష అప్‌డేట్',
            eventName === 'quotation.approved'
              ? `An operations-verified quotation of ₹${payload.totalAmount} is ready for your selection.`
              : `A quotation was not cleared by operations: ${payload.reason || 'Review failed'}.`,
            eventName === 'quotation.approved'
              ? `₹${payload.totalAmount} కొటేషన్ మీ ఎంపిక కోసం సిద్ధంగా ఉంది.`
              : `కొటేషన్ ఆమోదించబడలేదు.`,
          ]
        );
      }
      break;

    case 'booking.confirmed':
      logger.info('[Worker] Booking confirmation notification queued', { bookingId: payload.bookingId });
      break;

    case 'booking.status_changed':
      if (payload.farmerUserId && payload.newStatus) {
        await db.execute(
          `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read)
           VALUES (?, ?, 'Booking Status Updated', 'బుకింగ్ స్థితి అప్‌డేట్', ?, ?, 'booking', ?, 0)`,
          [
            `unotif-${uuidv4().substring(0, 8)}`,
            payload.farmerUserId,
            `Booking #${payload.bookingId} is now ${payload.newStatus}.`,
            `బుకింగ్ #${payload.bookingId} స్థితి: ${payload.newStatus}.`,
            `/bookings/${payload.bookingId}/tracking`,
          ]
        );
      }
      break;

    case 'booking.completed':
      if (payload.farmerUserId) {
        await db.execute(
          `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read)
           VALUES (?, ?, 'Service Completed', 'సేవ పూర్తయింది', ?, ?, 'booking', ?, 0)`,
          [
            `unotif-${uuidv4().substring(0, 8)}`,
            payload.farmerUserId,
            `Booking #${payload.bookingId} completed and verified. Status: ${payload.finalStatus}.`,
            `బుకింగ్ #${payload.bookingId} విజయవంతంగా పూర్తయింది.`,
            `/bookings`,
          ]
        );
      }
      break;

    case 'order.placed':
      logger.info('[Worker] Store order placed event processed', { orderId: payload.orderId });
      break;

    default:
      logger.info(`[Worker] Acknowledged unhandled event: ${eventName}`);
  }
}

async function processOutboxBatch(db: ReturnType<typeof getDatabase>): Promise<void> {
  const events = await db.query<{
    id: string;
    event_name: string;
    payload_json: string;
    retry_count: number;
  }>(
    `SELECT id, event_name, payload_json, retry_count
     FROM outbox_events
     WHERE status = 'PENDING' AND retry_count < ?
     ORDER BY created_at ASC
     LIMIT 10`,
    [MAX_RETRIES]
  );

  for (const event of events) {
    // Claim row optimistically
    const claim = await db.execute(
      `UPDATE outbox_events
       SET status = 'PROCESSING', locked_at = ?, locked_by = ?
       WHERE id = ? AND status = 'PENDING'`,
      [new Date().toISOString(), WORKER_ID, event.id]
    );
    if (claim.changes === 0) continue;

    try {
      const payload = JSON.parse(event.payload_json);
      await handleEvent(db, event.event_name, payload);

      await db.execute(
        `UPDATE outbox_events
         SET status = 'PROCESSED', processed_at = ?, locked_at = NULL, locked_by = NULL
         WHERE id = ?`,
        [new Date().toISOString(), event.id]
      );
    } catch (err: any) {
      const nextRetry = event.retry_count + 1;
      const nextStatus = nextRetry >= MAX_RETRIES ? 'DEAD_LETTER' : 'PENDING';
      logger.error(`[Worker] Failed processing event ${event.id} (attempt ${nextRetry}/${MAX_RETRIES})`, err);
      await db.execute(
        `UPDATE outbox_events
         SET status = ?, retry_count = ?, last_error = ?, locked_at = NULL, locked_by = NULL
         WHERE id = ?`,
        [nextStatus, nextRetry, String(err?.message || 'Processing error').slice(0, 500), event.id]
      );
    }
  }
}

async function dispatchPendingNotifications(db: ReturnType<typeof getDatabase>): Promise<void> {
  const pending = await db.query<{
    id: string;
    recipient_phone: string;
    channel: string;
    message: string;
  }>(
    `SELECT id, recipient_phone, channel, message
     FROM notification_intents
     WHERE status = 'PENDING'
     ORDER BY created_at ASC
     LIMIT 20`
  );

  for (const item of pending) {
    // Dev sink / adapter hook (swap in MSG91 / Twilio here in production)
    logger.info('[Worker] Notification dispatched via dev_sink', {
      notificationId: item.id,
      channel: item.channel,
      phone: item.recipient_phone,
    });
    await db.execute(
      `UPDATE notification_intents SET status = 'SENT', sent_at = ? WHERE id = ?`,
      [new Date().toISOString(), item.id]
    );
  }
}

async function sweepExpiredOffers(db: ReturnType<typeof getDatabase>): Promise<void> {
  const nowIso = new Date().toISOString();
  const invRes = await db.execute(
    `UPDATE provider_invitations SET status = 'EXPIRED' WHERE status = 'PENDING' AND offer_expires_at < ?`,
    [nowIso]
  );
  const quoteRes = await db.execute(
    `UPDATE quotations SET status = 'EXPIRED' WHERE status IN ('PENDING_REVIEW', 'APPROVED') AND valid_until < ?`,
    [nowIso]
  );
  if (invRes.changes > 0 || quoteRes.changes > 0) {
    logger.info('[Worker] Swept expired offers/quotations', {
      invitationsExpired: invRes.changes,
      quotationsExpired: quoteRes.changes,
    });
  }
}

async function startWorker() {
  logger.info('[Worker] Starting Transactional Outbox & Jobs Worker...', { workerId: WORKER_ID });
  const db = getDatabase();
  await runMigrations(db);

  while (isRunning) {
    activeBatch = (async () => {
      try {
        await processOutboxBatch(db);
        await dispatchPendingNotifications(db);

        if (Date.now() - lastSweepAt >= SWEEP_INTERVAL_MS) {
          lastSweepAt = Date.now();
          await sweepExpiredOffers(db);
        }
      } catch (err) {
        logger.error('[Worker] Error in polling loop', err);
      }
    })();

    await activeBatch;
    activeBatch = null;

    if (!isRunning) break;
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  await closeDatabase();
  logger.info('[Worker] Stopped cleanly.');
}

async function shutdown(signal: string) {
  logger.info(`[Worker] Received ${signal}, draining active batch...`);
  isRunning = false;
  if (activeBatch) {
    await activeBatch;
  }
  await closeDatabase();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

startWorker().catch(err => {
  logger.error('[Worker] Fatal worker error', err);
  process.exit(1);
});
