import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Phone, MessageSquare, ShieldCheck, Send, CheckCircle2, Tractor } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function LiveTrackingPage() {
  const { id } = useParams<{ id: string }>();
  const { user, lang, t, showToast } = useApp();

  const [booking, setBooking] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBooking = async () => {
    if (!id || !user) return;
    try {
      const [bData, msgData] = await Promise.all([
        api.getBooking(id),
        api.getBookingMessages(id).catch(() => []),
      ]);
      setBooking(bData);
      setMessages(msgData);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Could not load booking.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBooking();
    const poll = setInterval(() => { void loadBooking(); }, 15000);
    return () => clearInterval(poll);
  }, [id, user]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !chatInput.trim()) return;
    try {
      const created = await api.sendBookingMessage(id, chatInput.trim());
      setMessages(prev => [...prev, created]);
      setChatInput('');
    } catch (err: any) {
      showToast(err.message || 'Failed to send message.', 'error');
    }
  };

  if (loading) return <div className="skeleton" style={{ height: 320 }} />;
  if (error || !booking) {
    return (
      <div className="empty-state">
        <p>{error || 'Booking not found.'}</p>
        <Link to="/bookings" className="btn btn-primary">{t('Back to Bookings', 'బుకింగ్‌లకు వెళ్లండి')}</Link>
      </div>
    );
  }

  const isFarmer = booking.farmer_user_id === user?.id;
  const steps = ['CONFIRMED', 'IN_PROGRESS', 'ARRIVED', 'WORK_STARTED', 'COMPLETED'];
  const currentIdx = Math.max(
    0,
    ['COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED'].includes(booking.status)
      ? 4
      : steps.indexOf(booking.status)
  );

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Live Job Tracking', 'లైవ్ ట్రాకింగ్')}</h1>
          <p className="page-subtitle">#{booking.id} • {lang === 'te' ? booking.title_te : booking.title}</p>
        </div>
        <span className="badge badge-amber">{booking.status}</span>
      </div>

      {/* Stepper Timeline */}
      <div className="card">
        <div className="flow-steps" style={{ marginBottom: 0 }}>
          {['Confirmed', 'En Route', 'Arrived', 'Working', 'Closed'].map((label, idx) => (
            <span key={label} className={`flow-step ${idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : ''}`}>
              {idx < currentIdx && <CheckCircle2 size={14} aria-hidden="true" />} {label}
            </span>
          ))}
        </div>
      </div>

      <div className="split-layout">
        <div className="stack">
          {/* Clean Route Map Visualization */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <svg viewBox="0 0 600 280" style={{ width: '100%', display: 'block', background: '#e6f2e9' }} role="img" aria-label="Live route map">
              <rect x="0" y="0" width="600" height="280" fill="#e6f2e9" />
              <rect x="40" y="40" width="160" height="90" rx="10" fill="#cfe6d4" stroke="#9ec7a7" />
              <rect x="370" y="130" width="190" height="110" rx="10" fill="#cfe6d4" stroke="#9ec7a7" />
              <path d="M 90 220 Q 240 160 320 120 T 490 70" fill="none" stroke="#14532d" strokeWidth="6" strokeDasharray="10 8" />
              <circle cx="490" cy="70" r="14" fill="#14532d" />
              <text x="490" y="48" textAnchor="middle" fill="#14532d" fontSize="13" fontWeight="700">Farm Field</text>
              <circle cx={90 + currentIdx * 95} cy={220 - currentIdx * 36} r="18" fill="#f59e0b" stroke="#14532d" strokeWidth="3" />
              <text x={90 + currentIdx * 95} y={252 - currentIdx * 36} textAnchor="middle" fill="#122017" fontSize="12" fontWeight="700">
                {booking.driver_name || 'Operator'} ({booking.eta_minutes ?? 20} min ETA)
              </text>
            </svg>
            <div className="row-between" style={{ padding: 14, borderTop: '1px solid var(--border)' }}>
              <div className="row">
                <span className="service-icon-box amber"><Tractor size={20} /></span>
                <div>
                  <strong>{booking.driver_name}</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                    {booking.provider_business} • {booking.equipment_plate || 'Verified Equipment'}
                  </div>
                </div>
              </div>
              <a href={`tel:${(booking.driver_phone || '').replace(/\s+/g, '')}`} className="btn btn-primary btn-sm">
                <Phone size={15} aria-hidden="true" /> {t('Call Operator', 'కాల్ చేయండి')}
              </a>
            </div>
          </div>

          {/* Completion OTP card — visible ONLY to owning farmer */}
          {isFarmer && booking.completionOtp && !['COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED', 'CANCELLED'].includes(booking.status) && (
            <div className="card" style={{ borderColor: 'var(--accent-border)', background: 'var(--surface-warm)' }}>
              <div className="row" style={{ gap: 10 }}>
                <ShieldCheck size={22} color="#b45309" aria-hidden="true" />
                <div>
                  <strong>{t('Your Work Completion OTP', 'పని పూర్తి ధృవీకరణ OTP')}</strong>
                  <div style={{ fontSize: '0.84rem', color: '#92400e' }}>
                    {t('Share this 6-digit code with the provider ONLY after inspecting satisfactory work.', 'పని పూర్తయి సంతృప్తి చెందిన తర్వాతే ఈ కోడ్‌ను ఆపరేటర్‌కు ఇవ్వండి.')}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, letterSpacing: '0.28em', color: 'var(--primary)', marginTop: 10 }}>
                {booking.completionOtp}
              </div>
            </div>
          )}

          {/* Status History */}
          <div className="card stack">
            <strong>{t('Lifecycle History', 'బుకింగ్ చరిత్ర')}</strong>
            {(booking.history || []).map((h: any) => (
              <div key={h.id} className="row-between" style={{ fontSize: '0.85rem', borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
                <div>
                  <span className="badge badge-gray">{h.to_status}</span> {h.note}
                </div>
                <span style={{ color: 'var(--ink-muted)', fontSize: '0.76rem' }}>{new Date(h.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Real Persistent Chat Panel */}
        <div className="card sticky-panel stack">
          <h2 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquare size={18} aria-hidden="true" /> {t('Field Chat', 'లైవ్ చాట్')}
          </h2>
          <div className="chat-thread">
            {messages.length === 0 ? (
              <div style={{ color: 'var(--ink-muted)', fontSize: '0.86rem', textAlign: 'center', padding: 16 }}>
                {t('No messages yet. Coordinate arrival timing here.', 'సందేశాలు లేవు. ఇక్కడ మెసేజ్ పంపండి.')}
              </div>
            ) : (
              messages.map(m => (
                <div key={m.id} className={`chat-bubble ${m.sender_user_id === user?.id ? 'me' : 'them'}`}>
                  <div>{m.message}</div>
                  <div style={{ fontSize: '0.7rem', opacity: 0.75, marginTop: 3 }}>{new Date(m.created_at).toLocaleTimeString()}</div>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleSendMessage} className="row">
            <input
              className="input"
              placeholder={t('Type message...', 'మెసేజ్ టైప్ చేయండి...')}
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              aria-label="Chat message"
            />
            <button type="submit" className="btn btn-primary" aria-label="Send message">
              <Send size={16} aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
