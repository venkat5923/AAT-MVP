import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDatabase } from '@aat/database';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/error';
import { validateBody } from '../middleware/validate';

const router = Router();

async function ensureCart(db: ReturnType<typeof getDatabase>, userId: string): Promise<string> {
  let cart = await db.queryOne<{ id: string }>(`SELECT id FROM carts WHERE user_id = ?`, [userId]);
  if (!cart) {
    const id = `cart-${uuidv4().substring(0, 8)}`;
    await db.execute(`INSERT INTO carts (id, user_id) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING`, [id, userId]);
    cart = await db.queryOne<{ id: string }>(`SELECT id FROM carts WHERE user_id = ?`, [userId]);
  }
  return cart!.id;
}

async function ensureWallet(db: ReturnType<typeof getDatabase>, userId: string): Promise<{ id: string; balance: number }> {
  let wallet = await db.queryOne<{ id: string; balance: number }>(`SELECT id, balance FROM wallet_accounts WHERE user_id = ?`, [userId]);
  if (!wallet) {
    const id = `wal-${uuidv4().substring(0, 8)}`;
    await db.execute(`INSERT INTO wallet_accounts (id, user_id, balance, currency) VALUES (?, ?, 0, 'INR') ON CONFLICT (user_id) DO NOTHING`, [id, userId]);
    wallet = await db.queryOne<{ id: string; balance: number }>(`SELECT id, balance FROM wallet_accounts WHERE user_id = ?`, [userId]);
  }
  return { id: wallet!.id, balance: Number(wallet!.balance) };
}

async function loadCartItems(db: ReturnType<typeof getDatabase>, cartId: string) {
  return db.query<any>(
    `SELECT ci.id as cart_item_id, ci.product_id as id, ci.quantity,
            p.name, p.name_te, p.price, p.unit, p.unit_te, p.category, p.icon, p.store_type
     FROM cart_items ci
     JOIN store_products p ON ci.product_id = p.id
     WHERE ci.cart_id = ?
     ORDER BY ci.created_at ASC`,
    [cartId]
  );
}

const addCartItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive().max(1000).default(1),
});

const updateCartQtySchema = z.object({
  quantity: z.number().int().min(0).max(1000),
});

const placeOrderSchema = z.object({
  paymentMethod: z.enum(['wallet', 'upi', 'card', 'netbanking', 'cash']).default('wallet'),
  paymentRef: z.string().trim().max(120).optional(),
  deliveryAddress: z.string().trim().min(3).max(300).default('Dundigam Village, Nellore District'),
  couponCode: z.string().trim().max(40).optional(),
});

const topupInitSchema = z.object({
  amount: z.number().min(100, 'Minimum top-up amount is ₹100.').max(100000, 'Maximum top-up amount is ₹1,00,000.'),
  method: z.enum(['upi', 'card', 'netbanking']).default('upi'),
});

const paymentVerifySchema = z.object({
  paymentId: z.string().min(1),
  providerPaymentId: z.string().optional(),
});

const paymentInitSchema = z.object({
  purpose: z.enum(['BOOKING', 'ORDER', 'WALLET_TOPUP']),
  amount: z.number().positive(),
  method: z.enum(['upi', 'card', 'netbanking', 'wallet', 'cash']),
  methodRef: z.string().trim().max(120).optional(),
  referenceId: z.string().optional(),
});

