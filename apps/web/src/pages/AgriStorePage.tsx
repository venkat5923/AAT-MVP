import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Plus, ShoppingCart, ShoppingBag } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { StoreProduct } from '../types';
import { AppIcon } from '../components/Icon';

const CATEGORIES = ['All', 'Seeds', 'Fertilizers', 'Pesticides', 'Micronutrients', 'Tools'];

export function AgriStorePage() {
  const { lang, t, addToCart, cartCount, setIsCartOpen } = useApp();
  const [params] = useSearchParams();

  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState(params.get('q') || '');
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.getProducts('agri', category, search.trim())
      .then(setProducts)
      .finally(() => setLoading(false));
  }, [category, search]);

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('AAT Agri Store', 'అగ్రి స్టోర్')}</h1>
          <p className="page-subtitle">{t('Genuine seeds, fertilizers, organic protection & field tools.', 'నాణ్యమైన విత్తనాలు, ఎరువులు మరియు వ్యవసాయ పనిముట్లు.')}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setIsCartOpen(true)}>
          <ShoppingCart size={18} aria-hidden="true" /> {t('View Cart', 'కార్ట్ చూడండి')} ({cartCount})
        </button>
      </div>

      <div style={{ position: 'relative', maxWidth: 480 }}>
        <Search size={18} className="top-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="input"
          style={{ paddingLeft: 42 }}
          placeholder={t('Search seeds, DAP, urea, sprayer...', 'విత్తనాలు, ఎరువులు వెతకండి...')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label="Search agri store"
        />
      </div>

      <div className="pills-row" role="tablist">
        {CATEGORIES.map(c => (
          <button key={c} type="button" role="tab" aria-selected={category === c} className={`pill ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid-3">{[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 190 }} />)}</div>
      ) : products.length === 0 ? (
        <div className="empty-state">
          <ShoppingBag size={34} aria-hidden="true" />
          <p>{t('No products match your filter.', 'మీ శోధనకు సరిపోయే ఉత్పత్తులు లేవు.')}</p>
        </div>
      ) : (
        <div className="grid-3">
          {products.map(p => (
            <div key={p.id} className="card card-hover stack" style={{ justifyContent: 'space-between' }}>
              <div className="stack" style={{ gap: 8 }}>
                <div className="row-between">
                  <span className="service-icon-box amber"><AppIcon name={p.icon} size={20} /></span>
                  <span className="badge badge-gray">{lang === 'te' ? p.category_te || p.category : p.category}</span>
                </div>
                <strong style={{ fontSize: '1rem' }}>{lang === 'te' ? p.name_te : p.name}</strong>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                  {lang === 'te' ? p.description_te || p.description : p.description}
                </p>
              </div>
              <div className="row-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                <div>
                  <strong style={{ fontSize: '1.08rem', color: 'var(--primary)' }}>₹{p.price}</strong>
                  <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}> / {lang === 'te' ? p.unit_te : p.unit}</span>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void addToCart(p.id, lang === 'te' ? p.name_te : p.name, 1)}>
                  <Plus size={15} aria-hidden="true" /> {t('Add', 'జోడించు')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
