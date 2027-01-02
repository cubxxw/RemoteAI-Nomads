import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { evaluateStayCheck, buildStayCheckIcs } from '../public/modules/stay-check-model.js';
import {
  canTrialStayCheck,
  createStayCheckState,
  downloadStayCheckIcs,
  exportHint,
  formatStayCheckResult,
  initStayCheck,
  reduceStayCheckState,
  stayCheckFormMarkup,
} from '../public/modules/stay-check.js';

const file = path => readFile(new URL(path, import.meta.url), 'utf8');

const confirmedFixed = (overrides = {}) => createStayCheckState({
  mode: 'quota',
  entry: '2027-03-06',
  exit: '2027-03-18',
  limitDays: '14',
  quotaKind: 'fixed-total',
  usedDays: '2',
  inclusiveDays: true,
  samePermit: true,
  historyComplete: true,
  deduped: true,
  validityPurpose: 'none',
  ...overrides,
});

test('first screen defaults to span-only with no condition pre-confirmed', () => {
  const state = createStayCheckState();
  assert.equal(state.mode, 'span');
  assert.equal(state.entry, '');
  assert.equal(state.exit, '');
  assert.equal(state.inclusiveDays, false);
  assert.equal(state.singleHistoryNotApplicable, false);
  assert.equal(state.samePermit, false);
  assert.equal(state.historyComplete, false);
  assert.equal(state.deduped, false);
  assert.equal(state.quotaKind, '');
  assert.equal(state.validityPurpose, 'unconfirmed');
  assert.equal(state.additionalDepartureLimitEnabled, false);
  assert.equal(state.trialOrigin, null);
  const evaluation = evaluateStayCheck(state);
  assert.equal(evaluation.datesValid, false);
  assert.equal(evaluation.spanDays, null);
  assert.equal(evaluation.quota, null);
  assert.equal(evaluation.exportReady, false);
  assert.match(formatStayCheckResult(evaluation), /请填写计划入境日/);
  assert.doesNotMatch(formatStayCheckResult(evaluation), /超出|余 \d|待核|边界/);
});

test('form markup is keyboard/screen-reader ready, defaults closed and has no submission or inline handlers', () => {
  const markup = stayCheckFormMarkup();
  assert.doesNotMatch(markup, /<form\b|\saction=|\smethod=|\son[a-z]+=/i);
  for (const tag of markup.matchAll(/<button\b[^>]*>/g)) assert.match(tag[0], /type="button"/);
  assert.match(markup, /<input type="radio" name="stay-check-mode" value="span" data-field="mode" checked>/);
  assert.match(markup, /<input type="radio" name="stay-check-mode" value="quota" data-field="mode">/);
  assert.equal((markup.match(/type="checkbox"[^>]*\bchecked\b/gi) || []).length, 0, 'no condition pre-checked');
  assert.doesNotMatch(markup, /<option[^>]*\bselected\b/);
  assert.match(markup, /<option value="">请选择（尚未确认）<\/option>/);
  assert.match(markup, /<option value="unconfirmed">尚未确认<\/option>/);
  assert.match(markup, /data-quota-section hidden/);
  assert.match(markup, /data-fixed-only hidden/);
  assert.match(markup, /data-single-only hidden/);
  assert.match(markup, /data-validity-date hidden/);
  assert.match(markup, /data-additional-departure hidden/);
  assert.match(markup, /data-additional-departure-date hidden/);
  assert.match(markup, /data-field="additionalDepartureLimitEnabled"/);
  assert.match(markup, /另有已确认的离境上限（勾选后填写日期）/);
  assert.match(markup, /data-field="additionalDepartureLimit"/);
  assert.match(markup, /data-result-body aria-live="polite" aria-atomic="true"/);
  assert.match(markup, /data-export-feedback role="status"/);
  for (const id of [
    'stay-check-entry', 'stay-check-exit', 'stay-check-limit', 'stay-check-kind',
    'stay-check-used', 'stay-check-validity', 'stay-check-validity-date', 'stay-check-additional-limit',
  ]) assert.ok(markup.includes(`for="${id}"`), 'label for ' + id);
  for (const described of markup.matchAll(/aria-describedby="([^"]+)"/g)) {
    for (const id of described[1].split(/\s+/)) assert.ok(markup.includes(`id="${id}"`), 'describedby target ' + id);
  }
  assert.match(markup, /aria-label="试算、还原与清空"/);
  assert.match(markup, />提前一天试算</);
  assert.match(markup, />还原</);
  assert.match(markup, />清空</);
  assert.match(markup, />导出本地 \.ics 复核事件</);
  assert.match(markup, /只填一个已经核对并去重的历史汇总数，本页不能替你查重/);
  for (const input of markup.matchAll(/<input\b[^>]*type="(?:date|number)"[^>]*>/g)) {
    assert.match(input[0], /autocomplete="off"/);
  }
});

