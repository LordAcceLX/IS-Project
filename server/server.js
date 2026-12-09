import 'dotenv/config';
import express from 'express';
import 'express-async-errors';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import crypto from 'crypto';
import { sendMail } from './mailer.js';
import { syncAll, maybeNotify } from './sync.js';
import path from 'path';
import { fileURLToPath } from 'url';
import { clean } from './aliases.js';
import { SCHEMA } from './schema.js';
import { importSeniors, importCases } from './importers.js';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false });
const app = express();
app.use(cors(), express.json());

const sign = (u) => jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const auth = (req, res, next) => {
  try {
    req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Please log in again.' }); }
};

// SIGN UP (juniors only)
app.post('/api/register', async (req, res) => {
  const { name, email, password, batch } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'Fill in all fields.' });
  if (!email.endsWith('@' + process.env.ALLOWED_DOMAIN))
    return res.status(400).json({ error: `Use your @${process.env.ALLOWED_DOMAIN} email.` });
  if (password.length < 8) return res.status(400).json({ error: 'Password needs 8+ characters.' });
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await db.query(
      `INSERT INTO users (name,email,password_hash,role,batch) VALUES ($1,$2,$3,'junior',$4) RETURNING id,name`,
      [name, email.toLowerCase(), hash, batch]);
    await db.query('INSERT INTO profiles (user_id) VALUES ($1)', [rows[0].id]);
    res.json({ token: sign(rows[0]), user: rows[0] });
  } catch (e) {
    res.status(e.code === '23505' ? 409 : 500)
       .json({ error: e.code === '23505' ? 'Email already registered.' : 'Server error.' });
  }
});

// LOG IN
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const { rows } = await db.query('SELECT * FROM users WHERE email=$1', [(email || '').toLowerCase()]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(password || '', u.password_hash)))
    return res.status(401).json({ error: 'Wrong email or password.' });
  res.json({ token: sign(u), user: { id: u.id, name: u.name } });
});

// MY PROFILE
app.get('/api/profile', auth, async (req, res) => {
  const id = req.user.id;
  const u = await db.query('SELECT name,email,role,batch,notify FROM users WHERE id=$1', [id]);
  const p = await db.query('SELECT * FROM profiles WHERE user_id=$1', [id]);
  const x = await db.query('SELECT kind,company,role,months FROM experiences WHERE user_id=$1', [id]);
  res.json({ ...u.rows[0], ...p.rows[0], experiences: x.rows });
});

app.put('/api/profile', auth, async (req, res) => {
  const { target_companies = [], preferred_roles = [], skills = [], bio = '', experiences = [], notify = false } = req.body;
  const id = req.user.id, c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query(`UPDATE profiles SET target_companies=$2, preferred_roles=$3, skills=$4, bio=$5
                   WHERE user_id=$1`, [id, target_companies, preferred_roles, skills, bio]);
    await c.query('UPDATE users SET notify=$2 WHERE id=$1', [id, !!notify]);
    await c.query('DELETE FROM experiences WHERE user_id=$1', [id]);
    for (const e of experiences)
      await c.query('INSERT INTO experiences (user_id,kind,company,role,months) VALUES ($1,$2,$3,$4,$5)',
        [id, e.kind, e.company, e.role, e.months || 0]);
    await c.query('COMMIT');
    res.json({ ok: true });
  } catch { await c.query('ROLLBACK'); res.status(500).json({ error: 'Could not save.' }); }
  finally { c.release(); }
});

// DROPDOWN OPTIONS for the filters
app.get('/api/seniors/options', auth, async (req, res) => {
  const b = await db.query(`SELECT DISTINCT batch FROM seniors WHERE mentoring<>'No' AND batch<>'' ORDER BY batch`);
  const d = await db.query(`SELECT DISTINCT premba_domain FROM seniors WHERE mentoring<>'No' AND premba_domain<>'' ORDER BY 1`);
  res.json({ batches: b.rows.map((r) => r.batch), domains: d.rows.map((r) => r.premba_domain) });
});

