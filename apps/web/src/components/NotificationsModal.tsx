import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Bell, CheckCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';

export function NotificationsModal() {
  const { isNotifOpen, setIsNotifOpen, notifications, unreadCount, refreshNotifications, lang, t } = useApp();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isNotifOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsNotifOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isNotifOpen, setIsNotifOpen]);

  if (!isNotifOpen) return null;

  const handleMarkAll = async () => {
    try {
      await api.markAllNotificationsRead();
      await refreshNotifications();
    } catch {
      // ignore
    }
  };

  const handleOpen = async (item: any) => {
    if (!item.is_read) {
      try {
        await api.markNotificationRead(item.id);
        await refreshNotifications();
      } catch {
        // ignore
      }
    }
    setIsNotifOpen(false);
    if (item.link_url) navigate(item.link_url);
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Notifications" onClick={() => setIsNotifOpen(false)}>
      <div className="modal-panel" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={19} aria-hidden="true" /> {t('Notifications', 'నోటిఫికేషన్లు')}
          </h2>
          <div className="row" style={{ gap: 4 }}>
            {unreadCount > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleMarkAll()}>
                <CheckCheck size={15} aria-hidden="true" /> {t('Mark all read', 'అన్నీ చదివాను')}
              </button>
            )}
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => setIsNotifOpen(false)}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="modal-body stack">
          {notifications.length === 0 ? (
            <div className="empty-state">{t('No notifications yet.', 'నోటిఫికేషన్లు లేవు.')}</div>
          ) : (
            notifications.map(n => (
              <button
                key={n.id}
                type="button"
                className="card card-hover"
                style={{
                  textAlign: 'left', cursor: 'pointer',
                  background: n.is_read ? 'var(--surface)' : 'var(--primary-soft)',
                  borderColor: n.is_read ? 'var(--border)' : 'var(--primary-mid)',
                }}
                onClick={() => void handleOpen(n)}
              >
                <div className="row-between">
                  <strong>{lang === 'te' ? n.title_te : n.title}</strong>
                  {!n.is_read && <span className="badge badge-green">{t('New', 'కొత్తది')}</span>}
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  {lang === 'te' ? n.body_te : n.body}
                </p>
                <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', marginTop: 6 }}>
                  {new Date(n.created_at).toLocaleString()}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
