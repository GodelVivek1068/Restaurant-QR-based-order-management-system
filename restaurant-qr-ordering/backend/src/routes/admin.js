import { Router } from 'express';
import crypto from 'crypto';
import QRCode from 'qrcode';
import db from '../db.js';
import { auth, role } from '../middleware.js';
import { PUBLIC_URL, STATUSES } from '../config.js';
import { getOrder, emitOrder } from '../orders.js';

const r = Router();
r.use(auth);
const rid = (req) => req.user.rid;
const manage = role('owner', 'manager');

r.get('/me', (req, res) => {
  const restaurant = db.prepare('SELECT id, name, slug, upi_id FROM restaurants WHERE id=?').get(rid(req));
  res.json({ user: req.user, restaurant });
});
r.put('/restaurant', manage, (req, res) => {
  const { name, upi_id } = req.body || {};
  db.prepare('UPDATE restaurants SET name=COALESCE(?,name), upi_id=COALESCE(?,upi_id) WHERE id=?').run(name ?? null, upi_id ?? null, rid(req));
  res.json({ ok: true });
});

// ---- Categories
r.get('/categories', (req, res) => res.json(db.prepare('SELECT * FROM categories WHERE restaurant_id=? ORDER BY sort, id').all(rid(req))));
r.post('/categories', manage, (req, res) => {
  const { name, name_mr, sort = 0 } = req.body || {};
  if (!name) return res.status(400).json({ error: 'name required' });
  const id = db.prepare('INSERT INTO categories (restaurant_id,name,name_mr,sort) VALUES (?,?,?,?)').run(rid(req), name, name_mr || null, sort).lastInsertRowid;
  res.status(201).json(db.prepare('SELECT * FROM categories WHERE id=?').get(id));
});
r.delete('/categories/:id', manage, (req, res) => {
  db.prepare('DELETE FROM categories WHERE id=? AND restaurant_id=?').run(req.params.id, rid(req));
  res.json({ ok: true });
});

// ---- Menu items
r.get('/menu-items', (req, res) => res.json(db.prepare('SELECT * FROM menu_items WHERE restaurant_id=? ORDER BY category_id, id').all(rid(req))));
r.post('/menu-items', manage, (req, res) => {
  const b = req.body || {};
  if (!b.name || !(Number(b.price) >= 0)) return res.status(400).json({ error: 'name and valid price required' });
  const id = db.prepare(`INSERT INTO menu_items (restaurant_id,category_id,name,name_mr,description,price,veg,image_url)
    VALUES (?,?,?,?,?,?,?,?)`).run(rid(req), b.category_id || null, b.name, b.name_mr || null, b.description || null, Number(b.price), b.veg === false || b.veg === 0 ? 0 : 1, b.image_url || null).lastInsertRowid;
  res.status(201).json(db.prepare('SELECT * FROM menu_items WHERE id=?').get(id));
});
r.put('/menu-items/:id', manage, (req, res) => {
  const cur = db.prepare('SELECT * FROM menu_items WHERE id=? AND restaurant_id=?').get(req.params.id, rid(req));
  if (!cur) return res.status(404).json({ error: 'Not found' });
  const b = { ...cur, ...req.body };
  db.prepare(`UPDATE menu_items SET category_id=?, name=?, name_mr=?, description=?, price=?, veg=?, available=?, image_url=? WHERE id=?`)
    .run(b.category_id, b.name, b.name_mr, b.description, Number(b.price), b.veg ? 1 : 0, b.available ? 1 : 0, b.image_url, cur.id);
  res.json(db.prepare('SELECT * FROM menu_items WHERE id=?').get(cur.id));
});
r.delete('/menu-items/:id', manage, (req, res) => {
  db.prepare('DELETE FROM menu_items WHERE id=? AND restaurant_id=?').run(req.params.id, rid(req));
  res.json({ ok: true });
});

// ---- Tables + QR codes
r.get('/tables', (req, res) => res.json(db.prepare('SELECT * FROM tables WHERE restaurant_id=? ORDER BY id').all(rid(req))));
r.post('/tables', manage, (req, res) => {
  const { label } = req.body || {};
  if (!label) return res.status(400).json({ error: 'label required' });
  const token = crypto.randomBytes(9).toString('base64url'); // unguessable, so nobody can spoof other tables
  const id = db.prepare('INSERT INTO tables (restaurant_id,label,token) VALUES (?,?,?)').run(rid(req), label, token).lastInsertRowid;
  res.status(201).json(db.prepare('SELECT * FROM tables WHERE id=?').get(id));
});
r.delete('/tables/:id', manage, (req, res) => {
  db.prepare('DELETE FROM tables WHERE id=? AND restaurant_id=?').run(req.params.id, rid(req));
  res.json({ ok: true });
});
r.get('/tables/:id/qr', async (req, res) => {
  const t = db.prepare('SELECT * FROM tables WHERE id=? AND restaurant_id=?').get(req.params.id, rid(req));
  if (!t) return res.status(404).json({ error: 'Not found' });
  const slug = db.prepare('SELECT slug FROM restaurants WHERE id=?').get(rid(req)).slug;
  const url = `${PUBLIC_URL}/r/${slug}/t/${t.token}`;
  res.json({ label: t.label, url, dataUrl: await QRCode.toDataURL(url, { width: 600, margin: 2 }) });
});

// ---- Orders
r.get('/orders', (req, res) => {
  const active = req.query.scope !== 'all';
  const rows = db.prepare(`SELECT id FROM orders WHERE restaurant_id=? ${active ? "AND status NOT IN ('SERVED','CANCELLED')" : ''}
    ORDER BY id DESC LIMIT 200`).all(rid(req));
  res.json(rows.map((x) => getOrder(x.id)));
});
r.patch('/orders/:id/status', (req, res) => {
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const info = db.prepare('UPDATE orders SET status=? WHERE id=? AND restaurant_id=?').run(status, req.params.id, rid(req));
  if (!info.changes) return res.status(404).json({ error: 'Not found' });
  res.json(emitOrder(req.app.get('io'), Number(req.params.id)));
});
r.patch('/orders/:id/pay', (req, res) => { // waiter/cashier confirms cash or UPI received
  const info = db.prepare("UPDATE orders SET payment_status='PAID' WHERE id=? AND restaurant_id=?").run(req.params.id, rid(req));
  if (!info.changes) return res.status(404).json({ error: 'Not found' });
  res.json(emitOrder(req.app.get('io'), Number(req.params.id)));
});

// ---- Stats (today)
r.get('/stats', (req, res) => {
  const base = "restaurant_id=? AND date(created_at)=date('now') AND status!='CANCELLED'";
  const s = db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(total),0) revenue,
    COALESCE(SUM(CASE WHEN payment_status='PAID' THEN total END),0) collected FROM orders WHERE ${base}`).get(rid(req));
  const top = db.prepare(`SELECT oi.name, SUM(oi.qty) qty FROM order_items oi JOIN orders o ON o.id=oi.order_id
    WHERE o.restaurant_id=? AND date(o.created_at)=date('now') AND o.status!='CANCELLED'
    GROUP BY oi.name ORDER BY qty DESC LIMIT 5`).all(rid(req));
  res.json({ ...s, topItems: top });
});

export default r;
