import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pg from 'pg';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
app.use(cors(), express.json());

const sign = (u) => jwt.sign({ id: u.id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

// Middleware: reads the token and works out who is calling
const auth = (req, res, next) => {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Please log in again.' }); }
};

// SIGN UP
app.post('/api/register', async (req, res) => {
  const { name, email, password, role, batch } = req.body;
  if (!name || !email || !password || !['junior', 'senior'].includes(role))
    return res.status(400).json({ error: 'Fill in all fields.' });
  if (!email.endsWith('@' + process.env.ALLOWED_DOMAIN))
    return res.status(400).json({ error: `Use your @${process.env.ALLOWED_DOMAIN} email.` });
  if (password.length < 8)
    return res.status(400).json({ error: 'Password needs 8+ characters.' });
  try {
    const hash = await bcrypt.hash(password, 10);   // never store plain passwords
    const { rows } = await db.query(
      `INSERT INTO users (name,email,password_hash,role,batch)
       VALUES ($1,$2,$3,$4,$5) RETURNING id,name,role`,
      [name, email.toLowerCase(), hash, role, batch]);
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
  res.json({ token: sign(u), user: { id: u.id, name: u.name, role: u.role } });
});

// GET MY PROFILE
app.get('/api/profile', auth, async (req, res) => {
  const id = req.user.id;
  const u = await db.query('SELECT name,email,role,batch FROM users WHERE id=$1', [id]);
  const p = await db.query('SELECT * FROM profiles WHERE user_id=$1', [id]);
  const x = await db.query('SELECT kind,company,role,months FROM experiences WHERE user_id=$1', [id]);
  res.json({ ...u.rows[0], ...p.rows[0], experiences: x.rows });
});

// SAVE MY PROFILE (all-or-nothing using a transaction)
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

app.listen(4000, () => console.log('API running on http://localhost:4000'));