// RECOMMENDED SENIORS for the logged-in junior (simple overlap scoring)
app.get('/api/seniors/recommended', auth, async (req, res) => {
  const p = (await db.query('SELECT target_companies, preferred_roles FROM profiles WHERE user_id=$1', [req.user.id])).rows[0] || {};
  const targets = (p.target_companies || []).map((c) => clean(c).toLowerCase());
  const roles = (p.preferred_roles || []).map((r) => r.toLowerCase());
  const hasT = (c) => { const x = (c || '').toLowerCase(); return x.length > 2 && targets.some((t) => t.length > 2 && (x.includes(t) || t.includes(x))); };
  if (!targets.length && !roles.length) return res.json({ empty: true, rows: [] });
  const { rows } = await db.query(
    `SELECT id,name,batch,premba_domain,premba_company,premba_years,intern_company,intern_role,mentoring,linkedin_url
     FROM seniors WHERE mentoring <> 'No'`);
  const scored = rows.map((s) => {
    let score = 0; const why = [];
    if (hasT(s.intern_company)) {
      score += 3; why.push(`Interned at ${s.intern_company}, one of your target companies`);
    }
    const role = (s.intern_role || '').toLowerCase();
    const hit = roles.find((r) => role && (role.includes(r) || r.includes(role)));
    if (hit) { score += 2; why.push(`Internship role (${s.intern_role}) matches your interest in ${hit}`); }
    if (hasT(s.premba_company)) {
      score += 1; why.push(`Worked at ${s.premba_company} before the MBA`);
    }
    return { ...s, score, why };
  }).filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 6);
  res.json({ empty: false, rows: scored });
});

// SEARCH SENIORS (seniors who said "No" to mentoring are never shown)
app.get('/api/seniors', auth, async (req, res) => {
  const { q = '', batch = '', domain = '', company = '', role = '' } = req.query;
  const like = (s) => `%${s}%`;
  const { rows } = await db.query(
    `SELECT id,name,batch,premba_domain,premba_company,premba_years,intern_company,intern_role,mentoring,linkedin_url
     FROM seniors
     WHERE mentoring <> 'No'
       AND ($1 = '' OR batch = $1)
       AND ($2 = '' OR premba_domain = $2)
       AND ($3 = '' OR intern_company ILIKE $4 OR premba_company ILIKE $4)
       AND ($5 = '' OR intern_role ILIKE $6)
       AND ($7 = '' OR name ILIKE $8)
     ORDER BY name`,
    [batch, domain, company, like(company), role, like(role), q, like(q)]);
  res.json(rows);
});

// CASE COMPETITION WINNERS
app.get('/api/cases/options', auth, async (req, res) => {
  const y = await db.query('SELECT DISTINCT year FROM case_wins WHERE year IS NOT NULL ORDER BY year DESC');
  const st = await db.query("SELECT DISTINCT stage FROM case_wins WHERE stage <> '' ORDER BY stage");
  res.json({ years: y.rows.map((r) => r.year), stages: st.rows.map((r) => r.stage) });
});
app.get('/api/cases', auth, async (req, res) => {
  const { q = '', year = '', stage = '' } = req.query;
  const { rows } = await db.query(
    `SELECT * FROM case_wins
     WHERE ($1 = '' OR year::text = $1)
       AND ($2 = '' OR competition ILIKE $3 OR organiser ILIKE $3 OR team_members ILIKE $3)
       AND ($4 = '' OR stage = $4)
     ORDER BY year DESC NULLS LAST, competition`, [year, q, `%${q}%`, stage]);
  res.json(rows);
});

// ADMIN: upload a new CSV from your laptop over HTTPS (needs the ADMIN_KEY)
const admin = (req, res, next) =>
  process.env.ADMIN_KEY && req.headers['x-admin-key'] === process.env.ADMIN_KEY
    ? next() : res.status(403).json({ error: 'Forbidden' });
app.post('/api/admin/import/seniors', admin, express.text({ type: '*/*', limit: '5mb' }),
  async (req, res) => { const n = await importSeniors(db, req.body); await maybeNotify(db).catch(console.error); res.json({ imported: n }); });
app.post('/api/admin/import/cases', admin, express.text({ type: '*/*', limit: '5mb' }),
  async (req, res) => { const n = await importCases(db, req.body); await maybeNotify(db).catch(console.error); res.json({ imported: n }); });

