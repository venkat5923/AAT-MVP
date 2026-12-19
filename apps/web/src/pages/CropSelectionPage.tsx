import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowRight, Sprout } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { Crop } from '../types';
import { AppIcon } from '../components/Icon';

export function CropSelectionPage() {
  const { lang, t, bookingDraft, setBookingDraft } = useApp();
  const navigate = useNavigate();

  const [crops, setCrops] = useState<Crop[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedCrop, setSelectedCrop] = useState<Crop | null>(null);
  const [acres, setAcres] = useState(bookingDraft.acres || 5.5);

  useEffect(() => {
    setLoading(true);
    api.getCrops(search.trim())
      .then(rows => {
        setCrops(rows);
        if (!selectedCrop && rows.length > 0) {
          setSelectedCrop(rows.find(c => c.id === bookingDraft.cropId) || rows[0]);
        }
      })
      .finally(() => setLoading(false));
  }, [search]);

  const handleNext = () => {
    if (!selectedCrop) return;
    setBookingDraft(prev => ({
      ...prev,
      bookingType: 'package',
      cropId: selectedCrop.id,
      cropName: selectedCrop.name,
      cropNameTe: selectedCrop.name_te,
      acres,
    }));
    navigate('/service-selection');
  };

  return (
    <div className="stack">
      <div className="flow-steps">
        <span className="flow-step active">1. {t('Crop & Acres', 'పంట & విస్తీర్ణం')}</span>
        <span className="flow-step">2. {t('Services', 'సేవలు')}</span>
        <span className="flow-step">3. {t('Summary', 'సారాంశం')}</span>
        <span className="flow-step">4. {t('Payment', 'చెల్లింపు')}</span>
      </div>

      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Select Your Crop & Field Area', 'మీ పంట మరియు విస్తీర్ణం ఎంచుకోండి')}</h1>
          <p className="page-subtitle">{t('Step 1 of 4 — Tell us what you are growing.', 'దశ 1/4 — మీ పంట వివరాలను ఎంచుకోండి.')}</p>
        </div>
      </div>

      <div className="card row-between" style={{ gap: 16 }}>
        <div style={{ flex: '1 1 260px', position: 'relative' }}>
          <Search size={18} className="top-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="input"
            style={{ paddingLeft: 42 }}
            placeholder={t('Search crops (e.g. Paddy, Cotton, Chilli)...', 'పంటను వెతకండి...')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label="Search crops"
          />
        </div>
        <div className="row" style={{ gap: 12 }}>
          <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{t('Field Area (Acres):', 'విస్తీర్ణం (ఎకరాలు):')}</span>
          <div className="stepper">
            <button type="button" aria-label="Decrease acres" onClick={() => setAcres(a => Math.max(0.5, Math.round((a - 0.5) * 10) / 10))}>−</button>
            <span>{acres}</span>
            <button type="button" aria-label="Increase acres" onClick={() => setAcres(a => Math.min(500, Math.round((a + 0.5) * 10) / 10))}>+</button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid-4">{[1, 2, 3, 4].map(i => <div key={i} className="skeleton" style={{ height: 110 }} />)}</div>
      ) : crops.length === 0 ? (
        <div className="empty-state">
          <Sprout size={34} aria-hidden="true" />
          <p>{t('No crops match your search.', 'మీ శోధనకు సరిపోయే పంటలు లేవు.')}</p>
        </div>
      ) : (
        <div className="grid-4">
          {crops.map(c => {
            const active = selectedCrop?.id === c.id;
            return (
              <button
                key={c.id}
                type="button"
                className="card card-hover"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: active ? 'var(--primary)' : 'var(--border)',
                  background: active ? 'var(--primary-soft)' : 'var(--surface)',
                }}
                onClick={() => setSelectedCrop(c)}
              >
                <span className="service-icon-box"><AppIcon name={c.icon} size={20} /></span>
                <div style={{ fontWeight: 800, marginTop: 10 }}>{lang === 'te' ? c.name_te : c.name}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>{lang === 'te' ? c.season_te : c.season}</div>
              </button>
            );
          })}
        </div>
      )}

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-primary" disabled={!selectedCrop} onClick={handleNext}>
          {t('Next: Choose Services', 'తదుపరి: సేవలు ఎంచుకోండి')} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
