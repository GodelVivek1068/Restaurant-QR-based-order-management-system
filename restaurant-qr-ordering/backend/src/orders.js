import db from './db.js';

export function getOrder(id) {
  const o = db.prepare(`SELECT o.*, t.label AS table_label, r.name AS restaurant_name, r.upi_id
    FROM orders o LEFT JOIN tables t ON t.id=o.table_id JOIN restaurants r ON r.id=o.restaurant_id
    WHERE o.id=?`).get(id);
  if (!o) return null;
  o.items = db.prepare('SELECT name, price, qty, note FROM order_items WHERE order_id=?').all(id);
  return o;
}

export function upiLink(o) {
  if (o.payment_method !== 'UPI' || !o.upi_id) return null;
  const q = new URLSearchParams({ pa: o.upi_id, pn: o.restaurant_name, am: o.total.toFixed(2), cu: 'INR', tn: `Order ${o.public_id.slice(0, 6)}` });
  return `upi://pay?${q.toString()}`;
}

// Push the latest order state to staff dashboards and to the customer's tracking page
export function emitOrder(io, id) {
  const o = getOrder(id);
  if (!o) return;
  io.to(`restaurant:${o.restaurant_id}`).emit('order:update', o);
  io.to(`order:${o.public_id}`).emit('order:update', publicView(o));
  return o;
}

export function publicView(o) {
  return {
    publicId: o.public_id, status: o.status, paymentMethod: o.payment_method,
    paymentStatus: o.payment_status, total: o.total, tableLabel: o.table_label,
    restaurantName: o.restaurant_name, items: o.items, createdAt: o.created_at, upiLink: upiLink(o),
  };
}
