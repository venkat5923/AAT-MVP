import React, { useEffect, useState } from 'react';
import { Droplets, Plus, X, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { StoreProduct } from '../types';
import { AppIcon } from '../components/Icon';
import { useNavigate } from 'react-router-dom';

const CATEGORIES = ['All', 'Drip Systems', 'Filters', 'Fertilizer Injectors', 'Controllers', 'Valves', 'Pipes & Fittings'];

export function DripIrrigationPage() {
  const { lang, t, addToCart, user, showToast } = useApp();
  const navigate = useNavigate();

  const [category, setCategory] = useState('All');
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Survey modal state
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [farmerName, setFarmerName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [cropName, setCropName] = useState('Cotton');
  const [acres, setAcres] = useState('4');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    api.getProducts('drip', category)
      .then(setProducts)
      .catch(err => setError(err.message || 'Failed to load drip products.'))
      .finally(() => setLoading(false));
  }, [category]);

  useEffect(() => {
    if (!surveyOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSurveyOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [surveyOpen]);

  const handleSurveySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setSurveyOpen(false);
      navigate('/login');
      return;
    }
    setSubmitting(true);
    try {
      await api.createDripSurvey({
        farmerName: farmerName.trim(),
        phone: phone.trim(),
        cropName,
        acres: Number(acres),
        address: address.trim(),
      });
      setSurveyOpen(false);
      showToast(t('Field survey request submitted! Our engineer will call within 24 hrs.', 'ఫీల్డ్ సర్వే అభ్యర్థన నమోదైంది!'), 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not submit survey request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Drip Irrigation Solutions', 'డ్రిప్ ఇరిగేషన్ పరికరాలు')}</h1>
          <p className="page-subtitle">
            {t('Save up to 60% water with AP & TG micro-irrigation subsidy-eligible systems.', '90% వరకు ప్రభుత్వ సబ్సిడీ అర్హత గల డ్రిప్ పరికరాలు.')}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setSurveyOpen(true)}>
          <ClipboardCheck size={18} aria-hidden="true" /> {t('Request Free Field Survey', 'ఉచిత ఫీల్డ్ సర్వే')}
        </button>
      </div>

      <div className="alert alert-info">
        <CheckCircle2 size={18} aria-hidden="true" />
        <span>{t('Up to 90% Govt. Subsidy Eligible under APMIP / TSMIP micro-irrigation schemes.', 'APMIP / TSMIP పథకాల కింద 90% వరకు సబ్సిడీ అవకాశం.')}</span>
      </div>

      <div className="pills-row" role="tablist" aria-label="Drip categories">
        {CATEGORIES.map(cat => (
          <button key={cat} type="button" role="tab" aria-selected={category === cat} className={`pill ${category === cat ? 'active' : ''}`} onClick={() => setCategory(cat)}>
            {cat}
          </button>
        ))}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="grid-3">{[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 180 }} />)}</div>
      ) : products.length === 0 ? (
        <div className="empty-state">
          <Droplets size={34} aria-hidden="true" />
          <p>{t('No drip products found in this category.', 'ఈ విభాగంలో ఉత్పత్తులు లేవు.')}</p>
        </div>
      ) : (
        <div className="grid-3">
          {products.map(p => (
            <div key={p.id} className="card card-hover stack" style={{ justifyContent: 'space-between' }}>
              <div className="stack" style={{ gap: 8 }}>
                <div className="row-between">
                  <span className="service-icon-box blue"><AppIcon name={p.icon} size={20} /></span>
                  {Boolean(p.subsidy_eligible) && (
                    <span className="badge badge-green">{t('Subsidy Eligible', 'సబ్సిడీ అర్హత')}</span>
                  )}
                </div>
                <div>
                  <strong style={{ fontSize: '1rem' }}>{lang === 'te' ? p.name_te : p.name}</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{lang === 'te' ? p.category_te || p.category : p.category}</div>
                </div>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                  {lang === 'te' ? p.description_te || p.description : p.description}
                </p>
              </div>
              <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <div>
                  <strong style={{ fontSize: '1.08rem', color: 'var(--primary)' }}>₹{p.price}</strong>
                  <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}> / {lang === 'te' ? p.unit_te : p.unit}</span>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void addToCart(p.id, lang === 'te' ? p.name_te : p.name, 1)}>
                  <Plus size={15} aria-hidden="true" /> {t('Add', 'జోడించు')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {surveyOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Request free field survey" onClick={() => setSurveyOpen(false)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Request Free Field Survey', 'ఉచిత ఫీల్డ్ సర్వే నమోదు')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setSurveyOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSurveySubmit}>
              <div className="modal-body stack">
                <div className="field">
                  <label htmlFor="sv-name">{t('Farmer Name', 'రైతు పేరు')}</label>
                  <input id="sv-name" className="input" value={farmerName} onChange={e => setFarmerName(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="sv-phone">{t('Mobile Number', 'మొబైల్ నంబర్')}</label>
                  <input id="sv-phone" type="tel" className="input" value={phone} onChange={e => setPhone(e.target.value)} required />
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="sv-crop">{t('Crop', 'పంట')}</label>
                    <select id="sv-crop" className="select" value={cropName} onChange={e => setCropName(e.target.value)}>
                      <option value="Cotton">Cotton</option>
                      <option value="Chilli">Chilli</option>
                      <option value="Mango">Mango Orchard</option>
                      <option value="Citrus">Citrus / Sweet Lime</option>
                      <option value="Paddy">Paddy / Vegetables</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="sv-acres">{t('Field Area (Acres)', 'విస్తీర్ణం (ఎకరాలు)')}</label>
                    <input id="sv-acres" type="number" min="0.5" max="500" step="0.5" className="input" value={acres} onChange={e => setAcres(e.target.value)} required />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="sv-addr">{t('Village / Landmark', 'గ్రామం / చిరునామా')}</label>
                  <input id="sv-addr" className="input" value={address} onChange={e => setAddress(e.target.value)} required placeholder="e.g. Dundigam Village, Nellore" />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setSurveyOpen(false)}>{t('Cancel', 'రద్దు')}</button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? t('Submitting...', 'నమోదవుతోంది...') : t('Confirm Survey Request', 'సర్వే నమోదు చేయండి')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
