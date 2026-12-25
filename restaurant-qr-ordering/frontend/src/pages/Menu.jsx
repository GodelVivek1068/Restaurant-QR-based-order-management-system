import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api, uid } from '../api.js';
import { useLang } from '../i18n.js';
import { getDishImage } from '../dishImages.js';

export default function Menu() {
  const { slug, token } = useParams();
  const nav = useNavigate();
  const { lang, setLang, t } = useLang();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [cart, setCart] = useState({});
  const [pay, setPay] = useState('CASH');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all'); // all | veg | nonveg
  const [key] = useState(uid); // idempotency key: a double-tap can't create two orders

  useEffect(() => {
    api(`/public/${slug}/menu?table=${token}`).then(setData).catch((e) => setErr(e.message));
  }, [slug, token]);

  const items = useMemo(() => (data ? data.categories.flatMap((c) => c.items) : []), [data]);
  const lines = items.filter((i) => cart[i.id]);
  const total = lines.reduce((s, i) => s + i.price * cart[i.id], 0);
  const label = (o) => (lang === 'mr' && o.name_mr) || o.name;

  const change = (id, d) =>
    setCart((c) => {
      const q = Math.max(0, (c[id] || 0) + d);
      const n = { ...c };
      if (q) n[id] = q;
      else delete n[id];
      return n;
    });

  // Group dishes into separate Veg and Non-Veg sections
  const { vegCats, nonvegCats, vegCount, nonvegCount } = useMemo(() => {
    if (!data) return { vegCats: [], nonvegCats: [], vegCount: 0, nonvegCount: 0 };
    const v = [];
    const nv = [];
    let vc = 0;
    let nvc = 0;
    data.categories.forEach((c) => {
      const vi = c.items.filter((i) => !!i.veg);
      const nvi = c.items.filter((i) => !i.veg);
      vc += vi.length;
      nvc += nvi.length;
      if (vi.length) v.push({ ...c, items: vi });
      if (nvi.length) nv.push({ ...c, items: nvi });
    });
    return { vegCats: v, nonvegCats: nv, vegCount: vc, nonvegCount: nvc };
  }, [data]);

  async function place() {
    setBusy(true);
    setErr('');
    try {
      const o = await api(`/public/${slug}/orders`, {
        method: 'POST',
        body: {
          tableToken: token,
          customerName: name,
          paymentMethod: pay,
          idempotencyKey: key,
          items: lines.map((i) => ({ menuItemId: i.id, qty: cart[i.id] })),
        },
      });
      nav(`/order/${o.publicId}`);
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  }

  const renderSection = (isVeg, categories, count) => (
    <section className={`diet-section ${isVeg ? 'veg-section' : 'nonveg-section'}`}>
      <div className="section-head">
        <h2>
          <span className={`dot ${isVeg ? 'veg' : 'nonveg'}`} />
          {isVeg ? t('vegSection') : t('nonvegSection')}
        </h2>
        <span className="section-count">{count} {count === 1 ? t('item') : t('items')}</span>
      </div>
      {categories.map((c) => (
        <div key={`${isVeg ? 'v' : 'nv'}-${c.id}`}>
          <h3>{label(c)}</h3>
          {c.items.map((i) => (
            <div className="card item" key={i.id}>
              <div className="item-left">
                <img
                  className="dish-img"
                  src={getDishImage(i)}
                  alt={label(i)}
                  loading="lazy"
                />
                <div className="item-body">
                  <div className="item-title">
                    <span className={`dot ${i.veg ? 'veg' : 'nonveg'}`} title={i.veg ? t('veg') : t('nonveg')} />
                    <strong>{label(i)}</strong>
                  </div>
                  {i.description && <p className="muted">{i.description}</p>}
                  <div className="item-price">₹{i.price}</div>
                </div>
              </div>
              {cart[i.id] ? (
                <div className="qty">
                  <button type="button" onClick={() => change(i.id, -1)}>−</button>
                  <b>{cart[i.id]}</b>
                  <button type="button" onClick={() => change(i.id, 1)}>+</button>
                </div>
              ) : (
                <button type="button" className="btn small" onClick={() => change(i.id, 1)}>
                  {t('add')}
                </button>
              )}
            </div>
          ))}
        </div>
      ))}
    </section>
  );

  if (err && !data) return <div className="page"><p className="error">{err}</p></div>;
  if (!data) return <div className="page">Loading…</div>;

  return (
    <div className="page">
      <header className="hero">
        <div>
          <h1>{data.restaurant.name}</h1>
          <span className="chip">{t('table')}: {data.table.label}</span>
        </div>
        <div className="lang">
          <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={lang === 'mr' ? 'on' : ''} onClick={() => setLang('mr')}>मरा</button>
        </div>
      </header>

      <div className="filter-bar">
        <button type="button" className={`all ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>
          {t('all')} ({vegCount + nonvegCount})
        </button>
        <button type="button" className={`veg ${filter === 'veg' ? 'on' : ''}`} onClick={() => setFilter('veg')}>
          <span className="dot veg" /> {t('veg')} ({vegCount})
        </button>
        <button type="button" className={`nonveg ${filter === 'nonveg' ? 'on' : ''}`} onClick={() => setFilter('nonveg')}>
          <span className="dot nonveg" /> {t('nonveg')} ({nonvegCount})
        </button>
      </div>

      {(filter === 'all' || filter === 'veg') && vegCount > 0 && renderSection(true, vegCats, vegCount)}
      {(filter === 'all' || filter === 'nonveg') && nonvegCount > 0 && renderSection(false, nonvegCats, nonvegCount)}

      <section className="card cart">
        <h2>{t('cart')}</h2>
        {!lines.length && <p className="muted">{t('empty')}</p>}
        {lines.map((i) => (
          <div className="row" key={i.id}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span className={`dot ${i.veg ? 'veg' : 'nonveg'}`} />
              {cart[i.id]} × {label(i)}
            </span>
            <span>₹{i.price * cart[i.id]}</span>
          </div>
        ))}
        {!!lines.length && (
          <>
            <div className="row total"><span>{t('total')}</span><span>₹{total}</span></div>
            <input placeholder={t('name')} value={name} onChange={(e) => setName(e.target.value)} />
            <div className="seg">
              <button type="button" className={pay === 'CASH' ? 'on' : ''} onClick={() => setPay('CASH')}>{t('cash')}</button>
              {data.restaurant.upiEnabled && (
                <button type="button" className={pay === 'UPI' ? 'on' : ''} onClick={() => setPay('UPI')}>{t('upi')}</button>
              )}
            </div>
            {err && <p className="error">{err}</p>}
            <button type="button" className="btn" disabled={busy} onClick={place}>
              {t('place')} · ₹{total}
            </button>
          </>
        )}
      </section>
    </div>
  );
}
