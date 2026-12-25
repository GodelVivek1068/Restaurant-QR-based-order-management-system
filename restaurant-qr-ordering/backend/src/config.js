export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
export const PUBLIC_URL = (process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, '');
export const PORT = process.env.PORT || 4000;
export const STATUSES = ['RECEIVED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'];
