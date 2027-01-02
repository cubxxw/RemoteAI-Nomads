// Pure date arithmetic, stay-check-v1 contract fields and calendar export for
// the Malaysia 30-day guide's return-date check. Dates are counted as civil
// Gregorian calendar days; no elapsed seconds, timezone or browser clock can
// change the day span.

export const STAY_CHECK_SLUG = 'malaysia-thirty-days-not-nights';
export const QUOTA_KINDS = Object.freeze(['single', 'fixed-total', 'rolling-90-180', 'combined-jurisdictions', 'extension-application']);
export const UNSUPPORTED_KINDS = Object.freeze(['rolling-90-180', 'combined-jurisdictions', 'extension-application']);
export const VALIDITY_PURPOSES = Object.freeze(['unconfirmed', 'none', 'entry-only', 'departure-limit']);

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_YEAR = 1000;
const MAX_YEAR = 9999;
const MAX_DAYS = 1000000;

const PENDING_PREMISE = '待核：条件未完整确认或规则不支持，仅给出已知跨度、缺项与复核入口，不作额度判断（非官方裁决）';
const INVALID_PREMISE = '输入无效，不作试算（非官方裁决）';
const INVALID_REVIEW = ['检查入境与离境日期及公历有效性'];

const UNSUPPORTED_INFO = {
  'rolling-90-180': {
    type: 'rolling_window',
    reason: 'unsupported_rolling_window',
    review: ['按滚动窗口官方口径另行核对，不作固定额度推算'],
    message: span => '待核：滚动90/180规则不支持按固定额度继续推算；' + knownSpanSentence(span) + '请按该规则官方口径另行核对。非官方裁决。',
  },
  'combined-jurisdictions': {
    type: 'cross_jurisdiction_sum',
    reason: 'unsupported_cross_jurisdiction_sum',
    review: ['不同辖区分别核对，不将额度相加'],
    message: span => '待核：不同辖区额度不能相加后当作固定额度继续推算；' + knownSpanSentence(span) + '请按各辖区规则分别核对。非官方裁决。',
  },
  'extension-application': {
    type: 'pending_extension',
    reason: 'unsupported_pending_extension',
    review: ['延期以获批结果为准，申请中不计入额度'],
    message: span => '待核：延期仅提交申请，不能把期望延期当作固定额度继续推算；' + knownSpanSentence(span) + '请以获批结果为准。非官方裁决。',
  },
};

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

// Howard Hinnant's proleptic Gregorian days_from_civil / civil_from_days.
// They count calendar days directly instead of dividing an elapsed duration.
function daysFromCivil(year, month, day) {
  const y = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(days) {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  return { year: y + (month <= 2 ? 1 : 0), month, day };
}

const pad = (value, width) => String(value).padStart(width, '0');

export function parseISODate(value) {
  if (typeof value !== 'string') return null;
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < MIN_YEAR || year > MAX_YEAR) return null;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { date: value, year, month, day, dayNumber: daysFromCivil(year, month, day) };
}

export function isValidISODate(value) {
  return parseISODate(value) !== null;
}

export function addDaysISO(value, delta) {
  const parsed = parseISODate(value);
  if (!parsed || !Number.isInteger(delta)) return null;
  const next = civilFromDays(parsed.dayNumber + delta);
  if (next.year < MIN_YEAR || next.year > MAX_YEAR) return null;
  return pad(next.year, 4) + '-' + pad(next.month, 2) + '-' + pad(next.day, 2);
}

export function inclusiveDaySpan(entry, exit) {
  const start = parseISODate(entry);
  const end = parseISODate(exit);
  if (!start || !end || end.dayNumber < start.dayNumber) return null;
  return end.dayNumber - start.dayNumber + 1;
}

const blank = value => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

function positiveInteger(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 && value <= MAX_DAYS ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^[1-9]\d*$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number <= MAX_DAYS ? number : null;
}

function nonNegativeInteger(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 && value <= MAX_DAYS ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number <= MAX_DAYS ? number : null;
}

function normalizePurpose(value) {
  return value === 'none' || value === 'entry-only' || value === 'departure-limit' ? value : 'unconfirmed';
}

function knownSpanSentence(span) {
  return span === null || span === undefined ? '' : `已知含首尾跨度${span}天。`;
}

function knownSpanClause(span) {
  return span === null || span === undefined ? '' : `已知含首尾跨度${span}天；`;
}

