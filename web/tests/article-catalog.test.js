import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {access, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createArticleCatalog, publishedArticles, articlesForCity, articleBySlug, articlePaths, relatedArticlesHTML, guideCardsHTML} from '../src/article-catalog.js';
import {buildCityGuides, publishGuideHTML} from '../scripts/build-city-guides.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = join(ROOT, 'content/city-guides');
const guide = publishedArticles().find(article => article.assetPath);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const registry = entries => createArticleCatalog({schemaVersion: 1, entries});
const slugList = articles => articles.filter(article => !article.seriesNumber || article.seriesNumber <= 4).map(article => article.slug);
const inlineData = html => html.match(/<script type="application\/json" id="guide-config">([\s\S]*?)<\/script>/)?.[1];
const visibleBody = html => html.slice(html.indexOf('<body')).replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, '');

async function filesUnder(directory, prefix = '') {
  const entries = await readdir(directory, {withFileTypes: true});
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? filesUnder(join(directory, entry.name), prefix + entry.name + '/') : [prefix + entry.name]))).flat().sort();
}

async function sandbox(t, {copySources = false} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'nomads-city-guides-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const sourceDirectory = copySources ? join(root, 'source') : SOURCES;
  if (copySources) await cp(SOURCES, sourceDirectory, {recursive: true});
  return {root, sourceDirectory, outputDirectory: join(root, 'public/city-guides'), assetDirectory: join(root, 'public/guide-assets'), reportPath: null};
}

