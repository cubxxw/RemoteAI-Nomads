// Progressive enhancement for the Malaysia 30-day guide's single return-date
// check. All values stay in this page's memory and are recalculated from the
// current inputs on every change; nothing is written to storage or the address.

import { addDaysISO, buildStayCheckIcs, evaluateStayCheck, parseISODate } from './stay-check-model.js';

export function createStayCheckState(overrides = {}) {
  return {
    mode: 'span',
    entry: '',
    exit: '',
    limitDays: '',
    quotaKind: '',
    usedDays: '',
    inclusiveDays: false,
    singleHistoryNotApplicable: false,
    samePermit: false,
    historyComplete: false,
    deduped: false,
    validityPurpose: 'unconfirmed',
    validityDate: '',
    additionalDepartureLimitEnabled: false,
    additionalDepartureLimit: '',
    trialOrigin: null,
    ...overrides,
  };
}

export function reduceStayCheckState(state, action) {
  const current = state || createStayCheckState();
  if (!action || typeof action.type !== 'string') return current;
  if (action.type === 'input') {
    if (action.field === 'mode') return reduceStayCheckState(current, { type: 'mode', value: action.value });
    if (!Object.hasOwn(current, action.field) || action.field === 'trialOrigin') return current;
    const next = { ...current, [action.field]: action.value };
    if (action.field === 'entry' || action.field === 'exit') next.trialOrigin = null;
    return next;
  }
  if (action.type === 'mode') return { ...current, mode: action.value === 'quota' ? 'quota' : 'span' };
  if (action.type === 'trial') {
    const exit = parseISODate(current.exit);
    const entry = parseISODate(current.entry);
    if (!exit) return current;
    if (entry && exit.dayNumber <= entry.dayNumber) return current;
    const nextExit = addDaysISO(current.exit, -1);
    if (!nextExit) return current;
    return { ...current, exit: nextExit, trialOrigin: current.trialOrigin ?? current.exit };
  }
  if (action.type === 'restore') {
    if (!current.trialOrigin) return current;
    return { ...current, exit: current.trialOrigin, trialOrigin: null };
  }
  if (action.type === 'clear') return createStayCheckState();
  return current;
}

export function canTrialStayCheck(state) {
  const exit = parseISODate(state.exit);
  if (!exit) return false;
  const entry = parseISODate(state.entry);
  if (entry && exit.dayNumber <= entry.dayNumber) return false;
  return addDaysISO(state.exit, -1) !== null;
}

const esc = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

const DATE_ERROR_TEXT = {
  'entry-missing': '请填写计划入境日。',
  'exit-missing': '请填写计划离境日。',
  'entry-invalid': '计划入境日无效：请填写公历中真实存在的日期（格式 YYYY-MM-DD）。',
  'exit-invalid': '计划离境日无效：请填写公历中真实存在的日期（格式 YYYY-MM-DD）。',
  'reversed': '日期顺序有误：计划离境日不能早于计划入境日；已不显示任何核对结果，请检查日期。',
};

const MISSING_LABELS = {
  cap_basis: '额度口径（本次单次上限，或同一许可内固定总上限）',
  positive_integer_days: '正整数天数上限',
  day_counting: '计日口径（入境日和离境日都计入）',
  history: '历史完整（固定总额需同一许可、已用天数及去重确认；单次明确不适用）',
  same_permission: '同一许可确认（固定总额需确认属同一许可）',
  validity_scope: '有效期用途（不涉及有效期、仅限入境使用或已确认的离境上限）',
  entry_deadline: '已确认的入境截止日期（仅限入境使用）',
  exit_deadline: '已确认的离境上限日期',
};

function missingMarkup(missing) {
  const items = (Array.isArray(missing) ? missing : []).map(code => MISSING_LABELS[code]).filter(Boolean);
  if (!items.length) return '';
  return `<div class="stay-check-missing"><p><strong>待核缺项</strong></p><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div>`;
}

