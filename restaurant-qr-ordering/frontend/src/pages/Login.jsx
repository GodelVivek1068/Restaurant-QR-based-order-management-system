import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';

export default function Login() {
  const nav = useNavigate();
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ email: 'admin@rrbistro.com', password: 'admin123', restaurantName: '', name: '', upiId: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr('');
    try {
      const d = await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: f });
      localStorage.setItem('token', d.token);
      nav('/admin');
    } catch (e2) {
      setErr(e2.message);
    }
  }

  return (
    <div className="page narrow">
      <h1>{mode === 'login' ? 'Restaurant login' : 'Register your restaurant'}</h1>
      <form className="card form" onSubmit={submit}>
        {mode === 'register' && (
          <>
            <input placeholder="Restaurant name" value={f.restaurantName} onChange={set('restaurantName')} required />
            <input placeholder="Your name" value={f.name} onChange={set('name')} />
            <input placeholder="UPI ID (optional, e.g. shop@upi)" value={f.upiId} onChange={set('upiId')} />
          </>
        )}
        <input type="email" placeholder="Email" value={f.email} onChange={set('email')} required />
        <input type="password" placeholder="Password" value={f.password} onChange={set('password')} required />
        {err && <p className="error">{err}</p>}
        <button className="btn">{mode === 'login' ? 'Login' : 'Create account'}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'New restaurant? Register' : 'Already registered? Login'}
        </button>
      </form>
    </div>
  );
}
