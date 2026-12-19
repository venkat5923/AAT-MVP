import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Wallet, CreditCard, Smartphone, Landmark, Banknote } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function PaymentPage() {
  const { user, bookingDraft, walletBalance, refreshWallet, refreshNotifications, showToast, t } = useApp();
  const navigate = useNavigate();

  const [method, setMethod] = useState<'upi' | 'wallet' | 'card' | 'netbanking' | 'cash'>('upi');
  const [upiId, setUpiId] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [bankName, setBankName] = useState('State Bank of India');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  const subtotal = Math.round(
    bookingDraft.services.reduce((s, i) => s + Number(i.unitRate) * Number(i.quantity), 0) * 100
  ) / 100;
  const approxDiscount = bookingDraft.couponCode === 'KISAN20' && subtotal >= 300 ? Math.min(500, Math.round(subtotal * 0.2)) : 0;
  const finalAmount = Math.max(0, subtotal - approxDiscount);

  const upiValid = /^[\w.\-]{2,}@[\w]{2,}$/.test(upiId.trim());
  const walletLow = method === 'wallet' && walletBalance < finalAmount;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!user) {
      navigate('/login', { state: { from: '/payment' } });
      return;
    }
    if (bookingDraft.services.length === 0) {
      navigate('/crop-selection');
      return;
    }
    if (method === 'upi' && !upiValid) {
      setError(t('Please enter a valid UPI ID (e.g. name@okaxis).', 'సరైన UPI ID నమోదు చేయండి.'));
      return;
    }
    if (method === 'card' && cardLast4.replace(/\D/g, '').length < 4) {
      setError(t('Enter the card number to continue (sandbox mode).', 'కార్డ్ నంబర్ నమోదు చేయండి.'));
      return;
    }
    if (walletLow) {
      setError(t('Insufficient wallet balance. Choose another method or top up.', 'వాలెట్ బ్యాలెన్స్ సరిపోదు.'));
      return;
    }

    setProcessing(true);
    try {
      const booking = await api.createDirectBooking({
        bookingType: bookingDraft.bookingType,
        cropName: bookingDraft.cropName,
        cropNameTe: bookingDraft.cropNameTe,
        acres: bookingDraft.acres,
        services: bookingDraft.services.map(s => ({
          id: s.id,
          name: s.name,
          nameTe: s.nameTe,
          unitRate: s.unitRate,
          unitType: s.unitType,
          quantity: s.quantity,
        })),
        scheduledDate: bookingDraft.scheduledDate,
        timeWindow: bookingDraft.timeWindow,
        address: bookingDraft.address,
        notes: bookingDraft.notes,
        couponCode: bookingDraft.couponCode || undefined,
        paymentMethod: method,
        paymentRef: method === 'upi' ? upiId.trim() : method === 'netbanking' ? bankName : method === 'card' ? `CARD-${cardLast4.slice(-4)}` : undefined,
      });
      await Promise.all([refreshWallet(), refreshNotifications()]);
      showToast(t('Booking confirmed! Live tracking ready.', 'బుకింగ్ నిర్ధారించబడింది!'), 'success');
      navigate(`/bookings/${booking.id}/tracking`, { replace: true });
    } catch (err: any) {
      setError(err.message || 'Payment failed.');
    } finally {
      setProcessing(false);
    }
  };

  const options = [
    { id: 'upi' as const, label: 'UPI (PhonePe / GPay / Paytm)', icon: <Smartphone size={20} /> },
    { id: 'wallet' as const, label: `${t('AAT Wallet', 'AAT వాలెట్')} (₹${walletBalance.toFixed(2)})`, icon: <Wallet size={20} />, disabled: walletLow },
    { id: 'card' as const, label: t('Debit / Credit Card', 'డెబిట్ / క్రెడిట్ కార్డ్'), icon: <CreditCard size={20} /> },
    { id: 'netbanking' as const, label: t('Net Banking', 'నెట్ బ్యాంకింగ్'), icon: <Landmark size={20} /> },
    { id: 'cash' as const, label: t('Pay Cash After Completion', 'పని పూర్తయ్యాక నగదు చెల్లింపు'), icon: <Banknote size={20} /> },
  ];

  return (
    <div style={{ maxWidth: 680, margin: '0 auto' }} className="stack">
      <div className="flow-steps">
        <span className="flow-step done">✓ 1. {t('Crop', 'పంట')}</span>
        <span className="flow-step done">✓ 2. {t('Services', 'సేవలు')}</span>
        <span className="flow-step done">✓ 3. {t('Summary', 'సారాంశం')}</span>
        <span className="flow-step active">4. {t('Payment', 'చెల్లింపు')}</span>
      </div>

      <h1 className="page-title">{t('Complete Payment', 'చెల్లింపు పూర్తి చేయండి')}</h1>

      <div className="alert alert-info">
        <ShieldCheck size={18} aria-hidden="true" />
        <span>{t('Sandbox payment mode active — no real money is charged. Server verifies totals & coupon.', 'శాండ్‌బాక్స్ చెల్లింపు మోడ్ — నిజమైన డబ్బు కట్ కాదు.')}</span>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <form onSubmit={handlePay} className="card stack">
        <div className="row-between" style={{ paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{t('Amount to Pay', 'చెల్లించాల్సిన మొత్తం')}</div>
            <strong style={{ fontSize: '1.6rem', color: 'var(--primary)' }}>₹{finalAmount.toLocaleString('en-IN')}</strong>
            {approxDiscount > 0 && <div style={{ fontSize: '0.8rem', color: 'var(--success)' }}>Coupon {bookingDraft.couponCode} (−₹{approxDiscount})</div>}
          </div>
          <span className="badge badge-green">{bookingDraft.bookingType.toUpperCase()}</span>
        </div>

        <div className="stack" style={{ gap: 10 }}>
          {options.map(opt => (
            <label
              key={opt.id}
              className="card row"
              style={{
                padding: 14,
                cursor: opt.disabled ? 'not-allowed' : 'pointer',
                opacity: opt.disabled ? 0.55 : 1,
                borderColor: method === opt.id ? 'var(--primary)' : 'var(--border)',
                background: method === opt.id ? 'var(--primary-soft)' : 'var(--surface)',
              }}
            >
              <input
                type="radio"
                name="payMethod"
                value={opt.id}
                checked={method === opt.id}
                onChange={() => setMethod(opt.id)}
              />
              {opt.icon}
              <strong style={{ fontSize: '0.94rem' }}>{opt.label}</strong>
            </label>
          ))}
        </div>

        {method === 'upi' && (
          <div className="field">
            <label htmlFor="pay-upi">{t('UPI ID', 'UPI ID')}</label>
            <input
              id="pay-upi"
              className="input"
              placeholder="name@okaxis"
              value={upiId}
              onChange={e => setUpiId(e.target.value)}
            />
            {upiId && (
              <span style={{ fontSize: '0.82rem', color: upiValid ? 'var(--success)' : 'var(--danger)', fontWeight: 600 }}>
                {upiValid ? t('Format valid', 'ఫార్మాట్ సరైనది') : t('Invalid format (expected name@bank)', 'సరైన ఫార్మాట్ కాదు')}
              </span>
            )}
          </div>
        )}

        {method === 'card' && (
          <div className="grid-2">
            <div className="field">
              <label htmlFor="pay-card">{t('Card Number (last 4+ digits)', 'కార్డ్ నంబర్')}</label>
              <input id="pay-card" className="input" placeholder="4242 4242 4242 4242" value={cardLast4} onChange={e => setCardLast4(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pay-exp">{t('Expiry (MM/YY)', 'గడువు')}</label>
              <input id="pay-exp" className="input" placeholder="12/29" />
            </div>
          </div>
        )}

        {method === 'netbanking' && (
          <div className="field">
            <label htmlFor="pay-bank">{t('Select Bank', 'బ్యాంక్ ఎంచుకోండి')}</label>
            <select id="pay-bank" className="select" value={bankName} onChange={e => setBankName(e.target.value)}>
              <option>State Bank of India</option>
              <option>HDFC Bank</option>
              <option>ICICI Bank</option>
              <option>Axis Bank</option>
              <option>Andhra Pragathi Grameena Bank</option>
            </select>
          </div>
        )}

        <button type="submit" className="btn btn-primary btn-block" disabled={processing || walletLow}>
          {processing ? t('Confirming Booking...', 'నిర్ధారిస్తోంది...') : `${t('Confirm & Pay', 'చెల్లించి బుక్ చేయండి')} ₹${finalAmount.toLocaleString('en-IN')}`}
        </button>
      </form>
    </div>
  );
}