test('trial action is reversible, repeatable without accumulation, and manual date edits clear its origin', () => {
  const start = confirmedFixed();
  const first = evaluateStayCheck(start);
  assert.equal(first.spanDays, 13);
  assert.equal(first.quota.status, 'over');
  assert.equal(first.quota.overBy, 1);
  assert.equal(first.exportReady, false);

  const once = reduceStayCheckState(start, { type: 'trial' });
  assert.equal(once.exit, '2027-03-17');
  assert.equal(once.trialOrigin, '2027-03-18');
  const second = evaluateStayCheck(once);
  assert.equal(second.spanDays, 12);
  assert.equal(second.quota.status, 'ok');
  assert.equal(second.quota.remainingDays, 0);
  assert.equal(second.exportReady, true);
  assert.match(formatStayCheckResult(second), /余 0 天/);

  const twice = reduceStayCheckState(once, { type: 'trial' });
  assert.equal(twice.exit, '2027-03-16');
  assert.equal(twice.trialOrigin, '2027-03-18');
  const third = evaluateStayCheck(twice);
  assert.equal(third.spanDays, 11);
  assert.equal(third.quota.overBy, 0);
  assert.equal(third.quota.remainingDays, 1);
  assert.equal(third.quota.availableDays, 12);
  assert.match(formatStayCheckResult(third), /余 1 天/);

  const restored = reduceStayCheckState(twice, { type: 'restore' });
  assert.equal(restored.exit, '2027-03-18');
  assert.equal(restored.trialOrigin, null);
  const back = evaluateStayCheck(restored);
  assert.equal(back.spanDays, 13);
  assert.equal(back.quota.status, 'over');
  assert.equal(back.quota.overBy, 1);
  assert.equal(reduceStayCheckState(restored, { type: 'restore' }), restored);

  const manual = reduceStayCheckState(once, { type: 'input', field: 'exit', value: '2027-03-10' });
  assert.equal(manual.exit, '2027-03-10');
  assert.equal(manual.trialOrigin, null);

  const sameDay = createStayCheckState({ entry: '2027-07-02', exit: '2027-07-02' });
  assert.equal(canTrialStayCheck(sameDay), false);
  assert.equal(reduceStayCheckState(sameDay, { type: 'trial' }), sameDay);
  const invalid = createStayCheckState({ entry: '2027-03-06', exit: '2027-02-29' });
  assert.equal(canTrialStayCheck(invalid), false);
  assert.equal(reduceStayCheckState(invalid, { type: 'trial' }), invalid);
  const noOrigin = reduceStayCheckState(createStayCheckState(), { type: 'restore' });
  assert.deepEqual(noOrigin, createStayCheckState());
});

test('clear resets every field, confirmation and trial state; invalid edits leave no stale result', () => {
  const filled = confirmedFixed();
  const trialed = reduceStayCheckState(filled, { type: 'trial' });
  const cleared = reduceStayCheckState(trialed, { type: 'clear' });
  assert.deepEqual(cleared, createStayCheckState());
  const emptyResult = evaluateStayCheck(cleared);
  assert.equal(emptyResult.spanDays, null);
  assert.equal(emptyResult.exportReady, false);
  assert.doesNotMatch(formatStayCheckResult(emptyResult), /2027-03-17|余 0|超出/);

  const valid = evaluateStayCheck(confirmedFixed({ exit: '2027-03-17' }));
  assert.match(formatStayCheckResult(valid), /余 0 天/);
  const broken = reduceStayCheckState(confirmedFixed({ exit: '2027-03-17' }), { type: 'input', field: 'exit', value: '2027-02-29' });
  const invalidResult = evaluateStayCheck(broken);
  assert.equal(invalidResult.datesValid, false);
  assert.equal(invalidResult.spanDays, null);
  assert.equal(invalidResult.quota, null);
  assert.equal(invalidResult.exportReady, false);
  const brokenText = formatStayCheckResult(invalidResult);
  assert.match(brokenText, /不是有效公历日期/);
  assert.doesNotMatch(brokenText, /12 天|余 0|2027-03-17|超出/);

  const reversed = createStayCheckState({ mode: 'quota', quotaKind: 'single', entry: '2027-03-18', exit: '2027-03-06', limitDays: '30', inclusiveDays: true, singleHistoryNotApplicable: true, validityPurpose: 'none' });
  const reversedResult = evaluateStayCheck(reversed);
  assert.deepEqual(reversedResult.dateErrors, ['reversed']);
  assert.match(formatStayCheckResult(reversedResult), /早于入境日期/);
  assert.doesNotMatch(formatStayCheckResult(reversedResult), /日期跨度|余 0|超出|2027-03-17/);
});