const MISSING_MAP = {
  'quota-kind-missing': ['cap_basis', 'missing_cap_basis'],
  'limit-missing': ['positive_integer_days', 'missing_positive_integer_days'],
  'limit-invalid': [null, 'invalid_limit_days'],
  'counting-convention-unconfirmed': ['day_counting', 'missing_day_counting'],
  'single-history-unconfirmed': ['history', 'missing_history'],
  'same-permit-unconfirmed': ['same_permission', 'missing_same_permission'],
  'history-missing': ['history', 'missing_history'],
  'history-dedupe-unconfirmed': ['history', 'history_dedup_unconfirmed'],
  'used-days-missing': ['history', 'missing_history'],
  'used-days-invalid': [null, 'invalid_used_days'],
  'used-exceeds-limit': [null, 'invalid_used_days'],
  'validity-purpose-unconfirmed': ['validity_scope', 'missing_validity_scope'],
  'validity-date-missing': ['validity_scope', 'missing_validity_date'],
  'validity-date-invalid': [null, 'invalid_validity_date'],
  'additional-departure-missing': ['exit_deadline', 'missing_exit_deadline'],
  'additional-departure-invalid': [null, 'invalid_exit_deadline'],
  'history-kind-invalid': ['history', 'invalid_history_kind'],
};

const INVALID_INPUT_REASONS = new Set([
  'limit-invalid', 'used-days-invalid', 'used-exceeds-limit',
  'validity-date-invalid', 'additional-departure-invalid',
]);

const UNSUPPORTED_PHRASE = {
  'rolling-90-180': '滚动90/180规则不支持按固定额度继续推算',
  'combined-jurisdictions': '不同辖区额度不能相加后当作固定额度继续推算',
  'extension-application': '延期仅提交申请，不能把期望延期当作固定额度继续推算',
};

const MISSING_SHORT = {
  cap_basis: '缺额度口径',
  positive_integer_days: '缺正整数天数上限',
  day_counting: '缺计日口径',
  history: '缺历史完整确认',
  same_permission: '缺同一许可确认',
  validity_scope: '缺有效期用途',
  entry_deadline: '缺已确认的入境截止日期',
  exit_deadline: '缺已确认的离境上限日期',
};

const MISSING_REVIEW = {
  cap_basis: '确认本次上限或同一许可内固定总上限',
  positive_integer_days: '确认上限为正整数天数',
  day_counting: '确认入离境日都计入',
  history: '确认历史完整（固定总额需已用天数及同一许可；单次明确不适用）',
  same_permission: '确认为同一许可内固定总额',
  validity_scope: '确认有效期用途（仅限入境使用、已确认离境上限或不涉及有效期）',
  entry_deadline: '补充已确认的入境截止日期',
  exit_deadline: '补充已确认的离境上限日期',
};

function mapPendingReason(code, purpose) {
  if (code === 'validity-date-missing') {
    if (purpose === 'entry-only') return ['entry_deadline', 'missing_entry_deadline'];
    if (purpose === 'departure-limit') return ['exit_deadline', 'missing_exit_deadline'];
    return ['validity_scope', 'missing_validity_date'];
  }
  return MISSING_MAP[code] || [null, null];
}

function historyConflictsFrom(records) {
  const parsed = [];
  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    if (record.kind !== 'actual') continue;
    const start = parseISODate(record.entry);
    const end = parseISODate(record.exit);
    if (!start || !end || end.dayNumber < start.dayNumber) continue;
    parsed.push({ start, end, entry: start.date, exit: end.date });
  }
  const conflicts = [];
  const seen = new Map();
  for (const record of parsed) {
    const key = record.entry + '|' + record.exit;
    if (seen.has(key)) conflicts.push({ date: record.entry, reason: 'history_duplicate' });
    else seen.set(key, record);
  }
  const sorted = [...seen.values()].sort((a, b) => a.start.dayNumber - b.start.dayNumber);
  for (let index = 0; index < sorted.length; index += 1) {
    for (let nextIndex = index + 1; nextIndex < sorted.length; nextIndex += 1) {
      const a = sorted[index];
      const b = sorted[nextIndex];
      if (b.start.dayNumber > a.end.dayNumber) break;
      const overlapStart = a.start.dayNumber >= b.start.dayNumber ? a.start : b.start;
      conflicts.push({ date: overlapStart.date, reason: 'history_overlap' });
    }
  }
  return conflicts;
}

function historyRecordProblem(records) {
  for (const record of records) {
    if (!record || typeof record !== 'object' || record.kind !== 'actual') continue;
    const rawEntry = typeof record.entry === 'string' ? record.entry.trim() : String(record.entry ?? '');
    const rawExit = typeof record.exit === 'string' ? record.exit.trim() : String(record.exit ?? '');
    const start = parseISODate(record.entry);
    const end = parseISODate(record.exit);
    if (!start) return { reason: 'invalid_calendar_date', raw: rawEntry };
    if (!end) return { reason: 'invalid_calendar_date', raw: rawExit };
    if (end.dayNumber < start.dayNumber) return { reason: 'invalid_date_range' };
  }
  return null;
}

