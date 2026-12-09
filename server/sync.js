import { importSeniors, importCases } from './importers.js';
import { sendMail } from './mailer.js';

// Pulls a published Google Sheet CSV and replaces the table. Keeps old data if anything looks wrong.
async function pull(db, url, importer, label) {
  if (!url) return null;
  try {
    const r = await fetch(url, { redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const n = await importer(db, await r.text(), { allowEmpty: false });
    console.log(`Sync ${label}: ${n} rows`);
    return n;
  } catch (e) { console.error(`Sync ${label} failed: ${e.message}`); return null; }
}
const count = async (db, t) => (await db.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n;
const getMeta = async (db, k) => (await db.query('SELECT value FROM meta WHERE key=$1', [k])).rows[0]?.value;
const setMeta = (db, k, v) => db.query('INSERT INTO meta (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [k, String(v)]);

// Emails opted-in users when new rows have arrived (at most once every 6 hours, max 250 emails per run)
export async function maybeNotify(db) {
  if (!process.env.BREVO_API_KEY) return;
  const s = await count(db, 'seniors'), c = await count(db, 'case_wins');
  const ps = await getMeta(db, 'notified_seniors'), pc = await getMeta(db, 'notified_cases');
  const save = async () => { await setMeta(db, 'notified_seniors', s); await setMeta(db, 'notified_cases', c); };
  if (ps === undefined || pc === undefined) return save();            // first run: remember the baseline
  const newS = s - Number(ps), newC = c - Number(pc);
  if (newS <= 0 && newC <= 0) return save();
  if (Date.now() - Number(await getMeta(db, 'notified_at') || 0) < 6 * 3600 * 1000) return;   // too soon, try next time
  const parts = [];
  if (newS > 0) parts.push(`${newS} new senior${newS === 1 ? '' : 's'}`);
  if (newC > 0) parts.push(`${newC} new case win${newC === 1 ? '' : 's'}`);
  const base = (process.env.APP_URL || '').replace(/\/$/, '');
  const text = `New on Senior Connect: ${parts.join(' and ')} added.\n\nTake a look: ${base}\n\nYou are getting this because you turned on email updates in your profile. You can switch it off there any time.`;
  const users = (await db.query('SELECT email FROM users WHERE notify LIMIT 250')).rows;
  for (const u of users) {
    try { await sendMail({ to: u.email, subject: `Senior Connect: ${parts.join(' and ')} added`, text }); }
    catch (e) { console.error(e.message); }
  }
  await save(); await setMeta(db, 'notified_at', Date.now());
  console.log(`Notified ${users.length} users: ${parts.join(' and ')}`);
}

export async function syncAll(db) {
  const a = await pull(db, process.env.SENIORS_CSV_URL, importSeniors, 'seniors');
  const b = await pull(db, process.env.CASES_CSV_URL, importCases, 'cases');
  if (a !== null || b !== null) await maybeNotify(db);
}
