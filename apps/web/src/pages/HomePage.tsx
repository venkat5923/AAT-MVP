import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, ArrowRight, Tractor, Plane, Cog, Droplets, ShoppingBag,
  Headphones, CloudSun, Wind, Droplet, Tag, MapPin, CalendarCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function HomePage() {
  const { user, lang, t, setActiveCoupon, showToast } = useApp();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ equipment: any[]; products: any[]; crops: any[] } | null>(null);
  const [weather, setWeather] = useState<any>(null);
  const [weatherFailed, setWeatherFailed] = useState(false);
  const [recentBookings, setRecentBookings] = useState<any[]>([]);

  useEffect(() => {
    setWeatherFailed(false);
    api.getWeather(14.4426, 79.9865, user?.districtName ? `${user.districtName}, ${user.state || 'AP'}` : 'Nellore, AP')
      .then(setWeather)
      .catch(() => setWeatherFailed(true));
  }, [user?.districtName, user?.state]);

  useEffect(() => {
    if (!user) {
      setRecentBookings([]);
      return;
    }
    api.getBookings('ALL')
      .then(rows => setRecentBookings(rows.slice(0, 3)))
      .catch(() => null);
  }, [user]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      api.search(query.trim()).then(setSearchResults).catch(() => null);
    }, 260);
    return () => clearTimeout(timer);
  }, [query]);

  const handleClaimOffer = () => {
    setActiveCoupon('KISAN20');
    showToast(t('Coupon KISAN20 applied (20% off, up to ₹500)!', 'కూపన్ KISAN20 వర్తించబడింది (20% తగ్గింపు)!'), 'success');
    navigate('/drone');
  };

  const services = [
    { to: '/drip', title: t('Drip Irrigation', 'డ్రిప్ ఇరిగేషన్'), desc: t('Subsidy kits & free survey', 'సబ్సిడీ కిట్లు & సర్వే'), icon: <Droplets size={22} />, tone: 'blue' },
    { to: '/drone', title: t('Drone Services', 'డ్రోన్ సేవలు'), desc: t('Spraying, NDVI & mapping', 'స్ప్రేయింగ్ & మ్యాపింగ్'), icon: <Plane size={22} />, tone: '' },
    { to: '/tractors', title: t('Tractor Rental', 'ట్రాక్టర్ బుకింగ్'), desc: t('Verified tractors w/ operator', 'ఆపరేటర్‌తో ట్రాక్టర్లు'), icon: <Tractor size={22} />, tone: 'amber' },
    { to: '/machines', title: t('Farm Machines', 'వ్యవసాయ యంత్రాలు'), desc: t('Harvesters, JCB & balers', 'హార్వెస్టర్ & JCB'), icon: <Cog size={22} />, tone: '' },
    { to: '/store', title: t('Agri Store', 'అగ్రి స్టోర్'), desc: t('Seeds, fertilizers & tools', 'విత్తనాలు & ఎరువులు'), icon: <ShoppingBag size={22} />, tone: 'amber' },
    { to: '/support', title: t('Expert Support', 'నిపుణుల సహాయం'), desc: t('Agronomists & crop advice', 'పంట సలహాలు'), icon: <Headphones size={22} />, tone: 'blue' },
  ];

  return (
    <div className="stack" style={{ gap: 20 }}>
      {/* Mobile-visible live search */}
      <form
        className="mobile-only-search"
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          if (query.trim()) navigate(`/store?q=${encodeURIComponent(query.trim())}`);
        }}
        style={{ position: 'relative' }}
      >
        <Search size={18} className="top-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="input"
          style={{ paddingLeft: 42, borderRadius: 'var(--radius-full)', background: 'var(--surface)' }}
          placeholder={t('Search tractors, drones, seeds, drip pipes...', 'ట్రాక్టర్లు, డ్రోన్లు, విత్తనాలు వెతకండి...')}
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="Search services and products"
        />
        {searchResults && query.trim().length >= 2 && (
          <div className="card" style={{ position: 'absolute', left: 0, right: 0, top: 48, zIndex: 30, boxShadow: 'var(--shadow-lg)' }}>
            {searchResults.equipment.length === 0 && searchResults.products.length === 0 ? (
              <div style={{ color: 'var(--ink-muted)' }}>{t('No results found.', 'ఫలితాలు లేవు.')}</div>
            ) : (
              <div className="stack" style={{ gap: 6 }}>
                {searchResults.equipment.map(eq => (
                  <button
                    key={eq.id}
                    type="button"
                    className="sidebar-link"
                    onClick={() => navigate(eq.equipment_type === 'drone' ? '/drone' : eq.equipment_type === 'machine' ? '/machines' : '/tractors')}
                  >
                    <strong>{lang === 'te' ? eq.name_te : eq.name}</strong>
                    <span style={{ marginLeft: 'auto', color: 'var(--primary)' }}>₹{eq.rate}/{eq.unit_label}</span>
                  </button>
                ))}
                {searchResults.products.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    className="sidebar-link"
                    onClick={() => navigate(p.store_type === 'drip' ? '/drip' : '/store')}
                  >
                    <strong>{lang === 'te' ? p.name_te : p.name}</strong>
                    <span style={{ marginLeft: 'auto', color: 'var(--primary)' }}>₹{p.price}/{p.unit}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </form>

      {/* Hero Banner with Real Weather */}
      <section className="hero-banner">
        <div>
          <span className="hero-eyebrow">
            <MapPin size={13} aria-hidden="true" />
            {user?.districtName ? `${user.districtName}, ${user.state || 'AP'}` : t('61 Districts • AP & Telangana', '61 జిల్లాలు • ఆంధ్ర & తెలంగాణ')}
          </span>
          <h1>
            {t(
              `Modern Farm Mechanization${user?.fullName ? `, ${user.fullName}` : ''}`,
              `ఆధునిక వ్యవసాయ యాంత్రీకరణ${user?.fullName ? `, ${user.fullName}` : ''}`
            )}
          </h1>
          <p>
            {t(
              'Book verified tractors, precision drones, heavy machinery, drip irrigation kits, and genuine agri inputs with transparent pricing.',
              'ధృవీకరించబడిన ట్రాక్టర్లు, డ్రోన్లు, వ్యవసాయ యంత్రాలు, డ్రిప్ కిట్లు మరియు నాణ్యమైన ఎరువులను పారదర్శక ధరలలో బుక్ చేయండి.'
            )}
          </p>
          <div className="row-wrap">
            <Link to="/crop-selection" className="btn btn-accent">
              {t('Book Services Now', 'సేవలను బుక్ చేయండి')} <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <Link to="/bookings" className="btn" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}>
              <CalendarCheck size={17} aria-hidden="true" /> {t('Track Bookings', 'బుకింగ్‌ల ట్రాకింగ్')}
            </Link>
          </div>
        </div>

        <div className="weather-card" aria-label="Field weather">
          <div className="row-between">
            <span className="row" style={{ gap: 6, fontWeight: 700 }}>
              <CloudSun size={20} aria-hidden="true" /> {t('Field Weather', 'పొలం వాతావరణం')}
            </span>
            <span className={`badge ${weather?.isLive ? 'badge-green' : 'badge-amber'}`}>
              {weather?.isLive ? t('LIVE', 'లైవ్') : t('ESTIMATED', 'అంచనా')}
            </span>
          </div>
          <div style={{ fontSize: '2.1rem', fontWeight: 800, margin: '8px 0 2px' }}>
            {weather ? `${weather.temperatureC}°C` : '—'}
          </div>
          <div style={{ color: '#dcfce7', fontSize: '0.9rem', marginBottom: 10 }}>
            {weather
              ? (lang === 'te' ? weather.conditionTe : weather.condition)
              : weatherFailed
              ? t('Forecast unavailable', 'వాతావరణ సమాచారం అందుబాటులో లేదు')
              : t('Loading forecast...', 'వాతావరణం లోడ్ అవుతోంది...')}
            {weather?.location ? ` • ${weather.location}` : ''}
          </div>
          <div className="row" style={{ gap: 16, fontSize: '0.84rem', color: '#fef3c7' }}>
            <span className="row" style={{ gap: 4 }}><Droplet size={14} aria-hidden="true" /> {weather?.humidityPercent ?? '—'}%</span>
            <span className="row" style={{ gap: 4 }}><Wind size={14} aria-hidden="true" /> {weather?.windSpeedKmh ?? '—'} km/h</span>
          </div>
        </div>
      </section>

      {/* Services Grid */}
      <section>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 className="page-title" style={{ fontSize: '1.2rem' }}>{t('Our Services', 'మా సేవలు')}</h2>
          <Link to="/crop-selection" className="btn btn-ghost btn-sm">
            {t('Start Multi-Step Booking', 'బుకింగ్ ప్రారంభించండి')} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
        <div className="grid-services">
          {services.map(s => (
            <button key={s.to} type="button" className="service-tile" onClick={() => navigate(s.to)}>
              <span className={`service-icon-box ${s.tone}`}>{s.icon}</span>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.98rem', color: 'var(--ink)' }}>{s.title}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 2 }}>{s.desc}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Promo Banner — Actually Applies KISAN20! */}
      <section className="promo-banner">
        <div className="row" style={{ gap: 12 }}>
          <span className="service-icon-box amber"><Tag size={20} aria-hidden="true" /></span>
          <div>
            <strong style={{ fontSize: '1rem', color: '#78350f' }}>
              {t('Drone Spraying & Store Offer — 20% Off', 'డ్రోన్ స్ప్రేయింగ్ & స్టోర్ ఆఫర్ — 20% తగ్గింపు')}
            </strong>
            <div style={{ fontSize: '0.86rem', color: '#92400e' }}>
              {t('Use coupon code KISAN20 (up to ₹500 off on orders ₹300+).', 'కోడ్ KISAN20 ఉపయోగించి ₹500 వరకు ఆదా చేయండి.')}
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleClaimOffer}>
          {t('Apply KISAN20 & Book', 'KISAN20 వర్తించి బుక్ చేయండి')}
        </button>
      </section>

      {/* Recent Bookings (if signed in) */}
      {recentBookings.length > 0 && (
        <section>
          <div className="row-between" style={{ marginBottom: 12 }}>
            <h2 className="page-title" style={{ fontSize: '1.2rem' }}>{t('Recent Bookings', 'ఇటీవలి బుకింగ్‌లు')}</h2>
            <Link to="/bookings" className="btn btn-ghost btn-sm">{t('View All', 'అన్నీ చూడండి')}</Link>
          </div>
          <div className="grid-3">
            {recentBookings.map(b => (
              <div key={b.id} className="card stack" style={{ gap: 8 }}>
                <div className="row-between">
                  <strong style={{ fontSize: '0.94rem' }}>{lang === 'te' ? b.title_te : b.title}</strong>
                  <span className={`badge ${b.status === 'CANCELLED' ? 'badge-red' : b.status === 'COMPLETED' || b.status === 'CASH_CLOSED' ? 'badge-green' : 'badge-amber'}`}>
                    {b.status}
                  </span>
                </div>
                <div style={{ fontSize: '0.83rem', color: 'var(--ink-muted)' }}>{b.scheduled_date} • ₹{b.total_amount}</div>
                <div className="row" style={{ gap: 8 }}>
                  {!['COMPLETED', 'CASH_CLOSED', 'SETTLEMENT_RELEASED', 'CANCELLED'].includes(b.status) && (
                    <Link to={`/bookings/${b.id}/tracking`} className="btn btn-primary btn-sm">
                      {t('Track Live', 'లైవ్ ట్రాకింగ్')}
                    </Link>
                  )}
                  <Link to="/bookings" className="btn btn-secondary btn-sm">{t('Details', 'వివరాలు')}</Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