test('span-only mode never judges quota even when the limit is filled and smaller than the span', () => {
  const state = createStayCheckState({ mode: 'span', entry: '2027-11-01', exit: '2027-12-01', limitDays: '30' });
  const result = evaluateStayCheck(state);
  assert.equal(result.spanDays, 31);
  assert.equal(result.quota, null);
  assert.equal(result.exportReady, true);
  const text = formatStayCheckResult(result);
  assert.match(text, /日期跨度：31 天/);
  assert.match(text, /只数天数，不判断额度/);
  assert.doesNotMatch(text, /超出|余 \d|待核|边界/);

  const quota = evaluateStayCheck({ ...state, mode: 'quota' });
  assert.equal(quota.quota.status, 'pending');
  assert.ok(quota.quota.reasons.includes('quota-kind-missing'));
  assert.ok(quota.quota.reasons.includes('counting-convention-unconfirmed'));
  assert.ok(quota.quota.reasons.includes('validity-purpose-unconfirmed'));
  assert.equal(quota.exportReady, false);
  const pendingText = formatStayCheckResult(quota);
  assert.match(pendingText, /待核/);
  assert.doesNotMatch(pendingText, /用尽|余量|余 \d|超出|边界|2027-11-30/);
});

test('acceptance flow: 31 days vs 30, one-day-earlier trial resolves and exports locally, restore returns', () => {
  const initial = createStayCheckState({
    mode: 'quota', entry: '2027-11-01', exit: '2027-12-01', limitDays: '30',
    quotaKind: 'single', inclusiveDays: true, singleHistoryNotApplicable: true, validityPurpose: 'none',
  });
  const over = evaluateStayCheck(initial);
  assert.equal(over.spanDays, 31);
  assert.equal(over.quota.status, 'over');
  assert.equal(over.quota.overBy, 1);
  assert.equal(over.quota.boundaryDate, '2027-11-30');
  assert.equal(over.exportReady, false);
  const overText = formatStayCheckResult(over);
  assert.match(overText, /超出 1 天/);
  assert.match(overText, /2027-11-30/);
  assert.doesNotMatch(exportHint(over), /会导出/);
  assert.equal(buildStayCheckIcs(over), null);

  const improved = reduceStayCheckState(initial, { type: 'trial' });
  assert.equal(improved.exit, '2027-11-30');
  const ok = evaluateStayCheck(improved);
  assert.equal(ok.spanDays, 30);
  assert.equal(ok.quota.status, 'ok');
  assert.equal(ok.quota.remainingDays, 0);
  assert.equal(ok.quota.boundaryDate, '2027-11-30');
  assert.equal(ok.exportReady, true);
  assert.match(formatStayCheckResult(ok), /余 0 天/);
  assert.match(exportHint(ok), /会导出/);
  const ics = buildStayCheckIcs(ok, { now: new Date('2027-10-01T08:00:00Z') });
  assert.ok(ics);
  const unfolded = ics.replace(/\r\n[ \t]/g, '');
  assert.match(unfolded, /DTSTART;VALUE=DATE:20271101/);
  assert.match(unfolded, /DTEND;VALUE=DATE:20271201/);
  assert.match(unfolded, /SUMMARY:马来西亚行程日期复核/);
  assert.match(unfolded, /最晚离境日 2027-11-30/);

  const back = reduceStayCheckState(improved, { type: 'restore' });
  assert.equal(back.exit, '2027-12-01');
  const again = evaluateStayCheck(back);
  assert.equal(again.quota.status, 'over');
  assert.equal(again.exportReady, false);
});