function reviewMarkup(review) {
  const items = Array.isArray(review) ? review : [];
  if (!items.length) return '';
  return `<div class="stay-check-review"><p><strong>复核入口</strong></p><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul><p><a href="#sources">查看来源与阅读范围</a></p></div>`;
}

function conflictMarkup(conflict, evaluation) {
  const date = esc(conflict.date);
  if (conflict.reason === 'cap_exceeded') return `<li>冲突日 ${date}：按所填上限已超出。</li>`;
  if (conflict.reason === 'exit_deadline_exceeded') {
    const limit = evaluation.validity?.exitDeadline || '';
    const exitDate = evaluation.exit ? parseISODate(evaluation.exit) : null;
    const limitDate = limit ? parseISODate(limit) : null;
    const over = exitDate && limitDate ? exitDate.dayNumber - limitDate.dayNumber : evaluation.over_by_days;
    return `<li>独立冲突：计划离境日 ${esc(evaluation.exit)} 与已确认的离境上限 ${esc(limit)} 冲突（超出 ${over} 天，首次冲突日 ${date}）。</li>`;
  }
  if (conflict.reason === 'entry_deadline_exceeded') {
    const limit = evaluation.validity?.entryDeadline || '';
    const entryDate = evaluation.entry ? parseISODate(evaluation.entry) : null;
    const limitDate = limit ? parseISODate(limit) : null;
    const over = entryDate && limitDate ? entryDate.dayNumber - limitDate.dayNumber : 0;
    return `<li>独立冲突：计划入境日 ${esc(evaluation.entry)} 晚于仅限入境使用的截止日 ${esc(limit)}（晚 ${over} 天）。</li>`;
  }
  if (conflict.reason === 'history_duplicate') return `<li>既往记录存在重复（冲突日 ${date}）。</li>`;
  if (conflict.reason === 'history_overlap') return `<li>既往记录日期重叠（首次重叠日 ${date}）。</li>`;
  return `<li>冲突日 ${date}：${esc(conflict.reason)}</li>`;
}

function basisMarkup(evaluation) {
  const quota = evaluation.quota;
  if (!quota || evaluation.spanDays === null) return '';
  const isFixed = quota.quotaKind === 'fixed-total';
  const capText = isFixed
    ? `固定总额 ${quota.limitDays} 天 − 已用 ${quota.usedDays} 天 = 可用 ${quota.availableDays} 天`
    : `单次上限 ${quota.limitDays} 天，可用 ${quota.availableDays} 天`;
  const conflicts = Array.isArray(evaluation.conflicts) ? evaluation.conflicts : [];
  const capConflict = conflicts.some(conflict => conflict.reason === 'cap_exceeded');
  const entryConflict = conflicts.find(conflict => conflict.reason === 'entry_deadline_exceeded');
  const exitConflict = conflicts.find(conflict => conflict.reason === 'exit_deadline_exceeded');
  const parts = [`日期跨度 ${evaluation.spanDays} 天`, capText];
  if (capConflict) parts.push(`超出 ${quota.overBy} 天`);
  else if (evaluation.status === 'over') parts.push(`已填上限内余 ${evaluation.remaining_days} 天`);
  else parts.push(`余 ${evaluation.remaining_days} 天`);
  if (entryConflict) {
    const limit = evaluation.validity?.entryDeadline || '';
    const entryDate = evaluation.entry ? parseISODate(evaluation.entry) : null;
    const limitDate = limit ? parseISODate(limit) : null;
    const over = entryDate && limitDate ? entryDate.dayNumber - limitDate.dayNumber : 0;
    parts.push(`已确认入境截止 ${limit}，计划入境日 ${evaluation.entry} 晚于截止日 ${over} 天（首次冲突日 ${entryConflict.date}）`);
  }
  if (exitConflict) {
    const limit = evaluation.validity?.exitDeadline || '';
    const exitDate = evaluation.exit ? parseISODate(evaluation.exit) : null;
    const limitDate = limit ? parseISODate(limit) : null;
    const over = exitDate && limitDate ? exitDate.dayNumber - limitDate.dayNumber : evaluation.over_by_days;
    parts.push(`已确认离境上限 ${limit}，计划离境日 ${evaluation.exit} 超出 ${over} 天（首次冲突日 ${exitConflict.date}）`);
  }
  let html = `<p class="stay-check-basis">依据：${esc(parts.join('；'))}。</p>`;
  const showBoundary = evaluation.status === 'over' && evaluation.latest_departure_date && (capConflict || exitConflict || !entryConflict);
  if (showBoundary) {
    html += `<p class="stay-check-boundary">按此口径的日期边界：${esc(evaluation.latest_departure_date)}。</p>`;
  } else if (evaluation.status === 'over' && evaluation.latest_departure_date === null && (capConflict || exitConflict)) {
    html += '<p class="stay-check-boundary">按此口径没有可用日期。</p>';
  }
  return html;
}

