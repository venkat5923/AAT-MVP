import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Menu, X, ArrowLeft, Bell, ShoppingCart, Search, Home, CalendarCheck,
  ShoppingBag, Wallet, User, Tractor, Plane, Cog, Droplets, Headphones,
  ShieldCheck, ClipboardList, Languages, Phone, LogOut, LogIn, Package,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { CartDrawer } from './CartDrawer';
import { NotificationsModal } from './NotificationsModal';

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user, lang, toggleLang, t, cartCount, unreadCount,
    setIsCartOpen, setIsNotifOpen, logout, backendHealthy,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ equipment: any[]; products: any[]; crops: any[] } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const isHome = location.pathname === '/';
  const isProvider = Boolean(user?.roles.includes('provider'));
  const isOps = Boolean(user?.roles.some(r => r === 'staff' || r === 'admin'));

  useEffect(() => {
    setDrawerOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Debounced live global search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.search(q);
        setSearchResults(res);
        setSearchOpen(true);
      } catch {
        setSearchResults(null);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/store?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchOpen(false);
    }
  };

  const renderNavLinks = (onSelect?: () => void) => (
    <>
      <div className="sidebar-section-label">{t('Marketplace', 'మార్కెట్‌ప్లేస్')}</div>
      <NavLink to="/" end className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <Home size={19} aria-hidden="true" /> {t('Home', 'హోమ్')}
      </NavLink>
      <NavLink to="/tractors" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <Tractor size={19} aria-hidden="true" /> {t('Tractor Rental', 'ట్రాక్టర్ బుకింగ్')}
      </NavLink>
      <NavLink to="/drone" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <Plane size={19} aria-hidden="true" /> {t('Drone Services', 'డ్రోన్ సేవలు')}
      </NavLink>
      <NavLink to="/machines" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <Cog size={19} aria-hidden="true" /> {t('Farm Machines', 'వ్యవసాయ యంత్రాలు')}
      </NavLink>
      <NavLink to="/drip" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <Droplets size={19} aria-hidden="true" /> {t('Drip Irrigation', 'డ్రిప్ ఇరిగేషన్')}
      </NavLink>
      <NavLink to="/store" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <ShoppingBag size={19} aria-hidden="true" /> {t('Agri Store', 'అగ్రి స్టోర్')}
      </NavLink>

      <div className="sidebar-section-label">{t('My Account', 'నా ఖాతా')}</div>
      <NavLink to="/bookings" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <CalendarCheck size={19} aria-hidden="true" /> {t('My Bookings', 'నా బుకింగ్‌లు')}
      </NavLink>
      <NavLink to="/orders" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <Package size={19} aria-hidden="true" /> {t('My Orders', 'నా ఆర్డర్లు')}
      </NavLink>
      <NavLink to="/wallet" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <Wallet size={19} aria-hidden="true" /> {t('Wallet', 'వాలెట్')}
      </NavLink>
      <NavLink to="/support" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <Headphones size={19} aria-hidden="true" /> {t('Expert Support', 'నిపుణుల సహాయం')}
      </NavLink>
      <NavLink to="/profile" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
        <User size={19} aria-hidden="true" /> {t('Profile & Farms', 'ప్రొఫైల్ & పొలాలు')}
      </NavLink>

      {(isProvider || isOps) && (
        <div className="sidebar-section-label">{t('Partner & Ops', 'పార్ట్‌నర్ & అడ్మిన్')}</div>
      )}
      {isProvider && (
        <NavLink to="/provider" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
          <ClipboardList size={19} aria-hidden="true" /> {t('Provider Portal', 'ప్రొవైడర్ పోర్టల్')}
        </NavLink>
      )}
      {isOps && (
        <NavLink to="/admin" className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`} onClick={onSelect}>
          <ShieldCheck size={19} aria-hidden="true" /> {t('Operations Hub', 'ఆపరేషన్స్ హబ్')}
        </NavLink>
      )}
    </>
  );

  return (
    <div className="app-shell">
      {/* Desktop Persistent Sidebar */}
      <aside className="desktop-sidebar" aria-label="Main navigation">
        <Link to="/" className="brand-mark" style={{ padding: '6px 8px' }}>
          <span className="brand-logo-box"><Tractor size={20} aria-hidden="true" /></span>
          <div>
            <div>Akanksha AAT</div>
            <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
              {t('AP & Telangana', 'ఆంధ్ర & తెలంగాణ')}
            </div>
          </div>
        </Link>

        <nav className="sidebar-nav">{renderNavLinks()}</nav>

        <div className="sidebar-user-card">
          {user ? (
            <div className="stack" style={{ gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700 }}>{user.fullName || user.phone}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                  {user.phone} • {user.roles.join(', ').toUpperCase()}
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm btn-block" onClick={() => void logout().then(() => navigate('/login'))}>
                <LogOut size={15} aria-hidden="true" /> {t('Sign Out', 'లాగ్ అవుట్')}
              </button>
            </div>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm btn-block">
              <LogIn size={15} aria-hidden="true" /> {t('Sign In / Register', 'లాగిన్ / నమోదు')}
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="app-main-wrap">
        <header className="top-bar">
          {isHome ? (
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              aria-label="Open menu"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={22} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="icon-btn"
              aria-label="Go back"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            >
              <ArrowLeft size={21} aria-hidden="true" />
            </button>
          )}

          <div className="top-bar-title">
            <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }}>
              {t('Akanksha Agree Tech', 'ఆకాంక్ష అగ్రి టెక్')}
            </Link>
          </div>

          {/* Desktop Global Search */}
          <form className="top-search-form" onSubmit={handleSearchSubmit} role="search">
            <Search size={18} className="top-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="top-search-input"
              placeholder={t('Search tractors, drones, seeds, drip pipes...', 'ట్రాక్టర్లు, డ్రోన్లు, విత్తనాలు వెతకండి...')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onFocus={() => searchResults && setSearchOpen(true)}
              aria-label="Search marketplace"
            />
            {searchOpen && searchResults && (
              <div
                className="card"
                style={{
                  position: 'absolute', top: '48px', left: 0, right: 0, zIndex: 80,
                  maxHeight: '360px', overflowY: 'auto', boxShadow: 'var(--shadow-lg)',
                }}
              >
                {searchResults.equipment.length === 0 && searchResults.products.length === 0 && searchResults.crops.length === 0 ? (
                  <div style={{ color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                    {t('No matching results found.', 'ఫలితాలు కనుగొనబడలేదు.')}
                  </div>
                ) : (
                  <div className="stack" style={{ gap: 8 }}>
                    {searchResults.equipment.map(eq => (
                      <button
                        key={eq.id}
                        type="button"
                        className="sidebar-link"
                        onClick={() => {
                          navigate(eq.equipment_type === 'drone' ? '/drone' : eq.equipment_type === 'machine' ? '/machines' : '/tractors');
                          setSearchOpen(false);
                        }}
                      >
                        <Tractor size={16} aria-hidden="true" />
                        <span>{lang === 'te' ? eq.name_te : eq.name} — ₹{eq.rate}/{eq.unit_label}</span>
                      </button>
                    ))}
                    {searchResults.products.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        className="sidebar-link"
                        onClick={() => {
                          navigate(p.store_type === 'drip' ? '/drip' : '/store');
                          setSearchOpen(false);
                        }}
                      >
                        <ShoppingBag size={16} aria-hidden="true" />
                        <span>{lang === 'te' ? p.name_te : p.name} — ₹{p.price}/{p.unit}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </form>

          <div className="top-bar-actions">
            <button type="button" className="lang-pill" onClick={() => void toggleLang()} aria-label="Toggle language">
              <Languages size={16} aria-hidden="true" />
              <span>{lang === 'en' ? 'తెలుగు' : 'English'}</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label="Open notifications"
              onClick={() => (user ? setIsNotifOpen(true) : navigate('/login'))}
            >
              <Bell size={20} aria-hidden="true" />
              {unreadCount > 0 && <span className="badge-count">{unreadCount}</span>}
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label="Open cart"
              onClick={() => setIsCartOpen(true)}
            >
              <ShoppingCart size={20} aria-hidden="true" />
              {cartCount > 0 && <span className="badge-count">{cartCount > 99 ? '99+' : cartCount}</span>}
            </button>
          </div>
        </header>

        {!backendHealthy && (
          <div className="alert alert-warn" style={{ borderRadius: 0, borderLeft: 'none', borderRight: 'none' }} role="alert">
            <WifiOff size={18} aria-hidden="true" />
            <span>
              {typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname)
                ? t(
                    'Backend API is temporarily unreachable. Please ensure the server on port 4000 is running.',
                    'సర్వర్ తాత్కాలికంగా అందుబాటులో లేదు. దయచేసి పోర్ట్ 4000 సర్వర్ నడుస్తోందో తనిఖీ చేయండి.'
                  )
                : t(
                    'Backend API is not connected on this deployment. Set VITE_API_BASE_URL to your deployed backend server URL.',
                    'ఈ డిప్లాయ్‌మెంట్‌కు బ్యాకెండ్ API కనెక్ట్ కాలేదు. VITE_API_BASE_URL సెట్టింగ్ తనిఖీ చేయండి.'
                  )}
            </span>
          </div>
        )}

        <main className="main-content">
          {children}

          <footer className="site-footer no-print">
            <div>
              <strong>Akanksha Agree Tech (AAT)</strong> — {t('Agricultural Mechanization & Inputs Marketplace', 'వ్యవసాయ యాంత్రీకరణ & అగ్రి స్టోర్')}
            </div>
            <div className="row-wrap">
              <Link to="/terms">{t('Terms', 'నిబంధనలు')}</Link>
              <Link to="/privacy">{t('Privacy', 'గోప్యత')}</Link>
              <Link to="/refund-policy">{t('Refund Policy', 'రీఫండ్ పాలసీ')}</Link>
              <a href="tel:18001801551" className="row" style={{ gap: 4 }}>
                <Phone size={14} aria-hidden="true" /> 1800-180-1551
              </a>
            </div>
          </footer>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (clean, safe-area aware, fixed Store label!) */}
      <nav className="bottom-nav no-print" aria-label="Bottom navigation">
        <NavLink to="/" end className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}>
          <Home size={20} aria-hidden="true" />
          <span>{t('Home', 'హోమ్')}</span>
        </NavLink>
        <NavLink to="/bookings" className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}>
          <CalendarCheck size={20} aria-hidden="true" />
          <span>{t('Bookings', 'బుకింగ్‌లు')}</span>
        </NavLink>
        <NavLink to="/store" className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}>
          <ShoppingBag size={20} aria-hidden="true" />
          <span>{t('Store', 'స్టోర్')}</span>
          {cartCount > 0 && <span className="bottom-nav-badge">{cartCount > 99 ? '99+' : cartCount}</span>}
        </NavLink>
        <NavLink to="/wallet" className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}>
          <Wallet size={20} aria-hidden="true" />
          <span>{t('Wallet', 'వాలెట్')}</span>
        </NavLink>
        <NavLink to="/profile" className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}>
          <User size={20} aria-hidden="true" />
          <span>{t('Profile', 'ప్రొఫైల్')}</span>
        </NavLink>
      </nav>

      {/* Mobile Slide-Out Drawer */}
      {drawerOpen && (
        <div className="drawer-overlay" role="dialog" aria-modal="true" aria-label="Navigation menu" onClick={() => setDrawerOpen(false)}>
          <div className="drawer-panel" onClick={e => e.stopPropagation()}>
            <div className="row-between">
              <span className="brand-mark">
                <span className="brand-logo-box"><Tractor size={18} aria-hidden="true" /></span>
                Akanksha AAT
              </span>
              <button type="button" className="icon-btn" aria-label="Close menu" onClick={() => setDrawerOpen(false)}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="sidebar-nav">{renderNavLinks(() => setDrawerOpen(false))}</div>
            <div className="sidebar-user-card">
              <a href="tel:18001801551" className="btn btn-secondary btn-sm btn-block" style={{ marginBottom: 8 }}>
                <Phone size={15} aria-hidden="true" /> {t('Helpline 1800-180-1551', 'హెల్ప్‌లైన్ 1800-180-1551')}
              </a>
              {user ? (
                <button type="button" className="btn btn-danger btn-sm btn-block" onClick={() => void logout().then(() => navigate('/login'))}>
                  <LogOut size={15} aria-hidden="true" /> {t('Sign Out', 'లాగ్ అవుట్')}
                </button>
              ) : (
                <Link to="/login" className="btn btn-primary btn-sm btn-block" onClick={() => setDrawerOpen(false)}>
                  <LogIn size={15} aria-hidden="true" /> {t('Sign In', 'లాగిన్')}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <CartDrawer />
      <NotificationsModal />
    </div>
  );
}
