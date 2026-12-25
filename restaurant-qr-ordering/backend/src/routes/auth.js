import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from '../db.js';
import { JWT_SECRET } from '../config.js';

const r = Router();
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const sign = (u) => jwt.sign({ id: u.id, rid: u.restaurant_id, role: u.role, name: u.name }, JWT_SECRET, { expiresIn: '7d' });

// Register a new restaurant + owner account
r.post('/register', (req, res) => {
  const { restaurantName, slug, name, email, password, upiId } = req.body || {};
  if (!restaurantName || !email || !password || password.length < 6)
    return res.status(400).json({ error: 'restaurantName, email and password (min 6 chars) are required' });
  const s = slugify(slug || restaurantName);
  if (db.prepare('SELECT 1 FROM restaurants WHERE slug=?').get(s)) return res.status(409).json({ error: 'Slug already taken' });
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return res.status(409).json({ error: 'Email already registered' });
  const tx = db.transaction(() => {
    const rid = db.prepare('INSERT INTO restaurants (name, slug, upi_id) VALUES (?,?,?)').run(restaurantName, s, upiId || null).lastInsertRowid;
    const uid = db.prepare('INSERT INTO users (restaurant_id,name,email,password_hash,role) VALUES (?,?,?,?,?)')
      .run(rid, name || 'Owner', email, bcrypt.hashSync(password, 10), 'owner').lastInsertRowid;
    return db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  });
  const u = tx();
  res.status(201).json({ token: sign(u), user: { name: u.name, role: u.role }, slug: s });
});

r.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email || '');
  if (!u || !bcrypt.compareSync(password || '', u.password_hash)) return res.status(401).json({ error: 'Invalid email or password' });
  res.json({ token: sign(u), user: { name: u.name, role: u.role } });
});

export default r;
