import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, Plus, ArrowUpRight, ArrowDownLeft, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { WalletTransaction } from '../types';

export function WalletPage() {
  const { user, lang, t, walletBalance, refreshWallet, showToast } = useApp();
  const [txns, setTxns] = useState<WalletTransaction[]>([]);
  const [filter, setFilter] = useState<'all' | 'credit' | 'debit'>('all');
  const [loading, setLoading] = useState(true);
  const [topupOpen, setTopupOpen] = useState(false);
  const [amount, setAmount] = useState('1000');
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [processing, setProcessing] = useState(false);

  const loadWallet = async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const data = await api.getWallet();
      setTxns(data.transactions || []);
      await refreshWallet();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWallet();
  }, [user]);

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (num < 100 || num > 100000) {
      showToast('Enter an amount between ₹100 and ₹1,00,000.', 'error');
      return;
    }
    setProcessing(true);
    try {
      const init = await api.initiateTopup(num, method);
      await api.verifyTopup(init.paymentId);
      setTopupOpen(false);
      await loadWallet();
      showToast(`₹${num.toLocaleString('en-IN')} added to your AAT Wallet (sandbox)!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Top-up failed.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  if (!user) {
    return (
      <div className="empty-state">
        <h2>{t('Sign in to access your AAT Wallet', 'వాలెట్ చూడటానికి లాగిన్ చేయండి')}</h2>
        <Link to="/login" className="btn btn-primary">{t('Sign In', 'లాగిన్')}</Link>
      </div>
    );
  }

  const filtered = filter === 'all' ? txns : txns.filter(x => x.type === filter);

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('AAT Wallet', 'AAT వాలెట్')}</h1>
          <p className="page-subtitle">{t('Fast checkout for bookings, drip kits, and agri store orders.', 'బుకింగ్‌లు మరియు స్టోర్ ఆర్డర్లకు వేగవంతమైన చెల్లింపు.')}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setTopupOpen(true)}>
          <Plus size={18} aria-hidden="true" /> {t('Add Money', 'డబ్బు జోడించండి')}
        </button>
      </div>

      <div className="card" style={{ background: 'var(--primary)', color: '#fff', padding: 24 }}>
        <div className="row" style={{ gap: 10 }}>
          <Wallet size={22} aria-hidden="true" />
          <span style={{ color: '#dcfce7', fontWeight: 600 }}>{t('Available Balance', 'అందుబాటులో ఉన్న బ్యాలెన్స్')}</span>
        </div>
        <div style={{ fontSize: '2.3rem', fontWeight: 800, marginTop: 6 }}>
          ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </div>
      </div>

      <div className="pills-row">
        {(['all', 'credit', 'debit'] as const).map(f => (
          <button key={f} type="button" className={`pill ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
            {f === 'all' ? t('All Transactions', 'అన్నీ') : f === 'credit' ? t('Credits', 'జమలు') : t('Debits', 'ఖర్చులు')}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="skeleton" style={{ height: 180 }} />
      ) : filtered.length === 0 ? (
        <div className="empty-state">{t('No transactions match this filter.', 'లావాదేవీలు లేవు.')}</div>
      ) : (
        <div className="card stack">
          {filtered.map(tx => (
            <div key={tx.id} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <div className="row">
                <span className={`service-icon-box ${tx.type === 'credit' ? '' : 'amber'}`}>
                  {tx.type === 'credit' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                </span>
                <div>
                  <strong>{lang === 'te' ? tx.titleTe : tx.title}</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{tx.category} • {new Date(tx.date).toLocaleString()}</div>
                </div>
              </div>
              <strong style={{ color: tx.type === 'credit' ? 'var(--success)' : 'var(--ink)' }}>
                {tx.type === 'credit' ? '+' : '−'}₹{Number(tx.amount).toLocaleString('en-IN')}
              </strong>
            </div>
          ))}
        </div>
      )}

      {topupOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Add money to wallet" onClick={() => setTopupOpen(false)}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Add Money (Sandbox Gateway)', 'వాలెట్ రీఛార్జ్')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setTopupOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleTopup}>
              <div className="modal-body stack">
                <div className="field">
                  <label htmlFor="wl-amt">{t('Amount (₹100 – ₹1,00,000)', 'మొత్తం (₹100 – ₹1,00,000)')}</label>
                  <input id="wl-amt" type="number" min="100" max="100000" className="input" value={amount} onChange={e => setAmount(e.target.value)} required />
                </div>
                <div className="row-wrap">
                  {[500, 1000, 2000, 5000].map(preset => (
                    <button key={preset} type="button" className="btn btn-secondary btn-sm" onClick={() => setAmount(String(preset))}>
                      +₹{preset}
                    </button>
                  ))}
                </div>
                <div className="field">
                  <label htmlFor="wl-method">{t('Payment Method', 'విధానం')}</label>
                  <select id="wl-method" className="select" value={method} onChange={e => setMethod(e.target.value as any)}>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="netbanking">Net Banking</option>
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setTopupOpen(false)}>{t('Cancel', 'రద్దు')}</button>
                <button type="submit" className="btn btn-primary" disabled={processing}>
                  {processing ? t('Processing...', 'ప్రాసెస్ అవుతోంది...') : `${t('Proceed to Add', 'జోడించండి')} ₹${amount}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