export function formatStayCheckResult(evaluation) {
  if (!evaluation) return '';
  if (!evaluation.datesValid) {
    const errors = evaluation.dateErrors || [];
    if (errors.length && errors.every(code => code.endsWith('-missing'))) {
      const items = errors.map(code => DATE_ERROR_TEXT[code]).filter(Boolean);
      return `<p class="stay-check-note">${esc(items.join('') || '填好计划入境日和计划离境日后，先看日期跨度。')}</p>`;
    }
    return `<div class="stay-check-error" role="alert"><p><strong>无法计算</strong></p><p>${esc(evaluation.message || '请检查日期。')}</p>${reviewMarkup(evaluation.review)}</div>`;
  }
  const span = evaluation.spanDays !== null && evaluation.spanDays !== undefined
    ? `<p class="stay-check-span"><strong>日期跨度：${evaluation.spanDays} 天</strong><span>按当地公历日期，含入境日和离境日逐日计数。</span></p>`
    : '';
  if (evaluation.mode === 'span') {
    return `${span}<p class="stay-check-note">当前只数天数，不判断额度是否足够。需要对照你确认的天数时，请选择“对照天数”并确认适用条件。</p>`;
  }
  if (evaluation.status === 'invalid') {
    return `${span}<div class="stay-check-error" role="alert"><p><strong>无法试算：输入无效</strong></p><p>${esc(evaluation.message || '请检查输入。')}</p>${reviewMarkup(evaluation.review)}</div>`;
  }
  const conflictSection = evaluation.conflicts?.length
    ? `<div class="stay-check-conflicts"><p><strong>已确认的独立冲突</strong></p><ul>${evaluation.conflicts.map(conflict => conflictMarkup(conflict, evaluation)).join('')}</ul></div>`
    : '';
  if (evaluation.status === 'needs_review') {
    const title = evaluation.unsupported?.length ? '额度核对：不支持按固定额度推算' : '额度核对：待核';
    return `${span}${conflictSection}<p class="stay-check-premises"><strong>前提：</strong>${esc(evaluation.premise || '')}</p><div class="stay-check-pending"><p><strong>${title}</strong></p><p>${esc(evaluation.message || '')}</p>${missingMarkup(evaluation.missing)}${reviewMarkup(evaluation.review)}</div>`;
  }
  const outcomeClass = evaluation.status === 'over' ? 'stay-check-over' : 'stay-check-ok';
  return `${span}${conflictSection}<p class="stay-check-premises"><strong>前提：</strong>${esc(evaluation.premise || '')}</p><div class="${outcomeClass}"><p>${esc(evaluation.message || '')}</p>${basisMarkup(evaluation)}</div>`;
}

