import { useState, useEffect } from 'react';
import './styles.css';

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
const url = (u) => (/^https?:/i.test(u) ? u : 'https://' + u);
const initials = (n) => (n || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const TONES = ['#1b2a49', '#e07a1f', '#2f7d6d', '#7a4fa3', '#b5483a'];
const tone = (n) => TONES[[...(n || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
const Chip = ({ kind = '', children }) => <span className={'chip ' + kind}>{children}</span>;

function useTheme() {
  const [t, setT] = useState(() => localStorage.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => { document.documentElement.dataset.theme = t; localStorage.theme = t; }, [t]);
  return { t, toggle: () => setT(t === 'dark' ? 'light' : 'dark') };
}
const ThemeBtn = ({ theme }) => (
  <button className="theme" onClick={theme.toggle} aria-label="Switch light or dark mode" title="Switch light or dark mode">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {theme.t === 'dark'
        ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
        : <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />}
    </svg>
  </button>
);


function Head({ title, sub }) {
  return <div><h1>{title}</h1><p className="sub">{sub}</p></div>;
}

function SeniorCard({ s }) {
  return (
    <div className="card senior">
      <div className="avatar" style={{ background: tone(s.name) }}>{initials(s.name)}</div>
      <div className="body">
        <div className="name">{s.name} <span className="muted small">{s.batch}</span></div>
        <div className="chips">
          {s.intern_company && <Chip kind="accent">{s.intern_company}</Chip>}
          {s.intern_role && <Chip>{s.intern_role}</Chip>}
          {s.mentoring === 'Maybe' && <Chip kind="warn">Availability varies</Chip>}
        </div>
        <div className="muted small">
          Before MBA: {s.premba_company ? `${s.premba_company}, ` : ''}{s.premba_domain || '-'}
          {Number(s.premba_years) > 0 && ` · ${Number(s.premba_years)} yrs`}
        </div>
        {s.why && <ul className="why">{s.why.map((w) => <li key={w}>{w}</li>)}</ul>}
        {s.linkedin_url && <a className="btn ghost" href={url(s.linkedin_url)} target="_blank" rel="noreferrer">Connect on LinkedIn</a>}
      </div>
    </div>
  );
}

function AuthForm({ onDone, theme }) {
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
    <div className="auth">
      <div className="auth-theme"><ThemeBtn theme={theme} /></div>
      <div className="card stack">
        <div className="brand"><span className="mark">SC</span>Senior Connect</div>
        <p className="muted" style={{ margin: 0 }}>Find seniors who have been where you want to go.</p>
        <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
        {mode === 'register' && <>
          <input placeholder="Full name" onChange={set('name')} />
          <input placeholder="Batch (e.g. PGP 2026-28)" onChange={set('batch')} />
        </>}
        <input placeholder="College email" onChange={set('email')} />
        <input type="password" placeholder="Password (8+ characters)" onChange={set('password')} />
        {err && <p className="err">{err}</p>}
        <button className="btn navy" style={{ width: '100%' }} onClick={submit}>{mode === 'login' ? 'Log in' : 'Sign up'}</button>
        <button className="btn plain" style={{ width: '100%' }} onClick={() => { setErr(''); setMode(mode === 'login' ? 'register' : 'login'); }}>
          {mode === 'login' ? 'New here? Create an account' : 'Have an account? Log in'}
        </button>
      </div>
    </div>
  );
}

function ListField({ label, value, onChange }) {
  const [text, setText] = useState((value || []).join(', '));
  return (
    <div>
      <label>{label}</label>
      <input value={text} onChange={(e) => { setText(e.target.value); onChange(list(e.target.value)); }} />
      {(value || []).length > 0 && <div className="chips">{value.map((v) => <Chip key={v}>{v}</Chip>)}</div>}
    </div>
  );
}

const NO_FILTERS = { q: '', batch: '', domain: '', company: '', role: '' };
function Seniors() {
  const [f, setF] = useState(NO_FILTERS);
  const [opts, setOpts] = useState({ batches: [], domains: [] });
  const [rows, setRows] = useState([]);
  const [rec, setRec] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { call('/seniors/options').then(setOpts).catch(() => {}); }, []);
  useEffect(() => { call('/seniors/recommended').then(setRec).catch(() => {}); }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      call('/seniors?' + new URLSearchParams(f)).then((d) => { setRows(d); setErr(''); }).catch((e) => setErr(e.message));
    }, 300);
    return () => clearTimeout(t);
  }, [f]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const filtered = Object.values(f).some(Boolean);

  return (
    <div>
      <Head title="Find seniors" sub="Learn from people one year ahead of you." />
      {rec && (
        <div className="rec">
          <h2>Recommended for you</h2>
          {rec.empty && <p className="muted" style={{ margin: 0 }}>Add your target companies and preferred roles in <b>My profile</b> to get matches.</p>}
          {!rec.empty && rec.rows.length === 0 && <p className="muted" style={{ margin: 0 }}>No seniors match your targets yet. Try broader roles or more companies.</p>}
          <div className="grid">{rec.rows.map((s) => <SeniorCard key={s.id} s={s} />)}</div>
        </div>
      )}
      <h2>Everyone</h2>
      <div className="filters">
        <input placeholder="Search by name" value={f.q} onChange={set('q')} />
        <input placeholder="Company (internship or previous)" value={f.company} onChange={set('company')} />
        <input placeholder="Internship role" value={f.role} onChange={set('role')} />
        <select value={f.batch} onChange={set('batch')}>
          <option value="">All batches</option>{opts.batches.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select value={f.domain} onChange={set('domain')}>
          <option value="">All pre-MBA domains</option>{opts.domains.map((d) => <option key={d}>{d}</option>)}
        </select>
        {filtered && <button className="btn plain" onClick={() => setF(NO_FILTERS)}>Clear filters</button>}
      </div>
      {err && <p className="err">{err}</p>}
      <div className="count">{rows.length} senior{rows.length === 1 ? '' : 's'} found</div>
      <div className="grid">{rows.map((s) => <SeniorCard key={s.id} s={s} />)}</div>
      {rows.length === 0 && !err && <div className="empty">No one matches those filters. Try clearing one.</div>}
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
  return (
    <div>
      <Head title="Case winners" sub="Past winners and how they cracked it." />
      <div className="filters">
        <input placeholder="Search competition, organiser or team member" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <select value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })}>
          <option value="">All years</option>{years.map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>
      <div className="count">{rows.length} result{rows.length === 1 ? '' : 's'}</div>
      <div className="grid">
        {rows.map((c) => (
          <div key={c.id} className="card">
            <h3>{c.competition}</h3>
            <div className="chips">
              {c.year && <Chip>{c.year}</Chip>}
              {c.position && <Chip kind={/winner/i.test(c.position) ? 'win' : ''}>{c.position}</Chip>}
              {c.organiser && <Chip>{c.organiser}</Chip>}
            </div>
            {c.team_members && <div className="small"><b>Team:</b> {c.team_members}</div>}
            {c.approach && <div className="muted small" style={{ marginTop: 6 }}>{c.approach}</div>}
            {c.link && <a className="btn ghost" style={{ marginTop: 10 }} href={url(c.link)} target="_blank" rel="noreferrer">View deck / post</a>}
          </div>
        ))}
      </div>
      {rows.length === 0 && <div className="empty">No case wins found.</div>}
    </div>
  );
}

