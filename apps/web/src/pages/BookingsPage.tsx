import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapPin, Receipt, XCircle, X, CheckCircle2, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function BookingsPage() {
  const { user, lang, t, showToast } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'ALL' | 'ONGOING' | 'COMPLETED' | 'CANCELLED' | 'QUOTES'>('ALL');
  const [bookings, setBookings] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [receipt, setReceipt] = useState<any | null>(null);
  const [quotesModal, setQuotesModal] = useState<{ requestId: string; quotes: any[] } | null>(null);

  const loadData = async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [bRows, rRows] = await Promise.all([
        api.getBookings(tab === 'QUOTES' ? 'ALL' : tab),
        user.roles.includes('farmer') ? api.getRequests().catch(() => []) : Promise.resolve([]),
      ]);
      setBookings(bRows);
      setRequests(rRows);
    } catch (err: any) {
      showToast(err.message || 'Could not load bookings.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [tab, user]);

  const handleCancel = async (id: string) => {
    try {
      await api.cancelBooking(id, 'Cancelled by farmer');
      showToast(t('Booking cancelled. Paid amount refunded to Wallet.', 'బుకింగ్ రద్దయింది.'), 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Cannot cancel booking.', 'error');
    }
  };

  const handleOpenReceipt = async (id: string) => {
    try {
      const data = await api.getReceipt(id);
      setReceipt(data);
    } catch (err: any) {
      showToast(err.message || 'Failed to load receipt.', 'error');
    }
  };

  const handleViewQuotes = async (requestId: string) => {
    try {
      const quotes = await api.getApprovedQuotations(requestId);
      setQuotesModal({ requestId, quotes });
    } catch (err: any) {
      showToast(err.message || 'Failed to load quotations.', 'error');
    }
  };

  const handleSelectQuote = async (quoteId: string, paymentCondition: 'CASH' | 'ONLINE') => {
    try {
      const res = await api.selectQuotation(quoteId, paymentCondition);
      setQuotesModal(null);
      showToast(`Booking #${res.bookingId} confirmed!`, 'success');
      navigate(`/bookings/${res.bookingId}/tracking`);
    } catch (err: any) {
      showToast(err.message || 'Could not select quotation.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="empty-state">
        <h2>{t('Sign in to view your bookings', 'బుకింగ్‌లు చూడటానికి లాగిన్ చేయండి')}</h2>
        <Link to="/login" className="btn btn-primary">{t('Sign In', 'లాగిన్')}</Link>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('My Bookings & Quote Requests', 'నా బుకింగ్‌లు & కొటేషన్లు')}</h1>
          <p className="page-subtitle">{t('Track live machines, compare approved quotes, and download receipts.', 'లైవ్ ట్రాకింగ్, ఆమోదించిన కొటేషన్లు & రశీదులు.')}</p>
        </div>
        <Link to="/crop-selection" className="btn btn-primary">{t('New Booking', 'కొత్త బుకింగ్')}</Link>
      </div>

      <div className="pills-row" role="tablist">
        {(['ALL', 'ONGOING', 'COMPLETED', 'CANCELLED', 'QUOTES'] as const).map(k => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`pill ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {k === 'QUOTES' ? `${t('Quote Requests', 'కొటేషన్ అభ్యర్థనలు')} (${requests.length})` : k}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="stack">{[1, 2].map(i => <div key={i} className="skeleton" style={{ height: 120 }} />)}</div>
      ) : tab === 'QUOTES' ? (
        requests.length === 0 ? (
          <div className="empty-state"><FileText size={32} /><p>{t('No custom quote requests yet.', 'కొటేషన్ అభ్యర్థనలు లేవు.')}</p></div>
        ) : (
          <div className="stack">
            {requests.map(r => (
              <div key={r.id} className="card row-between">
                <div>
                  <strong>{r.service_name} — {r.farm_name}</strong>
                  <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                    {r.scheduled_date} ({r.time_window}) • {r.estimated_units} {r.unit_type}
                  </div>
                  <div className="row-wrap" style={{ marginTop: 6 }}>
                    <span className="badge badge-blue">{r.status}</span>
                    <span className="badge badge-gray">{r.invitations_count} {t('invited', 'ఆహ్వానించారు')}</span>
                    <span className="badge badge-green">{r.approved_quotes_count} {t('approved quotes', 'ఆమోదించిన కొటేషన్లు')}</span>
                  </div>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleViewQuotes(r.id)}>
                  {t('View Approved Quotes', 'కొటేషన్లు చూడండి')}
                </button>
              </div>
            ))}
          </div>
        )
      ) : bookings.length === 0 ? (
        <div className="empty-state">
          <p>{t('No bookings found in this tab.', 'ఈ విభాగంలో బుకింగ్‌లు లేవు.')}</p>
          <Link to="/crop-selection" className="btn btn-primary">{t('Book a Service', 'సేవను బుక్ చేయండి')}</Link>
        </div>
      ) : (
        <div className="stack">
          {bookings.map(b => {
            const isActive = !['COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED', 'CANCELLED', 'REFUNDED'].includes(b.status);
            return (
              <div key={b.id} className="card stack" style={{ gap: 10 }}>
                <div className="row-between">
                  <div>
                    <strong style={{ fontSize: '1.04rem' }}>{lang === 'te' ? b.title_te : b.title}</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>#{b.id} • {b.scheduled_date} • {b.time_window}</div>
                  </div>
                  <span className={`badge ${b.status === 'CANCELLED' ? 'badge-red' : isActive ? 'badge-amber' : 'badge-green'}`}>
                    {b.status}
                  </span>
                </div>
                <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  {lang === 'te' ? b.details_te || b.details : b.details}
                </div>
                <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                  <div>
                    <strong style={{ fontSize: '1.1rem', color: 'var(--primary)' }}>₹{Number(b.total_amount).toLocaleString('en-IN')}</strong>{' '}
                    <span className="badge badge-gray">{b.payment_status}</span>
                  </div>
                  <div className="row-wrap">
                    {isActive && (
                      <Link to={`/bookings/${b.id}/tracking`} className="btn btn-primary btn-sm">
                        <MapPin size={15} aria-hidden="true" /> {t('Track Live', 'లైవ్ ట్రాకింగ్')}
                      </Link>
                    )}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleOpenReceipt(b.id)}>
                      <Receipt size={15} aria-hidden="true" /> {t('Receipt', 'రశీదు')}
                    </button>
                    {['CONFIRMED', 'IN_PROGRESS', 'TRAVEL_READY', 'ARRIVED'].includes(b.status) && (
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => void handleCancel(b.id)}>
                        <XCircle size={15} aria-hidden="true" /> {t('Cancel', 'రద్దు')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Accurate Tax Receipt Modal (fixed PAID stamp on cancelled bookings!) */}
      {receipt && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Tax receipt" onClick={() => setReceipt(null)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Booking Receipt', 'బుకింగ్ రశీదు')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setReceipt(null)}><X size={20} /></button>
            </div>
            <div className="modal-body stack">
              <div className="row-between">
                <strong>#{receipt.id}</strong>
                <span className={`badge ${receipt.status === 'CANCELLED' ? 'badge-red' : receipt.payment_status === 'PAID' ? 'badge-green' : 'badge-amber'}`}>
                  {receipt.status === 'CANCELLED' ? 'CANCELLED' : receipt.payment_status === 'PAID' ? 'PAID & VERIFIED' : `PAYMENT ${receipt.payment_status}`}
                </span>
              </div>
              <div className="card" style={{ background: 'var(--surface-alt)' }}>
                <div className="row-between"><span>{t('Service', 'సేవ')}</span><strong>{lang === 'te' ? receipt.title_te : receipt.title}</strong></div>
                <div className="row-between"><span>{t('Provider', 'ప్రొవైడర్')}</span><span>{receipt.provider_business}</span></div>
                <div className="row-between"><span>{t('Schedule', 'తేదీ')}</span><span>{receipt.scheduled_date} • {receipt.time_window}</span></div>
                <div className="row-between"><span>{t('Method', 'విధానం')}</span><span>{receipt.payment_type}</span></div>
                {Number(receipt.discount_amount) > 0 && (
                  <div className="row-between" style={{ color: 'var(--success)' }}>
                    <span>{t('Discount', 'తగ్గింపు')} ({receipt.coupon_code})</span><span>−₹{receipt.discount_amount}</span>
                  </div>
                )}
                <hr style={{ border: 'none', borderTop: '1px solid var(--border)' }} />
                <div className="row-between" style={{ fontSize: '1.15rem' }}>
                  <strong>{t('Total', 'మొత్తం')}</strong><strong>₹{Number(receipt.total_amount).toLocaleString('en-IN')}</strong>
                </div>
              </div>
            </div>
            <div className="modal-footer no-print">
              <button type="button" className="btn btn-secondary" onClick={() => window.print()}>{t('Print', 'ప్రింట్')}</button>
              <button type="button" className="btn btn-primary" onClick={() => setReceipt(null)}>{t('Close', 'మూసివేయండి')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Approved Quotations Modal */}
      {quotesModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Approved quotations" onClick={() => setQuotesModal(null)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Ops-Verified Quotations', 'ధృవీకరించిన కొటేషన్లు')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setQuotesModal(null)}><X size={20} /></button>
            </div>
            <div className="modal-body stack">
              {quotesModal.quotes.length === 0 ? (
                <div className="empty-state">{t('No approved quotations yet. Operations reviews submitted quotes before releasing them.', 'ఇంకా ఆమోదించిన కొటేషన్లు లేవు.')}</div>
              ) : (
                quotesModal.quotes.map(q => (
                  <div key={q.id} className="card stack">
                    <div className="row-between">
                      <strong>{q.provider_name}</strong>
                      <span className="badge badge-green"><CheckCircle2 size={12} /> {q.status}</span>
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{q.distance_km} km away • {q.provider_note}</div>
                    <strong style={{ fontSize: '1.25rem', color: 'var(--primary)' }}>₹{Number(q.total_amount).toLocaleString('en-IN')}</strong>
                    {q.status === 'APPROVED' && (
                      <div className="row-wrap">
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSelectQuote(q.id, 'CASH')}>
                          {t('Book (Pay Cash)', 'నగదుతో బుక్ చేయండి')}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleSelectQuote(q.id, 'ONLINE')}>
                          {t('Book (Online)', 'ఆన్‌లైన్ బుకింగ్')}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
