import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysISO,
  buildStayCheckIcs,
  evaluateStayCheck,
  inclusiveDaySpan,
  isValidISODate,
  parseISODate,
} from '../public/modules/stay-check-model.js';
import { formatStayCheckResult, exportHint } from '../public/modules/stay-check.js';

// S01-S14 use 2027 when the year is omitted, matching the shared acceptance
// baseline. All fixtures are synthetic and offline.
const D = value => /^\d{2}-\d{2}$/.test(value) ? '2027-' + value : value;

const single = (overrides = {}) => ({
  mode: 'quota',
  quotaKind: 'single',
  entry: D('03-06'),
  exit: D('03-06'),
  limitDays: '30',
  inclusiveDays: true,
  singleHistoryNotApplicable: true,
  validityPurpose: 'none',
  ...overrides,
});

const fixed = (overrides = {}) => ({
  mode: 'quota',
  quotaKind: 'fixed-total',
  entry: D('03-06'),
  exit: D('03-18'),
  limitDays: '14',
  usedDays: '2',
  inclusiveDays: true,
  samePermit: true,
  historyComplete: true,
  deduped: true,
  validityPurpose: 'none',
  ...overrides,
});

test('S01 fixed total 14 with 2 used over 03-06 to 03-18 by 1 day, boundary 03-17', () => {
  const result = evaluateStayCheck(fixed());
  assert.equal(result.datesValid, true);
  assert.equal(result.spanDays, 13);
  assert.equal(result.quota.status, 'over');
  assert.equal(result.quota.availableDays, 12);
  assert.equal(result.quota.overBy, 1);
  assert.equal(result.quota.remainingDays, 0);
  assert.equal(result.quota.boundaryDate, '2027-03-17');
  assert.equal(result.exportReady, false);
  const text = formatStayCheckResult(result);
  assert.match(text, /日期跨度：13 天/);
  assert.match(text, /超出 1 天/);
  assert.match(text, /2027-03-17/);
  assert.match(text, /固定总额 14 天 − 已用 2 天/);
});

test('S02 same fixed total changed to 03-17: 12 days, 0 remaining', () => {
  const result = evaluateStayCheck(fixed({ exit: D('03-17') }));
  assert.equal(result.spanDays, 12);
  assert.equal(result.quota.status, 'ok');
  assert.equal(result.quota.overBy, 0);
  assert.equal(result.quota.remainingDays, 0);
  assert.equal(result.quota.boundaryDate, '2027-03-17');
  assert.equal(result.exportReady, true);
  assert.match(formatStayCheckResult(result), /余 0 天/);
});

test('S03 changed to 03-16: 11 days, 1 remaining; consecutive retries do not accumulate', () => {
  const first = evaluateStayCheck(fixed({ exit: D('03-18') }));
  const second = evaluateStayCheck(fixed({ exit: D('03-17') }));
  const third = evaluateStayCheck(fixed({ exit: D('03-16') }));
  assert.deepEqual([first.spanDays, second.spanDays, third.spanDays], [13, 12, 11]);
  assert.deepEqual([first.quota.overBy, second.quota.remainingDays, third.quota.remainingDays], [1, 0, 1]);
  assert.equal(third.quota.status, 'ok');
  assert.equal(third.quota.remainingDays, 1);
  assert.equal(third.quota.boundaryDate, '2027-03-17');
  assert.equal(third.quota.availableDays, 12);
  assert.match(formatStayCheckResult(third), /余 1 天/);
});

test('S04 single 1, same-day entry and exit on 07-02, 1 day and 0 remaining', () => {
  const result = evaluateStayCheck(single({ entry: D('07-02'), exit: D('07-02'), limitDays: '1' }));
  assert.equal(result.spanDays, 1);
  assert.equal(result.quota.status, 'ok');
  assert.equal(result.quota.remainingDays, 0);
  assert.equal(result.quota.boundaryDate, '2027-07-02');
  assert.match(formatStayCheckResult(result), /日期跨度：1 天/);
});

