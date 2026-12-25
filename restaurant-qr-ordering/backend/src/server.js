import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'http';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { PORT, JWT_SECRET } from './config.js';
import './db.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import adminRoutes from './routes/admin.js';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.set('io', io);
app.use(cors());
app.use(express.json());

io.on('connection', (socket) => {
  // Customer tracking page joins a room keyed by the unguessable public order id
  socket.on('join:order', (publicId) => socket.join(`order:${publicId}`));
  // Staff dashboard joins their restaurant room (JWT required)
  socket.on('join:staff', (token) => {
    try { socket.join(`restaurant:${jwt.verify(token, JWT_SECRET).rid}`); } catch { /* ignore */ }
  });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built frontend in production (single deployable)
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

server.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
