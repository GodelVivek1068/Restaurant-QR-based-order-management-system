import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api } from '../api.js';
import { getDishImage } from '../dishImages.js';

const NEXT = { RECEIVED: 'PREPARING', PREPARING: 'READY', READY: 'SERVED' };

export default function Dashboard() {
  const nav = useNavigate();
  const [tab, setTab] = useState('orders');
  const [me, setMe] = useState(null);
  useEffect(() => {
    if (!localStorage.getItem('token')) return nav('/admin/login');
    api('/admin/me', { auth: true }).then(setMe);
  }, []);
  if (!me) return <div className="page">Loading…</div>;
  return (
    <div className="page wide">
      <header className="hero">
        <div>
          <h1>{me.restaurant.name}</h1>
          <span className="chip">{me.user.role}</span>
        </div>
        <button className="link" onClick={() => { localStorage.removeItem('token'); nav('/admin/login'); }}>Logout</button>
      </header>
      <nav className="tabs">
        {['orders', 'menu', 'tables'].map((x) => (
          <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{x}</button>
        ))}
      </nav>
      {tab === 'orders' && <Orders />}
      {tab === 'menu' && <MenuEditor />}
      {tab === 'tables' && <Tables />}
    </div>
  );
}

function Orders() {
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState(null);
  const seen = useRef(new Set());
  const beep = () => {
    try {
      const c = new AudioContext(), o = c.createOscillator();
      o.connect(c.destination);
      o.start();
      setTimeout(() => o.stop(), 200);
    } catch {}
  };

  const loadStats = () => api('/admin/stats', { auth: true }).then(setStats);
  useEffect(() => {
    api('/admin/orders', { auth: true }).then((l) => { l.forEach((o) => seen.current.add(o.id)); setOrders(l); });
    loadStats();
    const s = io();
    s.on('connect', () => s.emit('join:staff', localStorage.getItem('token')));
    s.on('order:update', (o) => {
      if (!seen.current.has(o.id)) { seen.current.add(o.id); beep(); }
      setOrders((cur) => {
        const rest = cur.filter((x) => x.id !== o.id);
        return ['SERVED', 'CANCELLED'].includes(o.status) ? rest : [o, ...rest];
      });
      loadStats();
    });
    return () => s.disconnect();
  }, []);

  const setStatus = (id, status) => api(`/admin/orders/${id}/status`, { method: 'PATCH', body: { status }, auth: true });
  const markPaid = (id) => api(`/admin/orders/${id}/pay`, { method: 'PATCH', auth: true });

  return (
    <>
      {stats && (
        <div className="stats">
          <div className="card"><b>{stats.orders}</b><span>Orders today</span></div>
          <div className="card"><b>₹{stats.revenue}</b><span>Sales</span></div>
          <div className="card"><b>₹{stats.collected}</b><span>Collected</span></div>
        </div>
      )}
      <h2>Live orders</h2>
      {!orders.length && <p className="muted">No active orders.</p>}
      <div className="grid">
        {orders.map((o) => (
          <div className={`card order s-${o.status}`} key={o.id}>
            <div className="row"><strong>{o.table_label}</strong><span className="chip">{o.status}</span></div>
            <small className="muted">#{o.id} · {o.customer_name || 'Guest'}</small>
            {o.items.map((i, k) => <div className="row" key={k}><span>{i.qty} × {i.name}</span></div>)}
            <div className="row total"><span>₹{o.total} · {o.payment_method}</span><span>{o.payment_status}</span></div>
            <div className="actions">
              {NEXT[o.status] && <button className="btn small" onClick={() => setStatus(o.id, NEXT[o.status])}>Mark {NEXT[o.status]}</button>}
              {o.payment_status !== 'PAID' && <button className="btn small alt" onClick={() => markPaid(o.id)}>Mark paid</button>}
              {o.status === 'RECEIVED' && <button className="btn small danger" onClick={() => setStatus(o.id, 'CANCELLED')}>Cancel</button>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function MenuEditor() {
  const [cats, setCats] = useState([]);
  const [items, setItems] = useState([]);
  const [cat, setCat] = useState({ name: '', name_mr: '' });
  const blank = { name: '', name_mr: '', price: '', category_id: '', veg: true };
  const [it, setIt] = useState(blank);
  const load = () => {
    api('/admin/categories', { auth: true }).then(setCats);
    api('/admin/menu-items', { auth: true }).then(setItems);
  };
  useEffect(load, []);

  const addCat = async (e) => {
    e.preventDefault();
    await api('/admin/categories', { method: 'POST', body: cat, auth: true });
    setCat({ name: '', name_mr: '' });
    load();
  };
  const addItem = async (e) => {
    e.preventDefault();
    await api('/admin/menu-items', { method: 'POST', auth: true, body: { ...it, category_id: it.category_id || null } });
    setIt(blank);
    load();
  };
  const toggle = async (i) => {
    await api(`/admin/menu-items/${i.id}`, { method: 'PUT', auth: true, body: { available: i.available ? 0 : 1 } });
    load();
  };
  const del = async (i) => {
    await api(`/admin/menu-items/${i.id}`, { method: 'DELETE', auth: true });
    load();
  };

  return (
    <>
      <h2>Categories</h2>
      <form className="inline" onSubmit={addCat}>
        <input placeholder="Name" value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} required />
        <input placeholder="नाव (Marathi)" value={cat.name_mr} onChange={(e) => setCat({ ...cat, name_mr: e.target.value })} />
        <button className="btn small">Add</button>
      </form>
      <p className="muted">{cats.map((c) => c.name).join(' · ')}</p>
      <h2>Add item</h2>
      <form className="inline" onSubmit={addItem}>
        <input placeholder="Item name" value={it.name} onChange={(e) => setIt({ ...it, name: e.target.value })} required />
        <input placeholder="मराठी नाव" value={it.name_mr} onChange={(e) => setIt({ ...it, name_mr: e.target.value })} />
        <input type="number" min="0" placeholder="Price ₹" value={it.price} onChange={(e) => setIt({ ...it, price: e.target.value })} required />
        <select value={it.category_id} onChange={(e) => setIt({ ...it, category_id: e.target.value })}>
          <option value="">No category</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label><input type="checkbox" checked={it.veg} onChange={(e) => setIt({ ...it, veg: e.target.checked })} /> Veg</label>
        <button className="btn small">Add</button>
      </form>
      <h2>Items</h2>
      {items.map((i) => (
        <div className="card row" key={i.id}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <img className="dish-img sm" src={getDishImage(i)} alt={i.name} />
            <span>
              <span className={`dot ${i.veg ? 'veg' : 'nonveg'}`} style={{ marginRight: 6 }} />
              {i.name} · ₹{i.price}
            </span>
          </span>
          <span className="actions" style={{ marginTop: 0 }}>
            <button className="btn small alt" onClick={() => toggle(i)}>{i.available ? 'Mark sold out' : 'Make available'}</button>
            <button className="btn small danger" onClick={() => del(i)}>Delete</button>
          </span>
        </div>
      ))}
    </>
  );
}

function Tables() {
  const [tables, setTables] = useState([]);
  const [label, setLabel] = useState('');
  const [qr, setQr] = useState(null);
  const load = () => api('/admin/tables', { auth: true }).then(setTables);
  useEffect(load, []);
  const add = async (e) => { e.preventDefault(); await api('/admin/tables', { method: 'POST', body: { label }, auth: true }); setLabel(''); load(); };
  const del = async (t) => { await api(`/admin/tables/${t.id}`, { method: 'DELETE', auth: true }); load(); };
  const show = async (t) => setQr(await api(`/admin/tables/${t.id}/qr`, { auth: true }));

  return (
    <>
      <h2>Tables & QR codes</h2>
      <form className="inline" onSubmit={add}>
        <input placeholder="e.g. Table 06" value={label} onChange={(e) => setLabel(e.target.value)} required />
        <button className="btn small">Add table</button>
      </form>
      {tables.map((t) => (
        <div className="card row" key={t.id}>
          <strong>{t.label}</strong>
          <span className="actions" style={{ marginTop: 0 }}>
            <button className="btn small" onClick={() => show(t)}>View QR</button>
            <button className="btn small danger" onClick={() => del(t)}>Delete</button>
          </span>
        </div>
      ))}
      {qr && (
        <div className="modal" onClick={() => setQr(null)}>
          <div className="card print" onClick={(e) => e.stopPropagation()}>
            <h2>{qr.label}</h2>
            <img src={qr.dataUrl} alt="QR" />
            <p className="muted">Scan to see the menu & order</p>
            <small className="muted">{qr.url}</small>
            <div className="actions">
              <button className="btn small" onClick={() => window.print()}>Print</button>
              <a className="btn small alt" href={qr.dataUrl} download={`${qr.label}.png`}>Download PNG</a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
