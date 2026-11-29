import 'dotenv/config';
import express from 'express';
import 'express-async-errors';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pg from 'pg';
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
  const u = await db.query('SELECT name,email,role,batch FROM users WHERE id=$1', [id]);
  const p = await db.query('SELECT * FROM profiles WHERE user_id=$1', [id]);
  const x = await db.query('SELECT kind,company,role,months FROM experiences WHERE user_id=$1', [id]);
  res.json({ ...u.rows[0], ...p.rows[0], experiences: x.rows });
});

app.put('/api/profile', auth, async (req, res) => {
  const { target_companies = [], preferred_roles = [], skills = [], bio = '', experiences = [] } = req.body;
  const id = req.user.id, c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query(`UPDATE profiles SET target_companies=$2, preferred_roles=$3, skills=$4, bio=$5
                   WHERE user_id=$1`, [id, target_companies, preferred_roles, skills, bio]);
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
  if (!targets.length && !roles.length) return res.json({ empty: true, rows: [] });
  const { rows } = await db.query(
    `SELECT id,name,batch,premba_domain,premba_company,premba_years,intern_company,intern_role,mentoring,linkedin_url
     FROM seniors WHERE mentoring <> 'No'`);
  const scored = rows.map((s) => {
    let score = 0; const why = [];
    if (s.intern_company && targets.includes(s.intern_company.toLowerCase())) {
      score += 3; why.push(`Interned at ${s.intern_company}, one of your target companies`);
    }
    const role = (s.intern_role || '').toLowerCase();
    const hit = roles.find((r) => role && (role.includes(r) || r.includes(role)));
    if (hit) { score += 2; why.push(`Internship role (${s.intern_role}) matches your interest in ${hit}`); }
    if (s.premba_company && targets.includes(s.premba_company.toLowerCase())) {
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
       AND ($7 = '' OR name ILIKE $8 OR intern_company ILIKE $8 OR intern_role ILIKE $8 OR premba_company ILIKE $8)
     ORDER BY name`,
    [batch, domain, company, like(company), role, like(role), q, like(q)]);
  res.json(rows);
});

// CASE COMPETITION WINNERS
app.get('/api/cases/options', auth, async (req, res) => {
  const y = await db.query('SELECT DISTINCT year FROM case_wins WHERE year IS NOT NULL ORDER BY year DESC');
  res.json({ years: y.rows.map((r) => r.year) });
});
app.get('/api/cases', auth, async (req, res) => {
  const { q = '', year = '' } = req.query;
  const { rows } = await db.query(
    `SELECT * FROM case_wins
     WHERE ($1 = '' OR year::text = $1)
       AND ($2 = '' OR competition ILIKE $3 OR organiser ILIKE $3 OR team_members ILIKE $3)
     ORDER BY year DESC NULLS LAST, competition`, [year, q, `%${q}%`]);
  res.json(rows);
});

// ADMIN: upload a new CSV from your laptop over HTTPS (needs the ADMIN_KEY)
const admin = (req, res, next) =>
  process.env.ADMIN_KEY && req.headers['x-admin-key'] === process.env.ADMIN_KEY
    ? next() : res.status(403).json({ error: 'Forbidden' });
app.post('/api/admin/import/seniors', admin, express.text({ type: '*/*', limit: '5mb' }),
  async (req, res) => res.json({ imported: await importSeniors(db, req.body) }));
app.post('/api/admin/import/cases', admin, express.text({ type: '*/*', limit: '5mb' }),
  async (req, res) => res.json({ imported: await importCases(db, req.body) }));

// Serve the built React app (used when deployed)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(__dirname, '../client/dist')));

// Any error in a route returns a message instead of crashing the server
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error.' }); });

const PORT = process.env.PORT || 4000;
try { await db.query(SCHEMA); console.log('Database tables ready'); } catch (e) { console.error('Schema setup failed:', e.message); }
app.listen(PORT, () => console.log(`API running on port ${PORT}`));
