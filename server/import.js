// Usage (from the server folder):  node import.js "C:\path\to\responses.csv"
// Replaces ALL rows in the seniors table, so always import the full, latest CSV.
import 'dotenv/config';
import fs from 'fs';
import pg from 'pg';
import { parse } from 'csv-parse/sync';

import { clean } from './aliases.js';

const file = process.argv[2];
if (!file) { console.log('Give the CSV path.'); process.exit(1); }
const rows = parse(fs.readFileSync(file, 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
// Finds a column by the start of its question text, so small wording changes don't break it
const get = (r, start) => r[Object.keys(r).find((k) => k.trim().toLowerCase().startsWith(start.toLowerCase()))] || '';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false });
await db.query('TRUNCATE seniors RESTART IDENTITY');
let n = 0;
for (const r of rows) {
  const name = get(r, 'Full Name').trim();
  if (!name) continue;
  const m = get(r, 'Would you be willing').trim().toLowerCase();
  await db.query(
    `INSERT INTO seniors (name,batch,premba_domain,premba_company,premba_years,intern_company,intern_role,mentoring,linkedin_url)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [name, get(r, 'PGP Batch').trim(), get(r, 'Pre-MBA Work Experience Domain').trim(),
     clean(get(r, 'Pre-MBA Work Experience - Company')), parseFloat(get(r, 'Total Years')) || 0,
     clean(get(r, 'Summer Internship - Company')), get(r, 'Summer Internship - Job Role').trim(),
     m.startsWith('yes') ? 'Yes' : m.startsWith('no') ? 'No' : 'Maybe', get(r, 'LinkedIn').trim()]);
  n++;
}
console.log(`Imported ${n} seniors.`);
await db.end();