test('published articles associate with exact cities and both sides of multi-city comparisons', () => {
  assert.deepEqual(slugList(articlesForCity('chiang-mai')), ['chiang-mai-monthly-budget', 'rain-calendar', 'chiang-mai-vs-penang', 'chiang-mai-vs-da-nang', 'november-nomad-destinations', 'monthly-budget-5000', 'beijing-time-remote-work', 'chinese-passport-long-stay', 'working-from-cafes-cost']);
  assert.deepEqual(slugList(articlesForCity('penang')), ['rain-calendar', 'penang-monthly-budget', 'chiang-mai-vs-penang', 'november-nomad-destinations', 'beijing-time-remote-work', 'chinese-passport-long-stay']);
  assert.deepEqual(slugList(articlesForCity('da-nang')), ['rain-calendar', 'chiang-mai-vs-da-nang', 'november-nomad-destinations', 'da-nang-monthly-budget', 'monthly-apartment-utilities']);
  assert.deepEqual(slugList(articlesForCity('kuala-lumpur')), ['rain-calendar', 'kuala-lumpur-monthly-budget', 'beijing-time-remote-work', 'chinese-passport-long-stay', 'two-person-monthly-budget', 'de-rantau-sabah-scope', 'monthly-apartment-utilities']);
  assert.deepEqual(slugList(articlesForCity('dali')), ['rain-calendar', 'dali-monthly-budget', 'november-nomad-destinations', 'monthly-budget-5000', 'beijing-time-remote-work']);
  assert.deepEqual(articlesForCity('chiang'), []);
  assert.deepEqual(articlesForCity('chiang-mai-extra'), []);
  assert.deepEqual(articleBySlug('first-month').citySlugs, []);
  assert.equal(articleBySlug('missing'), null);
  assert.match(relatedArticlesHTML('osaka'), /japan-digital-nomad-chinese-passport/);
  assert.match(relatedArticlesHTML('lisbon'), /lisbon-monthly-budget/);
  assert.match(relatedArticlesHTML('chiang-mai'), /id="articles"/);
  assert.match(relatedArticlesHTML('penang'), /\/compare\/chiang-mai-vs-penang\//);
  assert.match(relatedArticlesHTML('da-nang'), /\/compare\/chiang-mai-vs-da-nang\//);
  assert.deepEqual(articlePaths(), publishedArticles().map(article => article.path));
  assert.match(guideCardsHTML(), /chiang-mai-monthly-budget/);
  assert.match(guideCardsHTML(), /penang-monthly-budget/);
  assert.match(guideCardsHTML(), /kuala-lumpur-monthly-budget/);
  assert.match(guideCardsHTML(), /dali-monthly-budget/);
  assert.match(guideCardsHTML(), /first-month/);
  assert.match(guideCardsHTML(), /chiang-mai-vs-penang/);
  assert.match(guideCardsHTML(), /chiang-mai-vs-da-nang/);
});

test('topic articles render in their own labelled section instead of the monthly-budget list', () => {
  const html = guideCardsHTML();
  const topicSection = html.match(/<section class="guide-city-articles" aria-labelledby="guide-topic-title">([\s\S]*?)<\/section>/)?.[1];
  const budgetSection = html.match(/<section class="guide-city-articles" aria-labelledby="guide-city-articles-title">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(topicSection && budgetSection, 'both guide sections must render');
  assert.match(topicSection, /旅居专题/);
  for (const slug of ['november-nomad-destinations', 'monthly-budget-5000', 'beijing-time-remote-work', 'chinese-passport-long-stay']) assert.match(topicSection, new RegExp(slug));
  assert.match(topicSection, /chinese-passport-long-stay\//);
  assert.doesNotMatch(topicSection, /chiang-mai-monthly-budget/);
  assert.doesNotMatch(budgetSection, /november-nomad-destinations|monthly-budget-5000|beijing-time-remote-work|chinese-passport-long-stay/);
  assert.match(budgetSection, /chiang-mai-monthly-budget/);
  assert.ok(html.indexOf('guide-topic-title') < html.indexOf('guide-city-articles-title'), 'topic section is a separate labelled entry on the guide index');
});

test('topic classification is a validated optional boolean on guide entries', () => {
  const topic = {...guide, slug: 'topic-guide', path: '/guides/topic-guide/', assetPath: '/city-guides/topic-guide.html', topic: true};
  assert.equal(registry([topic]).publishedArticles()[0].topic, true);
  assert.throws(() => registry([{...topic, topic: 'yes'}]), /Invalid article topic flag/);
  assert.throws(() => registry([{...topic, topic: 1}]), /Invalid article topic flag/);
  assert.throws(() => registry([{...topic, slug: 'topic-compare', path: '/compare/topic-compare/', assetPath: undefined, kind: 'comparison', topic: true}]), /Invalid article topic flag/);
});

test('topic navigation accounts for all reviewed articles once with honest category counts',()=>{
 const html=guideCardsHTML();
 const nav=html.match(/<nav class="guide-topic-nav"[\s\S]*?<\/nav>/)?.[0];
 assert.ok(nav);
 assert.equal((nav.match(/data-guide-topic-filter=/g)||[]).length,6);
 assert.match(nav,/data-guide-topic-filter="all"[^>]*aria-current="true"/);
 assert.match(nav,/全部专题/);
 const groups=[...html.matchAll(/<div id="guide-series-([a-z]+)"[^>]*data-guide-topic-group="\1"[^>]*>([\s\S]*?)(?=<div id="guide-series-|<\/section>)/g)];
 assert.equal(groups.length,5);
 const topics=publishedArticles().filter(a=>a.topic);
 for(const topic of topics){
  const hits=groups.filter(g=>g[2].includes('href="'+topic.path+'"'));
  assert.equal(hits.length,1,'Article must belong to one group: '+topic.slug);
  assert.ok(topic.seriesCategory||topic.topicCategory,'Reviewed topic needs an explicit category: '+topic.slug);
 }
 for(const [key,count] of Object.entries({start:52,budget:48,season:32,permission:36,compare:49})){
  assert.match(nav,new RegExp('data-guide-topic-filter="'+key+'"[^>]*><strong>[^<]+</strong><span class="guide-topic-count">'+count+'篇'));
 }
 assert.doesNotMatch(nav,/再做更细的取舍|把钱花在哪/);
});

test('unclassified topics remain discoverable and invalid topic categories fail early',()=>{
 const topic={...guide,slug:'new-topic',path:'/guides/new-topic/',assetPath:'/city-guides/new-topic.html',topic:true};
 const html=registry([topic]).guideCardsHTML();
 assert.match(html,/data-guide-topic-group="other"/);
 assert.match(html,/href="\/guides\/new-topic\/"/);
 assert.throws(()=>registry([{...topic,topicCategory:'unknown'}]),/topic category/);
 assert.throws(()=>registry([{...topic,topicCategory:['budget']}]),/topic category/);
 assert.throws(()=>registry([{...guide,topicCategory:'budget'}]),/topic category/);
});

test('draft entries stay out of lookup, navigation, city links and guide cards', () => {
  const draft = {...guide, slug: 'unreviewed-guide', path: '/guides/unreviewed-guide/', assetPath: '/city-guides/unreviewed-guide.html', status: 'draft', title: 'Unreviewed draft'};
  const catalog = registry([guide, draft]);
  assert.deepEqual(catalog.publishedArticles(), [guide]);
  assert.deepEqual(catalog.articlesForCity('chiang-mai'), [guide]);
  assert.equal(catalog.articleBySlug(draft.slug), null);
  assert.deepEqual(catalog.articlePaths(), [guide.path]);
  assert.doesNotMatch(catalog.relatedArticlesHTML('chiang-mai') + catalog.guideCardsHTML(), /unreviewed|Unreviewed/);
  assert.throws(() => catalog.publishedArticles().push(draft), TypeError);
  assert.throws(() => catalog.publishedArticles()[0].citySlugs.push('other'), TypeError);
});

test('catalog rejects duplicate slugs and canonical paths, including duplicates hidden in drafts', () => {
  assert.throws(() => registry([guide, {...guide, status: 'draft'}]), /Duplicate article slug/);
  assert.throws(() => registry([guide, {...guide, slug: 'other-guide', status: 'draft'}]), /Duplicate article path/);
  assert.throws(() => registry([{...guide, path: '/compare/' + guide.slug + '/'}]), /does not match/);
  assert.throws(() => registry([{...guide, status: 'reviewed'}]), /Invalid article status/);
  assert.throws(() => registry([{...guide, citySlugs: ['chiang-mai', 'chiang-mai']}]), /Invalid article citySlugs/);
  assert.throws(() => registry([{...guide, assetPath: '/evidence/private.html'}]), /Invalid article assetPath/);
});

test('article markup safely escapes titles and summaries in both public entry points', () => {
  const catalog = registry([{...guide, title: '<img src=x onerror="alert(1)"> & title', summary: '<script>alert(1)</script> "quotes"'}]);
  for (const html of [catalog.relatedArticlesHTML('chiang-mai'), catalog.guideCardsHTML()]) {
    assert.doesNotMatch(html, /<script>|<img src=x/);
    assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt; &amp; title/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /href="\/guides\/chiang-mai-monthly-budget\/"/);
  }
});

test('guide package includes exactly public images and runtime, preserves copy and dates, and builds identically twice', async t => {
  const options = await sandbox(t);
  const first = await buildCityGuides(options);
  const approved = JSON.parse(await readFile(join(SOURCES, 'publication.json'), 'utf8'));
  const packaged = publishedArticles().filter(article => article.assetPath);
  assert.equal(first.pages.length, packaged.length);
  assert.equal(first.assets.length, approved.assets.length);
  assert.equal(first.rawEvidenceFilesCopied, 0);
  assert.deepEqual(await filesUnder(options.outputDirectory), packaged.map(article => article.slug + '.html').sort());
  const outputFiles = await filesUnder(options.assetDirectory);
  assert.deepEqual(outputFiles, first.assets.map(asset => asset.path.slice('/guide-assets/'.length)).sort());
  assert.equal(outputFiles.filter(file => file.startsWith('images/')).length, approved.assets.filter(asset => asset.destination.startsWith('images/')).length);
  assert.equal(outputFiles.filter(file => /images\/og-/.test(file)).length, approved.assets.filter(asset => /images\/og-/.test(asset.destination)).length, 'Approved sharing photos may be reused across articles');
  assert.doesNotMatch(outputFiles.join('\n'), /evidence|tik.?hub|budget-data|source-facts|sources\.json|brief|\.json$/i);
  for (const article of publishedArticles().filter(article => article.assetPath)) {
    const html = await readFile(join(options.outputDirectory, article.slug + '.html'), 'utf8');
    const source = await readFile(join(SOURCES, article.slug + '.html'), 'utf8');
    assert.match(html, /<meta name="robots" content="index,follow">/);
    assert.doesNotMatch(html, /noindex|localhost|127\.0\.0\.1|\/Users\//);
    assert.equal(inlineData(html), inlineData(source), 'Curated inline data must remain byte-for-byte unchanged');
    assert.equal(visibleBody(html), visibleBody(source), 'Approved visible article copy must remain unchanged');
    assert.equal(publishGuideHTML(html, article), html, 'Publication conversion must be idempotent');
    const structuredData = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const node = structuredData['@graph'].find(node => node['@type'] === 'Article');
    const og = html.match(/<meta property="og:image" content="([^"]+)"/)[1];
    assert.equal(node.image, og);
    assert.equal(node.dateModified, article.updatedAt);
    assert.match(og, /^https:\/\/roamorrow\.com\/nomads\/guide-assets\/images\/og-/);
    assert.ok(html.includes('href="/nomads/guides/"'));
    for (const [, , resource] of html.matchAll(/\b(?:src|href)=(['"])(\/nomads\/(?:guide-assets|vendor\/leaflet)\/[^"']+)\1/g)) {
      const path = resource.startsWith('/nomads/guide-assets/') ? join(options.assetDirectory, resource.slice('/nomads/guide-assets/'.length)) : join(ROOT, 'public', resource.slice('/nomads/'.length));
      await access(path);
    }
  }
  const tools = await readFile(join(options.assetDirectory, 'guide-tools.mjs'), 'utf8');
  assert.match(tools, /from '\.\/budget-model\.mjs'/);
  await access(join(options.assetDirectory, 'budget-model.mjs'));
  for (const page of first.pages) {
    const batch = {
      'hanoi-monthly-budget': ['2026-10-21', '2026-10-21'],
      'baku-monthly-budget': ['2026-10-21', '2026-10-21'],
      'hangzhou-monthly-budget': ['2026-10-26', '2026-10-20'],
      'da-nang-monthly-budget': ['2026-10-26', '2026-10-21'],
      'xiamen-monthly-budget': ['2026-10-26', '2026-10-20'],
      'japan-digital-nomad-chinese-passport': ['2026-10-26', null],
      'kunming-monthly-budget': ['2026-10-27', '2026-10-26'],
      'bangkok-monthly-budget': ['2026-10-27', '2026-10-26'],
      'abu-dhabi-monthly-budget': ['2026-10-27', '2026-10-26'],
      'two-person-monthly-budget': ['2026-10-27', null],
      'new-zealand-visitor-remote-work': ['2026-10-27', null],
      'auckland-monthly-budget': ['2026-10-27', '2026-10-26'],
      'wellington-monthly-budget': ['2026-10-27', '2026-10-26'],
      'tbilisi-monthly-budget': ['2026-10-27', '2026-10-24'],
      'new-zealand-weekly-rent-thirty-nights': ['2026-10-27', null],
      'auckland-hop-cap-airport-transport': ['2026-10-27', null],
      'canggu-monthly-budget': ['2026-10-27', '2026-10-26'],
      'ho-chi-minh-city-monthly-budget': ['2026-10-27', '2026-10-21'],
      'seoul-monthly-budget': ['2026-10-27', '2026-10-26'],
      'korea-workation-f1d-2026': ['2026-10-27', null],
      'seoul-climate-card-short-stay-2026': ['2026-10-27', null],
      'singapore-monthly-budget': ['2026-10-27', '2026-10-26'],
      'hua-hin-monthly-budget': ['2026-10-27', '2026-10-26'],
      'de-rantau-sabah-scope': ['2026-10-27', null],
      'auckland-wellington-beijing-workday': ['2026-10-27', null],
      'monthly-apartment-utilities': ['2026-10-27', null],
      'phuket-monthly-budget': ['2026-10-27', '2026-10-26'],
      'malacca-monthly-budget': ['2026-10-27', '2026-10-26'],
      'remote-visa-income-balance': ['2026-10-27', null],
      'hua-hin-cross-season-thirty-nights': ['2026-10-27', null],
      'singapore-foreign-card-transit-fee': ['2026-10-27', null],
      'cowork-call-hours': ['2026-10-27', null],
      'europe-three-ledger-stays': ['2026-10-28', null],
      'february-after-spring-festival': ['2026-10-28', null],
      'practice-stay-domestic-first': ['2026-10-28', null],
      'same-climate-zone-route': ['2026-10-28', null],
      'shoulder-season-booking': ['2026-10-28', null],
      'three-months-return-checklists': ['2026-10-28', null],
      'empty-home-three-months': ['2026-10-28', null],
      'first-day-three-things': ['2026-10-28', null],
      'jet-lag-first-week': ['2026-10-28', null],
      'one-suitcase-three-months': ['2026-10-28', null],
      'passport-validity-countdown': ['2026-10-28', null],
      'pre-departure-china-admin': ['2026-10-28', null],
      'transit-not-entry': ['2026-10-28', null],
      'daily-services-haircut-dental-glasses': ['2026-10-28', null],
      'exercise-routine-after-moving': ['2026-10-28', null],
      'medication-glasses-prep': ['2026-10-28', null],
      'seeing-a-doctor-abroad-steps': ['2026-10-28', null],
      'solo-stay-safety-checks': ['2026-10-28', null],
      'nomad-medical-insurance-types': ['2026-10-28', null],
      'schengen-90-180-counting': ['2026-10-28', null],
      'emergency-return-home-plan': ['2026-10-28', null],
      'fake-listing-fraud-signals': ['2026-10-28', null],
      'flight-cancellation-chain': ['2026-10-28', null],
      'housing-falls-through-48h': ['2026-10-28', null],
      'passport-lost-day': ['2026-10-28', null],
      'phone-lost-day': ['2026-10-28', null],
      'chinese-community-uses-limits': ['2026-10-28', null],
      'explaining-nomad-life-to-family': ['2026-10-28', null],
      'keeping-contacts-after-return': ['2026-10-28', null],
      'language-course-payback-math': ['2026-10-28', null],
      'language-exchange-hour-for-hour': ['2026-10-28', null],
      'local-events-find-and-judge': ['2026-10-28', null],
      'local-language-how-much': ['2026-10-28', null],
      'local-public-holidays-impact': ['2026-10-28', null],
      'traveling-together-ground-rules': ['2026-10-28', null],
      'volunteering-permit-boundaries': ['2026-10-28', null],
      'april-festival-calendar-first': ['2026-10-28', null],
      'cross-hemisphere-summer-chase': ['2026-10-28', null],
      'extreme-weather-change-plan': ['2026-10-28', null],
      'july-august-summer-price-peak': ['2026-10-28', null],
      'june-europe-summer-daylight': ['2026-10-28', null],
      'march-where-to-go': ['2026-10-28', null],
      'may-off-peak-rainy-season-edge': ['2026-10-28', null],
      'october-where-to-go': ['2026-10-28', null],
      'rain-data-pick-moving-week': ['2026-10-28', null],
      'rainy-season-long-stay-dehumidify': ['2026-10-28', null],
      'read-city-twelve-months': ['2026-10-28', null],
      'september-where-to-go': ['2026-10-28', null],
      'southern-hemisphere-winter-night-meetings': ['2026-10-28', null],
      'typhoon-season-booking-cancellation': ['2026-10-28', null],
      'switch-city-same-country': ['2026-10-28', null],
      'tashkent-entry-stay-extension-checks': ['2026-10-28', null],
      'tashkent-one-month-workday': ['2026-10-28', null],
      'yerevan-tashkent-route-order': ['2026-10-28', null],
      'yerevan-visa-free-long-stay-systems': ['2026-10-28', null],
      'yerevan-workday-timezone-meetings': ['2026-10-28', null],
      'annual-checkup-dental-window': ['2026-10-28', null],
      'drivers-license-car-rental-checks': ['2026-10-28', null],
      'dual-base-system': ['2026-10-28', null],
      'freeze-home-buying-decision': ['2026-10-28', null],
      'passport-blank-pages-count': ['2026-10-28', null],
      'personal-digital-archive': ['2026-10-28', null],
      'return-home-base-choice': ['2026-10-28', null],
      'shipping-to-long-stay-base': ['2026-10-28', null],
      'accessibility-room-viewing-checklist': ['2026-10-28', null],
      'chronic-checkup-calendar-alignment': ['2026-10-28', null],
      'first-job-remote-start-near': ['2026-10-28', null],
      'home-affairs-contact-person': ['2026-10-28', null],
      'one-travels-one-stays-rhythm-budget': ['2026-10-28', null],
      'parents-one-month-three-person': ['2026-10-28', null],
      'partner-not-remote-alignment': ['2026-10-28', null],
      'pre-retirement-trial-stay': ['2026-10-28', null],
      'preschool-child-one-month': ['2026-10-28', null],
      'solo-living-weekly-structure': ['2026-10-28', null],
      '28-nights-vs-month': ['2026-10-28', null],
      'deposit-deductions-checkout': ['2026-10-28', null],
      'emergency-fund-sizing': ['2026-10-28', null],
      'exchange-rate-buffer-line': ['2026-10-28', null],
      'freelancer-social-insurance': ['2026-10-28', null],
      'landlord-payment-proof': ['2026-10-28', null],
      'money-three-layers-abroad': ['2026-10-28', null],
      'tax-residency-183-days': ['2026-10-28', null],
      'end-of-stay-wrap-up-checklist': ['2026-10-28', null],
      'family-visit-two-weeks': ['2026-10-28', null],
      'food-options-monthly-cost': ['2026-12-27', null],
      'language-barrier-repairs-landlord-doctor': ['2026-10-28', null],
      'making-friends-social-budget': ['2026-10-28', null],
      'seasonal-clothes-luggage-storage': ['2026-10-28', null],
      'three-month-room-second-check': ['2026-10-28', null],
      'traveling-with-pets': ['2026-10-28', null],
      'moving-pace-cost': ['2026-10-28', null],
      'border-port-city-short-stay': ['2026-10-28', null],
      'capital-or-second-city-first': ['2026-10-28', null],
      'chiang-rai-slow-month-tradeoffs': ['2026-10-28', null],
      'high-altitude-city-one-month-pacing': ['2026-10-28', null],
      'island-long-stay-three-gates': ['2026-10-28', null],
      'pick-domestic-practice-city': ['2026-10-28', null],
      'shanghai-one-month-work-system-cost': ['2026-10-28', null],
      'shenzhen-as-transition-stop': ['2026-12-27', null],
      'backup-phone-setup': ['2026-10-28', null],
      'buy-gear-locally-payback-line': ['2026-10-28', null],
      'clothing-modules-climate-zones': ['2026-10-28', null],
      'creative-gear-protection-backup': ['2026-10-28', null],
      'gear-redundancy-cables-charging': ['2026-10-28', null],
      'luggage-weight-budget-three-categories': ['2026-10-28', null],
      'noise-cancelling-call-gear-checklist': ['2026-10-28', null],
      'one-backpack-daily-commute-kit': ['2026-10-28', null],
      'plugs-power-multi-country-check': ['2026-10-28', null],
      'valuables-carry-storage-split': ['2026-10-28', null],
      'annual-budget-cap': ['2026-10-28', null],
      'contracts-invoices-freelancer-nodes': ['2026-10-28', null],
      'currency-exchange-four-checks': ['2026-10-28', null],
      'dealing-with-agents-fees-contract': ['2026-10-28', null],
      'deposits-holds-preauthorization': ['2026-10-28', null],
      'early-termination-loss-cut': ['2026-10-28', null],
      'first-week-cash-rhythm': ['2026-10-28', null],
      'freelancer-payment-channels-checklist': ['2026-10-28', null],
      'multi-currency-bookkeeping': ['2026-10-28', null],
      'points-rebates-not-decide': ['2026-10-28', null],
      'renewal-negotiation-second-month': ['2026-10-28', null],
      'rent-negotiation-concessions': ['2026-10-28', null],
      'shared-rent-bill-splitting': ['2026-10-28', null],
      'year-nomad-ledger': ['2026-10-28', null],
      'async-standup-recording-minimum': ['2026-10-28', null],
      'four-day-week-nomad': ['2026-10-28', null],
      'freelancer-milestone-moving-days': ['2026-10-28', null],
      'high-meeting-density-week': ['2026-10-28', null],
      'interview-negotiation-week-no-moving': ['2026-10-28', null],
      'moving-day-work-schedule': ['2026-10-28', null],
      'nap-across-timezones': ['2026-10-28', null],
      'on-call-nomad-limits': ['2026-10-28', null],
      'peak-season-stay-stable': ['2026-10-28', null],
      'portable-monitor-worth-it': ['2026-10-28', null],
      'posture-rotation-workday': ['2026-10-28', null],
      'sleep-after-night-meetings': ['2026-10-28', null],
      'timezone-etiquette-remote-teams': ['2026-10-28', null],
      'work-phone-personal-phone-notifications': ['2026-10-28', null],
      'account-security-before-departure': ['2026-10-28', null],
      'backup-internet-plan': ['2026-10-28', null],
      'confidential-meetings-shared-space': ['2026-10-28', null],
      'home-office-ergonomics-check': ['2026-10-28', null],
      'laptop-breaks-abroad': ['2026-10-28', null],
      'sync-async-work-split': ['2026-10-28', null],
      'two-people-working-from-home': ['2026-10-28', null],
      'working-from-cafes-cost': ['2026-12-27', null],
      'ai-route-planning-three-months': ['2026-10-28', null],
      'custom-ranking-weights': ['2026-10-28', null],
      'map-count-coworking-cafes': ['2026-10-28', null],
      'monthly-cost-three-numbers': ['2026-10-28', null],
      'ai-assistant-verify-official': ['2026-10-28', null],
      'chengdu-monthly-budget': ['2026-10-21', '2026-10-20'],
      'fethiye-monthly-budget': ['2026-10-21', '2026-10-20'],
      'lisbon-monthly-budget': ['2026-10-21', '2026-10-20'],
      'plovdiv-monthly-budget': ['2026-10-21', '2026-10-20'],
      'malaga-monthly-budget': ['2026-10-21', '2026-10-20'],
      'ubud-monthly-budget': ['2026-10-21', '2026-10-20'],
      'madrid-monthly-budget': ['2026-10-21', '2026-10-20'],
      'rain-calendar': ['2026-12-27', null],
      'arrival-meeting-time': ['2026-12-27', null],
      'kitchen-rent-break-even': ['2026-12-27', null],
      'baku-old-city-or-metro-workday': ['2026-12-27', null],
      'november-nomad-destinations': ['2026-11-02', null],
      'monthly-budget-5000': ['2026-10-22', null],
      'beijing-time-remote-work': ['2026-10-22', null],
      'chinese-passport-long-stay': ['2026-10-22', null],
    };
    const midmonthRefresh = new Set(['de-rantau-employee-freelancer-documents', 'de-rantau-sabah-scope', 'hanoi-da-nang-november-workday']);
    const expected = (midmonthRefresh.has(page.slug) ? ['2026-11-14', null]
      : batch[page.slug] ?? (articleBySlug(page.slug).seriesNumber > 4 ? ['2026-10-23', null] : undefined))
      ?? (page.slug === 'pokhara-monthly-budget' ? ['2026-10-20', '2026-10-20']
      : /^(?:dali|kuala-lumpur)-/.test(page.slug) ? ['2026-10-20', '2026-10-19'] : ['2026-10-19', '2026-10-16']);
    assert.deepEqual([page.checkedOn, page.fxDate], expected);
  }
  assert.deepEqual(await buildCityGuides(options), first);
});

test('source topic classification must match its catalog before any output is published', async t => {
  const options = await sandbox(t);
  const articles = publishedArticles().map(article => article.slug === 'november-nomad-destinations' ? {...article, topic: false} : article);
  await assert.rejects(buildCityGuides({...options, articles}), /Guide topic flag must match its source kind/);
  await assert.rejects(access(options.outputDirectory));
});

test('topic guides need sources and checkedOn without an FX date, while budget guides keep the FX requirement', async t => {
  const options = await sandbox(t, {copySources: true});
  const manifestPath = join(options.sourceDirectory, 'publication.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const edit = async (slug, transform) => {
    const path = join(options.sourceDirectory, slug + '.html');
    const before = await readFile(path, 'utf8');
    const after = transform(before);
    assert.notEqual(after, before, 'fixture edit must change the topic source');
    await writeFile(path, after);
    const entry = manifest.articles.find(article => article.slug === slug);
    entry.sha256 = sha256(await readFile(path));
    await writeFile(manifestPath, JSON.stringify(manifest));
  };
  await edit('november-nomad-destinations', html => html.replace('"kind":"topic","checkedOn":"2026-11-02"', '"kind":"topic","checkedOn":null'));
  await assert.rejects(buildCityGuides(options), /source dates and source attribution/);
  await edit('november-nomad-destinations', html => html.replace('"checkedOn":null', '"checkedOn":"2026-11-02"').replace('"sources":{', '"sourcesRenamed":{'));
  await assert.rejects(buildCityGuides(options), /source dates and source attribution/);
  await edit('november-nomad-destinations', html => html.replace('"sourcesRenamed":{', '"sources":{'));
  const report = await buildCityGuides(options);
  assert.equal(report.pages.filter(page => page.fxDate === null).length, 217);
  assert.deepEqual(report.pages.filter(page => page.fxDate === null).map(page => page.slug).sort(), publishedArticles().filter(article => article.topic && article.assetPath).map(article => article.slug).sort());
  await edit('chiang-mai-monthly-budget', html => html.replace('"fx":{"date":"2026-10-16"', '"fx":{"date":null'));
  await assert.rejects(buildCityGuides(options), /Budget guide FX date is required/);
  await edit('chiang-mai-monthly-budget', html => html.replace('"fx":{"date":null', '"fx":{"date":"2026-10-16"'));
  assert.equal((await buildCityGuides(options)).pages.find(page => page.slug === 'chiang-mai-monthly-budget').fxDate, '2026-10-16');
});

test('guide publication rejects missing provenance, approval and changed source bytes before writing outputs', async t => {
  const options = await sandbox(t, {copySources: true});
  const path = join(options.sourceDirectory, 'publication.json');
  const original = JSON.parse(await readFile(path, 'utf8'));
  const changed = structuredClone(original); changed.publication.approved = false;
  await writeFile(path, JSON.stringify(changed));
  await assert.rejects(buildCityGuides(options), /Explicit guide publication approval/);
  await assert.rejects(access(options.outputDirectory), /ENOENT/);
  delete changed.publication; await writeFile(path, JSON.stringify(changed));
  await assert.rejects(buildCityGuides(options), /Explicit guide publication approval/);
  await writeFile(path, JSON.stringify(original));
  const sourcePath = join(options.sourceDirectory, original.articles[0].sourceFile);
  await writeFile(sourcePath, (await readFile(sourcePath, 'utf8')) + '\nchanged');
  await assert.rejects(buildCityGuides(options), /Approved guide source hash changed/);
  await assert.rejects(access(options.outputDirectory), /ENOENT/);
  await rm(path);
  await assert.rejects(buildCityGuides(options), /ENOENT/);
});

test('guide publication refuses undeclared raw evidence and missing image materials', async t => {
  const options = await sandbox(t, {copySources: true});
  const path = join(options.sourceDirectory, 'publication.json');
  const original = JSON.parse(await readFile(path, 'utf8'));
  const injected = structuredClone(original);
  injected.assets.push({source: 'evidence/raw.json', destination: 'evidence/raw.json', sha256: sha256('{}')});
  await writeFile(path, JSON.stringify(injected));
  await assert.rejects(buildCityGuides(options), /not in the guide publication allowlist/);
  const missing = structuredClone(original); missing.assets = missing.assets.filter(asset => !asset.source.includes('og-chiang-mai'));
  await writeFile(path, JSON.stringify(missing));
  await assert.rejects(buildCityGuides(options), /required public guide asset is missing/);
  await writeFile(path, JSON.stringify(original));
  await rm(join(options.sourceDirectory, original.assets[0].source));
  await assert.rejects(buildCityGuides(options), /ENOENT/);
  await assert.rejects(access(options.outputDirectory), /ENOENT/);
});

test('withdrawn guides and unrelated stale assets disappear from owned build directories', async t => {
  const options = await sandbox(t);
  await buildCityGuides(options);
  await mkdir(join(options.assetDirectory, 'evidence'), {recursive: true});
  await writeFile(join(options.assetDirectory, 'evidence/raw.json'), '{}');
  const articles = publishedArticles().map(article => article.slug === guide.slug ? {...article, status: 'draft'} : article);
  const result = await buildCityGuides({...options, articles});
  assert.equal(result.pages.length, publishedArticles().filter(article => article.assetPath).length - 1);
  assert.deepEqual(await filesUnder(options.outputDirectory), publishedArticles().filter(article => article.assetPath && article.slug !== guide.slug).map(article => article.slug + '.html').sort());
  assert.doesNotMatch((await filesUnder(options.assetDirectory)).join('\n'), /chiang-mai-akha|chiang-mai-baannoi|chiang-mai-jida|chiang-mai-realspace|og-chiang-mai|evidence|raw/);
  assert.match((await filesUnder(options.assetDirectory)).join('\n'), /chiang-mai-nimman-street/, 'a photo shared with a published topic page stays while that topic page still uses it');
  const empty = await buildCityGuides({...options, articles: []});
  assert.equal(empty.pages.length, 0);
  assert.deepEqual(await filesUnder(options.outputDirectory), []);
  assert.deepEqual(await filesUnder(options.assetDirectory), []);
});
