// Usage (from the server folder):  node import_cases.js "C:\path\to\cases.csv"
// Replaces ALL rows in case_wins, so always import the full, latest CSV.
import 'dotenv/config';
import fs from 'fs';
import pg from 'pg';
import { parse } from 'csv-parse/sync';

const file = process.argv[2];
if (!file) { console.log('Give the CSV path.'); process.exit(1); }
const rows = parse(fs.readFileSync(file, 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
const get = (r, start) => (r[Object.keys(r).find((k) => k.trim().toLowerCase().startsWith(start.toLowerCase()))] || '').trim();

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false });
await db.query('TRUNCATE case_wins RESTART IDENTITY');
let n = 0;
for (const r of rows) {
  const competition = get(r, 'Competition');
  if (!competition) continue;
  await db.query(
    `INSERT INTO case_wins (competition,organiser,year,position,team_members,approach,link) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [competition, get(r, 'Organi'), parseInt(get(r, 'Year')) || null, get(r, 'Position'),
     get(r, 'Team'), get(r, 'Approach'), get(r, 'Link')]);
  n++;
}
console.log(`Imported ${n} case wins.`);
await db.end();
