import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { EquipmentItem } from '../types';
import { AppIcon } from '../components/Icon';

export function ServiceSelectionPage() {
  const { lang, t, bookingDraft, setBookingDraft } = useApp();
  const navigate = useNavigate();

  const [addons, setAddons] = useState<EquipmentItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(['addon-plowing', 'addon-rotavator', 'addon-drone-spray']);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getEquipment('addon')
      .then(setAddons)
      .finally(() => setLoading(false));
  }, []);

  const toggle = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const chosen = addons.filter(a => selectedIds.includes(a.id));
  const total = Math.round(chosen.reduce((s, a) => s + a.rate * bookingDraft.acres, 0));

  const handleConfirm = () => {
    if (chosen.length === 0) return;
    setBookingDraft(prev => ({
      ...prev,
      services: chosen.map(a => ({
        id: a.id,
        name: a.name,
        nameTe: a.name_te,
        unitRate: a.rate,
        unitType: a.unit_label,
        unitTypeTe: a.unit_label_te,
        quantity: prev.acres,
        icon: a.icon,
      })),
    }));
    navigate('/booking-summary');
  };

  return (
    <div className="stack">
      <div className="flow-steps">
        <Link to="/crop-selection" className="flow-step done">✓ 1. {t('Crop', 'పంట')}</Link>
        <span className="flow-step active">2. {t('Services', 'సేవలు')}</span>
        <span className="flow-step">3. {t('Summary', 'సారాంశం')}</span>
        <span className="flow-step">4. {t('Payment', 'చెల్లింపు')}</span>
      </div>

      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Select Farm Services', 'వ్యవసాయ సేవలు ఎంచుకోండి')}</h1>
          <p className="page-subtitle">
            {lang === 'te' ? bookingDraft.cropNameTe : bookingDraft.cropName} • {bookingDraft.acres} {t('acres', 'ఎకరాలు')}
          </p>
        </div>
        <Link to="/crop-selection" className="btn btn-secondary btn-sm">{t('Change Crop', 'పంట మార్చండి')}</Link>
      </div>

      <div className="split-layout">
        <div className="stack">
          {loading ? (
            [1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 84 }} />)
          ) : (
            addons.map(a => {
              const isSelected = selectedIds.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  className="card card-hover row-between"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderColor: isSelected ? 'var(--primary)' : 'var(--border)',
                    background: isSelected ? 'var(--primary-soft)' : 'var(--surface)',
                  }}
                  onClick={() => toggle(a.id)}
                >
                  <div className="row" style={{ gap: 12 }}>
                    <span className="service-icon-box"><AppIcon name={a.icon} size={20} /></span>
                    <div>
                      <strong style={{ display: 'block' }}>{lang === 'te' ? a.name_te : a.name}</strong>
                      <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                        ₹{a.rate}/{lang === 'te' ? a.unit_label_te : a.unit_label} • {lang === 'te' ? a.description_te : a.description}
                      </span>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 12 }}>
                    <strong>₹{Math.round(a.rate * bookingDraft.acres).toLocaleString('en-IN')}</strong>
                    <span
                      style={{
                        width: 28, height: 28, borderRadius: '50%',
                        border: `2px solid ${isSelected ? 'var(--primary)' : 'var(--border-strong)'}`,
                        background: isSelected ? 'var(--primary)' : 'transparent',
                        color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      }}
                      aria-hidden="true"
                    >
                      {isSelected && <Check size={16} />}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="card sticky-panel stack">
          <h2 style={{ margin: 0, fontSize: '1.08rem' }}>{t('Estimated Summary', 'అంచనా వివరాలు')}</h2>
          <div style={{ fontSize: '0.88rem', color: 'var(--ink-muted)' }}>
            {chosen.length} {t('service(s) selected for', 'సేవలు ఎంచుకున్నారు')} {bookingDraft.acres} {t('acres', 'ఎకరాలు')}
          </div>
          {chosen.map(c => (
            <div key={c.id} className="row-between" style={{ fontSize: '0.88rem' }}>
              <span>{lang === 'te' ? c.name_te : c.name}</span>
              <strong>₹{Math.round(c.rate * bookingDraft.acres).toLocaleString('en-IN')}</strong>
            </div>
          ))}
          <hr style={{ border: 'none', borderTop: '1px solid var(--border)' }} />
          <div className="row-between" style={{ fontSize: '1.15rem' }}>
            <strong>{t('Total', 'మొత్తం')}</strong>
            <strong style={{ color: 'var(--primary)' }}>₹{total.toLocaleString('en-IN')}</strong>
          </div>
          <button type="button" className="btn btn-primary btn-block" disabled={chosen.length === 0} onClick={handleConfirm}>
            {t('Continue to Summary', 'సారాంశానికి వెళ్లండి')} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
