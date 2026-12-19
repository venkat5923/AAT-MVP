import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getDatabase } from '@aat/database';
import { config } from '@aat/config';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { validateBody } from '../middleware/validate';

const router = Router();

// Ensure upload dir exists
if (!fs.existsSync(config.uploadDir)) {
  fs.mkdirSync(config.uploadDir, { recursive: true });
}

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.uploadDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
      cb(null, `${Date.now()}-${uuidv4().substring(0, 8)}${safeExt}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      cb(new AppError('INVALID_FILE_TYPE', 'Only JPEG, PNG, and WebP images are allowed.', 400));
      return;
    }
    cb(null, true);
  },
});

const dripSurveySchema = z.object({
  farmerName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(10).max(20),
  cropName: z.string().trim().min(1).max(100),
  acres: z.number().positive().max(1000),
  districtId: z.string().optional(),
  address: z.string().trim().max(300).default(''),
  notes: z.string().trim().max(500).optional(),
});

const createTicketSchema = z.object({
  channel: z.enum(['query', 'chat']).default('query'),
  cropName: z.string().trim().max(100).optional(),
  subject: z.string().trim().min(2).max(160).default('Agronomist Query'),
  description: z.string().trim().min(3).max(2000),
  photoUrl: z.string().trim().max(400).optional(),
});

const ticketMessageSchema = z.object({
  message: z.string().trim().min(1).max(1000),
});

// --- DRIP FIELD SURVEYS ---
router.post('/drip/surveys', requireAuth, validateBody(dripSurveySchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const id = `srvreq-${uuidv4().substring(0, 8)}`;
    const b = req.body;
    await db.execute(
      `INSERT INTO drip_surveys (id, user_id, farmer_name, phone, crop_name, acres, district_id, address, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED', ?)`,
      [id, req.user!.userId, b.farmerName, b.phone, b.cropName, b.acres, b.districtId || null, b.address, b.notes || null]
    );
    await db.execute(
      `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read)
       VALUES (?, ?, 'Drip Field Survey Scheduled', 'డ్రిప్ ఫీల్డ్ సర్వే నమోదైంది', ?, ?, 'drip', '/drip', 0)`,
      [
        `unotif-${uuidv4().substring(0, 8)}`,
        req.user!.userId,
        `Our irrigation engineer will call ${b.phone} within 24 hours for your ${b.acres}-acre ${b.cropName} field.`,
        `మీ ${b.acres} ఎకరాల ${b.cropName} పొలం సర్వే కోసం మా ఇంజనీర్ 24 గంటల్లో కాల్ చేస్తారు.`,
      ]
    );
    const row = await db.queryOne(`SELECT * FROM drip_surveys WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: row, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.get('/drip/surveys', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const rows = await db.query(
      `SELECT * FROM drip_surveys WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user!.userId]
    );
    res.status(200).json({ success: true, data: rows, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// --- SUPPORT TIPS ---
router.get('/support/tips', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const tips = await db.query(`SELECT * FROM farming_tips ORDER BY display_order ASC`);
    res.status(200).json({ success: true, data: tips, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// --- UPLOADS ---
router.post('/uploads', requireAuth, upload.single('file'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.file) {
      throw new AppError('MISSING_FILE', 'Please attach an image file.', 400);
    }
    const db = getDatabase();
    const id = `upl-${uuidv4().substring(0, 8)}`;
    const url = `/uploads/${req.file.filename}`;
    await db.execute(
      `INSERT INTO uploads (id, user_id, filename, original_name, mime_type, size_bytes, url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, req.user!.userId, req.file.filename, req.file.originalname, req.file.mimetype, req.file.size, url]
    );
    res.status(201).json({
      success: true,
      data: { id, url, originalName: req.file.originalname, mimeType: req.file.mimetype, sizeBytes: req.file.size },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// --- SUPPORT TICKETS & CHAT ---
router.post('/support/tickets', requireAuth, validateBody(createTicketSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const id = `tkt-${uuidv4().substring(0, 8)}`;
    const b = req.body;
    await db.execute(
      `INSERT INTO support_tickets (id, user_id, channel, crop_name, subject, description, photo_url, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
      [id, req.user!.userId, b.channel, b.cropName || null, b.subject, b.description, b.photoUrl || null]
    );
    await db.execute(
      `INSERT INTO support_messages (id, ticket_id, sender_role, sender_user_id, message) VALUES (?, ?, 'farmer', ?, ?)`,
      [`smsg-${uuidv4().substring(0, 8)}`, id, req.user!.userId, b.description]
    );
    const created = await db.queryOne(`SELECT * FROM support_tickets WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: created, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.get('/support/tickets', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const tickets = await db.query(
      `SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user!.userId]
    );
    res.status(200).json({ success: true, data: tickets, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.get('/support/tickets/:id/messages', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const ticket = await db.queryOne<{ id: string; user_id: string }>(`SELECT id, user_id FROM support_tickets WHERE id = ?`, [req.params.id]);
    if (!ticket) throw new AppError('NOT_FOUND', 'Ticket not found.', 404);
    const isStaffOrAdmin = req.user!.roles.some(r => r === 'staff' || r === 'admin');
    if (!isStaffOrAdmin && ticket.user_id !== req.user!.userId) {
      throw new AppError('FORBIDDEN', 'Access denied.', 403);
    }
    const messages = await db.query(`SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY created_at ASC`, [ticket.id]);
    res.status(200).json({ success: true, data: messages, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.post('/support/tickets/:id/messages', requireAuth, validateBody(ticketMessageSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const ticket = await db.queryOne<{ id: string; user_id: string }>(`SELECT id, user_id FROM support_tickets WHERE id = ?`, [req.params.id]);
    if (!ticket) throw new AppError('NOT_FOUND', 'Ticket not found.', 404);
    const isStaffOrAdmin = req.user!.roles.some(r => r === 'staff' || r === 'admin');
    if (!isStaffOrAdmin && ticket.user_id !== req.user!.userId) {
      throw new AppError('FORBIDDEN', 'Access denied.', 403);
    }
    const role = isStaffOrAdmin ? 'expert' : 'farmer';
    const msgId = `smsg-${uuidv4().substring(0, 8)}`;
    await db.execute(
      `INSERT INTO support_messages (id, ticket_id, sender_role, sender_user_id, message) VALUES (?, ?, ?, ?, ?)`,
      [msgId, ticket.id, role, req.user!.userId, req.body.message]
    );
    await db.execute(`UPDATE support_tickets SET updated_at = ? WHERE id = ?`, [new Date().toISOString(), ticket.id]);

    // Helpful instant agronomist triage reply when farmer writes in chat
    let autoReply = null;
    if (role === 'farmer') {
      const lower = req.body.message.toLowerCase();
      const replyText =
        lower.includes('drip') || lower.includes('నీరు')
          ? 'For drip irrigation subsidy (up to 90% in AP/TG), submit a Free Field Survey from the Drip section or keep your Pattadar Passbook ready.'
          : lower.includes('pest') || lower.includes('worm') || lower.includes('పురుగు')
          ? 'Share a clear leaf photo via Ask Question for our agronomist. Meanwhile avoid spraying during peak afternoon heat.'
          : 'Thank you for reaching AAT Support! An agricultural scientist has received your message and will respond shortly.';
      const autoId = `smsg-${uuidv4().substring(0, 8)}`;
      await db.execute(
        `INSERT INTO support_messages (id, ticket_id, sender_role, sender_user_id, message) VALUES (?, ?, 'expert', NULL, ?)`,
        [autoId, ticket.id, replyText]
      );
      autoReply = await db.queryOne(`SELECT * FROM support_messages WHERE id = ?`, [autoId]);
    }

    const created = await db.queryOne(`SELECT * FROM support_messages WHERE id = ?`, [msgId]);
    res.status(201).json({ success: true, data: { message: created, autoReply }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// --- NOTIFICATIONS ---
router.get('/notifications', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const notifications = await db.query(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`,
      [req.user!.userId]
    );
    const unreadCount = notifications.filter((n: any) => !n.is_read).length;
    res.status(200).json({ success: true, data: { notifications, unreadCount }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    await db.execute(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`, [
      req.params.id,
      req.user!.userId,
    ]);
    res.status(200).json({ success: true, data: { id: req.params.id, isRead: true }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/read-all', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    await db.execute(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, [req.user!.userId]);
    res.status(200).json({ success: true, data: { allRead: true }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

export default router;
