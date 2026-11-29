// Different spellings -> one name. Add more as you spot them (keys must be lowercase).
export const ALIASES = { amex: 'American Express', 'american express': 'American Express',
  'p&g': 'P&G', 'procter & gamble': 'P&G', 'procter and gamble': 'P&G',
  hul: 'HUL', 'hindustan unilever': 'HUL', itc: 'ITC', 'itc ltd': 'ITC',
  jpmc: 'JP Morgan', 'jp morgan chase': 'JP Morgan', jpmorgan: 'JP Morgan' };
export const clean = (s) => { const t = (s || '').trim(); return ALIASES[t.toLowerCase()] || t; };
