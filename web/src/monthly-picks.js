import {SEASONAL_VIEW, parseState, rankCities} from '../public/modules/ranking.js';
import {monthlyReference, referenceBudgetIn} from '../public/modules/budget-currency.js';

// A fixed issue is independent of a reader's saved filters and travel month.
// Never use editorial order or include unranked cities in the shortlist.
export function monthlyPicks(catalog, edition) {
  const {month, id} = SEASONAL_VIEW;
  if (edition.month !== id) throw new Error('选城建议与网站期号不一致');
  const query = 'month='+month+'&season='+id;
  const budget = '&budget=6000&budgetCurrency=CNY';
  const ranked = rankCities(catalog,parseState(new URL('/?'+query,'https://roamorrow.com')));
  const affordable = ranked.filter(c=>Number.isFinite(c.budget) && referenceBudgetIn(c.budget,'CNY')<=6000);
  const domestic = affordable.find(c=>c.countryCode==='CN');
  const notes = new Map(edition.cities.map(c=>[c.slug,c]));
  function describe(city) {
    const {meanC, rainMm} = city.months[month-1];
    const note = notes.get(city.slug);
    return {
      slug:city.slug, name:city.name.replace(/（[^）]*）/g,''),
      path:'/cities/'+encodeURIComponent(city.slug)+'/?month='+month,
      cost:monthlyReference(city.budget,'CNY'),
      temperature:Number.isFinite(meanC)?meanC.toFixed(1)+'°C':'均温待补',
      rain:Number.isFinite(rainMm)?rainMm.toFixed(1)+' mm':'降水待补',
      fit:note?.fit, advice:note?.advice, warning:note?.headline,
    };
  }
  const top = ranked.slice(0,10).map(describe);
  const picks = top.slice(0,3);
  if (domestic && !picks.some(c=>c.slug===domestic.slug)) {
    const note=edition.domestic_pick?.slug===domestic.slug ? edition.domestic_pick : null;
    picks.push({...describe(domestic), domestic:true,
      fit:note?.fit || '国内 · 六千元内',
      advice:note?.advice || '本期国内推荐中，月参考在六千元以内的优先选择。'});
  }
  return {top,picks,count:ranked.length,withinBudget:affordable.length,
    all:'/?'+query, budget:'/?'+query+budget, domestic:'/?'+query+budget+'&country=CN'};
}
