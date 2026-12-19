import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function PaymentMethodsPage() {
  const { user, t } = useApp();
  const [data, setData] = useState<any | null>(null);

  useEffect(() => {
    if (!user) return;
    api.getPaymentMethods().then(setData).catch(() => null);
  }, [user]);

  if (!user) {
    return <div className="empty-state"><Link to="/login" className="btn btn-primary">{t('Sign In', 'లాగిన్')}</Link></div>;
  }

  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <h1 className="page-title">{t('Payment Methods', 'చెల్లింపు విధానాలు')}</h1>
      <div className="card row-between">
        <div className="row"><Wallet size={22} /> <strong>{t('AAT Wallet', 'AAT వాలెట్')}</strong></div>
        <strong style={{ color: 'var(--primary)' }}>₹{Number(data?.walletBalance ?? 0).toFixed(2)}</strong>
      </div>
      <div className="card stack">
        <strong>{t('Recently Used Methods', 'ఇటీవల ఉపయోగించిన విధానాలు')}</strong>
        {!data || (data.savedMethods || []).length === 0 ? (
          <div style={{ color: 'var(--ink-muted)', fontSize: '0.88rem' }}>{t('No saved UPI/card references yet.', 'ఇంకా సేవ్ చేసిన విధానాలు లేవు.')}</div>
        ) : (
          data.savedMethods.map((m: any, i: number) => (
            <div key={i} className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div className="row"><CreditCard size={18} /> <strong>{String(m.method).toUpperCase()}</strong> — {m.method_ref}</div>
              <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{new Date(m.last_used).toLocaleDateString()}</span>
            </div>
          ))
        )}
      </div>
      <Link to="/wallet" className="btn btn-primary" style={{ width: 'fit-content' }}>{t('Manage Wallet', 'వాలెట్ నిర్వహించండి')}</Link>
    </div>
  );
}