// SAVED (shortlisted) SENIORS. Saved by name+batch so a re-import keeps them.
app.get('/api/saved/keys', auth, async (req, res) => {
  const { rows } = await db.query('SELECT senior_key FROM saved_seniors WHERE user_id=$1', [req.user.id]);
  res.json(rows.map((r) => r.senior_key));
});
app.get('/api/saved', auth, async (req, res) => {
  const { rows } = await db.query(
    `SELECT s.id,s.name,s.batch,s.premba_domain,s.premba_company,s.premba_years,s.intern_company,s.intern_role,s.mentoring,s.linkedin_url
     FROM seniors s JOIN saved_seniors v ON v.senior_key = lower(s.name || '|' || coalesce(s.batch, ''))
     WHERE v.user_id = $1 AND s.mentoring <> 'No' ORDER BY s.name`, [req.user.id]);
  res.json(rows);
});
app.post('/api/saved', auth, async (req, res) => {
  const key = String(req.body.key || '').toLowerCase();
  if (!key) return res.status(400).json({ error: 'Missing key.' });
  const del = await db.query('DELETE FROM saved_seniors WHERE user_id=$1 AND senior_key=$2', [req.user.id, key]);
  if (del.rowCount === 0) await db.query('INSERT INTO saved_seniors (user_id,senior_key) VALUES ($1,$2)', [req.user.id, key]);
  res.json({ saved: del.rowCount === 0 });
});

// PLACEMENT INSIGHTS (counts only, seniors who said No are left out)
app.get('/api/insights', auth, async (req, res) => {
  const q = async (sql) => (await db.query(sql)).rows;
  const base = "mentoring <> 'No'";
  const group = (col) => q(`SELECT ${col} AS label, count(*)::int AS n FROM seniors WHERE ${base} AND coalesce(${col}, '') <> '' GROUP BY ${col} ORDER BY n DESC, label`);
  const [total] = await q(`SELECT count(*)::int AS n FROM seniors WHERE ${base}`);
  const [cc] = await q(`SELECT count(DISTINCT intern_company)::int AS n FROM seniors WHERE ${base} AND coalesce(intern_company, '') <> ''`);
  res.json({ total: total.n, companies_count: cc.n,
    companies: (await group('intern_company')).slice(0, 10), domains: await group('premba_domain'), batches: await group('batch') });
});

// FORGOT / RESET PASSWORD (link emailed, valid 30 minutes, works once)
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
app.post('/api/forgot', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const generic = { ok: true, message: 'If that email is registered, a reset link is on its way. Check your spam folder too.' };
  const u = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0];
  if (!u) return res.json(generic);
  const recent = await db.query(`SELECT 1 FROM password_resets WHERE user_id=$1 AND created_at > NOW() - INTERVAL '1 minute'`, [u.id]);
  if (recent.rowCount) return res.json(generic);
  const token = crypto.randomBytes(32).toString('hex');
  await db.query(`INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '30 minutes')`, [sha(token), u.id]);
  const base = (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
  try {
    await sendMail({ to: email, subject: 'Reset your Senior Connect password',
      text: `Someone asked to reset the password for this email on Senior Connect.\n\nChoose a new password here (the link works once and expires in 30 minutes):\n${base}/#reset=${token}\n\nIf this wasn't you, ignore this email and your password stays the same.` });
  } catch (e) { console.error(e.message); }
  res.json(generic);
});
app.post('/api/reset', async (req, res) => {
  const { token = '', password = '' } = req.body;
  if (password.length < 8) return res.status(400).json({ error: 'Password needs 8+ characters.' });
  const r = (await db.query(`SELECT user_id FROM password_resets WHERE token_hash=$1 AND used=false AND expires_at > NOW()`, [sha(String(token))])).rows[0];
  if (!r) return res.status(400).json({ error: 'This reset link is invalid or has expired. Please request a new one.' });
  await db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [r.user_id, await bcrypt.hash(password, 10)]);
  await db.query('DELETE FROM password_resets WHERE user_id=$1', [r.user_id]);
  res.json({ ok: true });
});

app.post('/api/admin/sync', admin, async (req, res) => { await syncAll(db); res.json({ ok: true }); });

// Serve the built React app (used when deployed)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(__dirname, '../client/dist')));

// Any error in a route returns a message instead of crashing the server
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error.' }); });

const PORT = process.env.PORT || 4000;
try { await db.query(SCHEMA); console.log('Database tables ready'); } catch (e) { console.error('Schema setup failed:', e.message); }
app.listen(PORT, () => console.log(`API running on port ${PORT}`));

// Optional: keep data in step with the published Google Sheets (needs SENIORS_CSV_URL / CASES_CSV_URL)
if (process.env.SENIORS_CSV_URL || process.env.CASES_CSV_URL) {
  const run = () => syncAll(db).catch((e) => console.error('Sync error:', e.message));
  run();
  setInterval(run, Math.max(1, Number(process.env.SYNC_MINUTES) || 10) * 60 * 1000);
}