test('S05 single 30, 01-01 to 01-31, 31 days over by 1', () => {
  const result = evaluateStayCheck(single({ entry: D('01-01'), exit: D('01-31'), limitDays: '30' }));
  assert.equal(result.spanDays, 31);
  assert.equal(result.quota.status, 'over');
  assert.equal(result.quota.overBy, 1);
  assert.equal(result.quota.boundaryDate, '2027-01-30');
  assert.equal(result.exportReady, false);
  assert.match(formatStayCheckResult(result), /超出 1 天/);
});

test('S06 single 3, 2028-02-28 to 03-01 across leap day, 3 days, 0 remaining', () => {
  const result = evaluateStayCheck(single({ entry: '2028-02-28', exit: '2028-03-01', limitDays: '3' }));
  assert.equal(result.spanDays, 3);
  assert.equal(result.quota.status, 'ok');
  assert.equal(result.quota.remainingDays, 0);
  assert.equal(result.quota.boundaryDate, '2028-03-01');
});

test('S07 single 3, 2026-12-31 to 2027-01-02 across the year, 3 days', () => {
  const result = evaluateStayCheck(single({ entry: '2026-12-31', exit: '2027-01-02', limitDays: '3' }));
  assert.equal(result.spanDays, 3);
  assert.equal(result.quota.status, 'ok');
  assert.equal(result.quota.remainingDays, 0);
  assert.equal(result.quota.boundaryDate, '2027-01-02');
});

test('S08 New York DST crossing 2027-03-13 to 03-15 stays 3 calendar days', () => {
  const result = evaluateStayCheck(single({ entry: '2027-03-13', exit: '2027-03-15', limitDays: '3', timeZone: 'America/New_York' }));
  assert.equal(result.spanDays, 3);
  assert.equal(result.quota.status, 'ok');
  assert.equal(result.quota.remainingDays, 0);
  assert.equal(result.quota.boundaryDate, '2027-03-15');
  // The pure civil-date helpers do not read timezone or elapsed seconds.
  assert.equal(addDaysISO('2027-03-13', 2), '2027-03-15');
  assert.equal(inclusiveDaySpan('2027-03-13', '2027-03-15'), 3);
});

test('S09 reversed order and nonexistent 2027-02-29 are rejected without any result residue', () => {
  const reversed = evaluateStayCheck(single({ entry: D('03-18'), exit: D('03-06') }));
  assert.equal(reversed.datesValid, false);
  assert.deepEqual(reversed.dateErrors, ['reversed']);
  assert.equal(reversed.spanDays, null);
  assert.equal(reversed.quota, null);
  assert.equal(reversed.exportReady, false);
  const reversedText = formatStayCheckResult(reversed);
  assert.match(reversedText, /早于入境日期/);
  assert.match(reversedText, /请检查日期顺序/);
  assert.equal(reversed.status, 'invalid');
  assert.deepEqual(reversed.reasons, ['invalid_date_range']);
  assert.doesNotMatch(reversedText, /日期跨度|余 0|超出|2027-03-17/);

  const leap = evaluateStayCheck(single({ entry: '2027-02-29', exit: D('03-06') }));
  assert.equal(leap.datesValid, false);
  assert.deepEqual(leap.dateErrors, ['entry-invalid']);
  assert.equal(leap.spanDays, null);
  assert.equal(leap.quota, null);
  assert.equal(leap.exportReady, false);
  assert.equal(buildStayCheckIcs(leap), null);
  assert.doesNotMatch(formatStayCheckResult(leap), /日期跨度|余 0|超出/);
  assert.equal(isValidISODate('2027-02-29'), false);
  assert.equal(isValidISODate('2028-02-29'), true);
});

