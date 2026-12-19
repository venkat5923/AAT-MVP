import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X, ShieldCheck, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function AdminDashboardPage() {
  const { user, t, showToast } = useApp();
  const isOps = Boolean(user?.roles.some(r => r === 'staff' || r === 'admin'));
  const isAdmin = Boolean(user?.roles.includes('admin'));

  const [tab, setTab] = useState<'REVIEWS' | 'QUEUE' | 'KYC' | 'CATALOG' | 'DISTRICTS' | 'AUDIT'>('REVIEWS');
  const [dashboard, setDashboard] = useState<any | null>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [districts, setDistricts] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  // Add Product form
  const [prodName, setProdName] = useState('');
  const [prodStore, setProdStore] = useState<'agri' | 'drip'>('agri');
  const [prodCat, setProdCat] = useState('Seeds');
  const [prodPrice, setProdPrice] = useState('500');
  const [prodUnit, setProdUnit] = useState('kg');

  const loadAll = async () => {
    if (!isOps) return;
    try {
      const [dash, rev, sq, prov, dist, aud] = await Promise.all([
        api.getOpsDashboard(),
        api.getPriceReviews('ALL'),
        api.getStaffQueue(),
        api.getAdminProviders('ALL'),
        api.getDistrictStatuses(),
        api.getAuditEvents(),
      ]);
      setDashboard(dash);
      setReviews(rev);
      setQueue(sq);
      setProviders(prov);
      setDistricts(dist);
      setAudit(aud);
    } catch (err: any) {
      showToast(err.message || 'Failed to load operations dashboard.', 'error');
    }
  };

  useEffect(() => {
    void loadAll();
  }, [user?.id]);

  if (!user || !isOps) {
    return (
      <div className="empty-state">
        <h2>{t('Operations / Admin Access Required', 'ఆపరేషన్స్ / అడ్మిన్ లాగిన్ అవసరం')}</h2>
        <Link to="/login" className="btn btn-primary">{t('Sign In', 'లాగిన్')}</Link>
      </div>
    );
  }

  const handleReview = async (quoteId: string, decision: 'APPROVED' | 'REJECTED') => {
    const reason = (reasons[quoteId] || '').trim() || (decision === 'APPROVED' ? 'Verified fair district rate.' : '');
    if (reason.length < 3) {
      showToast('Please enter a mandatory review reason before rejecting.', 'error');
      return;
    }
    try {
      await api.reviewQuotation(quoteId, decision, reason);
      showToast(`Quotation ${decision.toLowerCase()}!`, 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err.message || 'Review failed.', 'error');
    }
  };

  const handleKyc = async (providerId: string, status: 'VERIFIED' | 'REJECTED') => {
    try {
      await api.updateProviderKyc(providerId, status, `Reviewed by ${user.phone}`);
      showToast(`Provider KYC updated to ${status}.`, 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err.message || 'KYC update failed.', 'error');
    }
  };

  const handleAssignQueue = async (requestId: string, providerId: string) => {
    try {
      await api.assignStaffQueue(requestId, providerId);
      showToast('Provider assigned & invitation sent!', 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err.message || 'Assignment failed.', 'error');
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.addStoreProduct({
        storeType: prodStore,
        name: prodName.trim(),
        category: prodCat,
        price: Number(prodPrice),
        unit: prodUnit,
      });
      setProdName('');
      showToast('Product added to live catalog!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not add product (admin only).', 'error');
    }
  };

  const handleDistrictToggle = async (districtId: string, nextStatus: string) => {
    try {
      await api.updateDistrictStatus({ districtId, serviceId: 'srv-tractor', status: nextStatus });
      setDistricts(prev => prev.map(d => (d.district_id === districtId ? { ...d, status: nextStatus } : d)));
      showToast('District status updated.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Admin permission required.', 'error');
    }
  };

  const trend = dashboard?.trend || [];
  const maxRev = Math.max(1000, ...trend.map((x: any) => Number(x.revenue || 0)));

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title"><ShieldCheck size={24} style={{ verticalAlign: 'text-bottom' }} /> {t('Operations & Admin Hub', 'ఆపరేషన్స్ & అడ్మిన్ హబ్')}</h1>
          <p className="page-subtitle">{t('Live KPIs, price review gating, KYC verification, catalog & districts.', 'ప్రత్యక్ష గణాంకాలు, ధర సమీక్ష & KYC.')}</p>
        </div>
      </div>

      <div className="grid-4">
        <div className="kpi-card"><div className="kpi-label">Farmers</div><div className="kpi-value">{dashboard?.kpis.totalFarmers ?? '—'}</div></div>
        <div className="kpi-card"><div className="kpi-label">Providers</div><div className="kpi-value">{dashboard?.kpis.totalProviders ?? '—'}</div></div>
        <div className="kpi-card"><div className="kpi-label">Bookings + Orders</div><div className="kpi-value">{(dashboard?.kpis.totalBookings ?? 0) + (dashboard?.kpis.totalOrders ?? 0)}</div></div>
        <div className="kpi-card"><div className="kpi-label">Platform Revenue</div><div className="kpi-value">₹{Number(dashboard?.kpis.totalRevenue ?? 0).toLocaleString('en-IN')}</div></div>
      </div>

      {/* Dynamic SVG Trend Bar Chart */}
      <div className="card">
        <strong style={{ display: 'block', marginBottom: 10 }}>Recent Booking Revenue Trend</strong>
        <svg viewBox="0 0 600 150" style={{ width: '100%', maxHeight: 160 }} role="img" aria-label="Revenue trend chart">
          {trend.length === 0 ? (
            <text x="300" y="75" textAnchor="middle" fill="#5a6f60">No booking data yet</text>
          ) : (
            trend.map((pt: any, idx: number) => {
              const barW = 54;
              const gap = 24;
              const x = 30 + idx * (barW + gap);
              const h = Math.max(8, (Number(pt.revenue) / maxRev) * 100);
              return (
                <g key={pt.day}>
                  <rect x={x} y={118 - h} width={barW} height={h} rx="6" fill="#14532d" />
                  <text x={x + barW / 2} y={136} textAnchor="middle" fontSize="10" fill="#5a6f60">{pt.day.slice(5)}</text>
                  <text x={x + barW / 2} y={112 - h} textAnchor="middle" fontSize="10" fontWeight="700" fill="#122017">₹{Number(pt.revenue)}</text>
                </g>
              );
            })
          )}
        </svg>
      </div>

      <div className="pills-row" role="tablist">
        <button type="button" className={`pill ${tab === 'REVIEWS' ? 'active' : ''}`} onClick={() => setTab('REVIEWS')}>
          Price Reviews ({reviews.filter(r => r.status === 'PENDING_REVIEW').length} pending)
        </button>
        <button type="button" className={`pill ${tab === 'QUEUE' ? 'active' : ''}`} onClick={() => setTab('QUEUE')}>Staff Queue ({queue.length})</button>
        <button type="button" className={`pill ${tab === 'KYC' ? 'active' : ''}`} onClick={() => setTab('KYC')}>Provider KYC ({providers.length})</button>
        {isAdmin && <button type="button" className={`pill ${tab === 'CATALOG' ? 'active' : ''}`} onClick={() => setTab('CATALOG')}>Catalog</button>}
        <button type="button" className={`pill ${tab === 'DISTRICTS' ? 'active' : ''}`} onClick={() => setTab('DISTRICTS')}>Districts ({districts.length})</button>
        <button type="button" className={`pill ${tab === 'AUDIT' ? 'active' : ''}`} onClick={() => setTab('AUDIT')}>Audit Log</button>
      </div>

      {tab === 'REVIEWS' && (
        reviews.length === 0 ? <div className="empty-state">No quotations in review queue.</div> : (
          <div className="stack">
            {reviews.map(q => (
              <div key={q.id} className="card stack">
                <div className="row-between">
                  <div>
                    <strong>{q.provider_name} → {q.farmer_name} ({q.farm_name})</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{q.district_name} • {q.estimated_units} {q.unit_type} • {q.provider_note}</div>
                  </div>
                  <div className="row">
                    <strong style={{ fontSize: '1.15rem', color: 'var(--primary)' }}>₹{Number(q.total_amount).toLocaleString('en-IN')}</strong>
                    <span className={`badge ${q.status === 'APPROVED' ? 'badge-green' : q.status === 'REJECTED' ? 'badge-red' : 'badge-amber'}`}>{q.status}</span>
                  </div>
                </div>
                {q.status === 'PENDING_REVIEW' && (
                  <div className="row-wrap">
                    <input
                      className="input"
                      style={{ flex: '1 1 240px' }}
                      placeholder="Review reason (required for rejection)"
                      value={reasons[q.id] || ''}
                      onChange={e => setReasons(p => ({ ...p, [q.id]: e.target.value }))}
                    />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleReview(q.id, 'APPROVED')}>
                      <Check size={15} /> Approve &amp; Release
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleReview(q.id, 'REJECTED')}>
                      <X size={15} /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'QUEUE' && (
        queue.length === 0 ? <div className="empty-state">Staff queue is clear — all requests matched!</div> : (
          <div className="stack">
            {queue.map(r => (
              <div key={r.id} className="card row-between">
                <div>
                  <strong>{r.farm_name} ({r.district_name})</strong>
                  <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>{r.farmer_name} • {r.estimated_units} {r.unit_type}</div>
                </div>
                <select className="select" style={{ width: 240 }} defaultValue="" onChange={e => e.target.value && void handleAssignQueue(r.id, e.target.value)}>
                  <option value="">Assign provider...</option>
                  {providers.filter(p => p.is_verified).map(p => <option key={p.id} value={p.id}>{p.business_name}</option>)}
                </select>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'KYC' && (
        <div className="card table-wrap">
          <table className="data-table">
            <thead><tr><th>Business</th><th>Contact</th><th>Type</th><th>KYC</th><th>Action</th></tr></thead>
            <tbody>
              {providers.map(p => (
                <tr key={p.id}>
                  <td><strong>{p.business_name}</strong></td>
                  <td>{p.contact_person}<br /><span style={{ color: 'var(--ink-muted)' }}>{p.phone}</span></td>
                  <td>{p.provider_type}</td>
                  <td><span className={`badge ${p.kyc_status === 'VERIFIED' ? 'badge-green' : p.kyc_status === 'REJECTED' ? 'badge-red' : 'badge-amber'}`}>{p.kyc_status}</span></td>
                  <td>
                    <div className="row" style={{ gap: 6 }}>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleKyc(p.id, 'VERIFIED')}>Verify</button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleKyc(p.id, 'REJECTED')}>Reject</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'CATALOG' && isAdmin && (
        <form onSubmit={handleAddProduct} className="card stack" style={{ maxWidth: 560 }}>
          <strong><Plus size={15} /> Add Store / Drip Product</strong>
          <input className="input" placeholder="Product Name" value={prodName} onChange={e => setProdName(e.target.value)} required />
          <div className="grid-2">
            <select className="select" value={prodStore} onChange={e => setProdStore(e.target.value as any)}>
              <option value="agri">Agri Store</option>
              <option value="drip">Drip Irrigation</option>
            </select>
            <input className="input" placeholder="Category (e.g. Seeds)" value={prodCat} onChange={e => setProdCat(e.target.value)} required />
          </div>
          <div className="grid-2">
            <input type="number" min="1" className="input" placeholder="Price (₹)" value={prodPrice} onChange={e => setProdPrice(e.target.value)} required />
            <input className="input" placeholder="Unit (bag, liter, meter)" value={prodUnit} onChange={e => setProdUnit(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary">Add Product</button>
        </form>
      )}

      {tab === 'DISTRICTS' && (
        <div className="card table-wrap">
          <table className="data-table">
            <thead><tr><th>Code</th><th>District</th><th>State</th><th>Status</th></tr></thead>
            <tbody>
              {districts.map(d => (
                <tr key={d.district_id}>
                  <td>{d.district_code}</td>
                  <td><strong>{d.district_name}</strong></td>
                  <td>{d.state}</td>
                  <td>
                    <select className="select" disabled={!isAdmin} value={d.status} onChange={e => void handleDistrictToggle(d.district_id, e.target.value)}>
                      <option value="BOOKABLE">BOOKABLE</option>
                      <option value="WAITLIST">WAITLIST</option>
                      <option value="UNAVAILABLE">UNAVAILABLE</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'AUDIT' && (
        <div className="card table-wrap">
          <table className="data-table">
            <thead><tr><th>Time</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead>
            <tbody>
              {audit.map(ev => (
                <tr key={ev.id}>
                  <td>{new Date(ev.created_at).toLocaleString()}</td>
                  <td><span className="badge badge-blue">{ev.action}</span></td>
                  <td>{ev.target_type} #{ev.target_id}</td>
                  <td>{ev.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