function conflictOrder(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.reason < b.reason ? -1 : a.reason > b.reason ? 1 : 0;
}

function uniqueConflicts(conflicts) {
  const seen = new Set();
  return [...conflicts].sort(conflictOrder).filter(conflict => {
    const key = conflict.date + '|' + conflict.reason;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function premiseFor({ quotaKind, limitDays, usedDays, historyBasis, purpose, validityDate, exitDeadline }) {
  let text = '按你确认的条件试算：含首尾';
  if (quotaKind === 'single') text += `·单次上限${limitDays}天·单次不适用历史`;
  else {
    text += `·固定总额上限${limitDays}天·已用${usedDays}天·`;
    text += historyBasis === 'deduplicated' ? '历史汇总已确认去重' : '历史已确认完整';
  }
  if (purpose === 'none') text += '·不涉及有效期';
  else if (purpose === 'entry-only') {
    text += `·有效期仅限入境使用（入境截止${validityDate}，不截短停留天数）`;
    if (exitDeadline) text += `·另有已确认离境上限${exitDeadline}`;
  } else {
    text += `·已确认离境上限${validityDate}`;
  }
  return text + '（非官方裁决）';
}

function pendingMessage({ missing, reasons, spanDays, exitDeadline, exitDate, firstConflictDate, exitConflictDate, capKind }) {
  const hasHistoryConflict = reasons.includes('history_duplicate') || reasons.includes('history_overlap');
  if (hasHistoryConflict) {
    const historyReview = ['核对并去重既往记录后再试算'];
    if (reasons.includes('history_duplicate')) {
      return { message: '待核：既往记录存在重复（首次冲突日 ' + firstConflictDate + '），请先核对并去重，不静默双计。' + knownSpanSentence(spanDays) + '非官方裁决。', review: historyReview };
    }
    return { message: '待核：既往记录日期重叠（首次重叠日 ' + firstConflictDate + '），请先核对并去重，不静默双计。' + knownSpanSentence(spanDays) + '非官方裁决。', review: historyReview };
  }
  const review = [];
  let message;
  const only = code => missing.length === 1 && missing[0] === code;
  if (only('day_counting')) {
    message = '待核：缺计日口径，暂不试算；日期区间已填，但入离境日是否都计入尚未确认，不给出天数和额度判断。非官方裁决。';
    review.push('确认入离境日都计入');
    return { message, review };
  }
  const conflictFirst = firstConflictDate || exitConflictDate;
  const conflictSuffix = exitDeadline && exitDate && conflictFirst && reasons.includes('exit_deadline_exceeded')
    ? ` 同时已确认离境上限 ${exitDeadline} 与离境日期 ${exitDate} 存在独立冲突（首次冲突日 ${conflictFirst}），未知项不掩盖该冲突。`
    : '';
  if (only('validity_scope')) {
    message = '待核：缺有效期用途，暂不试算。' + knownSpanClause(spanDays) + '请先确认有效期用途（仅限入境使用、已确认离境上限或不涉及有效期）。' + conflictSuffix + '非官方裁决。';
    review.push('确认有效期用途（仅限入境使用、已确认离境上限或不涉及有效期）');
  } else if (only('history')) {
    if (reasons.includes('history_dedup_unconfirmed')) {
      message = '待核：仅填历史汇总数，无法替你查重；请确认该汇总数已去重，暂不试算。' + knownSpanSentence(spanDays) + '非官方裁决。';
      review.push('确认历史汇总数已去重');
    } else {
      message = '待核：缺历史完整确认，暂不试算。' + knownSpanClause(spanDays) + '请确认历史完整（固定总额需已用天数及同一许可；单次明确不适用）。' + conflictSuffix + '非官方裁决。';
      review.push('确认历史完整（固定总额需已用天数及同一许可；单次明确不适用）');
    }
  } else if (reasons.includes('invalid_limit_days') || reasons.includes('invalid_used_days')) {
    message = '无法计算：天数上限或已用天数无效，请检查是否为正整数。';
    return { message, review: ['检查所填天数上限与已用天数'] };
  } else if (reasons.includes('invalid_validity_date') || reasons.includes('invalid_exit_deadline')) {
    message = '无法计算：有效期日期无效，请填写真实存在的公历日期。';
    return { message, review: ['检查有效期日期与公历有效性'] };
  } else {
    const parts = [];
    for (const key of missing) {
      if (MISSING_SHORT[key]) parts.push(MISSING_SHORT[key].replace(/^缺/, ''));
      if (MISSING_REVIEW[key] && !review.includes(MISSING_REVIEW[key])) review.push(MISSING_REVIEW[key]);
    }
    const conflictText = conflictSuffix;
    message = '待核：缺' + (parts.length ? parts.join('、') : '必要确认') + '，暂不试算。' + knownSpanClause(spanDays) + '请补齐确认项后再试算。' + conflictText + '非官方裁决。';
    if (!review.length) review.push('补齐确认项后再试算');
  }
  return { message, review };
}

export function evaluateStayCheck(input = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const mode = source.mode === 'quota' ? 'quota' : 'span';
  const recordMode = source.recordMode === 'actual' ? 'actual' : 'plan';
  const timeZone = typeof source.timeZone === 'string' && source.timeZone ? source.timeZone : 'local';
  const entry = parseISODate(source.entry);
  const exit = parseISODate(source.exit);
  const entryRaw = typeof source.entry === 'string' ? source.entry.trim() : '';
  const exitRaw = typeof source.exit === 'string' ? source.exit.trim() : '';
  const dateErrors = [];
  if (blank(source.entry)) dateErrors.push('entry-missing');
  else if (!entry) dateErrors.push('entry-invalid');
  if (blank(source.exit)) dateErrors.push('exit-missing');
  else if (!exit) dateErrors.push('exit-invalid');

  const datesValid = Boolean(entry && exit && exit.dayNumber >= entry.dayNumber && dateErrors.length === 0);
  const rawSpanDays = datesValid ? exit.dayNumber - entry.dayNumber + 1 : null;
  if (entry && exit && exit.dayNumber < entry.dayNumber) dateErrors.push('reversed');

  const purpose = normalizePurpose(source.validityPurpose);
  const validityDateRaw = typeof source.validityDate === 'string' ? source.validityDate : '';
  const additionalRaw = typeof source.additionalDepartureLimit === 'string' ? source.additionalDepartureLimit : '';
  let validityDate = null;
  let additionalDepartureLimit = null;
  const additionalRequested = source.additionalDepartureLimitEnabled === true
    || (source.additionalDepartureLimitEnabled === undefined && !blank(source.additionalDepartureLimit));
  if (purpose === 'entry-only' || purpose === 'departure-limit') {
    const parsed = parseISODate(source.validityDate);
    if (parsed) validityDate = parsed.date;
    if (purpose === 'entry-only' && additionalRequested && !blank(source.additionalDepartureLimit)) {
      const parsedAdditional = parseISODate(source.additionalDepartureLimit);
      if (parsedAdditional) additionalDepartureLimit = parsedAdditional.date;
    }
  }
  const entryDeadline = purpose === 'entry-only' ? validityDate : null;
  const exitDeadline = purpose === 'departure-limit' ? validityDate : purpose === 'entry-only' ? additionalDepartureLimit : null;
  const validity = {
    purpose,
    date: validityDate,
    dateRaw: validityDateRaw,
    entryDeadline,
    exitDeadline,
    additionalDepartureLimit,
    additionalRaw,
  };

  const historyRecords = Array.isArray(source.historyRecords) ? source.historyRecords : [];
  const historyProblem = datesValid && mode === 'quota' ? historyRecordProblem(historyRecords) : null;
  let historyConflicts = datesValid ? historyConflictsFrom(historyRecords) : [];

  const conflicts = [];
  let entryOverDays = 0;
  let exitOverDays = 0;
  if (datesValid && mode === 'quota') {
    if (entryDeadline) {
      const limit = parseISODate(entryDeadline);
      if (entry.dayNumber > limit.dayNumber) {
        entryOverDays = entry.dayNumber - limit.dayNumber;
        conflicts.push({ date: entry.date, reason: 'entry_deadline_exceeded' });
      }
    }
    if (exitDeadline) {
      const limit = parseISODate(exitDeadline);
      if (exit.dayNumber > limit.dayNumber) {
        exitOverDays = exit.dayNumber - limit.dayNumber;
        const firstOver = addDaysISO(limit.date, 1);
        conflicts.push({ date: firstOver, reason: 'exit_deadline_exceeded' });
      }
    }
    conflicts.push(...historyConflicts);
  }

  const historyConflictReasons = uniqueConflicts(historyConflicts).map(conflict => conflict.reason);
  const quotaKind = typeof source.quotaKind === 'string' ? source.quotaKind : '';
  const unsupportedInfo = UNSUPPORTED_INFO[quotaKind] || null;
  let quota = null;
  let pendingReasons = [];
  let status = null;
  let invalidReasons = [];
  let invalidMessage = '';
  let invalidReview = INVALID_REVIEW;
  let spanDays = rawSpanDays;
  let remainingDays = null;
  let overByDays = null;
  let latestDepartureDate = null;
  let missing = [];
  let unsupported = [];
  let reasons = [];
  let premise = null;
  let message = '';
  let review = [];
  let deterministic = false;
  let capOverDays = 0;
  let availableDays = null;
  let capBoundary = null;
  let limitDays = null;
  let usedDays = null;
  let historyBasis = source.historyBasis === 'complete' ? 'complete' : 'deduplicated';

  if (!datesValid) {
    status = 'invalid';
    spanDays = null;
    conflicts.length = 0;
    historyConflicts = [];
    const invalidCalendar = dateErrors.includes('entry-invalid') || dateErrors.includes('exit-invalid');
    if (invalidCalendar) {
      invalidReasons = ['invalid_calendar_date'];
      const badRaw = !blank(source.entry) && !entry ? entryRaw : exitRaw;
      invalidMessage = `无法计算：${badRaw} 不是有效公历日期。`;
    } else if (dateErrors.includes('reversed')) {
      invalidReasons = ['invalid_date_range'];
      invalidMessage = `无法计算：离境日期 ${exit.date} 早于入境日期 ${entry.date}，请检查日期顺序。`;
    } else {
      invalidReasons = ['invalid_date_range'];
      invalidMessage = '无法计算：请填写有效的入境和离境日期。';
    }
    premise = INVALID_PREMISE;
    message = invalidMessage;
    reasons = [...invalidReasons];
    review = [...invalidReview];
  } else if (mode === 'quota' && historyProblem) {
    status = 'invalid';
    spanDays = null;
    conflicts.length = 0;
    historyConflicts = [];
    quota = null;
    invalidReasons = [historyProblem.reason];
    invalidReview = INVALID_REVIEW;
    premise = INVALID_PREMISE;
    message = historyProblem.reason === 'invalid_calendar_date'
      ? `无法计算：${historyProblem.raw} 不是有效公历日期。`
      : `无法计算：离境日期 ${exit.date} 早于入境日期 ${entry.date}，请检查日期顺序。`;
    reasons = [...invalidReasons];
    review = [...invalidReview];
  } else if (mode === 'quota') {
    const isSingle = quotaKind === 'single';
    const isFixed = quotaKind === 'fixed-total';
    const pending = [];
    if (!isSingle && !isFixed && !unsupportedInfo) pending.push('quota-kind-missing');

    limitDays = positiveInteger(source.limitDays);
    if (blank(source.limitDays)) pending.push('limit-missing');
    else if (limitDays === null) pending.push('limit-invalid');

    if (source.inclusiveDays !== true) pending.push('counting-convention-unconfirmed');

    if (!unsupportedInfo) {
      if (isSingle) {
        if (source.singleHistoryNotApplicable !== true) pending.push('single-history-unconfirmed');
      } else if (isFixed) {
        if (source.samePermit !== true) pending.push('same-permit-unconfirmed');
        if (source.historyComplete !== true) pending.push('history-missing');
        if (source.deduped !== true) pending.push('history-dedupe-unconfirmed');
        if (blank(source.usedDays)) pending.push('used-days-missing');
        else {
          usedDays = nonNegativeInteger(source.usedDays);
          if (usedDays === null) pending.push('used-days-invalid');
          else if (limitDays !== null && usedDays > limitDays) pending.push('used-exceeds-limit');
        }
      }
    }

    if (purpose === 'unconfirmed') pending.push('validity-purpose-unconfirmed');
    else if (purpose === 'entry-only' || purpose === 'departure-limit') {
      if (blank(source.validityDate)) pending.push('validity-date-missing');
      else if (!validityDate) pending.push('validity-date-invalid');
      if (purpose === 'entry-only' && additionalRequested) {
        if (blank(source.additionalDepartureLimit)) pending.push('additional-departure-missing');
        else if (!additionalDepartureLimit) pending.push('additional-departure-invalid');
      }
    }
    for (const record of historyRecords) {
      if (record && typeof record === 'object' && record.kind !== 'actual') pending.push('history-kind-invalid');
    }

    pendingReasons = pending;
    if (source.inclusiveDays !== true) spanDays = null;
    const invalidPending = pending.filter(code => INVALID_INPUT_REASONS.has(code));
    if (invalidPending.length) {
      status = 'invalid';
      spanDays = null;
      const invalidCode = invalidPending[0];
      if (invalidCode === 'limit-invalid') {
        invalidReasons = ['invalid_cap'];
        invalidMessage = '无法计算：上限天数必须是正整数。';
        invalidReview = ['填写正整数上限天数'];
      } else if (invalidCode === 'used-days-invalid' || invalidCode === 'used-exceeds-limit') {
        invalidReasons = ['invalid_used_days'];
        invalidMessage = '无法计算：已用天数必须是非负整数且不超过所填上限。';
        invalidReview = ['填写已用天数与非负整数'];
      } else if (invalidCode === 'validity-date-invalid') {
        invalidReasons = ['invalid_calendar_date'];
        invalidMessage = `无法计算：${validityDateRaw.trim()} 不是有效公历日期。`;
        invalidReview = INVALID_REVIEW;
      } else {
        invalidReasons = ['invalid_calendar_date'];
        invalidMessage = `无法计算：${additionalRaw.trim()} 不是有效公历日期。`;
        invalidReview = INVALID_REVIEW;
      }
      premise = INVALID_PREMISE;
      message = invalidMessage;
      reasons = [...invalidReasons];
      review = [...invalidReview];
      conflicts.length = 0;
      quota = {
        status: 'pending', reasons: pendingReasons, quotaKind, limitDays, usedDays,
        availableDays: null, remainingDays: null, overBy: null, boundaryDate: null, premises: [],
        validityPurpose: purpose, validityDate, additionalDepartureLimit,
      };
    } else if (unsupportedInfo) {
      status = 'needs_review';
      quota = {
        status: 'unsupported', reasons: [quotaKind], quotaKind,
        limitDays, usedDays: null, availableDays: null, remainingDays: null,
        overBy: null, boundaryDate: null, premises: [],
        validityPurpose: purpose, validityDate, additionalDepartureLimit,
      };
    } else if (pending.length || historyConflicts.length) {
      status = 'needs_review';
      quota = {
        status: 'pending', reasons: pending.length ? pendingReasons : ['history-conflict'], quotaKind, limitDays, usedDays,
        availableDays: null, remainingDays: null, overBy: null, boundaryDate: null, premises: [],
        validityPurpose: purpose, validityDate, additionalDepartureLimit,
      };
    } else {
      availableDays = isFixed ? limitDays - usedDays : limitDays;
      capOverDays = Math.max(0, rawSpanDays - availableDays);
      capBoundary = availableDays > 0 ? addDaysISO(entry.date, availableDays - 1) : null;
      const exitLimitParsed = exitDeadline ? parseISODate(exitDeadline) : null;
      latestDepartureDate = capBoundary === null ? null :
        exitLimitParsed && exitLimitParsed.dayNumber < parseISODate(capBoundary).dayNumber ? exitDeadline : capBoundary;
      if (latestDepartureDate !== null && latestDepartureDate < entry.date) latestDepartureDate = null;
      if (capOverDays > 0) {
        conflicts.push({ date: addDaysISO(entry.date, availableDays), reason: 'cap_exceeded' });
      }
      const sortedConflicts = uniqueConflicts(conflicts);
      conflicts.length = 0;
      conflicts.push(...sortedConflicts);
      if (capOverDays > 0 || entryOverDays > 0 || exitOverDays > 0) status = 'over';
      else status = availableDays - rawSpanDays === 0 ? 'at_limit' : 'within';
      overByDays = status === 'over' ? Math.max(capOverDays, entryOverDays, exitOverDays) : 0;
      remainingDays = capOverDays > 0 ? 0 : availableDays - rawSpanDays;
      if (status === 'over') {
        for (const conflict of conflicts) if (!reasons.includes(conflict.reason)) reasons.push(conflict.reason);
        if (!reasons.length) {
          if (capOverDays > 0) reasons.push('cap_exceeded');
          if (exitOverDays > 0) reasons.push('exit_deadline_exceeded');
          if (entryOverDays > 0) reasons.push('entry_deadline_exceeded');
        }
      } else if (status === 'at_limit') reasons.push('at_limit');
      else reasons.push('within_cap');
      deterministic = true;
      premise = premiseFor({ quotaKind, limitDays, usedDays, historyBasis, purpose, validityDate, exitDeadline });
      review = [];
      quota = {
        status: capOverDays > 0 ? 'over' : 'ok', reasons: [], quotaKind, limitDays, usedDays: isFixed ? usedDays : null,
        availableDays, remainingDays, overBy: capOverDays, boundaryDate: capBoundary, premises: [premise],
        validityPurpose: purpose, validityDate, additionalDepartureLimit,
      };
    }
  } else {
    status = null;
    spanDays = rawSpanDays;
    premise = '只数天数，不进行额度试算（非官方裁决）';
    message = `按当地公历日期含首尾：共${rawSpanDays}天。仅数天数，不作额度判断。`;
  }

  if (datesValid && mode === 'quota' && status === 'needs_review') {
    for (const code of pendingReasons) {
      const mapped = mapPendingReason(code, purpose);
      if (!mapped) continue;
      if (mapped[0] && !missing.includes(mapped[0])) missing.push(mapped[0]);
      if (mapped[1] && !reasons.includes(mapped[1])) reasons.push(mapped[1]);
    }
    for (const conflict of conflicts) {
      if (!reasons.includes(conflict.reason)) reasons.push(conflict.reason);
    }
    if (unsupportedInfo) {
      unsupported = [unsupportedInfo.type];
      reasons = [unsupportedInfo.reason, ...reasons.filter(reason => !reason.startsWith('unsupported_'))];
    }
    premise = PENDING_PREMISE;
    if (unsupportedInfo) {
      if (!missing.length) {
        message = unsupportedInfo.message(spanDays);
        review = [...unsupportedInfo.review];
      } else {
        const details = missing.map(key => MISSING_SHORT[key]).filter(Boolean);
        const conflictSuffix = exitDeadline && exit && conflicts.length && conflicts.some(conflict => conflict.reason === 'exit_deadline_exceeded')
          ? ` 同时已确认离境上限 ${exitDeadline} 与离境日期 ${exit.date} 存在独立冲突（首次冲突日 ${conflicts[0].date}），未知项不掩盖该冲突。`
          : '';
        message = '待核：' + (details.length ? details.join('，') : '缺必要确认') + '，暂不试算；' + (UNSUPPORTED_PHRASE[quotaKind] || '该规则不支持按固定额度推算') + '。' + knownSpanSentence(spanDays) + '请补齐确认项并按对应规则官方口径核对。' + conflictSuffix + '非官方裁决。';
        review = [...unsupportedInfo.review];
        for (const key of missing) {
          const text = MISSING_REVIEW[key];
          if (text && !review.includes(text)) review.push(text);
        }
      }
    } else {
      const exitConflictForMessage = conflicts.find(conflict => conflict.reason === 'exit_deadline_exceeded');
      const built = pendingMessage({
        missing, reasons, spanDays,
        exitDeadline, exitDate: exit ? exit.date : null,
        firstConflictDate: conflicts.length ? conflicts[0].date : null,
        exitConflictDate: exitConflictForMessage ? exitConflictForMessage.date : null,
        capKind: quotaKind,
      });
      message = built.message;
      review = built.review;
    }
  }

  if (datesValid && mode === 'quota' && deterministic) {
    const span = rawSpanDays;
    const conflictReasons = new Set(conflicts.map(conflict => conflict.reason));
    const firstConflictDate = conflicts.length ? conflicts[0].date : null;
    if (status === 'over' && conflictReasons.has('exit_deadline_exceeded') && !conflictReasons.has('cap_exceeded')) {
      const capName = quotaKind === 'fixed-total' ? '固定总额上限' : '单次上限';
      const latestClause = latestDepartureDate
        ? `受该上限约束最晚离境日 ${latestDepartureDate}。`
        : '按该上限当前无可用日期，不输出入境前日期。';
      message = `按你确认的条件试算：共${span}天，${capName}内余${remainingDays}天，但已确认离境上限 ${exitDeadline} 被超过${overByDays}天（首次冲突日 ${firstConflictDate}）；${latestClause}非官方裁决。`;
    } else if (status === 'over' && conflictReasons.has('entry_deadline_exceeded') && !conflictReasons.has('cap_exceeded')) {
      message = `按你确认的条件试算：共${span}天，已确认入境截止 ${entryDeadline} 被超过（首次冲突日 ${firstConflictDate}）。非官方裁决。`;
    } else {
      let middle;
      if (status === 'over') middle = `按所填上限超${overByDays}天；`;
      else if (status === 'at_limit') middle = '已达所填上限（余0天）；';
      else middle = `在所填天数内，余${remainingDays}天；`;
      let validityClause = '';
      if (purpose === 'entry-only' && entryDeadline && entry && entry.dayNumber <= parseISODate(entryDeadline).dayNumber) {
        validityClause = `有效期截止 ${entryDeadline} 仅用于入境核对（入境日 ${entry.date} 在其内），不截短停留天数；`;
      } else if (purpose === 'departure-limit' && exitDeadline && !conflictReasons.has('exit_deadline_exceeded')) {
        validityClause = `已确认离境上限 ${exitDeadline} 未被超过；`;
      }
      let latestClause;
      if (status === 'over') {
        latestClause = latestDepartureDate === null
          ? '当前已无可用日期，不输出入境前日期。'
          : `按所填上限最晚离境日 ${latestDepartureDate}。`;
      } else {
        latestClause = latestDepartureDate === null
          ? '当前无可用日期，不输出入境前日期。'
          : `按所填上限最晚离境日 ${latestDepartureDate}。`;
      }
      message = `按你确认的条件试算：共${span}天，${middle}${validityClause}${latestClause}非官方裁决。`;
    }
  }

  let exportReady = false;
  let exportReason = null;
  if (dateErrors.length) {
    exportReason = dateErrors.includes('reversed')
      ? 'dates-reversed'
      : dateErrors.some(code => code.endsWith('-invalid')) ? 'dates-invalid' : 'dates-missing';
  } else if (mode === 'span') exportReady = true;
  else if (status === 'within' || status === 'at_limit') exportReady = true;
  else if (status === 'over') {
    exportReason = conflicts.some(conflict => conflict.reason === 'cap_exceeded') ? 'quota-over' : 'validity-conflict';
  } else if (status === 'needs_review') exportReason = unsupported.length ? 'quota-unsupported' : 'quota-pending';
  else if (status === 'invalid') exportReason = 'invalid-input';
  else exportReason = 'quota-pending';

  return {
    mode,
    recordMode,
    timeZone,
    status,
    entry_date: entry ? entry.date : null,
    exit_date: exit ? exit.date : null,
    time_zone: timeZone,
    span_days: spanDays,
    remaining_days: remainingDays,
    over_by_days: overByDays,
    latest_departure_date: latestDepartureDate,
    missing,
    unsupported,
    reasons,
    conflicts,
    first_conflict_date: conflicts.length ? conflicts[0].date : null,
    premise,
    message,
    review,
    // UI-facing aliases and legacy fields.
    entry: entry ? entry.date : null,
    exit: exit ? exit.date : null,
    datesValid,
    dateErrors,
    spanDays,
    quota,
    validity,
    exportReady,
    exportReason,
  };
}

function icsText(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function utf8Length(text) {
  let bytes = 0;
  for (const character of text) {
    const codepoint = character.codePointAt(0);
    bytes += codepoint <= 0x7f ? 1 : codepoint <= 0x7ff ? 2 : codepoint <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function foldIcsLine(line) {
  if (utf8Length(line) <= 75) return line;
  const units = [];
  for (let index = 0; index < line.length;) {
    const character = String.fromCodePoint(line.codePointAt(index));
    index += character.length;
    if (character === '\\' && index < line.length) {
      const escaped = String.fromCodePoint(line.codePointAt(index));
      index += escaped.length;
      units.push(character + escaped);
    } else {
      units.push(character);
    }
  }
  const chunks = [];
  let current = '';
  let bytes = 0;
  for (const unit of units) {
    const size = utf8Length(unit);
    if (bytes + size > 75 && current !== '') {
      chunks.push(current);
      current = ' ';
      bytes = 1;
    }
    current += unit;
    bytes += size;
  }
  chunks.push(current);
  return chunks.join('\r\n');
}

const compactDate = value => value.replaceAll('-', '');

function icsTimestamp(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
}

export function buildStayCheckIcs(evaluation, options = {}) {
  if (!evaluation || evaluation.exportReady !== true || evaluation.datesValid !== true) return null;
  if (!evaluation.entry || !evaluation.exit || !Number.isInteger(evaluation.spanDays) || evaluation.spanDays < 1) return null;
  if (evaluation.mode === 'quota' && evaluation.status !== 'within' && evaluation.status !== 'at_limit') return null;
  if (Array.isArray(evaluation.conflicts) && evaluation.conflicts.length) return null;
  const endExclusive = addDaysISO(evaluation.exit, 1);
  if (!endExclusive) return null;
  const now = options.now instanceof Date && Number.isFinite(options.now.getTime()) ? options.now : new Date();
  const stamp = icsTimestamp(now);

  const description = [
    `计划入境：${evaluation.entry}（当地公历日期）`,
    `计划离境：${evaluation.exit}（当地公历日期）`,
    `按含入境日和离境日逐日计数：${evaluation.spanDays} 天`,
  ];
  if (evaluation.mode === 'quota') {
    description.push(evaluation.premise);
    description.push(evaluation.message);
  } else {
    description.push('本文件只记录日期跨度，尚未核对停留天数口径。');
  }
  description.push('仅为个人日期复核，不代表官方入境或停留决定，请以入境记录和官方确认为准。');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Roamorrow//Stay Check//ZH-CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:stay-check-${compactDate(evaluation.entry)}-${compactDate(evaluation.exit)}@roamorrow.invalid`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compactDate(evaluation.entry)}`,
    `DTEND;VALUE=DATE:${compactDate(endExclusive)}`,
    `SUMMARY:${icsText('马来西亚行程日期复核')}`,
    `DESCRIPTION:${icsText(description.join('\n'))}`,
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}