test('S10 used equals total: one more day is over by 1 with no available date', () => {
  const result = evaluateStayCheck(fixed({ entry: D('03-06'), exit: D('03-06'), usedDays: '14' }));
  assert.equal(result.spanDays, 1);
  assert.equal(result.quota.availableDays, 0);
  assert.equal(result.quota.status, 'over');
  assert.equal(result.quota.overBy, 1);
  assert.equal(result.quota.remainingDays, 0);
  assert.equal(result.quota.boundaryDate, null);
  assert.equal(result.exportReady, false);
  const text = formatStayCheckResult(result);
  assert.match(text, /超出 1 天/);
  assert.match(text, /没有可用日期/);
  assert.doesNotMatch(text, /2027-03-05/);
  assert.equal(result.quota.boundaryDate, null);
});

test('S11 unconfirmed validity purpose, missing history and unknown counting convention stay pending', () => {
  const base = fixed({ exit: D('03-17') });
  const valid = evaluateStayCheck(base);
  assert.equal(valid.quota.status, 'ok');
  assert.equal(valid.quota.remainingDays, 0);

  const cases = [
    [{ validityPurpose: 'unconfirmed' }, 'validity-purpose-unconfirmed', 12],
    [{ historyComplete: false }, 'history-missing', 12],
    [{ inclusiveDays: false }, 'counting-convention-unconfirmed', null],
  ];
  for (const [change, reason, span] of cases) {
    const result = evaluateStayCheck({ ...base, ...change });
    assert.equal(result.quota.status, 'pending', reason);
    assert.ok(result.quota.reasons.includes(reason), reason);
    assert.equal(result.status, 'needs_review', reason);
    assert.equal(result.spanDays, span, reason);
    assert.equal(result.span_days, span, reason);
    assert.equal(result.remaining_days, null, reason);
    assert.equal(result.over_by_days, null, reason);
    assert.equal(result.latest_departure_date, null, reason);
    assert.equal(result.quota.remainingDays, null);
    assert.equal(result.quota.overBy, null);
    assert.equal(result.quota.boundaryDate, null);
    assert.equal(result.exportReady, false);
    const text = formatStayCheckResult(result);
    assert.match(text, /待核/);
    if (span === null) {
      assert.match(text, /不给出天数和额度判断/);
      assert.doesNotMatch(text, /日期跨度：|12 天/, reason);
    } else {
      assert.match(text, /日期跨度：12 天/);
    }
    assert.doesNotMatch(text, /用尽|余量|余 \d|超出|2027-03-17|边界|最晚/, reason);
  }
});