// --- CART ---
router.get('/cart', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const cartId = await ensureCart(db, req.user!.userId);
    const items = await loadCartItems(db, cartId);
    res.status(200).json({ success: true, data: { cartId, items }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.post('/cart/items', requireAuth, validateBody(addCartItemSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const product = await db.queryOne(`SELECT id FROM store_products WHERE id = ? AND is_active = 1`, [req.body.productId]);
    if (!product) throw new AppError('NOT_FOUND', 'Product not found.', 404);

    const cartId = await ensureCart(db, req.user!.userId);
    const existing = await db.queryOne<{ id: string; quantity: number }>(
      `SELECT id, quantity FROM cart_items WHERE cart_id = ? AND product_id = ?`,
      [cartId, req.body.productId]
    );
    if (existing) {
      await db.execute(`UPDATE cart_items SET quantity = quantity + ? WHERE id = ?`, [req.body.quantity, existing.id]);
    } else {
      await db.execute(
        `INSERT INTO cart_items (id, cart_id, product_id, quantity) VALUES (?, ?, ?, ?)`,
        [`ci-${uuidv4().substring(0, 8)}`, cartId, req.body.productId, req.body.quantity]
      );
    }
    const items = await loadCartItems(db, cartId);
    res.status(200).json({ success: true, data: { cartId, items }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.patch('/cart/items/:productId', requireAuth, validateBody(updateCartQtySchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const cartId = await ensureCart(db, req.user!.userId);
    if (req.body.quantity === 0) {
      await db.execute(`DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?`, [cartId, req.params.productId]);
    } else {
      await db.execute(`UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?`, [
        req.body.quantity,
        cartId,
        req.params.productId,
      ]);
    }
    const items = await loadCartItems(db, cartId);
    res.status(200).json({ success: true, data: { cartId, items }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.delete('/cart', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const cartId = await ensureCart(db, req.user!.userId);
    await db.execute(`DELETE FROM cart_items WHERE cart_id = ?`, [cartId]);
    res.status(200).json({ success: true, data: { cartId, items: [] }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// --- ORDERS ---
router.post('/orders', requireAuth, validateBody(placeOrderSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const cartId = await ensureCart(db, req.user!.userId);
    const items = await loadCartItems(db, cartId);
    if (items.length === 0) {
      throw new AppError('EMPTY_CART', 'Your cart is empty.', 400);
    }

    const subtotal = Math.round(items.reduce((sum: number, i: any) => sum + Number(i.price) * Number(i.quantity), 0) * 100) / 100;
    const deliveryFee = subtotal >= 1000 ? 0 : 50;

    let discountAmount = 0;
    let appliedCouponId: string | null = null;
    let appliedCouponCode: string | null = null;
    if (req.body.couponCode) {
      const coupon = await db.queryOne<any>(
        `SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1`,
        [req.body.couponCode.toUpperCase()]
      );
      if (!coupon) throw new AppError('INVALID_COUPON', 'Coupon code is invalid.', 400);
      if (subtotal < Number(coupon.min_order_amount)) {
        throw new AppError('MIN_ORDER_NOT_MET', `Minimum order ₹${coupon.min_order_amount} required for ${coupon.code}.`, 400);
      }
      let d =
        coupon.discount_type === 'PERCENT'
          ? (subtotal * Number(coupon.discount_value)) / 100
          : Number(coupon.discount_value);
      if (coupon.max_discount) d = Math.min(d, Number(coupon.max_discount));
      discountAmount = Math.round(Math.min(d, subtotal) * 100) / 100;
      appliedCouponId = coupon.id;
      appliedCouponCode = coupon.code;
    }

    const totalAmount = Math.max(0, Math.round((subtotal + deliveryFee - discountAmount) * 100) / 100);
    const orderId = `ORD-${Date.now().toString().slice(-8)}`;
    const paymentStatus = req.body.paymentMethod === 'cash' ? 'PENDING' : 'PAID';
    const nowIso = new Date().toISOString();

    await db.transaction(async tx => {
      if (req.body.paymentMethod === 'wallet') {
        const wallet = await tx.queryOne<{ id: string; balance: number }>(
          `SELECT id, balance FROM wallet_accounts WHERE user_id = ?`,
          [req.user!.userId]
        );
        if (!wallet || Number(wallet.balance) < totalAmount) {
          throw new AppError(
            'INSUFFICIENT_BALANCE',
            `Insufficient wallet balance (₹${Number(wallet?.balance || 0).toFixed(2)}). Please top up or select another payment method.`,
            400
          );
        }
        await tx.execute(`UPDATE wallet_accounts SET balance = balance - ?, updated_at = ? WHERE id = ?`, [
          totalAmount,
          nowIso,
          wallet.id,
        ]);
        await tx.execute(
          `INSERT INTO wallet_transactions (id, wallet_id, title, title_te, amount, txn_type, category, reference_id, created_at)
           VALUES (?, ?, ?, 'అగ్రి స్టోర్ & డ్రిప్ ఆర్డర్', ?, 'debit', 'Store Order', ?, ?)`,
          [`TXN-${uuidv4().substring(0, 6).toUpperCase()}`, wallet.id, `Agri Store Order #${orderId}`, totalAmount, orderId, nowIso]
        );
      }

      await tx.execute(
        `INSERT INTO orders
          (id, user_id, status, subtotal_amount, delivery_fee, discount_amount, total_amount, coupon_code, payment_method, payment_status, delivery_address, created_at, updated_at)
         VALUES (?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderId, req.user!.userId, subtotal, deliveryFee, discountAmount, totalAmount, appliedCouponCode, req.body.paymentMethod, paymentStatus, req.body.deliveryAddress, nowIso, nowIso]
      );

      for (const item of items) {
        await tx.execute(
          `INSERT INTO order_items (id, order_id, product_id, product_name, product_name_te, unit_price, unit, quantity, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `oi-${uuidv4().substring(0, 8)}`,
            orderId,
            item.id,
            item.name,
            item.name_te,
            item.price,
            item.unit,
            item.quantity,
            Math.round(Number(item.price) * Number(item.quantity) * 100) / 100,
          ]
        );
      }

      if (appliedCouponId) {
        await tx.execute(
          `INSERT INTO coupon_redemptions (id, coupon_id, user_id, reference_type, reference_id, discount_amount)
           VALUES (?, ?, ?, 'ORDER', ?, ?)`,
          [`crd-${uuidv4().substring(0, 8)}`, appliedCouponId, req.user!.userId, orderId, discountAmount]
        );
      }

      await tx.execute(
        `INSERT INTO payments (id, user_id, purpose, reference_id, amount, method, method_ref, status, provider)
         VALUES (?, ?, 'ORDER', ?, ?, ?, ?, ?, 'simulated')`,
        [`pay-${uuidv4().substring(0, 8)}`, req.user!.userId, orderId, totalAmount, req.body.paymentMethod, req.body.paymentRef || null, paymentStatus]
      );

      await tx.execute(`DELETE FROM cart_items WHERE cart_id = ?`, [cartId]);

      await tx.execute(
        `INSERT INTO outbox_events (id, event_name, payload_json) VALUES (?, 'order.placed', ?)`,
        [`evt-${uuidv4().substring(0, 8)}`, JSON.stringify({ orderId, userId: req.user!.userId, totalAmount })]
      );

      await tx.execute(
        `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read)
         VALUES (?, ?, 'Order Placed Successfully', 'ఆర్డర్ విజయవంతంగా నమోదైంది', ?, ?, 'order', '/orders', 0)`,
        [`unotif-${uuidv4().substring(0, 8)}`, req.user!.userId, `Your order #${orderId} (₹${totalAmount}) has been placed.`, `మీ ఆర్డర్ #${orderId} (₹${totalAmount}) నమోదైంది.`]
      );
    });

    const order = await db.queryOne(`SELECT * FROM orders WHERE id = ?`, [orderId]);
    const orderItems = await db.query(`SELECT * FROM order_items WHERE order_id = ?`, [orderId]);
    res.status(201).json({ success: true, data: { ...order, items: orderItems }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.get('/orders', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const orders = await db.query<any>(
      `SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user!.userId]
    );
    if (orders.length === 0) {
      res.status(200).json({ success: true, data: [], correlationId: req.correlationId });
      return;
    }
    const ids = orders.map(o => o.id);
    const placeholders = ids.map(() => '?').join(',');
    const items = await db.query<any>(`SELECT * FROM order_items WHERE order_id IN (${placeholders})`, ids);
    const byOrder: Record<string, any[]> = {};
    for (const i of items) {
      if (!byOrder[i.order_id]) byOrder[i.order_id] = [];
      byOrder[i.order_id].push(i);
    }
    res.status(200).json({
      success: true,
      data: orders.map(o => ({ ...o, items: byOrder[o.id] || [] })),
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

// --- WALLET ---
router.get('/wallet', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const wallet = await ensureWallet(db, req.user!.userId);
    const transactions = await db.query(
      `SELECT id, title, title_te as titleTe, amount, txn_type as type, category, reference_id as referenceId, created_at as date
       FROM wallet_transactions WHERE wallet_id = ? ORDER BY created_at DESC LIMIT 100`,
      [wallet.id]
    );
    res.status(200).json({
      success: true,
      data: { id: wallet.id, balance: wallet.balance, currency: 'INR', transactions },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/wallet/topup/initiate', requireAuth, validateBody(topupInitSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const paymentId = `pay-${uuidv4().substring(0, 8)}`;
    const providerOrderId = `sim_order_${uuidv4().substring(0, 10)}`;
    await db.execute(
      `INSERT INTO payments (id, user_id, purpose, amount, method, status, provider, provider_order_id)
       VALUES (?, ?, 'WALLET_TOPUP', ?, ?, 'INITIATED', 'simulated', ?)`,
      [paymentId, req.user!.userId, req.body.amount, req.body.method, providerOrderId]
    );
    res.status(201).json({
      success: true,
      data: { paymentId, providerOrderId, amount: req.body.amount, method: req.body.method, gatewayMode: 'sandbox' },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/wallet/topup/verify', requireAuth, validateBody(paymentVerifySchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const payment = await db.queryOne<any>(
      `SELECT * FROM payments WHERE id = ? AND user_id = ? AND purpose = 'WALLET_TOPUP'`,
      [req.body.paymentId, req.user!.userId]
    );
    if (!payment) throw new AppError('NOT_FOUND', 'Top-up payment record not found.', 404);
    if (payment.status === 'PAID') {
      const w = await ensureWallet(db, req.user!.userId);
      res.status(200).json({ success: true, data: { balance: w.balance, alreadyProcessed: true }, correlationId: req.correlationId });
      return;
    }

    const wallet = await ensureWallet(db, req.user!.userId);
    const nowIso = new Date().toISOString();
    await db.transaction(async tx => {
      await tx.execute(
        `UPDATE payments SET status = 'PAID', provider_payment_id = ?, updated_at = ? WHERE id = ?`,
        [req.body.providerPaymentId || `sim_pay_${uuidv4().substring(0, 8)}`, nowIso, payment.id]
      );
      await tx.execute(`UPDATE wallet_accounts SET balance = balance + ?, updated_at = ? WHERE id = ?`, [
        payment.amount,
        nowIso,
        wallet.id,
      ]);
      await tx.execute(
        `INSERT INTO wallet_transactions (id, wallet_id, title, title_te, amount, txn_type, category, reference_id, created_at)
         VALUES (?, ?, ?, ?, ?, 'credit', 'Deposit', ?, ?)`,
        [
          `TXN-${uuidv4().substring(0, 6).toUpperCase()}`,
          wallet.id,
          `Wallet Top-up via ${String(payment.method).toUpperCase()}`,
          `${String(payment.method).toUpperCase()} ద్వారా వాలెట్ రీఛార్జ్`,
          payment.amount,
          payment.id,
          nowIso,
        ]
      );
    });

    const updated = await ensureWallet(db, req.user!.userId);
    res.status(200).json({ success: true, data: { balance: updated.balance, amountCredited: Number(payment.amount) }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

// --- PAYMENTS ---
router.post('/payments/initiate', requireAuth, validateBody(paymentInitSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const id = `pay-${uuidv4().substring(0, 8)}`;
    await db.execute(
      `INSERT INTO payments (id, user_id, purpose, reference_id, amount, method, method_ref, status, provider, provider_order_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PAID', 'simulated', ?)`,
      [id, req.user!.userId, req.body.purpose, req.body.referenceId || null, req.body.amount, req.body.method, req.body.methodRef || null, `sim_ord_${uuidv4().substring(0, 8)}`]
    );
    res.status(201).json({ success: true, data: { paymentId: id, status: 'PAID', gatewayMode: 'sandbox' }, correlationId: req.correlationId });
  } catch (err) {
    next(err);
  }
});

router.get('/payments/methods', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const wallet = await ensureWallet(db, req.user!.userId);
    const recent = await db.query(
      `SELECT DISTINCT method, method_ref, MAX(created_at) as last_used
       FROM payments WHERE user_id = ? AND method_ref IS NOT NULL
       GROUP BY method, method_ref ORDER BY last_used DESC LIMIT 10`,
      [req.user!.userId]
    );
    res.status(200).json({
      success: true,
      data: {
        walletBalance: wallet.balance,
        savedMethods: recent,
        supportedMethods: ['upi', 'card', 'netbanking', 'wallet', 'cash'],
      },
      correlationId: req.correlationId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
