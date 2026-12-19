import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Trash2, ShoppingBag, Tag } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { AppIcon } from './Icon';

export function CartDrawer() {
  const {
    isCartOpen, setIsCartOpen, cartItems, updateCartQty, clearCart, refreshCart,
    walletBalance, refreshWallet, refreshNotifications, showToast, t, lang, user,
    activeCoupon, setActiveCoupon,
  } = useApp();
  const navigate = useNavigate();

  const [paymentMethod, setPaymentMethod] = useState<'wallet' | 'upi' | 'card' | 'cash'>('wallet');
  const [address, setAddress] = useState('Dundigam Village, Nellore District, Andhra Pradesh');
  const [couponInput, setCouponInput] = useState(activeCoupon || '');
  const [discount, setDiscount] = useState(0);
  const [appliedCode, setAppliedCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    if (activeCoupon) setCouponInput(activeCoupon);
  }, [activeCoupon]);

  useEffect(() => {
    if (!isCartOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCartOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isCartOpen, setIsCartOpen]);

  if (!isCartOpen) return null;

  const subtotal = Math.round(cartItems.reduce((s, i) => s + Number(i.price) * Number(i.quantity), 0) * 100) / 100;
  const deliveryFee = subtotal === 0 || subtotal >= 1000 ? 0 : 50;
  const total = Math.max(0, Math.round((subtotal + deliveryFee - discount) * 100) / 100);
  const insufficientWallet = paymentMethod === 'wallet' && walletBalance < total;

  const handleApplyCoupon = async () => {
    setCouponError('');
    if (!couponInput.trim()) return;
    try {
      const res = await api.validateCoupon(couponInput.trim(), subtotal);
      setDiscount(res.discountAmount);
      setAppliedCode(res.code);
      setActiveCoupon(res.code);
      showToast(`Coupon ${res.code} applied! Saved ₹${res.discountAmount}`, 'success');
    } catch (err: any) {
      setDiscount(0);
      setAppliedCode('');
      setCouponError(err.message || 'Invalid coupon');
    }
  };

  const handlePlaceOrder = async () => {
    if (!user) {
      setIsCartOpen(false);
      navigate('/login');
      return;
    }
    if (insufficientWallet) {
      showToast('Insufficient wallet balance. Top up your wallet or pick another payment method.', 'error');
      return;
    }
    setPlacing(true);
    try {
      const order = await api.placeOrder({
        paymentMethod,
        deliveryAddress: address.trim() || 'Dundigam Village, Nellore District',
        couponCode: appliedCode || undefined,
      });
      setDiscount(0);
      setAppliedCode('');
      setActiveCoupon('');
      await Promise.all([refreshCart(), refreshWallet(), refreshNotifications()]);
      setIsCartOpen(false);
      showToast(t(`Order #${order.id} placed successfully!`, `ఆర్డర్ #${order.id} నమోదైంది!`), 'success');
      navigate('/orders');
    } catch (err: any) {
      showToast(err.message || 'Failed to place order.', 'error');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="drawer-overlay" role="dialog" aria-modal="true" aria-label="Shopping cart" onClick={() => setIsCartOpen(false)}>
      <div className="drawer-panel right" onClick={e => e.stopPropagation()}>
        <div className="row-between" style={{ paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ margin: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShoppingBag size={20} aria-hidden="true" /> {t('Your Cart', 'మీ కార్ట్')} ({cartItems.reduce((s, i) => s + i.quantity, 0)})
          </h2>
          <div className="row" style={{ gap: 4 }}>
            {cartItems.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void clearCart()}>
                <Trash2 size={15} aria-hidden="true" /> {t('Clear', 'క్లియర్')}
              </button>
            )}
            <button type="button" className="icon-btn" aria-label="Close cart" onClick={() => setIsCartOpen(false)}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        {cartItems.length === 0 ? (
          <div className="empty-state" style={{ marginTop: 24 }}>
            <ShoppingBag size={36} aria-hidden="true" />
            <p>{t('Your cart is empty.', 'మీ కార్ట్ ఖాళీగా ఉంది.')}</p>
            <button type="button" className="btn btn-primary" onClick={() => { setIsCartOpen(false); navigate('/store'); }}>
              {t('Browse Agri Store', 'అగ్రి స్టోర్ చూడండి')}
            </button>
          </div>
        ) : (
          <div className="stack" style={{ marginTop: 14, flex: 1 }}>
            {cartItems.map(item => (
              <div key={item.id} className="card" style={{ padding: 12 }}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <div className="service-icon-box" style={{ flexShrink: 0 }}>
                    <AppIcon name={item.icon} size={18} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{lang === 'te' ? item.name_te : item.name}</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                      ₹{item.price} / {lang === 'te' ? item.unit_te : item.unit}
                    </div>
                    <div className="row-between" style={{ marginTop: 8 }}>
                      <div className="stepper">
                        <button type="button" aria-label="Decrease quantity" onClick={() => void updateCartQty(item.id, item.quantity - 1)}>−</button>
                        <span>{item.quantity}</span>
                        <button type="button" aria-label="Increase quantity" onClick={() => void updateCartQty(item.id, item.quantity + 1)}>+</button>
                      </div>
                      <strong>₹{(Number(item.price) * Number(item.quantity)).toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              </div>
            ))}

            <div className="card" style={{ padding: 12 }}>
              <div className="field">
                <label htmlFor="cart-coupon"><Tag size={13} aria-hidden="true" /> {t('Coupon Code', 'కూపన్ కోడ్')}</label>
                <div className="row">
                  <input
                    id="cart-coupon"
                    className="input"
                    placeholder="KISAN20"
                    value={couponInput}
                    onChange={e => setCouponInput(e.target.value.toUpperCase())}
                  />
                  <button type="button" className="btn btn-secondary" onClick={() => void handleApplyCoupon()}>
                    {t('Apply', 'వర్తించు')}
                  </button>
                </div>
                {couponError && <span className="field-error">{couponError}</span>}
                {appliedCode && <span style={{ color: 'var(--success)', fontSize: '0.82rem', fontWeight: 600 }}>✓ {appliedCode} (−₹{discount})</span>}
              </div>

              <div className="field" style={{ marginTop: 10 }}>
                <label htmlFor="cart-address">{t('Delivery Address', 'డెలివరీ చిరునామా')}</label>
                <input id="cart-address" className="input" value={address} onChange={e => setAddress(e.target.value)} />
              </div>

              <div className="field" style={{ marginTop: 10 }}>
                <label htmlFor="cart-pay">{t('Payment Method', 'చెల్లింపు విధానం')}</label>
                <select id="cart-pay" className="select" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as any)}>
                  <option value="wallet">{t('AAT Wallet', 'AAT వాలెట్')} (₹{walletBalance.toFixed(2)})</option>
                  <option value="upi">UPI (PhonePe / GPay / Paytm)</option>
                  <option value="card">{t('Debit / Credit Card', 'డెబిట్ / క్రెడిట్ కార్డ్')}</option>
                  <option value="cash">{t('Cash on Delivery', 'క్యాష్ ఆన్ డెలివరీ')}</option>
                </select>
                {insufficientWallet && (
                  <span className="field-error">
                    {t('Wallet balance is too low. Switch to UPI/COD or top up Wallet.', 'వాలెట్ బ్యాలెన్స్ సరిపోదు. UPI/COD ఎంచుకోండి.')}
                  </span>
                )}
              </div>
            </div>

            <div className="card" style={{ padding: 14, background: 'var(--surface-alt)' }}>
              <div className="row-between"><span>{t('Subtotal', 'ఉప మొత్తం')}</span><strong>₹{subtotal.toFixed(2)}</strong></div>
              <div className="row-between">
                <span>{t('Delivery Fee', 'డెలివరీ ఛార్జీ')}</span>
                <span>{deliveryFee === 0 ? <strong style={{ color: 'var(--success)' }}>{t('FREE', 'ఉచితం')}</strong> : `₹${deliveryFee}`}</span>
              </div>
              {discount > 0 && (
                <div className="row-between" style={{ color: 'var(--success)' }}>
                  <span>{t('Discount', 'తగ్గింపు')}</span><strong>−₹{discount.toFixed(2)}</strong>
                </div>
              )}
              <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '8px 0' }} />
              <div className="row-between" style={{ fontSize: '1.08rem' }}>
                <strong>{t('Total Payable', 'మొత్తం')}</strong><strong>₹{total.toFixed(2)}</strong>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-block"
                style={{ marginTop: 12 }}
                disabled={placing || insufficientWallet}
                onClick={() => void handlePlaceOrder()}
              >
                {placing ? t('Placing Order...', 'నమోదవుతోంది...') : `${t('Place Order', 'ఆర్డర్ చేయండి')} (₹${total.toFixed(2)})`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