function Profile() {
  const [p, setP] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { call('/profile').then(setP).catch(() => {}); }, []);
  if (!p) return <p className="muted">Loading…</p>;
  const upd = (k, v) => setP((prev) => ({ ...prev, [k]: v }));
  const updExp = (i, k, v) => upd('experiences', p.experiences.map((e, j) => (j === i ? { ...e, [k]: v } : e)));
  const save = async () => {
    const clean = { ...p, experiences: p.experiences.filter((e) => e.company.trim()) };
    try { await call('/profile', 'PUT', clean); setP(clean); setMsg('Saved.'); } catch (e) { setMsg(e.message); }
  };
  return (
    <div>
      <Head title={p.name} sub="Your targets power the recommendations on the Find seniors page." />
      <div className="card form" style={{ marginTop: 18 }}>
        <ListField label="Companies you're targeting (comma separated)" value={p.target_companies} onChange={(v) => upd('target_companies', v)} />
        <ListField label="Preferred job roles (comma separated)" value={p.preferred_roles} onChange={(v) => upd('preferred_roles', v)} />
        <ListField label="Skills (comma separated)" value={p.skills} onChange={(v) => upd('skills', v)} />
        <label>Short bio</label>
        <textarea rows={3} value={p.bio || ''} onChange={(e) => upd('bio', e.target.value)} />
        <h3 style={{ marginTop: 22 }}>Work and internship experience</h3>
        {p.experiences.map((e, i) => (
          <div key={i} className="exp">
            <select value={e.kind} onChange={(x) => updExp(i, 'kind', x.target.value)}>
              <option value="internship">Internship</option><option value="work">Work</option>
            </select>
            <input placeholder="Company" value={e.company} onChange={(x) => updExp(i, 'company', x.target.value)} />
            <input placeholder="Role" value={e.role} onChange={(x) => updExp(i, 'role', x.target.value)} />
            <input type="number" placeholder="Months" value={e.months} onChange={(x) => updExp(i, 'months', +x.target.value)} />
            <button className="btn danger" onClick={() => upd('experiences', p.experiences.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <div className="actions">
          <button className="btn ghost" onClick={() => upd('experiences', [...p.experiences, { kind: 'internship', company: '', role: '', months: 0 }])}>+ Add experience</button>
          <button className="btn" onClick={save}>Save profile</button>
          {msg && <p className="muted small" style={{ margin: 0 }}>{msg}</p>}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const theme = useTheme();
  const [loggedIn, setLoggedIn] = useState(!!localStorage.token);
  const [tab, setTab] = useState('find');
  const logout = () => { localStorage.removeItem('token'); setLoggedIn(false); };
  if (!loggedIn) return <AuthForm onDone={() => setLoggedIn(true)} theme={theme} />;
  const tabs = [['find', 'Find seniors'], ['cases', 'Case winners'], ['me', 'My profile']];
  return (
    <>
      <header className="top"><div className="top-in">
        <div className="brand"><span className="mark">SC</span>Senior Connect</div>
        <nav className="nav">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
        <ThemeBtn theme={theme} />
        <button className="logout" onClick={logout}>Log out</button>
      </div></header>
      <main className="wrap">{tab === 'find' ? <Seniors /> : tab === 'cases' ? <Cases /> : <Profile />}</main>
    </>
  );
}
