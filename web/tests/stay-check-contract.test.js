import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { evaluateStayCheck } from '../public/modules/stay-check-model.js';

// The shared stay-check-v1 vectors are recorded in docs/stay-check-v1/cases.json.
// This adapter maps their wire shape onto the page's flat input state so the
// browser calculation module is verified against the same synthetic cases.
const vectors = JSON.parse(await readFile(new URL('../../docs/stay-check-v1/cases.json', import.meta.url), 'utf8'));
const year = vectors.defaultYear;

const expand = value => value === null || value === undefined ? null : /^\d{2}-\d{2}$/.test(value) ? year + '-' + value : value;

function stateFor(input) {
  const cap = input.cap || {};
  let quotaKind = '';
  if (cap.type === 'single_entry') quotaKind = 'single';
  else if (cap.type === 'fixed_total') quotaKind = 'fixed-total';
  else if (cap.type === 'rolling_window') quotaKind = 'rolling-90-180';
  else if (cap.type === 'cross_jurisdiction_sum') quotaKind = 'combined-jurisdictions';
  else if (cap.type === 'pending_extension') quotaKind = 'extension-application';
  const confirmations = input.confirmations || {};
  const history = confirmations.history;
  const validity = input.validity || {};
  const state = {
    mode: 'quota',
    recordMode: input.mode,
    timeZone: input.trip.time_zone,
    entry: expand(input.trip.entry),
    exit: expand(input.trip.exit),
    quotaKind: confirmations.cap_basis === 'confirmed' ? quotaKind : '',
    limitDays: confirmations.positive_integer_days === 'confirmed' ? String(cap.days ?? '') : '',
    usedDays: cap.used_days === undefined ? '' : String(cap.used_days),
    samePermit: cap.same_permission === true,
    inclusiveDays: confirmations.inclusive_entry_exit === 'confirmed',
    singleHistoryNotApplicable: history === 'confirmed_not_applicable',
    historyComplete: history === 'confirmed_complete' || history === 'confirmed_deduplicated' || history === 'summary_unconfirmed',
    historyBasis: history === 'confirmed_deduplicated' ? 'deduplicated' : 'complete',
    deduped: history !== 'summary_unconfirmed',
    validityPurpose: 'unconfirmed',
    validityDate: '',
    additionalDepartureLimit: '',
    historyRecords: (input.history_records || []).map(record => ({
      kind: record.kind,
      entry: expand(record.entry),
      exit: expand(record.exit),
    })),
  };
  const scope = confirmations.validity_scope;
  if (scope === 'not_applicable') state.validityPurpose = 'none';
  else if (scope === 'entry_only') {
    state.validityPurpose = 'entry-only';
    state.validityDate = expand(validity.entry_deadline) || '';
    state.additionalDepartureLimit = expand(validity.exit_deadline) || '';
  } else if (scope === 'exit_deadline' || scope === 'confirmed_exit_deadline') {
    state.validityPurpose = 'departure-limit';
    state.validityDate = expand(validity.exit_deadline) || '';
  }
  return state;
}

function contractView(evaluation) {
  return {
    status: evaluation.status,
    entry_date: evaluation.entry_date,
    exit_date: evaluation.exit_date,
    time_zone: evaluation.time_zone,
    span_days: evaluation.span_days,
    remaining_days: evaluation.remaining_days,
    over_by_days: evaluation.over_by_days,
    latest_departure_date: evaluation.latest_departure_date,
    missing: evaluation.missing,
    unsupported: evaluation.unsupported,
    reasons: evaluation.reasons,
    conflicts: evaluation.conflicts,
    first_conflict_date: evaluation.first_conflict_date,
    premise: evaluation.premise,
    message: evaluation.message,
    review: evaluation.review,
    mode: evaluation.recordMode,
  };
}

test('all 25 stay-check-v1 contract vectors match the browser calculation module', () => {
  assert.equal(vectors.cases.length, 25);
  for (const entry of vectors.cases) {
    const evaluation = evaluateStayCheck(stateFor(entry.input));
    const actual = { id: entry.id, ...contractView(evaluation) };
    assert.deepEqual(actual, entry.expected, entry.id + ' ' + entry.title);
  }
});

test('contract extra semantics hold for unsupported rules with missing confirmations and withheld cap over', () => {
  const s13a = stateFor(vectors.cases.find(entry => entry.id === 'S13a').input);
  const mixed = evaluateStayCheck({ ...s13a, validityPurpose: 'unconfirmed' });
  assert.equal(mixed.status, 'needs_review');
  assert.deepEqual(mixed.unsupported, ['rolling_window']);
  assert.deepEqual(mixed.missing, ['validity_scope']);
  assert.ok(mixed.reasons.includes('unsupported_rolling_window'));
  assert.ok(mixed.reasons.includes('missing_validity_scope'));
  assert.equal(mixed.remaining_days, null);
  assert.equal(mixed.latest_departure_date, null);
  assert.match(mixed.message, /缺有效期用途/);
  assert.match(mixed.message, /滚动90\/180/);
  assert.ok(mixed.message.endsWith('非官方裁决。'));

  const s01 = stateFor(vectors.cases.find(entry => entry.id === 'S01').input);
  const withheld = evaluateStayCheck({ ...s01, validityPurpose: 'unconfirmed' });
  assert.equal(withheld.status, 'needs_review');
  assert.deepEqual(withheld.missing, ['validity_scope']);
  assert.deepEqual(withheld.conflicts, []);
  assert.equal(withheld.remaining_days, null);
  assert.equal(withheld.latest_departure_date, null);
  assert.match(withheld.message, /待核：缺有效期用途，暂不试算/);
  assert.doesNotMatch(withheld.message, /超1天|余/);

  const samePermissionMissing = evaluateStayCheck({ ...s01, samePermit: false });
  assert.equal(samePermissionMissing.status, 'needs_review');
  assert.ok(samePermissionMissing.missing.includes('same_permission'));
  assert.ok(samePermissionMissing.reasons.includes('missing_same_permission'));
  assert.equal(samePermissionMissing.span_days, 13);
});
