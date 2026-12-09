import { parse } from 'csv-parse/sync';
import { clean } from './aliases.js';

const rows = (csv) => parse(csv, { columns: true, skip_empty_lines: true, bom: true });
// Finds a column by the start of its question text
const get = (r, start) => {
  const v = (r[Object.keys(r).find((k) => k.trim().toLowerCase().startsWith(start.toLowerCase()))] || '').trim();
  return /^(none|n\/a|na|nil|-)$/i.test(v) ? '' : v;
};
// Some people typed months in the years box (e.g. 22, 54): anything above 15 is treated as months
const years = (v) => { const y = parseFloat(v) || 0; return y > 15 ? Math.round((y / 12) * 10) / 10 : y; };

// All-or-nothing: if anything fails, the old data stays untouched
async function replaceAll(db, table, inserts, opts = {}) {
  if (!inserts.length && opts.allowEmpty === false) throw new Error('No rows found, keeping existing data');
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query(`TRUNCATE ${table} RESTART IDENTITY`);
    for (const [sql, params] of inserts) await c.query(sql, params);
    await c.query('COMMIT');
    return inserts.length;
  } catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { c.release(); }
}

export function importSeniors(db, csv, opts) {
  const inserts = rows(csv).filter((r) => get(r, 'Full Name')).map((r) => {
    const m = get(r, 'Would you be willing').toLowerCase();
    return [`INSERT INTO seniors (name,batch,premba_domain,premba_company,premba_years,intern_company,intern_role,mentoring,linkedin_url)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [get(r, 'Full Name'), get(r, 'PGP Batch'), get(r, 'Pre-MBA Work Experience Domain'),
       clean(get(r, 'Pre-MBA Work Experience - Company')), years(get(r, 'Total Years')),
       clean(get(r, 'Summer Internship - Company')), get(r, 'Summer Internship - Job Role'),
       m.startsWith('yes') ? 'Yes' : m.startsWith('no') ? 'No' : 'Maybe', get(r, 'LinkedIn')]];
  });
  return replaceAll(db, 'seniors', inserts, opts);
}

export function importCases(db, csv, opts) {
  const inserts = rows(csv).filter((r) => get(r, 'Competition')).map((r) => [
    `INSERT INTO case_wins (competition,organiser,year,position,stage,team_members,approach,link) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [get(r, 'Competition'), get(r, 'Organi'), parseInt(get(r, 'Year')) || null, get(r, 'Position'), get(r, 'Round') || get(r, 'Stage'),
     get(r, 'Team'), get(r, 'Approach'), get(r, 'Link')]]);
  return replaceAll(db, 'case_wins', inserts, opts);
}