export function exportHint(evaluation) {
  if (!evaluation || !evaluation.datesValid) {
    if (evaluation?.dateErrors?.includes('reversed')) return '日期顺序有误，修正后才可导出。';
    return '填好有效的入境和离境日期后可导出；只会在你点击后下载到本机，不会自动写入系统日历。';
  }
  if (evaluation.mode === 'span') {
    return '当前会导出只含日期跨度的复核事件（尚未核对停留天数）；只在点击后下载到本机，不会自动写入系统日历。';
  }
  if (!evaluation.exportReady) {
    if (evaluation.exportReason === 'quota-pending') return '条件尚未确认完整，暂不导出，避免把未核日期写进日历。';
    if (evaluation.exportReason === 'quota-unsupported') return '当前口径不支持按固定额度推算，暂不导出。';
    if (evaluation.exportReason === 'quota-over') return '按所填上限已超出，先调整日期再导出。';
    if (evaluation.exportReason === 'validity-conflict') return '存在已确认的日期冲突，先处理后再导出。';
    if (evaluation.exportReason === 'invalid-input') return '输入无效，暂不导出。';
    return '信息不完整，暂不导出。';
  }
  return '会导出全日复核事件（结束日期为离境日次日，排他）；只在点击后下载到本机，不会自动写入系统日历。';
}

