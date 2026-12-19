import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, Tractor, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { EquipmentItem } from '../types';

const TABS = [
  { key: 'All', en: 'All Tractors', te: 'అన్నీ' },
  { key: 'Operator Included', en: 'With Operator', te: 'ఆపరేటర్‌తో' },
  { key: 'Implements', en: 'Implements', te: 'పరికరాలు' },
  { key: 'Packages', en: 'Packages', te: 'ప్యాకేజీలు' },
];

export function TractorBookingPage() {
  const { lang, t, setBookingDraft } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState('All');
  const [tractors, setTractors] = useState<EquipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoursMap, setHoursMap] = useState<Record<string, number>>({});

  useEffect(() => {
    setLoading(true);
    api.getEquipment('tractor', tab)
      .then(setTractors)
      .finally(() => setLoading(false));
  }, [tab]);

  const handleBook = (tr: EquipmentItem) => {
    const qty = hoursMap[tr.id] || 2;
    setBookingDraft(prev => ({
      ...prev,
      bookingType: 'tractor',
      services: [
        {
          id: tr.id,
          name: `${tr.name}${tr.hp ? ` (${tr.hp})` : ''}`,
          nameTe: `${tr.name_te}${tr.hp ? ` (${tr.hp})` : ''}`,
          unitRate: tr.rate,
          unitType: tr.unit_label,
          unitTypeTe: tr.unit_label_te,
          quantity: qty,
          icon: 'tractor',
        },
      ],
    }));
    navigate('/booking-summary');
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Tractor Rental & Mechanization', 'ట్రాక్టర్ బుకింగ్')}</h1>
          <p className="page-subtitle">
            {t('Verified 45–55 HP tractors with trained operators and implements.', 'ఆపరేటర్ & పరికరాలతో కూడిన ధృవీకరించబడిన ట్రాక్టర్లు.')}
          </p>
        </div>
      </div>

      <div className="pills-row" role="tablist">
        {TABS.map(item => (
          <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} className={`pill ${tab === item.key ? 'active' : ''}`} onClick={() => setTab(item.key)}>
            {lang === 'te' ? item.te : item.en}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid-3">{[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 210 }} />)}</div>
      ) : tractors.length === 0 ? (
        <div className="empty-state">
          <Tractor size={34} aria-hidden="true" />
          <p>{t('No tractors available in this filter.', 'ఈ విభాగంలో ట్రాక్టర్లు లేవు.')}</p>
        </div>
      ) : (
        <div className="grid-3">
          {tractors.map(tr => {
            const qty = hoursMap[tr.id] || 2;
            return (
              <div key={tr.id} className="card card-hover stack" style={{ justifyContent: 'space-between' }}>
                <div className="stack" style={{ gap: 8 }}>
                  <div className="row-between">
                    <span className="service-icon-box amber"><Tractor size={22} aria-hidden="true" /></span>
                    {tr.tag && <span className="badge badge-amber">{tr.tag}</span>}
                  </div>
                  <div>
                    <strong style={{ fontSize: '1.04rem' }}>{lang === 'te' ? tr.name_te : tr.name}</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                      {tr.hp} • {tr.implement}
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                    {lang === 'te' ? tr.description_te : tr.description}
                  </p>
                  <div className="row" style={{ gap: 10, fontSize: '0.82rem' }}>
                    <span className="badge badge-green"><Star size={12} aria-hidden="true" /> {tr.rating}</span>
                    <span style={{ color: 'var(--ink-muted)' }}>{tr.trips_completed} {t('trips', 'ట్రిప్పులు')}</span>
                  </div>
                </div>

                <div className="stack" style={{ gap: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div className="row-between">
                    <strong style={{ color: 'var(--primary)', fontSize: '1.06rem' }}>₹{tr.rate}/{lang === 'te' ? tr.unit_label_te : tr.unit_label}</strong>
                    <div className="stepper">
                      <button type="button" aria-label="Decrease hours" onClick={() => setHoursMap(p => ({ ...p, [tr.id]: Math.max(1, qty - 1) }))}>−</button>
                      <span>{qty}h</span>
                      <button type="button" aria-label="Increase hours" onClick={() => setHoursMap(p => ({ ...p, [tr.id]: Math.min(24, qty + 1) }))}>+</button>
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary btn-block" onClick={() => handleBook(tr)}>
                    {t('Book Now', 'బుక్ చేయండి')} (₹{(tr.rate * qty).toLocaleString('en-IN')}) <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