test('S12 entry-only deadline 03-08 does not truncate 03-06 to 03-10; a separate departure limit 03-09 conflicts independently', () => {
  const entryOnly = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10',
    validityPurpose: 'entry-only', validityDate: D('03-08'),
  }));
  assert.equal(entryOnly.spanDays, 5);
  assert.equal(entryOnly.quota.status, 'ok');
  assert.equal(entryOnly.quota.remainingDays, 5);
  assert.equal(entryOnly.quota.boundaryDate, D('03-15'));
  assert.deepEqual(entryOnly.conflicts, []);
  assert.equal(entryOnly.exportReady, true);
  const entryOnlyText = formatStayCheckResult(entryOnly);
  assert.match(entryOnlyText, /日期跨度：5 天/);
  assert.match(entryOnlyText, /仅限入境使用/);
  assert.match(entryOnlyText, /仅用于入境核对/);
  assert.match(entryOnlyText, /不截短/);
  assert.equal(entryOnly.status, 'within');
  assert.equal(entryOnly.remaining_days, 5);
  assert.equal(entryOnly.latest_departure_date, D('03-15'));
  assert.match(entryOnlyText, /2027-03-08/);
  assert.doesNotMatch(entryOnlyText, /独立冲突/);

  const withDepartureLimit = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10',
    validityPurpose: 'entry-only', validityDate: D('03-08'),
    additionalDepartureLimit: D('03-09'),
  }));
  assert.equal(withDepartureLimit.status, 'over');
  assert.equal(withDepartureLimit.spanDays, 5);
  assert.equal(withDepartureLimit.remaining_days, 5);
  assert.equal(withDepartureLimit.over_by_days, 1);
  assert.equal(withDepartureLimit.latest_departure_date, '2027-03-09');
  assert.equal(withDepartureLimit.first_conflict_date, '2027-03-10');
  assert.deepEqual(withDepartureLimit.conflicts, [{ date: '2027-03-10', reason: 'exit_deadline_exceeded' }]);
  assert.deepEqual(withDepartureLimit.reasons, ['exit_deadline_exceeded']);
  assert.equal(withDepartureLimit.exportReady, false);
  const conflictText = formatStayCheckResult(withDepartureLimit);
  assert.match(conflictText, /独立冲突/);
  assert.match(conflictText, /2027-03-09/);
  assert.match(conflictText, /超出 1 天/);

  // A confirmed independent conflict survives other missing premises.
  const conflictWithPending = evaluateStayCheck({
    ...single({
      entry: D('03-06'), exit: D('03-10'), limitDays: '10',
      validityPurpose: 'entry-only', validityDate: D('03-08'),
      additionalDepartureLimit: D('03-09'),
    }),
    inclusiveDays: false,
    singleHistoryNotApplicable: false,
  });
  assert.equal(conflictWithPending.quota.status, 'pending');
  assert.equal(conflictWithPending.status, 'needs_review');
  assert.equal(conflictWithPending.span_days, null);
  assert.equal(conflictWithPending.remaining_days, null);
  assert.equal(conflictWithPending.over_by_days, null);
  assert.equal(conflictWithPending.latest_departure_date, null);
  assert.equal(conflictWithPending.first_conflict_date, '2027-03-10');
  assert.deepEqual(conflictWithPending.conflicts, [{ date: '2027-03-10', reason: 'exit_deadline_exceeded' }]);
  assert.ok(conflictWithPending.reasons.includes('exit_deadline_exceeded'));
  const pendingText = formatStayCheckResult(conflictWithPending);
  assert.match(pendingText, /独立冲突/);
  assert.match(pendingText, /待核/);
  assert.equal(conflictWithPending.exportReady, false);
});

test('S13 rolling 90/180, combined jurisdictions and extension application are unsupported, not fixed quotas', () => {
  for (const quotaKind of ['rolling-90-180', 'combined-jurisdictions', 'extension-application']) {
    const result = evaluateStayCheck(single({
      quotaKind,
      entry: D('03-06'), exit: D('03-10'), limitDays: '90',
    }));
    assert.equal(result.spanDays, 5, quotaKind);
    assert.equal(result.quota.status, 'unsupported', quotaKind);
    assert.deepEqual(result.quota.reasons, [quotaKind]);
    assert.equal(result.quota.availableDays, null);
    assert.equal(result.quota.remainingDays, null);
    assert.equal(result.quota.overBy, null);
    assert.equal(result.quota.boundaryDate, null);
    assert.equal(result.exportReady, false);
    const text = formatStayCheckResult(result);
    assert.match(text, /不支持/);
    assert.match(text, /日期跨度：5 天/);
    assert.doesNotMatch(text, /余 \d|超出|2027-|边界/);
    assert.equal(buildStayCheckIcs(result), null);
  }
});

