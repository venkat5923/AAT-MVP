import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, Cog, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { EquipmentItem } from '../types';
import { AppIcon } from '../components/Icon';

const CATEGORIES = ['All', 'Tillage', 'Harvesting', 'Processing', 'Planting', 'Earth Moving'];

export function FarmMachinesPage() {
  const { lang, t, setBookingDraft } = useApp();
  const navigate = useNavigate();

  const [category, setCategory] = useState('All');
  const [machines, setMachines] = useState<EquipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoursMap, setHoursMap] = useState<Record<string, number>>({});

  useEffect(() => {
    setLoading(true);
    api.getEquipment('machine', category)
      .then(setMachines)
      .finally(() => setLoading(false));
  }, [category]);

  const handleHire = (m: EquipmentItem) => {
    const qty = hoursMap[m.id] || 2;
    setBookingDraft(prev => ({
      ...prev,
      bookingType: 'machine',
      services: [
        {
          id: m.id,
          name: m.name,
          nameTe: m.name_te,
          unitRate: m.rate,
          unitType: m.unit_label,
          unitTypeTe: m.unit_label_te,
          quantity: qty,
          icon: m.icon,
        },
      ],
    }));
    navigate('/booking-summary');
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Heavy Farm Machinery Hire', 'వ్యవసాయ యంత్రాల అద్దె')}</h1>
          <p className="page-subtitle">
            {t('Harvesters, rotavators, threshers, seed drills, JCB & balers.', 'హార్వెస్టర్లు, రోటావేటర్లు, థ్రెషర్లు & JCB యంత్రాలు.')}
          </p>
        </div>
      </div>

      <div className="pills-row" role="tablist">
        {CATEGORIES.map(c => (
          <button key={c} type="button" role="tab" aria-selected={category === c} className={`pill ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid-3">{[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 200 }} />)}</div>
      ) : machines.length === 0 ? (
        <div className="empty-state">
          <Cog size={34} aria-hidden="true" />
          <p>{t('No machinery found in this category.', 'ఈ విభాగంలో యంత్రాలు లేవు.')}</p>
        </div>
      ) : (
        <div className="grid-3">
          {machines.map(m => {
            const qty = hoursMap[m.id] || 2;
            return (
              <div key={m.id} className="card card-hover stack" style={{ justifyContent: 'space-between' }}>
                <div className="stack" style={{ gap: 8 }}>
                  <div className="row-between">
                    <span className="service-icon-box"><AppIcon name={m.icon} size={21} /></span>
                    <span className="badge badge-blue">{lang === 'te' ? m.category_te || m.category : m.category}</span>
                  </div>
                  <strong style={{ fontSize: '1.02rem' }}>{lang === 'te' ? m.name_te : m.name}</strong>
                  <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                    {lang === 'te' ? m.description_te : m.description}
                  </p>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="badge badge-green"><Star size={12} aria-hidden="true" /> {m.rating}</span>
                  </div>
                </div>
                <div className="stack" style={{ gap: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div className="row-between">
                    <strong style={{ color: 'var(--primary)' }}>₹{m.rate}/{lang === 'te' ? m.unit_label_te : m.unit_label}</strong>
                    <div className="stepper">
                      <button type="button" aria-label="Decrease hours" onClick={() => setHoursMap(p => ({ ...p, [m.id]: Math.max(1, qty - 1) }))}>−</button>
                      <span>{qty}h</span>
                      <button type="button" aria-label="Increase hours" onClick={() => setHoursMap(p => ({ ...p, [m.id]: Math.min(24, qty + 1) }))}>+</button>
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary btn-block" onClick={() => handleHire(m)}>
                    {t('Hire Now', 'అద్దెకు తీసుకోండి')} (₹{(m.rate * qty).toLocaleString('en-IN')}) <ArrowRight size={15} aria-hidden="true" />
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
