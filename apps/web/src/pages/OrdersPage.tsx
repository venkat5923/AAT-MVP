import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function OrdersPage() {
  const { user, lang, t } = useApp();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    api.getOrders()
      .then(setOrders)
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) {
    return (
      <div className="empty-state">
        <h2>{t('Sign in to view your orders', 'ఆర్డర్లు చూడటానికి లాగిన్ చేయండి')}</h2>
        <Link to="/login" className="btn btn-primary">{t('Sign In', 'లాగిన్')}</Link>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('My Store & Drip Orders', 'నా స్టోర్ & డ్రిప్ ఆర్డర్లు')}</h1>
          <p className="page-subtitle">{t('Order history with itemized breakdowns.', 'మీ ఆర్డర్ వివరాలు మరియు చెల్లింపు స్థితి.')}</p>
        </div>
        <Link to="/store" className="btn btn-primary">{t('Shop Again', 'మళ్లీ షాపింగ్')}</Link>
      </div>

      {loading ? (
        <div className="stack">{[1, 2].map(i => <div key={i} className="skeleton" style={{ height: 110 }} />)}</div>
      ) : orders.length === 0 ? (
        <div className="empty-state">
          <Package size={36} aria-hidden="true" />
          <p>{t('You have not placed any store orders yet.', 'ఇంకా ఆర్డర్లు చేయలేదు.')}</p>
          <Link to="/store" className="btn btn-primary">{t('Browse Agri Store', 'అగ్రి స్టోర్ చూడండి')}</Link>
        </div>
      ) : (
        <div className="stack">
          {orders.map(o => (
            <div key={o.id} className="card stack">
              <div className="row-between">
                <div>
                  <strong>#{o.id}</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{new Date(o.created_at).toLocaleString()} • {o.delivery_address}</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <span className="badge badge-green">{o.status}</span>
                  <span className="badge badge-blue">{o.payment_method.toUpperCase()} ({o.payment_status})</span>
                </div>
              </div>
              {(o.items || []).map((it: any) => (
                <div key={it.id} className="row-between" style={{ fontSize: '0.88rem' }}>
                  <span>{lang === 'te' ? it.product_name_te : it.product_name} × {it.quantity}</span>
                  <strong>₹{Number(it.line_total).toFixed(2)}</strong>
                </div>
              ))}
              <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <span>{t('Delivery', 'డెలివరీ')}: {Number(o.delivery_fee) === 0 ? 'FREE' : `₹${o.delivery_fee}`} {Number(o.discount_amount) > 0 ? `• Saved ₹${o.discount_amount}` : ''}</span>
                <strong style={{ fontSize: '1.1rem', color: 'var(--primary)' }}>₹{Number(o.total_amount).toFixed(2)}</strong>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