test('pending, unsupported and independent conflicts are formatted with their premises and safe exits', () => {
  const base = confirmedFixed({ exit: '2027-03-17' });
  for (const change of [{ validityPurpose: 'unconfirmed' }, { historyComplete: false }, { inclusiveDays: false }, { deduped: false }]) {
    const result = evaluateStayCheck({ ...base, ...change });
    assert.equal(result.quota.status, 'pending');
    const text = formatStayCheckResult(result);
    assert.match(text, /待核/);
    assert.doesNotMatch(text, /用尽|余量|余 \d|超出|边界|2027-03-17/);
  }
  const dedupe = formatStayCheckResult(evaluateStayCheck({ ...base, deduped: false }));
  assert.match(dedupe, /无法替你查重/);
  assert.match(dedupe, /已去重/);

  for (const quotaKind of ['rolling-90-180', 'combined-jurisdictions', 'extension-application']) {
    const result = evaluateStayCheck(createStayCheckState({
      mode: 'quota', quotaKind, entry: '2027-03-06', exit: '2027-03-10', limitDays: '90',
      inclusiveDays: true, singleHistoryNotApplicable: true, validityPurpose: 'none',
    }));
    const text = formatStayCheckResult(result);
    assert.match(text, /不支持/);
    assert.doesNotMatch(text, /余 \d|超出|边界|2027-/);
  }

  const entryOnly = createStayCheckState({
    mode: 'quota', quotaKind: 'single', entry: '2027-03-06', exit: '2027-03-10', limitDays: '10',
    inclusiveDays: true, singleHistoryNotApplicable: true,
    validityPurpose: 'entry-only', validityDate: '2027-03-08',
    additionalDepartureLimitEnabled: true, additionalDepartureLimit: '2027-03-09',
  });
  const conflict = evaluateStayCheck(entryOnly);
  assert.equal(conflict.conflicts.length, 1);
  assert.equal(conflict.exportReady, false);
  const conflictText = formatStayCheckResult(conflict);
  assert.match(conflictText, /独立冲突/);
  assert.match(conflictText, /2027-03-09/);
  assert.match(conflictText, /日期跨度：5 天/);
  assert.match(conflictText, /2027-03-08/);
  assert.match(conflictText, /仅限入境使用|仅用于入境核对/);
  assert.doesNotMatch(conflictText, /2027-03-03|2027-03-04|2027-03-05/);
});


test('departure-limit checkbox blocks blank or stale limits and basis separates validity overruns', () => {
  const base = {
    mode: 'quota', quotaKind: 'single', entry: '2027-03-06', exit: '2027-03-10', limitDays: '10',
    inclusiveDays: true, singleHistoryNotApplicable: true,
    validityPurpose: 'entry-only', validityDate: '2027-03-08',
  };
  const incomplete = evaluateStayCheck({ ...base, additionalDepartureLimitEnabled: true, additionalDepartureLimit: '' });
  assert.equal(incomplete.status, 'needs_review');
  assert.ok(incomplete.missing.includes('exit_deadline'));
  assert.ok(incomplete.reasons.includes('missing_exit_deadline'));
  assert.equal(incomplete.exportReady, false);
  const incompleteText = formatStayCheckResult(incomplete);
  assert.match(incompleteText, /待核/);
  assert.match(incompleteText, /缺已确认的离境上限日期/);
  assert.doesNotMatch(incompleteText, /余 5 天|边界|2027-03-15/);

  const disabled = evaluateStayCheck({ ...base, additionalDepartureLimitEnabled: false, additionalDepartureLimit: '2027-03-09' });
  assert.equal(disabled.status, 'within');
  assert.deepEqual(disabled.conflicts, []);
  assert.equal(disabled.exportReady, true);
  assert.doesNotMatch(formatStayCheckResult(disabled), /独立冲突/);

  const enabled = evaluateStayCheck({ ...base, additionalDepartureLimitEnabled: true, additionalDepartureLimit: '2027-03-09' });
  assert.equal(enabled.status, 'over');
  assert.deepEqual(enabled.conflicts, [{ date: '2027-03-10', reason: 'exit_deadline_exceeded' }]);
  assert.equal(enabled.exportReady, false);

  const entryOver = evaluateStayCheck({
    mode: 'quota', quotaKind: 'single', entry: '2027-03-10', exit: '2027-03-10', limitDays: '30',
    inclusiveDays: true, singleHistoryNotApplicable: true,
    validityPurpose: 'entry-only', validityDate: '2027-03-08',
  });
  const entryText = formatStayCheckResult(entryOver);
  assert.doesNotMatch(entryText, /按所填上限超|按你确认的上限：超出|超出 2 天/);
  assert.match(entryText, /已确认入境截止 2027-03-08/);
  assert.match(entryText, /晚于截止日 2 天/);
  assert.match(entryText, /2027-03-10/);
  assert.doesNotMatch(entryText, /按此口径的日期边界/);

  const preEntryLimit = evaluateStayCheck({
    mode: 'quota', quotaKind: 'single', entry: '2027-03-06', exit: '2027-03-06', limitDays: '30',
    inclusiveDays: true, singleHistoryNotApplicable: true,
    validityPurpose: 'departure-limit', validityDate: '2027-03-05',
  });
  assert.equal(preEntryLimit.latest_departure_date, null);
  const preEntryText = formatStayCheckResult(preEntryLimit);
  assert.doesNotMatch(preEntryText, /最晚离境日 2027-03-05|Null|undefined/);
  assert.match(preEntryText, /按此口径没有可用日期/);

  const invalidUsed = evaluateStayCheck(createStayCheckState({
    mode: 'quota', quotaKind: 'fixed-total', entry: '2027-03-06', exit: '2027-03-17', limitDays: '10', usedDays: '12',
    inclusiveDays: true, samePermit: true, historyComplete: true, deduped: true, validityPurpose: 'none',
  }));
  const invalidText = formatStayCheckResult(invalidUsed);
  assert.match(invalidText, /无法计算：已用天数必须是非负整数且不超过所填上限。/);
  assert.doesNotMatch(invalidText, /请检查输入/);
});

