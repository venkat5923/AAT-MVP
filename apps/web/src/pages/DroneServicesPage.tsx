import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { Crop, EquipmentItem, getTomorrowDateIso } from '../types';
import { AppIcon } from '../components/Icon';

export function DroneServicesPage() {
  const { lang, t, setBookingDraft, activeCoupon } = useApp();
  const navigate = useNavigate();

  const [services, setServices] = useState<EquipmentItem[]>([]);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState('drone-spray');
  const [cropName, setCropName] = useState('Paddy / Rice');
  const [acres, setAcres] = useState(5);
  const [date, setDate] = useState(getTomorrowDateIso());
  const [timeWindow, setTimeWindow] = useState('06:30 - 09:30');

  useEffect(() => {
    Promise.all([api.getEquipment('drone'), api.getCrops()])
      .then(([eq, cr]) => {
        setServices(eq);
        setCrops(cr);
        if (eq.length > 0 && !eq.some(x => x.id === selectedId)) setSelectedId(eq[0].id);
        if (cr.length > 0) setCropName(cr[0].name);
      })
      .finally(() => setLoading(false));
  }, []);

  const chosen = services.find(s => s.id === selectedId) || services[0];
  const chosenCrop = crops.find(c => c.name === cropName);
  const estimate = chosen ? Math.round(chosen.rate * acres) : 0;

  const handleBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    setBookingDraft(prev => ({
      ...prev,
      bookingType: 'drone',
      cropId: chosenCrop?.id,
      cropName: chosenCrop?.name || cropName,
      cropNameTe: chosenCrop?.name_te || cropName,
      acres,
      scheduledDate: date,
      timeWindow,
      couponCode: activeCoupon || prev.couponCode,
      services: [
        {
          id: chosen.id,
          name: chosen.name,
          nameTe: chosen.name_te,
          unitRate: chosen.rate,
          unitType: chosen.unit_label,
          unitTypeTe: chosen.unit_label_te,
          quantity: acres,
          icon: chosen.icon,
        },
      ],
    }));
    navigate('/booking-summary');
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Precision Agri Drone Services', 'అగ్రి డ్రోన్ సేవలు')}</h1>
          <p className="page-subtitle">
            {t('DGCA-certified pilots covering 1 acre in 6 minutes with minimal pesticide drift.', 'ఎకరాకు 6 నిమిషాల్లో ఖచ్చితమైన డ్రోన్ స్ప్రేయింగ్ & మ్యాపింగ్.')}
          </p>
        </div>
      </div>

      <div className="split-layout">
        <div className="grid-2">
          {loading ? (
            [1, 2, 3, 4].map(i => <div key={i} className="skeleton" style={{ height: 150 }} />)
          ) : (
            services.map(s => (
              <button
                key={s.id}
                type="button"
                className="card card-hover"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: selectedId === s.id ? 'var(--primary)' : 'var(--border)',
                  background: selectedId === s.id ? 'var(--primary-soft)' : 'var(--surface)',
                }}
                onClick={() => setSelectedId(s.id)}
              >
                <div className="row-between">
                  <span className="service-icon-box"><AppIcon name={s.icon} size={20} /></span>
                  <span className="badge badge-green"><Star size={12} aria-hidden="true" /> {s.rating}</span>
                </div>
                <div style={{ fontWeight: 800, marginTop: 10 }}>{lang === 'te' ? s.name_te : s.name}</div>
                <p style={{ margin: '6px 0 10px', fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                  {lang === 'te' ? s.description_te : s.description}
                </p>
                <strong style={{ color: 'var(--primary)' }}>₹{s.rate} / {lang === 'te' ? s.unit_label_te : s.unit_label}</strong>
              </button>
            ))
          )}
        </div>

        <form onSubmit={handleBook} className="card sticky-panel stack">
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{t('Configure Drone Booking', 'డ్రోన్ బుకింగ్ వివరాలు')}</h2>
          <div className="field">
            <label htmlFor="dr-srv">{t('Selected Service', 'ఎంచుకున్న సేవ')}</label>
            <select id="dr-srv" className="select" value={selectedId} onChange={e => setSelectedId(e.target.value)}>
              {services.map(s => <option key={s.id} value={s.id}>{lang === 'te' ? s.name_te : s.name} (₹{s.rate}/ac)</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="dr-crop">{t('Crop', 'పంట')}</label>
            <select id="dr-crop" className="select" value={cropName} onChange={e => setCropName(e.target.value)}>
              {crops.map(c => <option key={c.id} value={c.name}>{lang === 'te' ? c.name_te : c.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="dr-area">{t('Field Area (Acres)', 'విస్తీర్ణం (ఎకరాలు)')}</label>
            <input id="dr-area" type="number" min="1" max="200" step="0.5" className="input" value={acres} onChange={e => setAcres(Math.max(1, Number(e.target.value)))} required />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="dr-date">{t('Preferred Date', 'తేదీ')}</label>
              <input id="dr-date" type="date" className="input" value={date} onChange={e => setDate(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="dr-time">{t('Time Slot', 'సమయం')}</label>
              <select id="dr-time" className="select" value={timeWindow} onChange={e => setTimeWindow(e.target.value)}>
                <option value="06:30 - 09:30">06:30 AM – 09:30 AM</option>
                <option value="09:30 - 12:30">09:30 AM – 12:30 PM</option>
                <option value="15:30 - 18:00">03:30 PM – 06:00 PM</option>
              </select>
            </div>
          </div>
          <div className="card" style={{ padding: 12, background: 'var(--surface-alt)' }}>
            <div className="row-between">
              <span>{t('Estimated Total', 'అంచనా మొత్తం')}</span>
              <strong style={{ fontSize: '1.2rem', color: 'var(--primary)' }}>₹{estimate.toLocaleString('en-IN')}</strong>
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={!chosen}>
            {t('Continue to Summary', 'సారాంశానికి వెళ్లండి')} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
