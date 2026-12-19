import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapPin, Plus, Trash2, LogOut, Package, CreditCard, CalendarCheck, Languages, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { District } from '../types';

export function ProfilePage() {
  const { user, refreshUser, logout, lang, toggleLang, t, showToast } = useApp();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [districtId, setDistrictId] = useState(user?.districtId || '');
  const [districts, setDistricts] = useState<District[]>([]);
  const [farms, setFarms] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  // Add Farm Form
  const [farmName, setFarmName] = useState('');
  const [farmAcres, setFarmAcres] = useState('3');
  const [farmAddr, setFarmAddr] = useState('');
  const [farmDistId, setFarmDistId] = useState('');
  const [soilType, setSoilType] = useState('Clay Loam');

  useEffect(() => {
    api.getDistricts().then(rows => {
      setDistricts(rows);
      if (!farmDistId && rows.length > 0) setFarmDistId(rows[0].id);
    }).catch(() => null);
  }, []);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName || '');
    setDistrictId(user.districtId || '');
    if (user.roles.includes('farmer')) {
      api.getFarms().then(setFarms).catch(() => null);
    }
  }, [user]);

  if (!user) {
    return (
      <div className="empty-state">
        <h2>{t('Sign in to manage your profile & farms', 'ప్రొఫైల్ కోసం లాగిన్ చేయండి')}</h2>
        <Link to="/login" className="btn btn-primary">{t('Sign In', 'లాగిన్')}</Link>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateMe({ fullName: fullName.trim(), districtId: districtId || null });
      await refreshUser();
      showToast(t('Profile updated!', 'ప్రొఫైల్ సేవ్ చేయబడింది!'), 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createFarm({
        farmName: farmName.trim(),
        districtId: farmDistId,
        address: farmAddr.trim(),
        sizeAcres: Number(farmAcres),
        soilType,
        latitude: 14.4426,
        longitude: 79.9865,
      });
      setFarmName('');
      setFarmAddr('');
      const updated = await api.getFarms();
      setFarms(updated);
      showToast(t('Farm parcel added!', 'పొలం జోడించబడింది!'), 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to add farm.', 'error');
    }
  };

  const handleDeleteFarm = async (id: string) => {
    try {
      await api.deleteFarm(id);
      setFarms(prev => prev.filter(f => f.id !== id));
      showToast(t('Farm removed.', 'పొలం తొలగించబడింది.'), 'info');
    } catch (err: any) {
      showToast(err.message || 'Could not delete farm.', 'error');
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Profile & Farm Parcels', 'ప్రొఫైల్ & పొలాలు')}</h1>
          <p className="page-subtitle">{user.phone} • {user.roles.join(', ').toUpperCase()}</p>
        </div>
        <button type="button" className="btn btn-danger" onClick={() => void logout().then(() => navigate('/login'))}>
          <LogOut size={16} aria-hidden="true" /> {t('Sign Out', 'లాగ్ అవుట్')}
        </button>
      </div>

      <div className="split-layout">
        <div className="stack">
          <form onSubmit={handleSaveProfile} className="card stack">
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{t('Account Details', 'ఖాతా వివరాలు')}</h2>
            <div className="field">
              <label htmlFor="pf-name">{t('Full Name', 'పూర్తి పేరు')}</label>
              <input id="pf-name" className="input" value={fullName} onChange={e => setFullName(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="pf-dist">{t('Home District (AP / Telangana)', 'జిల్లా')}</label>
              <select id="pf-dist" className="select" value={districtId} onChange={e => setDistrictId(e.target.value)}>
                <option value="">Select district</option>
                {districts.map(d => <option key={d.id} value={d.id}>{d.district_name} ({d.state})</option>)}
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? t('Saving...', 'సేవ్ అవుతోంది...') : t('Save Profile', 'ప్రొఫైల్ సేవ్ చేయండి')}</button>
          </form>

          {user.roles.includes('farmer') && (
            <div className="card stack">
              <h2 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <MapPin size={19} aria-hidden="true" /> {t('My Farm Parcels', 'నా పొలాలు')} ({farms.length})
              </h2>
              {farms.map(f => (
                <div key={f.id} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <strong>{f.farm_name} ({f.size_acres} ac)</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{f.address} • {f.district_name} • {f.soil_type}</div>
                  </div>
                  <button type="button" className="icon-btn" aria-label={`Delete ${f.farm_name}`} onClick={() => void handleDeleteFarm(f.id)}>
                    <Trash2 size={17} color="var(--danger)" />
                  </button>
                </div>
              ))}

              <form onSubmit={handleAddFarm} className="stack" style={{ paddingTop: 10 }}>
                <strong><Plus size={14} aria-hidden="true" /> {t('Add New Farm Parcel', 'కొత్త పొలం జోడించండి')}</strong>
                <div className="grid-2">
                  <input className="input" placeholder={t('Farm name', 'పొలం పేరు')} value={farmName} onChange={e => setFarmName(e.target.value)} required />
                  <input type="number" step="0.5" min="0.5" className="input" placeholder="Acres" value={farmAcres} onChange={e => setFarmAcres(e.target.value)} required />
                </div>
                <div className="grid-2">
                  <select className="select" value={farmDistId} onChange={e => setFarmDistId(e.target.value)} required>
                    {districts.map(d => <option key={d.id} value={d.id}>{d.district_name}</option>)}
                  </select>
                  <input className="input" placeholder={t('Soil type', 'మట్టి రకం')} value={soilType} onChange={e => setSoilType(e.target.value)} />
                </div>
                <input className="input" placeholder={t('Village / Address', 'గ్రామం / చిరునామా')} value={farmAddr} onChange={e => setFarmAddr(e.target.value)} required />
                <button type="submit" className="btn btn-secondary">{t('Add Farm', 'పొలం సేవ్ చేయండి')}</button>
              </form>
            </div>
          )}
        </div>

        <div className="card sticky-panel stack">
          <h2 style={{ margin: 0, fontSize: '1.08rem' }}>{t('Quick Links', 'త్వరిత లింక్‌లు')}</h2>
          <Link to="/bookings" className="sidebar-link"><CalendarCheck size={18} /> {t('My Bookings & Quotes', 'నా బుకింగ్‌లు')}</Link>
          <Link to="/orders" className="sidebar-link"><Package size={18} /> {t('My Store Orders', 'నా స్టోర్ ఆర్డర్లు')}</Link>
          <Link to="/profile/payments" className="sidebar-link"><CreditCard size={18} /> {t('Payment Methods', 'చెల్లింపు విధానాలు')}</Link>
          <button type="button" className="sidebar-link" onClick={() => void toggleLang()}>
            <Languages size={18} /> {t('Language', 'భాష')}: <strong>{lang === 'en' ? 'English' : 'తెలుగు'}</strong>
          </button>
          <Link to="/terms" className="sidebar-link"><FileText size={18} /> {t('Terms, Privacy & Refunds', 'నిబంధనలు & గోప్యత')}</Link>
        </div>
      </div>
    </div>
  );
}