test('S14 duplicate or overlapping history is not silently double counted; page confirms dedupe and rejects arrays', () => {
  const missingDedupe = evaluateStayCheck(fixed({ exit: D('03-17'), deduped: false }));
  assert.equal(missingDedupe.quota.status, 'pending');
  assert.ok(missingDedupe.quota.reasons.includes('history-dedupe-unconfirmed'));
  assert.equal(missingDedupe.quota.remainingDays, null);
  const text = formatStayCheckResult(missingDedupe);
  assert.match(text, /无法替你查重/);
  assert.match(text, /已去重/);
  assert.doesNotMatch(text, /余 0|边界|2027-03-17/);

  const arrayHistory = evaluateStayCheck(fixed({ exit: D('03-17'), usedDays: [5, 5] }));
  assert.equal(arrayHistory.quota.status, 'pending');
  assert.ok(arrayHistory.quota.reasons.includes('used-days-invalid'));
  assert.equal(arrayHistory.quota.availableDays, null);
  assert.doesNotMatch(formatStayCheckResult(arrayHistory), /余 0|2027-03-17/);

  const samePermitMissing = evaluateStayCheck(fixed({ exit: D('03-17'), samePermit: false }));
  assert.equal(samePermitMissing.quota.status, 'pending');
  assert.ok(samePermitMissing.quota.reasons.includes('same-permit-unconfirmed'));

  const invalidLimit = evaluateStayCheck(single({ entry: D('07-02'), exit: D('07-02'), limitDays: '0' }));
  assert.equal(invalidLimit.quota.status, 'pending');
  assert.ok(invalidLimit.quota.reasons.includes('limit-invalid'));
  const decimalLimit = evaluateStayCheck(single({ entry: D('07-02'), exit: D('07-02'), limitDays: '1.5' }));
  assert.ok(decimalLimit.quota.reasons.includes('limit-invalid'));
});

test('civil date helpers are leap-aware, reject malformed dates and never use elapsed seconds', () => {
  assert.equal(addDaysISO('2028-02-28', 1), '2028-02-29');
  assert.equal(addDaysISO('2028-02-29', 1), '2028-03-01');
  assert.equal(addDaysISO('2027-02-28', 1), '2027-03-01');
  assert.equal(addDaysISO('2027-12-31', 1), '2028-01-01');
  assert.equal(addDaysISO('2027-03-01', -1), '2027-02-28');
  assert.equal(addDaysISO('2027-03-06', 0), '2027-03-06');
  assert.equal(parseISODate('2027-03-06').dayNumber, parseISODate('2027-03-07').dayNumber - 1);
  for (const bad of ['', '2027-2-3', '2027-02-29', '2028-02-30', '2027-04-31', '2027-13-01', '2027-00-10', '2027-03-06T00:00:00Z', null, 20270306, '03-06']) {
    assert.equal(parseISODate(bad), null, String(bad));
  }
  assert.equal(inclusiveDaySpan('2027-07-02', '2027-07-02'), 1);
  assert.equal(inclusiveDaySpan('2027-03-18', '2027-03-06'), null);
  assert.equal(inclusiveDaySpan('2027-02-29', '2027-03-01'), null);
});

test('span-only evaluation returns only the arithmetic span and enables only span-scoped export', () => {
  const result = evaluateStayCheck({
    mode: 'span', entry: D('03-06'), exit: D('03-18'), limitDays: '30',
    validityPurpose: 'unconfirmed', inclusiveDays: false,
  });
  assert.equal(result.datesValid, true);
  assert.equal(result.spanDays, 13);
  assert.equal(result.quota, null);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.exportReady, true);
  const text = formatStayCheckResult(result);
  assert.match(text, /日期跨度：13 天/);
  assert.match(text, /只数天数，不判断额度/);
  assert.doesNotMatch(text, /超出|余 \d|待核|边界|2027-03-17/);

  const over = evaluateStayCheck({ mode: 'span', entry: D('01-01'), exit: D('01-31'), limitDays: '30' });
  assert.equal(over.spanDays, 31);
  assert.equal(over.quota, null);
  assert.doesNotMatch(formatStayCheckResult(over), /超出|余 \d|边界/);
});

