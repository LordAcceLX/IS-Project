import { useState, useEffect } from 'react';

const API = 'http://localhost:4000/api';
const call = async (path, method = 'GET', body) => {
  const r = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json',
               Authorization: 'Bearer ' + (localStorage.token || '') },
    body: body && JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Something went wrong');
  return data;
};
const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);

const box = { maxWidth: 440, margin: '40px auto', padding: 24, fontFamily: 'system-ui', display: 'grid', gap: 10 };
const input = { padding: 10, fontSize: 15, border: '1px solid #aaa', borderRadius: 6, boxSizing: 'border-box' };
const btn = { padding: 10, fontSize: 15, border: 0, borderRadius: 6, background: '#1f3a5f', color: '#fff', cursor: 'pointer' };
const link = { ...btn, background: 'none', color: '#1f3a5f' };

function AuthForm({ onDone }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ role: 'junior' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    try {
      const d = await call(mode === 'login' ? '/login' : '/register', 'POST', f);
      localStorage.token = d.token;
      onDone();
    } catch (e) { setErr(e.message); }
  };
  return (
    <div style={box}>
      <h2>{mode === 'login' ? 'Log in' : 'Create account'}</h2>
      {mode === 'register' && <>
        <input style={input} placeholder="Full name" onChange={set('name')} />
        <input style={input} placeholder="Batch (e.g. PGP 2026-28)" onChange={set('batch')} />
        <select style={input} value={f.role} onChange={set('role')}>
          <option value="junior">I'm a junior</option>
          <option value="senior">I'm a senior</option>
        </select>
      </>}
      <input style={input} placeholder="College email" onChange={set('email')} />
      <input style={input} type="password" placeholder="Password (8+ characters)" onChange={set('password')} />
      {err && <p style={{ color: 'crimson', margin: 0 }}>{err}</p>}
      <button style={btn} onClick={submit}>{mode === 'login' ? 'Log in' : 'Sign up'}</button>
      <button style={link} onClick={() => { setErr(''); setMode(mode === 'login' ? 'register' : 'login'); }}>
        {mode === 'login' ? 'New here? Create an account' : 'Have an account? Log in'}
      </button>
    </div>
  );
}

// Keeps exactly what the user types (including commas) and converts to a list behind the scenes
function ListField({ label, value, onChange }) {
  const [text, setText] = useState((value || []).join(', '));
  return (
    <label>{label}
      <input style={{ ...input, width: '100%' }} value={text}
        onChange={(e) => { setText(e.target.value); onChange(list(e.target.value)); }} />
    </label>
  );
}

function Profile({ onLogout }) {
  const [p, setP] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { call('/profile').then(setP).catch(onLogout); }, []);
  if (!p) return <p style={box}>Loading…</p>;

  const upd = (k, v) => setP((prev) => ({ ...prev, [k]: v }));
  const updExp = (i, k, v) => upd('experiences', p.experiences.map((e, j) => (j === i ? { ...e, [k]: v } : e)));
  const save = async () => {
    try { await call('/profile', 'PUT', p); setMsg('Saved.'); } catch (e) { setMsg(e.message); }
  };

  return (
    <div style={box}>
      <h2>{p.name} <small style={{ color: '#666' }}>({p.role})</small></h2>
      <ListField label="Companies you're targeting (comma separated)" value={p.target_companies} onChange={(v) => upd('target_companies', v)} />
      <ListField label="Preferred job roles (comma separated)" value={p.preferred_roles} onChange={(v) => upd('preferred_roles', v)} />
      <ListField label="Skills (comma separated)" value={p.skills} onChange={(v) => upd('skills', v)} />
      <label>Short bio
        <textarea style={{ ...input, width: '100%' }} rows={3} value={p.bio || ''}
          onChange={(e) => upd('bio', e.target.value)} /></label>

      <h3>Work and internship experience</h3>
      {p.experiences.map((e, i) => (
        <div key={i} style={{ display: 'grid', gap: 6, gridTemplateColumns: '1fr 1fr' }}>
          <select style={input} value={e.kind} onChange={(x) => updExp(i, 'kind', x.target.value)}>
            <option value="internship">Internship</option><option value="work">Work</option>
          </select>
          <input style={input} placeholder="Company" value={e.company} onChange={(x) => updExp(i, 'company', x.target.value)} />
          <input style={input} placeholder="Role" value={e.role} onChange={(x) => updExp(i, 'role', x.target.value)} />
          <input style={input} type="number" placeholder="Months" value={e.months} onChange={(x) => updExp(i, 'months', +x.target.value)} />
        </div>
      ))}
      <button style={{ ...btn, background: '#555' }}
        onClick={() => upd('experiences', [...p.experiences, { kind: 'internship', company: '', role: '', months: 0 }])}>
        + Add experience
      </button>
      <button style={btn} onClick={save}>Save profile</button>
      {msg && <p style={{ margin: 0 }}>{msg}</p>}
      <button style={link} onClick={onLogout}>Log out</button>
    </div>
  );
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(!!localStorage.token);
  const logout = () => { localStorage.removeItem('token'); setLoggedIn(false); };
  return loggedIn ? <Profile onLogout={logout} /> : <AuthForm onDone={() => setLoggedIn(true)} />;
}
