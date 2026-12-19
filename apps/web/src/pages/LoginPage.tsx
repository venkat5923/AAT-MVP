import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, Phone, ArrowRight, Tractor } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

const DEMO_ENABLED = (import.meta as any).env?.VITE_DEMO_MODE !== 'false';

const DEMO_ACCOUNTS = [
  { label: 'Farmer (Bhanu Kapa)', phone: '+919876543210', role: 'farmer' as const, dest: '/' },
  { label: 'Tractor Provider (Kapa Nani)', phone: '+919876543211', role: 'provider' as const, dest: '/provider' },
  { label: 'Drone Provider (Bhanu Naidu)', phone: '+919876543212', role: 'provider' as const, dest: '/provider' },
  { label: 'Operations Staff (Hub)', phone: '+919876543213', role: 'farmer' as const, dest: '/admin' },
  { label: 'Platform Admin', phone: '+919876543214', role: 'farmer' as const, dest: '/admin' },
];

export function LoginPage() {
  const { setSession, showToast, t } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as any)?.from || '/';

  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('+919876543210');
  const [otp, setOtp] = useState('');
  const [devHint, setDevHint] = useState('');
  const [signupRole, setSignupRole] = useState<'farmer' | 'provider'>('farmer');
  const [fullName, setFullName] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.requestOtp(phone.trim());
      if (res.devOtp) {
        setDevHint(res.devOtp);
        setOtp(res.devOtp);
      }
      setStep('otp');
      showToast(t('OTP sent to your mobile number.', 'మీ మొబైల్ నంబర్‌కు OTP పంపబడింది.'), 'success');
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!acceptTerms) {
      setError(t('Please accept the Terms of Service & Privacy Policy.', 'దయచేసి నిబంధనలను అంగీకరించండి.'));
      return;
    }
    setLoading(true);
    try {
      const res = await api.verifyOtp({
        phone: phone.trim(),
        otp: otp.trim(),
        role: signupRole,
        fullName: fullName.trim() || undefined,
        acceptTerms,
      });
      await setSession(res.token, res.refreshToken, res.user);
      showToast(t('Signed in successfully!', 'విజయవంతంగా లాగిన్ అయ్యారు!'), 'success');
      if (res.user.roles?.includes('admin') || res.user.roles?.includes('staff')) {
        navigate('/admin', { replace: true });
      } else if (res.user.roles?.includes('provider') && !res.user.roles?.includes('farmer')) {
        navigate('/provider', { replace: true });
      } else {
        navigate(fromPath, { replace: true });
      }
    } catch (err: any) {
      setError(err.message || 'Invalid OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (acct: typeof DEMO_ACCOUNTS[number]) => {
    setError('');
    setLoading(true);
    try {
      const req = await api.requestOtp(acct.phone).catch(() => null);
      const code = req?.devOtp || '123456';
      const res = await api.verifyOtp({ phone: acct.phone, otp: code, role: acct.role, acceptTerms: true });
      await setSession(res.token, res.refreshToken, res.user);
      showToast(`Signed in as ${acct.label}`, 'success');
      navigate(acct.dest, { replace: true });
    } catch (err: any) {
      setError(err.message || 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 480, margin: '24px auto' }} className="stack">
      <div className="card" style={{ padding: 28 }}>
        <div className="row" style={{ marginBottom: 14 }}>
          <span className="brand-logo-box"><Tractor size={22} aria-hidden="true" /></span>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800 }}>
              {t('Sign in to Akanksha AAT', 'ఆకాంక్ష AAT లో లాగిన్ చేయండి')}
            </h1>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
              {t('Phone + OTP secure authentication', 'ఫోన్ నంబర్ & OTP సురక్షిత లాగిన్')}
            </p>
          </div>
        </div>

        {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

        {step === 'phone' ? (
          <form onSubmit={handleRequestOtp} className="stack">
            <div className="field">
              <label htmlFor="login-phone"><Phone size={14} aria-hidden="true" /> {t('Mobile Number', 'మొబైల్ నంబర్')}</label>
              <input
                id="login-phone"
                type="tel"
                className="input"
                placeholder="+919876543210"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="login-role">{t('New account type (ignored for existing users)', 'కొత్త ఖాతా రకం')}</label>
              <select
                id="login-role"
                className="select"
                value={signupRole}
                onChange={e => setSignupRole(e.target.value as 'farmer' | 'provider')}
              >
                <option value="farmer">{t('Farmer', 'రైతు')}</option>
                <option value="provider">{t('Service Provider (Tractor / Drone / Machine)', 'సర్వీస్ ప్రొవైడర్')}</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="login-name">{t('Full Name (optional for new signup)', 'పూర్తి పేరు (ఐచ్ఛికం)')}</label>
              <input
                id="login-name"
                type="text"
                className="input"
                placeholder={t('e.g. Ramesh Reddy', 'ఉదా: రమేష్ రెడ్డి')}
                value={fullName}
                onChange={e => setFullName(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
              {loading ? t('Sending OTP...', 'పంపుతోంది...') : <>{t('Send Verification OTP', 'OTP పంపండి')} <ArrowRight size={16} aria-hidden="true" /></>}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="stack">
            <div className="alert alert-info">
              <ShieldCheck size={18} aria-hidden="true" />
              <span>
                {t(`Enter the 6-digit OTP sent to ${phone}.`, `${phone}కు పంపిన 6 అంకెల OTP నమోదు చేయండి.`)}
                {devHint && <> (Dev OTP: <strong>{devHint}</strong>)</>}
              </span>
            </div>

            <div className="field">
              <label htmlFor="login-otp">{t('6-Digit OTP', '6-అంకెల OTP')}</label>
              <input
                id="login-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="input"
                placeholder="123456"
                value={otp}
                onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}
                required
              />
            </div>

            <label className="row" style={{ fontSize: '0.84rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={acceptTerms} onChange={e => setAcceptTerms(e.target.checked)} />
              <span>
                {t('I agree to the ', 'నేను అంగీకరిస్తున్నాను: ')}
                <Link to="/terms">{t('Terms of Service', 'నిబంధనలు')}</Link> &amp;{' '}
                <Link to="/privacy">{t('Privacy Policy', 'గోప్యతా విధానం')}</Link>
              </span>
            </label>

            <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
              {loading ? t('Verifying...', 'ధృవీకరిస్తోంది...') : t('Verify & Sign In', 'ధృవీకరించి లాగిన్ చేయండి')}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => { setStep('phone'); setError(''); }}>
              {t('Change Mobile Number', 'నంబర్ మార్చండి')}
            </button>
          </form>
        )}
      </div>

      {DEMO_ENABLED && (
        <div className="card" style={{ padding: 20 }}>
          <div className="row-between" style={{ marginBottom: 10 }}>
            <strong style={{ fontSize: '0.9rem' }}>{t('Quick Demo Accounts (Real Backend Auth)', 'డెమో ఖాతాలు')}</strong>
            <span className="badge badge-amber">DEV</span>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
            {t('Authenticates against the live API using seeded test accounts (OTP 123456).', 'నిజమైన API ద్వారా డెమో ఖాతాల్లోకి లాగిన్ అవ్వండి.')}
          </p>
          <div className="stack" style={{ gap: 8 }}>
            {DEMO_ACCOUNTS.map(acct => (
              <button
                key={acct.phone}
                type="button"
                className="btn btn-secondary btn-sm btn-block"
                style={{ justifyContent: 'space-between' }}
                disabled={loading}
                onClick={() => void handleDemoLogin(acct)}
              >
                <span>{acct.label}</span>
                <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{acct.phone}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