test('validity date gaps stay pending, while an explicitly confirmed departure limit is checked without truncating the span', () => {
  const missingEntryDate = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10', validityPurpose: 'entry-only',
  }));
  assert.equal(missingEntryDate.quota.status, 'pending');
  assert.ok(missingEntryDate.quota.reasons.includes('validity-date-missing'));
  assert.equal(missingEntryDate.quota.remainingDays, null);
  assert.equal(missingEntryDate.quota.boundaryDate, null);
  assert.deepEqual(missingEntryDate.conflicts, []);
  assert.doesNotMatch(formatStayCheckResult(missingEntryDate), /用尽|余量|余 \d|超出|边界|2027-03-15/);

  const invalidDepartureDate = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10',
    validityPurpose: 'departure-limit', validityDate: '2027-02-29',
  }));
  assert.equal(invalidDepartureDate.quota.status, 'pending');
  assert.ok(invalidDepartureDate.quota.reasons.includes('validity-date-invalid'));
  assert.deepEqual(invalidDepartureDate.conflicts, []);

  const invalidAdditional = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10',
    validityPurpose: 'entry-only', validityDate: D('03-08'), additionalDepartureLimit: '2027-02-29',
  }));
  assert.equal(invalidAdditional.quota.status, 'pending');
  assert.ok(invalidAdditional.quota.reasons.includes('additional-departure-invalid'));
  assert.deepEqual(invalidAdditional.conflicts, []);

  const unconfirmedWithDate = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10',
    validityPurpose: 'unconfirmed', validityDate: D('03-08'),
  }));
  assert.equal(unconfirmedWithDate.quota.status, 'pending');
  assert.ok(unconfirmedWithDate.quota.reasons.includes('validity-purpose-unconfirmed'));
  assert.deepEqual(unconfirmedWithDate.conflicts, [], 'an unconfirmed validity date is never treated as a departure limit');

  const departureWithin = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10',
    validityPurpose: 'departure-limit', validityDate: D('03-12'),
  }));
  assert.equal(departureWithin.spanDays, 5);
  assert.equal(departureWithin.quota.status, 'ok');
  assert.equal(departureWithin.quota.remainingDays, 5);
  assert.equal(departureWithin.quota.boundaryDate, D('03-15'));
  assert.deepEqual(departureWithin.conflicts, []);
  assert.equal(departureWithin.exportReady, true);
  assert.match(formatStayCheckResult(departureWithin), /已确认离境上限\s*2027-03-12/);

  const departureConflict = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10',
    validityPurpose: 'departure-limit', validityDate: D('03-09'),
  }));
  assert.equal(departureConflict.spanDays, 5);
  assert.equal(departureConflict.status, 'over');
  assert.equal(departureConflict.remaining_days, 5);
  assert.equal(departureConflict.over_by_days, 1);
  assert.equal(departureConflict.latest_departure_date, D('03-09'));
  assert.deepEqual(departureConflict.conflicts, [{ date: '2027-03-10', reason: 'exit_deadline_exceeded' }]);
  assert.deepEqual(departureConflict.reasons, ['exit_deadline_exceeded']);
  assert.equal(departureConflict.exportReady, false);
  const conflictText = formatStayCheckResult(departureConflict);
  assert.match(conflictText, /独立冲突/);
  assert.match(conflictText, /2027-03-09/);
  assert.match(conflictText, /日期跨度：5 天/);
});

test('date arithmetic source does not divide elapsed seconds by 86400', async () => {
  const model = await (await import('node:fs/promises')).readFile(new URL('../public/modules/stay-check-model.js', import.meta.url), 'utf8');
  assert.doesNotMatch(model, /86400/);
  assert.doesNotMatch(model, /\/\s*86400/);
});

const unfoldIcs = ics => ics.replace(/\r\n[ \t]/g, '');
const icsProperties = ics => {
  const unfolded = unfoldIcs(ics);
  return unfolded.replace(/\r\n$/, '').split('\r\n');
};

