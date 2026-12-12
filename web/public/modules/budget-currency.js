// Both quotes use one euro as base. Keep the date and the daily archive together.
export const RANKING_FX = Object.freeze({
  date: '2026-12-11',
  source: 'https://www.ecb.europa.eu/stats/exchange/eurofxref/shared/pdf/2026/12/20261211.pdf',
  cnyPerUSD: 7.2284 / 1.0820,
});
export const referenceBudgetIn=(amount,currency='USD')=>Number.isFinite(amount)?amount*(currency==='CNY'?RANKING_FX.cnyPerUSD:1):null;
export const budgetSymbol=currency=>currency==='CNY'?'¥':'$';

export function monthlyReference(amount, currency='USD') {
  const value=referenceBudgetIn(amount,currency);
  return value===null ? '—' : '≈'+budgetSymbol(currency)+Math.round(value).toLocaleString('en-US');
}