test('local .ics download happens only on explicit call, uses an object URL, and never auto-writes or navigates', () => {
  const evaluation = evaluateStayCheck(confirmedFixed({ exit: '2027-03-17' }));
  const events = [];
  let blobParts = null;
  let blobType = null;
  const links = [];
  class FakeBlob {
    constructor(parts, options) { blobParts = parts; blobType = options?.type; }
  }
  const document = {
    createElement(tag) {
      events.push('create:' + tag);
      const link = { tag, href: '', download: '', click() { events.push('click'); }, remove() { events.push('remove'); } };
      links.push(link);
      return link;
    },
    body: {
      appendChild(node) { events.push('append'); return node; },
      removeChild() { events.push('removeChild'); },
    },
  };
  const URL = {
    createObjectURL() { events.push('object-url'); return 'blob:local-only'; },
    revokeObjectURL(href) { events.push('revoke:' + href); },
  };
  const env = {
    document, Blob: FakeBlob, URL,
    now: new Date('2027-01-02T03:04:05Z'),
    setTimeout(callback) { events.push('timeout'); callback(); },
  };

  // Rendering/formatting above must not have touched the environment or started a download.
  assert.deepEqual(events, []);
  assert.equal(downloadStayCheckIcs(evaluation, env), true);
  assert.deepEqual(events, ['object-url', 'create:a', 'append', 'click', 'remove', 'timeout', 'revoke:blob:local-only']);
  assert.equal(blobType, 'text/calendar;charset=utf-8');
  assert.match(blobParts[0], /^BEGIN:VCALENDAR\r\n/);
  assert.match(blobParts[0], /DTSTART;VALUE=DATE:20270306/);
  assert.match(blobParts[0], /DTEND;VALUE=DATE:20270318/);
  assert.equal(links[0].href, 'blob:local-only');
  assert.equal(links[0].download, 'stay-check-2027-03-06.ics');

  // Incomplete, pending, unsupported or over-limit states never reach the download API.
  events.length = 0;
  for (const state of [
    createStayCheckState(),
    { ...confirmedFixed({ exit: '2027-03-17' }), validityPurpose: 'unconfirmed' },
    { ...confirmedFixed({ exit: '2027-03-17' }), quotaKind: 'rolling-90-180' },
    confirmedFixed(),
    { ...confirmedFixed({ exit: '2027-03-17' }), validityPurpose: 'entry-only', validityDate: '2027-03-08', additionalDepartureLimitEnabled: true, additionalDepartureLimit: '2027-03-09' },
  ]) {
    const result = evaluateStayCheck(state);
    assert.equal(result.exportReady, false);
    assert.equal(downloadStayCheckIcs(result, env), false);
  }
  assert.deepEqual(events, []);
  assert.equal(downloadStayCheckIcs(evaluation, { document, Blob: FakeBlob }), false);
  assert.deepEqual(events, []);
});

