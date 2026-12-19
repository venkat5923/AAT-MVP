import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, Phone, HelpCircle, BookOpen, Upload, Send, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api';
import { AppIcon } from '../components/Icon';

export function ExpertSupportPage() {
  const { user, lang, t, showToast } = useApp();
  const navigate = useNavigate();

  const [tips, setTips] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [activeModal, setActiveModal] = useState<'none' | 'chat' | 'ask' | 'tips'>('none');

  // Ask question form
  const [cropName, setCropName] = useState('Paddy / Rice');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Chat state
  const [chatTicketId, setChatTicketId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState('');

  useEffect(() => {
    api.getFarmingTips().then(setTips).catch(() => null);
    if (user) api.getSupportTickets().then(setTickets).catch(() => null);
  }, [user]);

  const handleOpenChat = async () => {
    if (!user) { navigate('/login'); return; }
    setActiveModal('chat');
    try {
      const list = await api.getSupportTickets();
      setTickets(list);
      const existing = list.find(x => x.channel === 'chat');
      if (existing) {
        setChatTicketId(existing.id);
        const msgs = await api.getTicketMessages(existing.id);
        setChatMessages(msgs);
      } else {
        const created = await api.createSupportTicket({
          channel: 'chat',
          subject: 'Live Agronomist Chat',
          description: 'Hello AAT Agronomist, I need help with my crop.',
        });
        setChatTicketId(created.id);
        const msgs = await api.getTicketMessages(created.id);
        setChatMessages(msgs);
      }
    } catch (err: any) {
      showToast(err.message || 'Could not start chat.', 'error');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatTicketId || !chatInput.trim()) return;
    try {
      const res = await api.sendTicketMessage(chatTicketId, chatInput.trim());
      setChatMessages(prev => [...prev, res.message, ...(res.autoReply ? [res.autoReply] : [])]);
      setChatInput('');
    } catch (err: any) {
      showToast(err.message || 'Failed to send message.', 'error');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user) { navigate('/login'); return; }
    setUploading(true);
    try {
      const res = await api.uploadFile(file);
      setPhotoUrl(res.url);
      showToast(`Photo uploaded: ${res.originalName}`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Photo upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { navigate('/login'); return; }
    setSubmitting(true);
    try {
      const created = await api.createSupportTicket({
        channel: 'query',
        cropName,
        subject: subject.trim() || `${cropName} Field Query`,
        description: description.trim(),
        photoUrl: photoUrl || undefined,
      });
      setTickets(prev => [created, ...prev]);
      setSubject('');
      setDescription('');
      setPhotoUrl('');
      setActiveModal('none');
      showToast(t('Query submitted to AAT Agronomists!', 'మీ ప్రశ్న నిపుణులకు పంపబడింది!'), 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not submit query.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Expert Agronomist Support', 'నిపుణుల వ్యవసాయ సహాయం')}</h1>
          <p className="page-subtitle">{t('Get real crop advice, pest diagnosis with field photo upload & toll-free help.', 'పంట సలహాలు, ఫోటో అప్‌లోడ్ & టోల్ ఫ్రీ సహాయం.')}</p>
        </div>
      </div>

      <div className="grid-4">
        <button type="button" className="service-tile" onClick={() => void handleOpenChat()}>
          <span className="service-icon-box"><MessageSquare size={22} /></span>
          <strong>{t('Chat with Expert', 'నిపుణులతో చాట్')}</strong>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{t('Persistent ticket chat', 'తక్షణ సలహా')}</span>
        </button>

        <a href="tel:18001801551" className="service-tile">
          <span className="service-icon-box amber"><Phone size={22} /></span>
          <strong>{t('Call Helpline', 'హెల్ప్‌లైన్‌కు కాల్')}</strong>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>1800-180-1551 (Toll-Free)</span>
        </a>

        <button type="button" className="service-tile" onClick={() => setActiveModal('ask')}>
          <span className="service-icon-box blue"><HelpCircle size={22} /></span>
          <strong>{t('Ask a Question', 'ప్రశ్న అడగండి')}</strong>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{t('Attach leaf/field photo', 'పొలం ఫోటో జత చేయండి')}</span>
        </button>

        <button type="button" className="service-tile" onClick={() => setActiveModal('tips')}>
          <span className="service-icon-box"><BookOpen size={22} /></span>
          <strong>{t('Farming Tips', 'సాగు సూచనలు')}</strong>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>{t('Seasonal crop guides', 'పంట రక్షణ మార్గదర్శకాలు')}</span>
        </button>
      </div>

      {tickets.length > 0 && (
        <div className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.08rem' }}>{t('My Support Tickets', 'నా సహాయ టికెట్లు')}</h2>
          {tickets.map(tk => (
            <div key={tk.id} className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <div>
                <strong>{tk.subject}</strong>
                <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>{tk.description}</div>
                {tk.photo_url && (
                  <a href={tk.photo_url} target="_blank" rel="noreferrer" style={{ fontSize: '0.8rem' }}>
                    {t('View attached photo', 'జత చేసిన ఫోటో చూడండి')}
                  </a>
                )}
              </div>
              <span className="badge badge-green">{tk.status}</span>
            </div>
          ))}
        </div>
      )}

      {/* Ask Question Modal with REAL file upload */}
      {activeModal === 'ask' && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Ask agronomist question" onClick={() => setActiveModal('none')}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Ask an Agronomist', 'నిపుణులను ప్రశ్న అడగండి')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setActiveModal('none')}><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmitQuery}>
              <div className="modal-body stack">
                <div className="field">
                  <label htmlFor="aq-crop">{t('Crop', 'పంట')}</label>
                  <select id="aq-crop" className="select" value={cropName} onChange={e => setCropName(e.target.value)}>
                    <option>Paddy / Rice</option><option>Cotton</option><option>Chilli</option><option>Maize</option><option>Groundnut</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="aq-sub">{t('Subject', 'విషయం')}</label>
                  <input id="aq-sub" className="input" placeholder="e.g. Yellowing leaves in paddy" value={subject} onChange={e => setSubject(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="aq-desc">{t('Describe the Issue', 'సమస్య వివరాలు')}</label>
                  <textarea id="aq-desc" className="textarea" value={description} onChange={e => setDescription(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="aq-photo" className="btn btn-secondary" style={{ cursor: 'pointer', width: 'fit-content' }}>
                    <Upload size={16} aria-hidden="true" /> {uploading ? t('Uploading...', 'అప్‌లోడ్ అవుతోంది...') : t('Attach Field Photo (JPG/PNG/WebP)', 'పొలం ఫోటో జత చేయండి')}
                  </label>
                  <input id="aq-photo" type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={e => void handlePhotoUpload(e)} />
                  {photoUrl && <img src={photoUrl} alt="Uploaded field preview" style={{ maxHeight: 160, borderRadius: 10, border: '1px solid var(--border)', marginTop: 8 }} />}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setActiveModal('none')}>{t('Cancel', 'రద్దు')}</button>
                <button type="submit" className="btn btn-primary" disabled={submitting || uploading}>{t('Submit Query', 'ప్రశ్న పంపండి')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Chat Modal */}
      {activeModal === 'chat' && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Support chat" onClick={() => setActiveModal('none')}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Agronomist Support Chat', 'నిపుణుల చాట్')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setActiveModal('none')}><X size={20} /></button>
            </div>
            <div className="modal-body stack">
              <div className="chat-thread">
                {chatMessages.map(m => (
                  <div key={m.id} className={`chat-bubble ${m.sender_role === 'farmer' ? 'me' : 'them'}`}>{m.message}</div>
                ))}
              </div>
              <form onSubmit={handleSendChat} className="row">
                <input className="input" placeholder={t('Ask about drip subsidy, pests...', 'డ్రిప్ సబ్సిడీ, తెగుళ్ల గురించి అడగండి...')} value={chatInput} onChange={e => setChatInput(e.target.value)} />
                <button type="submit" className="btn btn-primary" aria-label="Send"><Send size={16} /></button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Tips Modal */}
      {activeModal === 'tips' && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Farming tips" onClick={() => setActiveModal('none')}>
          <div className="modal-panel" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('Seasonal Farming Tips', 'వ్యవసాయ సూచనలు')}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setActiveModal('none')}><X size={20} /></button>
            </div>
            <div className="modal-body stack">
              {tips.map(tip => (
                <div key={tip.id} className="card">
                  <div className="row">
                    <span className="service-icon-box"><AppIcon name={tip.icon} size={18} /></span>
                    <strong>{lang === 'te' ? tip.title_te : tip.title}</strong>
                  </div>
                  <p style={{ margin: '8px 0 0', fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                    {lang === 'te' ? tip.summary_te : tip.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