export function stayCheckFormMarkup() {
  return `<div class="stay-check-app">
  <fieldset class="stay-check-modes">
    <legend>核对方式</legend>
    <div class="stay-check-mode-grid">
      <label class="stay-check-choice">
        <input type="radio" name="stay-check-mode" value="span" data-field="mode" checked>
        <span><strong>只数天数</strong><small>先得到日期跨度，不判断额度</small></span>
      </label>
      <label class="stay-check-choice">
        <input type="radio" name="stay-check-mode" value="quota" data-field="mode">
        <span><strong>对照天数</strong><small>确认前提后，再看是否超出与日期边界</small></span>
      </label>
    </div>
  </fieldset>
  <div class="stay-check-dates">
    <div class="stay-check-field">
      <label for="stay-check-entry">计划入境日</label>
      <input id="stay-check-entry" type="date" autocomplete="off" data-field="entry" aria-describedby="stay-check-date-hint">
    </div>
    <div class="stay-check-field">
      <label for="stay-check-exit">计划离境日</label>
      <input id="stay-check-exit" type="date" autocomplete="off" data-field="exit" aria-describedby="stay-check-date-hint">
    </div>
    <div class="stay-check-field">
      <label for="stay-check-limit">自己确认的天数</label>
      <input id="stay-check-limit" type="number" min="1" step="1" inputmode="numeric" autocomplete="off" data-field="limitDays" placeholder="例如 30" aria-describedby="stay-check-limit-hint">
      <small id="stay-check-limit-hint">填正整数；只数天数时不会用它判断额度。</small>
    </div>
  </div>
  <p class="stay-check-hint" id="stay-check-date-hint">按当地公历日期填写；同一日进出按 1 天计。日期倒序或不存在的日期（如非闰年 2 月 29 日）不会给出结果。</p>
  <div class="stay-check-actions" role="group" aria-label="试算、还原与清空">
    <button type="button" class="button" data-action="trial" disabled>提前一天试算</button>
    <button type="button" class="button" data-action="restore" disabled>还原</button>
    <button type="button" class="button" data-action="clear">清空</button>
  </div>
  <p class="stay-check-trial-note" data-trial-note hidden></p>
  <fieldset class="stay-check-quota" data-quota-section hidden>
    <legend>对照天数前，请确认这些前提</legend>
    <p class="stay-check-hint">没有选择的项不会替你勾选；条件不完整时只显示待核和缺项，不提前下结论。</p>
    <div class="stay-check-field">
      <label for="stay-check-kind">额度口径</label>
      <select id="stay-check-kind" data-field="quotaKind" aria-describedby="stay-check-kind-hint">
        <option value="">请选择（尚未确认）</option>
        <option value="single">本次单次上限</option>
        <option value="fixed-total">同一许可内的固定总上限</option>
        <option value="rolling-90-180">滚动 90/180（不支持按固定额度推算）</option>
        <option value="combined-jurisdictions">不同辖区相加（不支持）</option>
        <option value="extension-application">延期仅申请（不支持当成已获天数）</option>
      </select>
      <small id="stay-check-kind-hint">滚动 90/180、不同辖区相加、仅申请延期都不是固定额度，本页不会据此继续推算。</small>
    </div>
    <div class="stay-check-field" data-fixed-only hidden>
      <label for="stay-check-used">同一许可内已用天数</label>
      <input id="stay-check-used" type="number" min="0" step="1" inputmode="numeric" autocomplete="off" data-field="usedDays" placeholder="例如 2" aria-describedby="stay-check-dedupe-hint">
      <small>只填一个已经核对并去重的历史汇总数，本页不能替你查重。</small>
    </div>
    <div class="stay-check-confirm" data-single-only hidden>
      <label class="stay-check-check"><input type="checkbox" data-field="singleHistoryNotApplicable"><span>这是单次核对，不适用历史累计</span></label>
    </div>
    <div class="stay-check-confirm" data-fixed-only hidden>
      <label class="stay-check-check"><input type="checkbox" data-field="samePermit"><span>这些天数属于同一许可</span></label>
      <label class="stay-check-check"><input type="checkbox" data-field="historyComplete"><span>同一许可内的历史记录完整</span></label>
      <label class="stay-check-check"><input type="checkbox" data-field="deduped" aria-describedby="stay-check-dedupe-hint"><span>已核对既往记录没有重复或重叠（已去重）</span></label>
      <p class="stay-check-hint" id="stay-check-dedupe-hint">本页只接受一个已用天数汇总数，不能替你查重；有重复或重叠时请先自行核对并去重。</p>
    </div>
    <div class="stay-check-confirm">
      <label class="stay-check-check"><input type="checkbox" data-field="inclusiveDays"><span>我确认入境日和离境日都计入本次天数</span></label>
    </div>
    <div class="stay-check-field">
      <label for="stay-check-validity">有效期用途</label>
      <select id="stay-check-validity" data-field="validityPurpose" aria-describedby="stay-check-validity-hint">
        <option value="unconfirmed">尚未确认</option>
        <option value="none">不涉及有效期</option>
        <option value="entry-only">仅限入境使用（只核对入境日）</option>
        <option value="departure-limit">已确认的离境上限（单独核对离境日）</option>
      </select>
      <small id="stay-check-validity-hint">不得把有效截止日直接当成离境期限；只有你明确选择用途后才按对应口径核对。</small>
    </div>
    <div class="stay-check-field" data-validity-date hidden>
      <label for="stay-check-validity-date" data-validity-date-label>对应的有效期日期</label>
      <input id="stay-check-validity-date" type="date" autocomplete="off" data-field="validityDate">
    </div>
    <div class="stay-check-confirm" data-additional-departure hidden>
      <label class="stay-check-check"><input type="checkbox" data-field="additionalDepartureLimitEnabled"><span>另有已确认的离境上限（勾选后填写日期）</span></label>
      <div class="stay-check-field" data-additional-departure-date hidden>
        <label for="stay-check-additional-limit">已确认的离境上限日期</label>
        <input id="stay-check-additional-limit" type="date" autocomplete="off" data-field="additionalDepartureLimit" aria-describedby="stay-check-validity-hint">
      </div>
    </div>
  </fieldset>
  <div class="stay-check-result" data-result>
    <p class="stay-check-result-kicker">核对结果</p>
    <div data-result-body aria-live="polite" aria-atomic="true"></div>
  </div>
  <div class="stay-check-export">
    <button type="button" class="button primary" data-action="export" disabled aria-describedby="stay-check-export-hint">导出本地 .ics 复核事件</button>
    <p class="stay-check-hint" id="stay-check-export-hint" data-export-hint>填好有效的入境和离境日期后可导出；只会在你点击后下载到本机，不会自动写入系统日历。</p>
    <p class="stay-check-export-feedback" data-export-feedback role="status"></p>
  </div>
  <p class="stay-check-privacy">所有填写只在当前页面内存中计算，刷新即清空；不会写入网址、分享内容、日志或发送到远端。</p>
</div>`;
}