test('no storage, URL query, network, logging or sharing API appears in the stay-check modules', async () => {
  const sources = [
    await file('../public/modules/stay-check.js'),
    await file('../public/modules/stay-check-model.js'),
  ];
  const forbidden = [
    /\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/, /\bdocument\.cookie\b/, /\bcaches\b/,
    /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bsendBeacon\b/, /\bWebSocket\b/, /\bEventSource\b/,
    /\bnavigator\.share\b/, /\bnavigator\.clipboard\b/, /\bwindow\.open\b/,
    /\bconsole\s*\./, /\bhistory\s*\./, /\blocation\s*\./, /\bpushState\b/, /\breplaceState\b/,
    /\bURLSearchParams\b/, /\bFormData\b/, /\bserviceWorker\b/i,
  ];
  for (const source of sources) {
    for (const pattern of forbidden) assert.doesNotMatch(source, pattern, pattern.source);
  }
});

test('repeated attempts are pure and leave frozen inputs and global objects untouched', () => {
  const beforeGlobals = Object.keys(globalThis).sort();
  const frozen = Object.freeze({
    mode: 'quota', quotaKind: 'fixed-total', entry: '2027-03-06', exit: '2027-03-18',
    limitDays: '14', usedDays: '2', inclusiveDays: true, samePermit: true,
    historyComplete: true, deduped: true, validityPurpose: 'none',
  });
  const frozenResult = evaluateStayCheck(frozen);
  assert.equal(frozenResult.quota.overBy, 1);
  assert.deepEqual(frozen, {
    mode: 'quota', quotaKind: 'fixed-total', entry: '2027-03-06', exit: '2027-03-18',
    limitDays: '14', usedDays: '2', inclusiveDays: true, samePermit: true,
    historyComplete: true, deduped: true, validityPurpose: 'none',
  });

  let state = Object.freeze(confirmedFixed());
  const next = reduceStayCheckState(state, { type: 'trial' });
  assert.equal(state.exit, '2027-03-18');
  assert.equal(next.exit, '2027-03-17');
  state = next;
  for (let index = 0; index < 150; index += 1) {
    const entry = index % 9 === 0 ? '2027-02-29' : '2027-03-' + String(1 + (index % 28)).padStart(2, '0');
    const exit = index % 7 === 0 ? '' : '2027-03-' + String(1 + ((index * 3) % 28)).padStart(2, '0');
    state = reduceStayCheckState(state, { type: 'input', field: 'entry', value: entry });
    state = reduceStayCheckState(state, { type: 'input', field: 'exit', value: exit });
    if (index % 5 === 0) state = reduceStayCheckState(state, { type: 'trial' });
    if (index % 11 === 0) state = reduceStayCheckState(state, { type: 'restore' });
    if (index % 17 === 0) state = reduceStayCheckState(state, { type: 'clear' });
    const evaluation = evaluateStayCheck(state);
    formatStayCheckResult(evaluation);
    exportHint(evaluation);
    buildStayCheckIcs(evaluation, { now: new Date('2027-01-02T00:00:00Z') });
  }
  assert.deepEqual(Object.keys(globalThis).sort(), beforeGlobals);
  assert.equal(typeof initStayCheck, 'function');
  assert.equal(initStayCheck(null), null);
});

test('stylesheet is scoped, narrow-screen safe and exposes visible keyboard focus', async () => {
  const css = await file('../public/stay-check.css');
  assert.match(css, /\.stay-check\s*\{/);
  assert.match(css, /box-sizing:\s*border-box/);
  assert.match(css, /max-width:\s*100%/);
  assert.match(css, /min-width:\s*0/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /flex-wrap:\s*wrap/);
  assert.match(css, /@media \(max-width: 480px\)/);
  assert.match(css, /@media \(max-width: 360px\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.stay-check \[hidden\]\s*\{\s*display:\s*none !important;/);
  for (const match of css.matchAll(/(?:^|[;{\s])(width|min-width)\s*:\s*(\d+)px/g)) {
    assert.ok(Number(match[2]) <= 280, 'no fixed width wider than a 320px viewport: ' + match[0]);
  }
});
