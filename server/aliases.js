// Different spellings -> one name. Add more as you spot them (keys must be lowercase).
export const ALIASES = {
  amex: 'American Express', 'american express': 'American Express',
  'p&g': 'P&G', 'procter & gamble': 'P&G', 'procter and gamble': 'P&G',
  hul: 'HUL', 'hindustan unilever': 'HUL', itc: 'ITC', 'itc ltd': 'ITC',
  jpmc: 'JP Morgan', 'jp morgan chase': 'JP Morgan', jpmorgan: 'JP Morgan', 'jp morgan': 'JP Morgan',
  tcs: 'TCS', 'tata consultancy services': 'TCS',
  pepsi: 'PepsiCo', pepsico: 'PepsiCo',
  loreal: "L'Oreal", "l'oreal": "L'Oreal", "l’oreal": "L'Oreal",
  'bain & co.': 'Bain & Company', 'bain & co': 'Bain & Company', bain: 'Bain & Company',
  bcg: 'BCG', 'boston consulting group': 'BCG', bny: 'BNY', 'bny mellon': 'BNY',
  'goldman sachs': 'Goldman Sachs', goldman: 'Goldman Sachs' };
export const clean = (s) => { const t = (s || '').trim(); return ALIASES[t.toLowerCase()] || t; };
