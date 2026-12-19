import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Tag, Send } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function BookingSummaryPage() {
  const { lang, t, bookingDraft, setBookingDraft, user, showToast } = useApp();
  const navigate = useNavigate();

  const [date, setDate] = useState(bookingDraft.scheduledDate);
  const [timeWindow, setTimeWindow] = useState(bookingDraft.timeWindow);
  const [address, setAddress] = useState(bookingDraft.address);
  const [notes, setNotes] = useState(bookingDraft.notes);
  const [couponInput, setCouponInput] = useState(bookingDraft.couponCode || '');
  const [discount, setDiscount] = useState(0);
  const [appliedCode, setAppliedCode] = useState('');
  const [couponErr, setCouponErr] = useState('');
  const [farms, setFarms] = useState<any[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [submittingRfq, setSubmittingRfq] = useState(false);

  useEffect(() => {
    if (!user?.roles.includes('farmer')) return;
    api.getFarms()
      .then(rows => {
        setFarms(rows);
        if (rows.length > 0) {
          setSelectedFarmId(rows[0].id);
          if (!address) setAddress(rows[0].address);
        }
      })
      .catch(() => null);
  }, [user]);

  const subtotal = Math.round(
    bookingDraft.services.reduce((s, item) => s + Number(item.unitRate) * Number(item.quantity), 0) * 100
  ) / 100;
  const total = Math.max(0, Math.round((subtotal - discount) * 100) / 100);

  const handleApplyCoupon = async () => {
    setCouponErr('');
    if (!couponInput.trim()) return;
    try {
      const res = await api.validateCoupon(couponInput.trim(), subtotal);
      setDiscount(res.discountAmount);
      setAppliedCode(res.code);
      showToast(`Coupon ${res.code} applied! Saved ₹${res.discountAmount}`, 'success');
    } catch (err: any) {
      setDiscount(0);
      setAppliedCode('');
      setCouponErr(err.message || 'Invalid coupon.');
    }
  };

  // Persist ALL edited fields cleanly before advancing!
  const handleProceedPayment = () => {
    if (!address.trim()) {
      showToast(t('Please enter your field address.', 'దయచేసి పొలం చిరునామా నమోదు చేయండి.'), 'error');
      return;
    }
    setBookingDraft(prev => ({
      ...prev,
      scheduledDate: date,
      timeWindow,
      address: address.trim(),
      notes: notes.trim(),
      couponCode: appliedCode || prev.couponCode,
    }));
    navigate('/payment');
  };

  // Full Marketplace RFQ -> Provider Quotation -> Ops Price Review flow
  const handleSubmitRfq = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (!selectedFarmId) {
      showToast('Add a farm parcel in Profile first to request custom quotes.', 'error');
      navigate('/profile');
      return;
    }
    setSubmittingRfq(true);
    try {
      const req = await api.createRequest({
        farmId: selectedFarmId,
        serviceId: 'srv-tractor',
        scheduledDate: date,
        timeWindow,
        estimatedUnits: bookingDraft.acres,
        unitType: 'acre',
        implementRequired: bookingDraft.services[0]?.name || 'Rotavator',
        soilCondition: 'Wet Clay / Paddy',
        notes: notes.trim() || `${bookingDraft.cropName} service request`,
      });
      const count = req.matchResult?.invitedCount ?? 0;
      showToast(`Quote request sent! Matched ${count} nearby verified provider(s).`, 'success');
      navigate('/bookings');
    } catch (err: any) {
      showToast(err.message || 'Failed to submit quote request.', 'error');
    } finally {
      setSubmittingRfq(false);
    }
  };

  if (bookingDraft.services.length === 0) {
    return (
      <div className="empty-state">
        <h2>{t('No service selected yet', 'ఇంకా సేవ ఎంచుకోలేదు')}</h2>
        <p>{t('Start by selecting a tractor, drone, machine, or crop package.', 'ట్రాక్టర్, డ్రోన్ లేదా పంట ప్యాకేజీని ఎంచుకోండి.')}</p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
          <Link to="/crop-selection" className="btn btn-primary">{t('Choose Crop', 'పంట ఎంచుకోండి')}</Link>
          <Link to="/tractors" className="btn btn-secondary">{t('Browse Tractors', 'ట్రాక్టర్లు చూడండి')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="flow-steps">
        <Link to="/crop-selection" className="flow-step done">✓ 1. {t('Crop', 'పంట')}</Link>
        <Link to="/service-selection" className="flow-step done">✓ 2. {t('Services', 'సేవలు')}</Link>
        <span className="flow-step active">3. {t('Summary', 'సారాంశం')}</span>
        <span className="flow-step">4. {t('Payment', 'చెల్లింపు')}</span>
      </div>

      <h1 className="page-title">{t('Booking Summary & Schedule', 'బుకింగ్ సారాంశం & షెడ్యూల్')}</h1>

      <div className="split-layout">
        <div className="stack">
          <div className="card stack">
            <div className="row-between">
              <strong>{t('Crop & Area', 'పంట & విస్తీర్ణం')}</strong>
              <Link to="/crop-selection" className="btn btn-ghost btn-sm">{t('Change', 'మార్చండి')}</Link>
            </div>
            <div>{lang === 'te' ? bookingDraft.cropNameTe : bookingDraft.cropName} — <strong>{bookingDraft.acres} {t('acres', 'ఎకరాలు')}</strong></div>
          </div>

          <div className="card stack">
            <div className="row-between">
              <strong>{t('Selected Services', 'ఎంచుకున్న సేవలు')}</strong>
              <Link to="/service-selection" className="btn btn-ghost btn-sm">{t('Edit', 'సవరించండి')}</Link>
            </div>
            {bookingDraft.services.map(s => (
              <div key={s.id} className="row-between" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{lang === 'te' ? s.nameTe : s.name}</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                    ₹{s.unitRate} × {s.quantity} {lang === 'te' ? s.unitTypeTe : s.unitType}
                  </div>
                </div>
                <strong>₹{Math.round(s.unitRate * s.quantity).toLocaleString('en-IN')}</strong>
              </div>
            ))}
          </div>

          <div className="card stack">
            <strong>{t('Schedule & Field Location', 'తేదీ, సమయం & పొలం చిరునామా')}</strong>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="bs-date">{t('Scheduled Date', 'తేదీ')}</label>
                <input id="bs-date" type="date" className="input" value={date} onChange={e => setDate(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="bs-time">{t('Time Window', 'సమయం')}</label>
                <select id="bs-time" className="select" value={timeWindow} onChange={e => setTimeWindow(e.target.value)}>
                  <option value="06:30 - 09:30">06:30 AM – 09:30 AM</option>
                  <option value="08:00 - 12:00">08:00 AM – 12:00 PM</option>
                  <option value="12:00 - 16:00">12:00 PM – 04:00 PM</option>
                  <option value="16:00 - 18:30">04:00 PM – 06:30 PM</option>
                </select>
              </div>
            </div>
            {farms.length > 0 && (
              <div className="field">
                <label htmlFor="bs-farm">{t('Saved Farm Parcel (for RFQ Quotes)', 'సేవ్ చేసిన పొలం')}</label>
                <select
                  id="bs-farm"
                  className="select"
                  value={selectedFarmId}
                  onChange={e => {
                    setSelectedFarmId(e.target.value);
                    const f = farms.find(x => x.id === e.target.value);
                    if (f) setAddress(f.address);
                  }}
                >
                  {farms.map(f => <option key={f.id} value={f.id}>{f.farm_name} ({f.size_acres} ac) — {f.district_name}</option>)}
                </select>
              </div>
            )}
            <div className="field">
              <label htmlFor="bs-addr">{t('Field Address / Landmark', 'పొలం చిరునామా')}</label>
              <textarea id="bs-addr" className="textarea" value={address} onChange={e => setAddress(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="bs-notes">{t('Special Instructions (optional)', 'అదనపు సూచనలు')}</label>
              <input id="bs-notes" className="input" value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Narrow mud approach road" />
            </div>
          </div>
        </div>

        <div className="card sticky-panel stack">
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{t('Price Breakdown', 'ధర వివరాలు')}</h2>
          <div className="field">
            <label htmlFor="bs-coupon"><Tag size={13} aria-hidden="true" /> {t('Coupon Code', 'కూపన్ కోడ్')}</label>
            <div className="row">
              <input id="bs-coupon" className="input" placeholder="KISAN20" value={couponInput} onChange={e => setCouponInput(e.target.value.toUpperCase())} />
              <button type="button" className="btn btn-secondary" onClick={() => void handleApplyCoupon()}>{t('Apply', 'వర్తించు')}</button>
            </div>
            {couponErr && <span className="field-error">{couponErr}</span>}
            {appliedCode && <span style={{ color: 'var(--success)', fontSize: '0.82rem', fontWeight: 600 }}>✓ {appliedCode} (−₹{discount})</span>}
          </div>

          <div className="row-between"><span>{t('Subtotal', 'ఉప మొత్తం')}</span><strong>₹{subtotal.toLocaleString('en-IN')}</strong></div>
          {discount > 0 && (
            <div className="row-between" style={{ color: 'var(--success)' }}><span>{t('Coupon Discount', 'కూపన్ తగ్గింపు')}</span><strong>−₹{discount.toLocaleString('en-IN')}</strong></div>
          )}
          <hr style={{ border: 'none', borderTop: '1px solid var(--border)' }} />
          <div className="row-between" style={{ fontSize: '1.2rem' }}>
            <strong>{t('Total Payable', 'మొత్తం')}</strong>
            <strong style={{ color: 'var(--primary)' }}>₹{total.toLocaleString('en-IN')}</strong>
          </div>

          <button type="button" className="btn btn-primary btn-block" onClick={handleProceedPayment}>
            {t('Instant Book & Pay', 'తక్షణమే బుక్ చేయండి')} <ArrowRight size={16} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-secondary btn-block" disabled={submittingRfq} onClick={() => void handleSubmitRfq()}>
            <Send size={15} aria-hidden="true" /> {submittingRfq ? t('Sending Request...', 'పంపుతోంది...') : t('Request Custom Quotes (RFQ)', 'కొటేషన్ల కోసం అభ్యర్థించండి')}
          </button>
          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
            {t('Custom quotes are verified by Operations before release to ensure fair district pricing.', 'కొటేషన్లు మీకు చూపే ముందు ఆపరేషన్స్ బృందం ధరను ధృవీకరిస్తుంది.')}
          </p>
        </div>
      </div>
    </div>
  );
}
