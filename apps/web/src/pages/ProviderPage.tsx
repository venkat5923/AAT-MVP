import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Power, Star, CheckCircle2, X, Send, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function ProviderPage() {
  const { user, t, showToast } = useApp();

  const [dashboard, setDashboard] = useState<any | null>(null);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [tab, setTab] = useState<'PENDING' | 'QUOTED' | 'ACTIVE' | 'COMPLETED'>('PENDING');
  const [loading, setLoading] = useState(true);

  const [detailItem, setDetailItem] = useState<any | null>(null);
  const [quoteTarget, setQuoteTarget] = useState<any | null>(null);
  const [unitRate, setUnitRate] = useState('1000');
  const [mobilization, setMobilization] = useState('300');
  const [providerNote, setProviderNote] = useState('');

  const [otpModal, setOtpModal] = useState<any | null>(null);
  const [otpCode, setOtpCode] = useState('');

  const loadAll = async () => {
    if (!user?.roles.includes('provider')) { setLoading(false); return; }
    setLoading(true);
    try {
      const [dash, inv] = await Promise.all([api.getProviderDashboard(), api.getProviderInvitations('ALL')]);
      setDashboard(dash);
      setInvitations(inv);
    } catch (err: any) {
      showToast(err.message || 'Failed to load provider portal.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [user?.id]);

  if (!user || !user.roles.includes('provider')) {
    return (
      <div className="empty-state">
        <h2>{t('Provider Access Required', 'ప్రొవైడర్ లాగిన్ అవసరం')}</h2>
        <p>{t('Sign in with a verified Tractor or Drone Provider account.', 'ట్రాక్టర్ లేదా డ్రోన్ ప్రొవైడర్ ఖాతాతో లాగిన్ చేయండి.')}</p>
        <Link to="/login" className="btn btn-primary">{t('Sign In', 'లాగిన్')}</Link>
      </div>
    );
  }

  const toggleOnline = async () => {
    if (!dashboard) return;
    const next = !dashboard.profile.isOnline;
    try {
      await api.setProviderAvailability(next);
      setDashboard((p: any) => ({ ...p, profile: { ...p.profile, isOnline: next } }));
      showToast(next ? 'You are now ONLINE for new jobs.' : 'You are now OFFLINE.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to update availability.', 'error');
    }
  };

  const handleDecline = async (invId: string) => {
    try {
      await api.declineInvitation(invId);
      showToast('Invitation declined.', 'info');
      await loadAll();
    } catch (err: any) {
      showToast(err.message || 'Could not decline invitation.', 'error');
    }
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteTarget) return;
    try {
      await api.submitQuotation(quoteTarget.id, {
        lines: [
          {
            unit: quoteTarget.unit_type === 'hour' ? 'hour' : 'acre',
            quantity: Number(quoteTarget.estimated_units),
            unitRate: Number(unitRate),
            mobilizationCharge: Number(mobilization) || 0,
            materialCharge: 0,
            taxAmount: 0,
          },
        ],
        providerNote: providerNote.trim() || undefined,
        validHours: 24,
      });
      setQuoteTarget(null);
      setProviderNote('');
      showToast('Quotation submitted to Operations for price review!', 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err.message || 'Failed to submit quotation.', 'error');
    }
  };

  const handleTripUpdate = async (bookingId: string, newStatus: string) => {
    try {
      await api.updateTripStatus(bookingId, newStatus, `Updated by ${dashboard.profile.contactPerson}`);
      showToast(`Job status updated to ${newStatus}`, 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err.message || 'Status transition rejected.', 'error');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpModal) return;
    try {
      const res = await api.verifyCompletionOtp(otpModal.id, otpCode.trim());
      setOtpModal(null);
      setOtpCode('');
      showToast(`Work verified & closed! Final status: ${res.finalStatus}`, 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err.message || 'Invalid completion OTP.', 'error');
    }
  };

  const pendingInvs = invitations.filter(i => i.status === 'PENDING');
  const quotedInvs = invitations.filter(i => i.status === 'QUOTED');
  const activeJobs = (dashboard?.bookings || []).filter((b: any) =>
    !['COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED', 'CANCELLED', 'REFUNDED'].includes(b.status)
  );
  const completedJobs = (dashboard?.bookings || []).filter((b: any) =>
    ['COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED'].includes(b.status)
  );

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{dashboard?.profile.businessName || t('Provider Partner Portal', 'ప్రొవైడర్ పోర్టల్')}</h1>
          <p className="page-subtitle">
            KYC: <strong>{dashboard?.profile.kycStatus}</strong> • <Star size={13} aria-hidden="true" /> {dashboard?.profile.rating}
          </p>
        </div>
        <button
          type="button"
          className={`btn ${dashboard?.profile.isOnline ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => void toggleOnline()}
        >
          <Power size={16} aria-hidden="true" />
          {dashboard?.profile.isOnline ? t('ONLINE (Accepting Jobs)', 'ఆన్‌లైన్') : t('OFFLINE', 'ఆఫ్‌లైన్')}
        </button>
      </div>

      {loading ? (
        <div className="grid-4">{[1, 2, 3, 4].map(i => <div key={i} className="skeleton" style={{ height: 96 }} />)}</div>
      ) : (
        <>
          <div className="grid-4">
            <div className="kpi-card">
              <div className="kpi-label">{t('Total Earnings', 'మొత్తం ఆదాయం')}</div>
              <div className="kpi-value">₹{Number(dashboard?.kpis.totalEarnings || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{t('Completed Jobs', 'పూర్తయిన పనులు')}</div>
              <div className="kpi-value">{dashboard?.kpis.completedJobs || 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{t('Active Jobs', 'ప్రస్తుత పనులు')}</div>
              <div className="kpi-value">{dashboard?.kpis.activeJobs || 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">{t('Pending Invites', 'కొత్త అభ్యర్థనలు')}</div>
              <div className="kpi-value">{pendingInvs.length}</div>
            </div>
          </div>

          <div className="pills-row" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'PENDING'} className={`pill ${tab === 'PENDING' ? 'active' : ''}`} onClick={() => setTab('PENDING')}>
              {t('Invitations', 'కొత్తవి')} ({pendingInvs.length})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'QUOTED'} className={`pill ${tab === 'QUOTED' ? 'active' : ''}`} onClick={() => setTab('QUOTED')}>
              {t('Quoted', 'కొటేషన్ పంపినవి')} ({quotedInvs.length})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'ACTIVE'} className={`pill ${tab === 'ACTIVE' ? 'active' : ''}`} onClick={() => setTab('ACTIVE')}>
              {t('Active Jobs', 'యాక్టివ్')} ({activeJobs.length})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'COMPLETED'} className={`pill ${tab === 'COMPLETED' ? 'active' : ''}`} onClick={() => setTab('COMPLETED')}>
              {t('Completed', 'పూర్తయినవి')} ({completedJobs.length})
            </button>
          </div>

          {tab === 'PENDING' && (
            pendingInvs.length === 0 ? (
              <div className="empty-state">{t('No pending job invitations right now.', 'కొత్త అభ్యర్థనలు లేవు.')}</div>
            ) : (
              <div className="stack">
                {pendingInvs.map(inv => (
                  <div key={inv.id} className="card row-between">
                    <div>
                      <strong>{inv.service_name} — {inv.farm_name}</strong>
                      <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                        {inv.distance_km} km away • {inv.estimated_units} {inv.unit_type} • {inv.scheduled_date}
                      </div>
                    </div>
                    <div className="row-wrap">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailItem(inv)}>{t('Details', 'వివరాలు')}</button>
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => void handleDecline(inv.id)}>{t('Decline', 'తిరస్కరించు')}</button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setQuoteTarget(inv)}>
                        <Send size={14} /> {t('Submit Quote', 'కొటేషన్ పంపండి')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === 'QUOTED' && (
            quotedInvs.length === 0 ? (
              <div className="empty-state">{t('No submitted quotations yet.', 'పంపిన కొటేషన్లు లేవు.')}</div>
            ) : (
              <div className="stack">
                {quotedInvs.map(inv => (
                  <div key={inv.id} className="card row-between">
                    <div>
                      <strong>{inv.service_name} — {inv.farm_name}</strong>
                      <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                        ₹{inv.quotation_amount} • {inv.provider_note || 'No note'}
                      </div>
                    </div>
                    <span className="badge badge-blue">{inv.quotation_status || 'PENDING_REVIEW'}</span>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === 'ACTIVE' && (
            activeJobs.length === 0 ? (
              <div className="empty-state">{t('No active assigned jobs.', 'యాక్టివ్ పనులు లేవు.')}</div>
            ) : (
              <div className="stack">
                {activeJobs.map((b: any) => (
                  <div key={b.id} className="card stack">
                    <div className="row-between">
                      <div>
                        <strong>{b.title} (#{b.id})</strong>
                        <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                          {b.farmer_name} ({b.farmer_phone}) • {b.address}
                        </div>
                      </div>
                      <span className="badge badge-amber">{b.status}</span>
                    </div>
                    <div className="row-wrap">
                      {b.status === 'CONFIRMED' && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleTripUpdate(b.id, 'IN_PROGRESS')}>Mark En Route</button>
                      )}
                      {['CONFIRMED', 'IN_PROGRESS', 'TRAVEL_READY'].includes(b.status) && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleTripUpdate(b.id, 'ARRIVED')}>Mark Arrived</button>
                      )}
                      {['IN_PROGRESS', 'ARRIVED'].includes(b.status) && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleTripUpdate(b.id, 'WORK_STARTED')}>Start Work</button>
                      )}
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => { setOtpModal(b); setOtpCode(''); }}>
                        <ShieldCheck size={15} /> {t('Verify Completion OTP', 'OTP ధృవీకరించి ముగించండి')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === 'COMPLETED' && (
            completedJobs.length === 0 ? (
              <div className="empty-state">{t('No completed jobs yet.', 'పూర్తయిన పనులు లేవు.')}</div>
            ) : (
              <div className="stack">
                {completedJobs.map((b: any) => (
                  <div key={b.id} className="card row-between">
                    <div>
                      <strong>{b.title} (#{b.id})</strong>
                      <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{b.farmer_name} • {b.scheduled_date}</div>
                    </div>
                    <div className="row">
                      <strong>₹{Number(b.total_amount).toLocaleString('en-IN')}</strong>
                      <span className="badge badge-green"><CheckCircle2 size={12} /> {b.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </>
      )}

      {/* Details Modal */}
      {detailItem && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Invitation details" onClick={() => setDetailItem(null)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Job Details', 'పని వివరాలు')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setDetailItem(null)}><X size={20} /></button>
            </div>
            <div className="modal-body stack">
              <div><strong>Service:</strong> {detailItem.service_name}</div>
              <div><strong>Farm:</strong> {detailItem.farm_name}, {detailItem.farm_address} ({detailItem.district_name})</div>
              <div><strong>Area / Units:</strong> {detailItem.estimated_units} {detailItem.unit_type}</div>
              <div><strong>Schedule:</strong> {detailItem.scheduled_date} • {detailItem.time_window}</div>
              <div><strong>Distance:</strong> {detailItem.distance_km} km</div>
              <div><strong>Notes:</strong> {detailItem.notes || 'None'}</div>
            </div>
          </div>
        </div>
      )}

      {/* Submit Quotation Modal */}
      {quoteTarget && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Submit quotation" onClick={() => setQuoteTarget(null)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Submit Itemized Quotation', 'కొటేషన్ సమర్పించండి')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setQuoteTarget(null)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmitQuote}>
              <div className="modal-body stack">
                <div className="field">
                  <label htmlFor="qt-rate">Rate per {quoteTarget.unit_type} (₹)</label>
                  <input id="qt-rate" type="number" min="0" className="input" value={unitRate} onChange={e => setUnitRate(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="qt-mob">Mobilization / Fuel Charge (₹)</label>
                  <input id="qt-mob" type="number" min="0" className="input" value={mobilization} onChange={e => setMobilization(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="qt-note">Note for Operations &amp; Farmer</label>
                  <textarea id="qt-note" className="textarea" value={providerNote} onChange={e => setProviderNote(e.target.value)} placeholder="e.g. Includes fuel & 42-blade rotavator" />
                </div>
                <div className="card" style={{ background: 'var(--surface-alt)' }}>
                  Total Quote: <strong>₹{(Number(unitRate) * Number(quoteTarget.estimated_units) + Number(mobilization || 0)).toLocaleString('en-IN')}</strong>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setQuoteTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Send for Ops Review</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Verify Completion OTP Modal */}
      {otpModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Verify completion OTP" onClick={() => setOtpModal(null)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Verify Completion OTP (#{otpModal.id})</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOtpModal(null)}><X size={20} /></button>
            </div>
            <form onSubmit={handleVerifyOtp}>
              <div className="modal-body stack">
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                  Ask farmer <strong>{otpModal.farmer_name}</strong> for the 6-digit completion OTP after inspecting the completed job.
                </p>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="input"
                  placeholder="Enter 6-digit OTP"
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  required
                />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setOtpModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Verify &amp; Close Job</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
