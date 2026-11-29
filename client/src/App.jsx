import { useState, useEffect } from 'react';

const API = import.meta.env.DEV ? 'http://localhost:4000/api' : '/api';
const call = async (path, method = 'GET', body) => {
  const r = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.token || '') },
    body: body && JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Something went wrong');
  return data;
};
const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);

const page = { maxWidth: 720, margin: '0 auto', padding: 16, fontFamily: 'system-ui' };
const box = { maxWidth: 440, margin: '24px auto', padding: 16, fontFamily: 'system-ui', display: 'grid', gap: 10 };
const input = { padding: 10, fontSize: 16, minHeight: 44, border: '1px solid #aaa', borderRadius: 6, boxSizing: 'border-box' };
const btn = { padding: 10, fontSize: 16, minHeight: 44, border: 0, borderRadius: 6, background: '#1f3a5f', color: '#fff', cursor: 'pointer' };
const link = { ...btn, background: 'none', color: '#1f3a5f' };

function AuthForm({ onDone }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({});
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

function ListField({ label, value, onChange }) {
  const [text, setText] = useState((value || []).join(', '));
  return (
    <label>{label}
      <input style={{ ...input, width: '100%' }} value={text}
        onChange={(e) => { setText(e.target.value); onChange(list(e.target.value)); }} />
    </label>
  );
}

function Seniors() {
  const [f, setF] = useState({ q: '', batch: '', domain: '', company: '', role: '' });
  const [opts, setOpts] = useState({ batches: [], domains: [] });
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => { call('/seniors/options').then(setOpts).catch(() => {}); }, []);
  const [rec, setRec] = useState(null);
  useEffect(() => { call('/seniors/recommended').then(setRec).catch(() => {}); }, []);
  useEffect(() => {
    const t = setTimeout(() => {   // wait 300ms after typing stops
      call('/seniors?' + new URLSearchParams(f)).then((d) => { setRows(d); setErr(''); }).catch((e) => setErr(e.message));
    }, 300);
    return () => clearTimeout(t);
  }, [f]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const url = (u) => (/^https?:/i.test(u) ? u : 'https://' + u);

  return (
    <div>
      {rec && (
        <div style={{ background: '#f3f7fc', border: '1px solid #c5d5ea', borderRadius: 8, padding: 14, marginBottom: 20 }}>
          <h2 style={{ marginTop: 0 }}>Recommended for you</h2>
          {rec.empty && <p style={{ margin: 0 }}>Add your target companies and preferred roles in <b>My profile</b> to get recommendations.</p>}
          {!rec.empty && rec.rows.length === 0 && <p style={{ margin: 0 }}>No seniors match your targets yet. Try broader roles or more companies.</p>}
          <div style={{ display: 'grid', gap: 10 }}>
            {rec.rows.map((s) => (
              <div key={s.id} style={{ background: '#fff', border: '1px solid #ccc', borderRadius: 8, padding: 12, overflowWrap: 'anywhere' }}>
                <strong>{s.name}</strong> <span style={{ color: '#666' }}>{s.batch}</span>
                <ul style={{ margin: '6px 0', paddingLeft: 20, color: '#2a7a2a' }}>{s.why.map((w) => <li key={w}>{w}</li>)}</ul>
                {s.linkedin_url && <a href={url(s.linkedin_url)} target="_blank" rel="noreferrer" style={{ display: 'inline-block', padding: '10px 0' }}>Connect on LinkedIn</a>}
              </div>
            ))}
          </div>
        </div>
      )}
      <h2>Find seniors</h2>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
        <input style={input} placeholder="Search name, company, role" onChange={set('q')} />
        <input style={input} placeholder="Company (e.g. ITC)" onChange={set('company')} />
        <input style={input} placeholder="Internship role" onChange={set('role')} />
        <select style={input} onChange={set('batch')}>
          <option value="">All batches</option>{opts.batches.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select style={input} onChange={set('domain')}>
          <option value="">All pre-MBA domains</option>{opts.domains.map((d) => <option key={d}>{d}</option>)}
        </select>
      </div>
      {err && <p style={{ color: 'crimson' }}>{err}</p>}
      <p style={{ color: '#666' }}>{rows.length} senior{rows.length === 1 ? '' : 's'} found</p>
      <div style={{ display: 'grid', gap: 12 }}>
        {rows.map((s) => (
          <div key={s.id} style={{ border: '1px solid #ccc', borderRadius: 8, padding: 14, overflowWrap: 'anywhere' }}>
            <strong style={{ fontSize: 17 }}>{s.name}</strong> <span style={{ color: '#666' }}>{s.batch}</span>
            {s.mentoring === 'Maybe' && <span style={{ color: '#a56a00', marginLeft: 8 }}>Availability varies</span>}
            <div>Summer internship: {s.intern_company || '-'}{s.intern_role && ` (${s.intern_role})`}</div>
            <div style={{ color: '#444' }}>
              Before MBA: {s.premba_company ? `${s.premba_company}, ` : ''}{s.premba_domain || '-'}
              {Number(s.premba_years) > 0 && ` · ${Number(s.premba_years)} yrs`}
            </div>
            {s.linkedin_url && <a href={url(s.linkedin_url)} target="_blank" rel="noreferrer" style={{ display: 'inline-block', padding: '10px 0' }}>Connect on LinkedIn</a>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Profile() {
  const [p, setP] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { call('/profile').then(setP).catch(() => {}); }, []);
  if (!p) return <p>Loading…</p>;
  const upd = (k, v) => setP((prev) => ({ ...prev, [k]: v }));
  const updExp = (i, k, v) => upd('experiences', p.experiences.map((e, j) => (j === i ? { ...e, [k]: v } : e)));
  const save = async () => {
    const clean = { ...p, experiences: p.experiences.filter((e) => e.company.trim()) };
    try { await call('/profile', 'PUT', clean); setP(clean); setMsg('Saved.'); } catch (e) { setMsg(e.message); }
  };
  return (
    <div style={{ ...box, margin: '0 auto', padding: 0 }}>
      <h2>{p.name}</h2>
      <ListField label="Companies you're targeting (comma separated)" value={p.target_companies} onChange={(v) => upd('target_companies', v)} />
      <ListField label="Preferred job roles (comma separated)" value={p.preferred_roles} onChange={(v) => upd('preferred_roles', v)} />
      <ListField label="Skills (comma separated)" value={p.skills} onChange={(v) => upd('skills', v)} />
      <label>Short bio
        <textarea style={{ ...input, width: '100%' }} rows={3} value={p.bio || ''} onChange={(e) => upd('bio', e.target.value)} /></label>
      <h3>Work and internship experience</h3>
      {p.experiences.map((e, i) => (
        <div key={i} style={{ display: 'grid', gap: 6, gridTemplateColumns: '1fr 1fr' }}>
          <select style={input} value={e.kind} onChange={(x) => updExp(i, 'kind', x.target.value)}>
            <option value="internship">Internship</option><option value="work">Work</option>
          </select>
          <input style={input} placeholder="Company" value={e.company} onChange={(x) => updExp(i, 'company', x.target.value)} />
          <input style={input} placeholder="Role" value={e.role} onChange={(x) => updExp(i, 'role', x.target.value)} />
          <input style={input} type="number" placeholder="Months" value={e.months} onChange={(x) => updExp(i, 'months', +x.target.value)} />
          <button style={{ ...link, gridColumn: '1 / -1', color: 'crimson', padding: 4 }}
            onClick={() => upd('experiences', p.experiences.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button style={{ ...btn, background: '#555' }}
        onClick={() => upd('experiences', [...p.experiences, { kind: 'internship', company: '', role: '', months: 0 }])}>+ Add experience</button>
      <button style={btn} onClick={save}>Save profile</button>
      {msg && <p style={{ margin: 0 }}>{msg}</p>}
    </div>
  );
}

function Cases() {
  const [f, setF] = useState({ q: '', year: '' });
  const [years, setYears] = useState([]);
  const [rows, setRows] = useState([]);
  useEffect(() => { call('/cases/options').then((d) => setYears(d.years)).catch(() => {}); }, []);
  useEffect(() => {
    const t = setTimeout(() => { call('/cases?' + new URLSearchParams(f)).then(setRows).catch(() => {}); }, 300);
    return () => clearTimeout(t);
  }, [f]);
  const url = (u) => (/^https?:/i.test(u) ? u : 'https://' + u);
  return (
    <div>
      <h2>Case competition winners</h2>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
        <input style={input} placeholder="Search competition, organiser or team member" onChange={(e) => setF({ ...f, q: e.target.value })} />
        <select style={input} onChange={(e) => setF({ ...f, year: e.target.value })}>
          <option value="">All years</option>{years.map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>
      <p style={{ color: '#666' }}>{rows.length} result{rows.length === 1 ? '' : 's'}</p>
      <div style={{ display: 'grid', gap: 12 }}>
        {rows.map((c) => (
          <div key={c.id} style={{ border: '1px solid #ccc', borderRadius: 8, padding: 14, overflowWrap: 'anywhere' }}>
            <strong style={{ fontSize: 17 }}>{c.competition}</strong> <span style={{ color: '#666' }}>{c.year}</span>
            {c.position && <span style={{ color: '#2a7a2a', marginLeft: 8 }}>{c.position}</span>}
            {c.organiser && <div style={{ color: '#444' }}>Organised by {c.organiser}</div>}
            {c.team_members && <div>Team: {c.team_members}</div>}
            {c.approach && <div style={{ color: '#444', marginTop: 4 }}>{c.approach}</div>}
            {c.link && <a href={url(c.link)} target="_blank" rel="noreferrer" style={{ display: 'inline-block', padding: '10px 0' }}>View deck / post</a>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(!!localStorage.token);
  const [tab, setTab] = useState('find');
  const logout = () => { localStorage.removeItem('token'); setLoggedIn(false); };
  if (!loggedIn) return <AuthForm onDone={() => setLoggedIn(true)} />;
  return (
    <div style={page}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        <button style={tab === 'find' ? btn : { ...btn, background: '#999' }} onClick={() => setTab('find')}>Find seniors</button>
        <button style={tab === 'me' ? btn : { ...btn, background: '#999' }} onClick={() => setTab('me')}>My profile</button>
        <button style={tab === 'cases' ? btn : { ...btn, background: '#999' }} onClick={() => setTab('cases')}>Case winners</button>
        <button style={{ ...link, marginLeft: 'auto' }} onClick={logout}>Log out</button>
      </div>
      {tab === 'find' ? <Seniors /> : tab === 'cases' ? <Cases /> : <Profile />}
    </div>
  );
}