export function downloadStayCheckIcs(evaluation, env = {}) {
  if (!evaluation || evaluation.exportReady !== true) return false;
  const ics = buildStayCheckIcs(evaluation, { now: env.now });
  if (!ics) return false;
  const doc = env.document;
  const BlobCtor = env.Blob;
  const urlApi = env.URL;
  if (!doc || typeof BlobCtor !== 'function' || !urlApi || typeof urlApi.createObjectURL !== 'function') return false;
  const blob = new BlobCtor([ics], { type: 'text/calendar;charset=utf-8' });
  const href = urlApi.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = href;
  link.download = `stay-check-${evaluation.entry}.ics`;
  try {
    doc.body.appendChild(link);
    link.click();
  } finally {
    if (typeof link.remove === 'function') link.remove();
    else if (typeof doc.body.removeChild === 'function') doc.body.removeChild(link);
    const revoke = () => urlApi.revokeObjectURL(href);
    if (typeof env.setTimeout === 'function') env.setTimeout(revoke, 0);
    else revoke();
  }
  return true;
}

export function initStayCheck(root, options = {}) {
  if (!root || root.dataset?.stayCheckReady) return null;
  const doc = options.document || root.ownerDocument || globalThis.document;
  const app = root.querySelector('[data-stay-check-app]');
  if (!app) return null;
  root.dataset.stayCheckReady = 'true';
  app.innerHTML = stayCheckFormMarkup();
  const all = selector => app.querySelector(selector);
  const fields = [...app.querySelectorAll('[data-field]')];
  const fixedOnly = [...app.querySelectorAll('[data-fixed-only]')];
  const singleOnly = [...app.querySelectorAll('[data-single-only]')];
  const entryInput = all('#stay-check-entry');
  const exitInput = all('#stay-check-exit');
  const limitInput = all('#stay-check-limit');
  const usedInput = all('#stay-check-used');
  const validityDateInput = all('#stay-check-validity-date');
  const additionalInput = all('#stay-check-additional-limit');
  const quotaSection = all('[data-quota-section]');
  const validityField = all('[data-validity-date]');
  const validityLabel = all('[data-validity-date-label]');
  const additionalField = all('[data-additional-departure]');
  const additionalDateField = all('[data-additional-departure-date]');
  const resultBody = all('[data-result-body]');
  const trialButton = all('[data-action="trial"]');
  const restoreButton = all('[data-action="restore"]');
  const clearButton = all('[data-action="clear"]');
  const exportButton = all('[data-action="export"]');
  const exportHintEl = all('[data-export-hint]');
  const exportFeedback = all('[data-export-feedback]');
  const trialNote = all('[data-trial-note]');

  let state = createStayCheckState();
  let lastEvaluation = evaluateStayCheck(state);

  const writeControls = next => {
    for (const element of fields) {
      const field = element.dataset.field;
      if (element.type === 'radio') element.checked = next[field] === element.value;
      else if (element.type === 'checkbox') element.checked = Boolean(next[field]);
      else element.value = next[field] ?? '';
    }
  };

  const markInvalid = (element, invalid) => {
    if (!element) return;
    if (invalid) element.setAttribute('aria-invalid', 'true');
    else element.removeAttribute('aria-invalid');
  };

  const render = () => {
    const evaluation = evaluateStayCheck(state);
    lastEvaluation = evaluation;
    const quotaMode = state.mode === 'quota';
    const purpose = evaluation.validity.purpose;
    if (quotaSection) quotaSection.hidden = !quotaMode;
    for (const element of fixedOnly) element.hidden = !(quotaMode && state.quotaKind === 'fixed-total');
    for (const element of singleOnly) element.hidden = !(quotaMode && state.quotaKind === 'single');
    const showsValidityDate = quotaMode && (purpose === 'entry-only' || purpose === 'departure-limit');
    if (validityField) validityField.hidden = !showsValidityDate;
    if (validityLabel) validityLabel.textContent = purpose === 'entry-only' ? '仅限入境使用的截止日' : '已确认的离境上限日期';
    if (additionalField) additionalField.hidden = !(quotaMode && purpose === 'entry-only');
    if (additionalDateField) additionalDateField.hidden = !(quotaMode && purpose === 'entry-only' && state.additionalDepartureLimitEnabled === true);
    if (resultBody) resultBody.innerHTML = formatStayCheckResult(evaluation);
    if (trialButton) trialButton.disabled = !canTrialStayCheck(state);
    if (restoreButton) restoreButton.disabled = !state.trialOrigin;
    if (exportButton) exportButton.disabled = !evaluation.exportReady;
    if (exportHintEl) exportHintEl.textContent = exportHint(evaluation);
    if (trialNote) {
      if (state.trialOrigin) {
        trialNote.hidden = false;
        trialNote.textContent = `已将计划离境日提前到 ${state.exit} 试算；点“还原”可恢复为 ${state.trialOrigin}。`;
      } else {
        trialNote.hidden = true;
        trialNote.textContent = '';
      }
    }
    const errors = evaluation.dateErrors || [];
    const reasons = evaluation.quota?.reasons || [];
    markInvalid(entryInput, errors.includes('entry-invalid'));
    markInvalid(exitInput, errors.includes('exit-invalid'));
    markInvalid(limitInput, reasons.includes('limit-invalid'));
    markInvalid(usedInput, reasons.includes('used-days-invalid') || reasons.includes('used-exceeds-limit'));
    markInvalid(validityDateInput, reasons.includes('validity-date-invalid'));
    markInvalid(additionalInput, reasons.includes('additional-departure-invalid'));
  };

  const onEdit = event => {
    const target = event.target;
    const field = target?.dataset?.field;
    if (!field) return;
    if (field === 'mode') {
      state = reduceStayCheckState(state, { type: 'mode', value: target.value });
    } else {
      const value = target.type === 'checkbox' ? Boolean(target.checked) : target.value;
      state = reduceStayCheckState(state, { type: 'input', field, value });
    }
    if (exportFeedback) exportFeedback.textContent = '';
    render();
  };

  app.addEventListener('input', onEdit);
  app.addEventListener('change', onEdit);

  trialButton?.addEventListener('click', () => {
    const next = reduceStayCheckState(state, { type: 'trial' });
    if (next === state) return;
    state = next;
    if (exitInput) exitInput.value = state.exit;
    if (exportFeedback) exportFeedback.textContent = '';
    render();
  });

  restoreButton?.addEventListener('click', () => {
    const next = reduceStayCheckState(state, { type: 'restore' });
    if (next === state) return;
    state = next;
    if (exitInput) exitInput.value = state.exit;
    if (exportFeedback) exportFeedback.textContent = '';
    render();
  });

  clearButton?.addEventListener('click', () => {
    state = reduceStayCheckState(state, { type: 'clear' });
    writeControls(state);
    if (exportFeedback) exportFeedback.textContent = '';
    render();
  });

  exportButton?.addEventListener('click', () => {
    if (!lastEvaluation?.exportReady) {
      if (exportFeedback) exportFeedback.textContent = exportHint(lastEvaluation);
      return;
    }
    let ok = false;
    try {
      ok = downloadStayCheckIcs(lastEvaluation, {
        document: doc,
        Blob: options.Blob ?? globalThis.Blob,
        URL: options.URL ?? globalThis.URL,
        now: options.now instanceof Date ? options.now : new Date(),
        setTimeout: options.setTimeout ?? (callback => globalThis.setTimeout(callback, 0)),
      });
    } catch {
      ok = false;
    }
    if (exportFeedback) {
      exportFeedback.textContent = ok
        ? '已生成 .ics 文件并交给浏览器下载，只保存在本机；没有写入系统日历，也不会自动同步。'
        : '当前环境无法生成本地下载；没有写入任何日历。';
    }
  });

  writeControls(state);
  render();
  return {
    getState: () => ({ ...state }),
    evaluate: () => lastEvaluation,
  };
}

if (typeof document !== 'undefined') {
  const root = document.querySelector?.('[data-stay-check]');
  if (root) initStayCheck(root);
}