test('ICS export is a valid all-day event with exclusive DTEND, neutral title and no permission claims', () => {
  const evaluation = evaluateStayCheck(fixed({ exit: D('03-17') }));
  assert.equal(evaluation.exportReady, true);
  const ics = buildStayCheckIcs(evaluation, { now: new Date('2027-01-02T03:04:05Z') });
  assert.ok(ics);
  assert.ok(ics.endsWith('\r\n'));
  assert.ok(!/(^|[^\r])\n/.test(ics), 'only CRLF line endings');
  const rawLines = ics.slice(0, -2).split('\r\n');
  for (const line of rawLines) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'line <= 75 octets: ' + line);
  const lines = icsProperties(ics);
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-1), 'END:VCALENDAR');
  for (const required of [
    'VERSION:2.0',
    'PRODID:-//Roamorrow//Stay Check//ZH-CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:stay-check-20270306-20270317@roamorrow.invalid',
    'DTSTAMP:20270102T030405Z',
    'DTSTART;VALUE=DATE:20270306',
    'DTEND;VALUE=DATE:20270318',
    'SUMMARY:马来西亚行程日期复核',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ]) assert.ok(lines.includes(required), required);
  const description = lines.find(line => line.startsWith('DESCRIPTION:')) || '';
  assert.match(description, /计划入境：2027-03-06/);
  assert.match(description, /计划离境：2027-03-17/);
  assert.match(description, /按含入境日和离境日逐日计数：12 天/);
  assert.match(description, /按你确认的条件试算：共12天/);
  assert.match(description, /余\s*0\s*天/);
  assert.match(description, /最晚离境日 2027-03-17/);
  assert.match(description, /非官方裁决/);
  assert.match(description, /不代表官方入境或停留决定/);
  assert.ok(lines.every(line => !/TZID|DTSTART:/.test(line)), 'all-day DATE values only');
  assert.doesNotMatch(ics, /许可日|获准|允许停留|允许入境|合法|合规|保证|通关|改签|签证/);
  // DTEND is exclusive: the day after exit.
  const start = lines.find(line => line.startsWith('DTSTART;VALUE=DATE:'))?.split(':')[1];
  const end = lines.find(line => line.startsWith('DTEND;VALUE=DATE:'))?.split(':')[1];
  assert.equal(start, '20270306');
  assert.equal(end, '20270318');
  assert.equal(addDaysISO('2027-03-17', 1), '2027-03-18');
  assert.ok(end > start);
  assert.equal(parseISODate('2027-03-18').dayNumber - parseISODate('2027-03-17').dayNumber, 1);
});

test('ICS export handles long Chinese lines, span-only wording and refuses insufficient or conflicting states', () => {
  const spanOnly = evaluateStayCheck({ mode: 'span', entry: '2028-02-28', exit: '2028-03-01' });
  const ics = buildStayCheckIcs(spanOnly, { now: new Date('2027-12-31T23:59:59Z') });
  assert.ok(ics);
  const lines = icsProperties(ics);
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20280228'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20280302'));
  const description = lines.find(line => line.startsWith('DESCRIPTION:')) || '';
  assert.match(description, /按含入境日和离境日逐日计数：3 天/);
  assert.match(description, /只记录日期跨度，尚未核对停留天数口径/);
  assert.doesNotMatch(description, /日期边界|单次上限|固定总额/);
  for (const line of ics.slice(0, -2).split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75);

  const pending = evaluateStayCheck(fixed({ exit: D('03-17'), validityPurpose: 'unconfirmed' }));
  const over = evaluateStayCheck(fixed());
  const unsupported = evaluateStayCheck(single({ quotaKind: 'rolling-90-180' }));
  const conflict = evaluateStayCheck(single({
    entry: D('03-06'), exit: D('03-10'), limitDays: '10',
    validityPurpose: 'entry-only', validityDate: D('03-08'),
    additionalDepartureLimit: D('03-09'),
  }));
  const reversed = evaluateStayCheck(single({ entry: D('03-18'), exit: D('03-06') }));
  const leap = evaluateStayCheck(single({ entry: '2027-02-29' }));
  for (const state of [pending, over, unsupported, conflict, reversed, leap]) {
    assert.equal(state.exportReady, false);
    assert.equal(buildStayCheckIcs(state), null);
    assert.ok(exportHint(state).length > 0);
  }
});
