import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api } from '../api.js';
import { useLang } from '../i18n.js';

const STEPS = ['RECEIVED', 'PREPARING', 'READY', 'SERVED'];

export default function Track() {
  const { publicId } = useParams();
  const { lang, setLang, t } = useLang();
  const [o, setO] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api(`/public/orders/${publicId}`).then(setO).catch((e) => setErr(e.message));
    const s = io();
    s.on('connect', () => s.emit('join:order', publicId));
    s.on('order:update', setO); // live status from the kitchen
    return () => s.disconnect();
  }, [publicId]);

  if (err) return <div className="page"><p className="error">{err}</p></div>;
  if (!o) return <div className="page">Loading…</div>;
  const idx = STEPS.indexOf(o.status);
  return (
    <div className="page">
      <header className="hero">
        <div>
          <h1>{o.restaurantName}</h1>
          <span className="chip">{t('table')}: {o.tableLabel}</span>
        </div>
        <div className="lang">
          <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={lang === 'mr' ? 'on' : ''} onClick={() => setLang('mr')}>मरा</button>
        </div>
      </header>
      <section className="card">
        <h2>{t('status')}</h2>
        {o.status === 'CANCELLED' ? <p className="error">{t('CANCELLED')}</p> : (
          <ol className="steps">{STEPS.map((s, i) => <li key={s} className={i <= idx ? 'done' : ''}>{t(s)}</li>)}</ol>
        )}
        <p className="muted">{o.paymentStatus === 'PAID' ? `✅ ${t('paid')}` : `⏳ ${t('pending')} (${o.paymentMethod})`}</p>
        {o.upiLink && o.paymentStatus !== 'PAID' && <a className="btn" href={o.upiLink}>{t('payNow')} · ₹{o.total}</a>}
      </section>
      <section className="card">
        {o.items.map((i, k) => <div className="row" key={k}><span>{i.qty} × {i.name}</span><span>₹{i.price * i.qty}</span></div>)}
        <div className="row total"><span>{t('total')}</span><span>₹{o.total}</span></div>
      </section>
    </div>
  );
}
