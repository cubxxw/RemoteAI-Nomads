#!/usr/bin/env python3
"""Offline, standard-library-only verifier for docs/stay-check-v1.

Recomputes every synthetic case from explicit inputs and compares the full
result with the expectations stored in cases.json. Never uses elapsed seconds
or 86400; all date arithmetic is local Gregorian calendar date arithmetic.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import sys
from pathlib import Path

VERSION = "1.0.0"
CONTRACT_VERSION = "1"
STATUS_VOCABULARY = ["invalid", "needs_review", "over", "at_limit", "within"]
REQUIRED_CASE_ROOTS = [f"S{i:02d}" for i in range(1, 15)]
CASE_ID_RE = re.compile(r"^S(0[1-9]|1[0-4])[a-z]?$")
DATE_RE = re.compile(r"^(?:(?P<year>\d{4})-)?(?P<month>\d{2})-(?P<day>\d{2})$")

CAP_TYPES = {
    "fixed_total",
    "single_entry",
    "rolling_window",
    "cross_jurisdiction_sum",
    "pending_extension",
}
UNSUPPORTED_CAP_TYPES = {
    "rolling_window": (
        "unsupported_rolling_window",
        "按滚动窗口官方口径另行核对，不作固定额度推算",
    ),
    "cross_jurisdiction_sum": (
        "unsupported_cross_jurisdiction_sum",
        "不同辖区分别核对，不将额度相加",
    ),
    "pending_extension": (
        "unsupported_pending_extension",
        "延期以获批结果为准，申请中不计入额度",
    ),
}
CONFIRMATION_VALUES = {
    "cap_basis": {"confirmed", "unconfirmed"},
    "positive_integer_days": {"confirmed", "unconfirmed"},
    "inclusive_entry_exit": {"confirmed", "unconfirmed", "declined"},
    "history": {
        "confirmed_complete",
        "confirmed_not_applicable",
        "confirmed_deduplicated",
        "unconfirmed",
        "summary_unconfirmed",
    },
    "validity_scope": {
        "not_applicable",
        "entry_only",
        "exit_deadline",
        "unconfirmed",
    },
}
EXPECTED_KEYS = [
    "id",
    "mode",
    "status",
    "entry_date",
    "exit_date",
    "time_zone",
    "span_days",
    "remaining_days",
    "over_by_days",
    "latest_departure_date",
    "missing",
    "unsupported",
    "reasons",
    "conflicts",
    "first_conflict_date",
    "premise",
    "message",
    "review",
]
CASE_KEYS = ["id", "title", "input", "expected"]
INPUT_KEYS = ["mode", "trip", "cap", "confirmations", "validity", "history_records"]
TRIP_KEYS = ["entry", "exit", "time_zone"]
CONFIRMATION_KEYS = [
    "cap_basis",
    "positive_integer_days",
    "inclusive_entry_exit",
    "history",
    "validity_scope",
]
VALIDITY_KEYS = ["entry_deadline", "exit_deadline"]
REVIEW_TEXT = {
    "missing_cap_basis": "确认本次上限或同一许可内固定总额",
    "missing_positive_integer_days": "确认上限为正整数天数",
    "missing_day_counting": "确认入离境日都计入",
    "unsupported_day_counting": "仅支持入离境日都计入的口径，请重新确认计日方式",
    "missing_history": "确认历史完整（固定总额需已用天数及同一许可；单次明确不适用）",
    "history_dedup_unconfirmed": "确认历史汇总数已去重",
    "missing_same_permission": "确认为同一许可内固定总额",
    "missing_validity_scope": "确认有效期用途（仅限入境使用、已确认离境上限或不涉及有效期）",
    "missing_entry_deadline": "补充已确认的入境截止日期",
    "missing_exit_deadline": "补充已确认的离境上限日期",
    "history_duplicate": "核对并去重既往记录后再试算",
    "history_overlap": "核对并去重既往记录后再试算",
    "unsupported_rolling_window": "按滚动窗口官方口径另行核对，不作固定额度推算",
    "unsupported_cross_jurisdiction_sum": "不同辖区分别核对，不将额度相加",
    "unsupported_pending_extension": "延期以获批结果为准，申请中不计入额度",
    "invalid_date_range": "检查入境与离境日期及公历有效性",
    "invalid_calendar_date": "检查入境与离境日期及公历有效性",
    "invalid_date_format": "检查入境与离境日期及公历有效性",
    "invalid_cap": "填写正整数上限天数",
    "invalid_used_days": "填写已用天数与非负整数",
}


class VerifyError(Exception):
    """Raised for malformed documents, duplicate keys/ids or missing cases."""


def _no_duplicate_keys(pairs):
    data = {}
    for key, value in pairs:
        if key in data:
            raise VerifyError(f"duplicate JSON key: {key!r}")
        data[key] = value
    return data


def load_document(path):
    raw = Path(path).read_bytes()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise VerifyError(f"cases file is not UTF-8: {exc}") from exc
    try:
        doc = json.loads(text, object_pairs_hook=_no_duplicate_keys)
    except json.JSONDecodeError as exc:
        raise VerifyError(f"invalid JSON in {path}: {exc}") from exc
    return doc, raw


def _require_dict(value, where):
    if not isinstance(value, dict):
        raise VerifyError(f"{where} must be an object")
    return value


def _require_keys(obj, keys, where):
    missing = [key for key in keys if key not in obj]
    if missing:
        raise VerifyError(f"{where} missing required field(s): {', '.join(missing)}")


def _require_str(value, where, allow_empty=False):
    if not isinstance(value, str) or (not allow_empty and not value.strip()):
        raise VerifyError(f"{where} must be a non-empty string")


def _require_date_or_null(value, where):
    if value is not None and not isinstance(value, str):
        raise VerifyError(f"{where} must be a date string or null")


def validate_document(doc):
    doc = _require_dict(doc, "document")
    _require_keys(
        doc,
        ["version", "contractVersion", "defaultYear", "statusVocabulary", "cases"],
        "document",
    )
    if doc["contractVersion"] != CONTRACT_VERSION:
        raise VerifyError(f"unsupported contractVersion: {doc['contractVersion']!r}")
    if doc["statusVocabulary"] != STATUS_VOCABULARY:
        raise VerifyError("statusVocabulary must list the five shared output words in order")
    if type(doc["defaultYear"]) is not int or not 1900 <= doc["defaultYear"] <= 9999:
        raise VerifyError("defaultYear must be a four-digit integer year")
    cases = doc["cases"]
    if not isinstance(cases, list) or not cases:
        raise VerifyError("cases must be a non-empty list")
    seen_ids = set()
    roots = set()
    for index, case in enumerate(cases):
        where = f"cases[{index}]"
        case = _require_dict(case, where)
        _require_keys(case, CASE_KEYS, where)
        case_id = case["id"]
        _require_str(case_id, f"{where}.id")
        if not CASE_ID_RE.match(case_id):
            raise VerifyError(f"{where}.id has invalid case id: {case_id!r}")
        if case_id in seen_ids:
            raise VerifyError(f"duplicate case id: {case_id!r}")
        seen_ids.add(case_id)
        roots.add(case_id[:3])
        _require_str(case["title"], f"{where}.title")
        validate_input(case["input"], f"{where}.input")
        validate_expected(case["expected"], f"{where}.expected")
    missing_roots = [root for root in REQUIRED_CASE_ROOTS if root not in roots]
    if missing_roots:
        raise VerifyError(f"missing required case(s): {', '.join(missing_roots)}")
    return doc


def validate_input(inp, where):
    inp = _require_dict(inp, where)
    _require_keys(inp, INPUT_KEYS, where)
    if inp["mode"] not in {"plan", "actual"}:
        raise VerifyError(f"{where}.mode must be 'plan' or 'actual'")
    trip = _require_dict(inp["trip"], f"{where}.trip")
    _require_keys(trip, TRIP_KEYS, f"{where}.trip")
    _require_str(trip["entry"], f"{where}.trip.entry")
    _require_str(trip["exit"], f"{where}.trip.exit")
    _require_str(trip["time_zone"], f"{where}.trip.time_zone")
    cap = _require_dict(inp["cap"], f"{where}.cap")
    _require_keys(cap, ["type", "days"], f"{where}.cap")
    cap_type = cap["type"]
    if cap_type not in CAP_TYPES:
        raise VerifyError(f"{where}.cap.type unsupported value: {cap_type!r}")
    if type(cap["days"]) is not int:
        raise VerifyError(f"{where}.cap.days must be an integer")
    if cap_type == "fixed_total":
        _require_keys(cap, ["used_days", "same_permission"], f"{where}.cap")
        if type(cap["used_days"]) is not int or cap["used_days"] < 0:
            raise VerifyError(f"{where}.cap.used_days must be a non-negative integer")
        if not isinstance(cap["same_permission"], bool):
            raise VerifyError(f"{where}.cap.same_permission must be boolean")
    elif cap_type == "rolling_window":
        _require_keys(cap, ["window_days"], f"{where}.cap")
        if type(cap["window_days"]) is not int or cap["window_days"] <= 0:
            raise VerifyError(f"{where}.cap.window_days must be a positive integer")
    elif cap_type == "cross_jurisdiction_sum":
        _require_keys(cap, ["jurisdictions"], f"{where}.cap")
        if (
            not isinstance(cap["jurisdictions"], list)
            or not cap["jurisdictions"]
            or not all(isinstance(item, str) and item for item in cap["jurisdictions"])
        ):
            raise VerifyError(f"{where}.cap.jurisdictions must be a non-empty list of strings")
    elif cap_type == "pending_extension":
        _require_keys(cap, ["extension_status"], f"{where}.cap")
        _require_str(cap["extension_status"], f"{where}.cap.extension_status")
    conf = _require_dict(inp["confirmations"], f"{where}.confirmations")
    _require_keys(conf, CONFIRMATION_KEYS, f"{where}.confirmations")
    for key in CONFIRMATION_KEYS:
        if conf[key] not in CONFIRMATION_VALUES[key]:
            raise VerifyError(f"{where}.confirmations.{key} has invalid value: {conf[key]!r}")
    validity = _require_dict(inp["validity"], f"{where}.validity")
    _require_keys(validity, VALIDITY_KEYS, f"{where}.validity")
    for key in VALIDITY_KEYS:
        _require_date_or_null(validity[key], f"{where}.validity.{key}")
    records = inp["history_records"]
    if not isinstance(records, list):
        raise VerifyError(f"{where}.history_records must be a list")
    for r_index, record in enumerate(records):
        r_where = f"{where}.history_records[{r_index}]"
        record = _require_dict(record, r_where)
        _require_keys(record, ["kind", "entry", "exit"], r_where)
        if record["kind"] != "actual":
            raise VerifyError(f"{r_where}.kind must be 'actual' (plan never becomes history)")
        _require_str(record["entry"], f"{r_where}.entry")
        _require_str(record["exit"], f"{r_where}.exit")


def validate_expected(expected, where):
    expected = _require_dict(expected, where)
    _require_keys(expected, EXPECTED_KEYS, where)
    if expected["mode"] not in {"plan", "actual"}:
        raise VerifyError(f"{where}.mode must be 'plan' or 'actual'")
    if expected["status"] not in STATUS_VOCABULARY:
        raise VerifyError(f"{where}.status outside vocabulary: {expected['status']!r}")
    _require_str(expected["id"], f"{where}.id")
    for key in ["entry_date", "exit_date", "latest_departure_date", "first_conflict_date"]:
        _require_date_or_null(expected[key], f"{where}.{key}")
    _require_str(expected["time_zone"], f"{where}.time_zone")
    for key in ["span_days", "remaining_days", "over_by_days"]:
        if expected[key] is not None and type(expected[key]) is not int:
            raise VerifyError(f"{where}.{key} must be an integer or null")
    for key in ["missing", "unsupported", "reasons", "review"]:
        if not isinstance(expected[key], list) or not all(
            isinstance(item, str) for item in expected[key]
        ):
            raise VerifyError(f"{where}.{key} must be a list of strings")
    if not isinstance(expected["conflicts"], list):
        raise VerifyError(f"{where}.conflicts must be a list")
    for c_index, conflict in enumerate(expected["conflicts"]):
        c_where = f"{where}.conflicts[{c_index}]"
        conflict = _require_dict(conflict, c_where)
        _require_keys(conflict, ["date", "reason"], c_where)
        _require_str(conflict["date"], f"{c_where}.date")
        _require_str(conflict["reason"], f"{c_where}.reason")
    _require_str(expected["premise"], f"{where}.premise")
    _require_str(expected["message"], f"{where}.message")


def parse_date(value, default_year):
    """Parse YYYY-MM-DD or MM-DD (using default_year) into a calendar date."""
    if not isinstance(value, str):
        return None, "invalid_date_format"
    match = DATE_RE.match(value)
    if not match:
        return None, "invalid_date_format"
    year = int(match.group("year")) if match.group("year") else default_year
    month = int(match.group("month"))
    day = int(match.group("day"))
    try:
        return dt.date(year, month, day), None
    except ValueError:
        return None, "invalid_calendar_date"


def count_span_days(entry, exit_, default_year=2027, time_zone="local"):
    """First-screen '只数天数': inclusive local-calendar span, no quota verdict."""
    if time_zone is None or not isinstance(time_zone, str) or not time_zone:
        raise ValueError("time_zone must be a non-empty local-date label")
    entry_date, e_problem = parse_date(entry, default_year)
    exit_date, x_problem = parse_date(exit_, default_year)
    if e_problem:
        raise ValueError(f"{entry!r} is not a valid Gregorian date ({e_problem})")
    if x_problem:
        raise ValueError(f"{exit_!r} is not a valid Gregorian date ({x_problem})")
    if exit_date < entry_date:
        raise ValueError("exit date is before entry date")
    return (exit_date - entry_date).days + 1


def _blank_result(case_id, mode, entry_iso, exit_iso, time_zone):
    return {
        "id": case_id,
        "mode": mode,
        "status": None,
        "entry_date": entry_iso,
        "exit_date": exit_iso,
        "time_zone": time_zone,
        "span_days": None,
        "remaining_days": None,
        "over_by_days": None,
        "latest_departure_date": None,
        "missing": [],
        "unsupported": [],
        "reasons": [],
        "conflicts": [],
        "first_conflict_date": None,
        "premise": "",
        "message": "",
        "review": [],
    }


def _invalid_result(result, reason, raw_problem=None):
    result["status"] = "invalid"
    result["reasons"] = [reason]
    result["premise"] = "输入无效，不作试算（非官方裁决）"
    result["review"] = [REVIEW_TEXT.get(reason, "检查输入日期与上限")]
    if reason == "invalid_date_range":
        result["message"] = (
            f"无法计算：离境日期 {result['exit_date']} 早于入境日期 "
            f"{result['entry_date']}，请检查日期顺序。"
        )
    elif reason == "invalid_calendar_date":
        result["message"] = f"无法计算：{raw_problem} 不是有效公历日期。"
    elif reason == "invalid_date_format":
        result["message"] = f"无法计算：{raw_problem} 不是 YYYY-MM-DD 或 MM-DD 日期格式。"
    elif reason == "invalid_cap":
        result["message"] = "无法计算：上限天数必须是正整数。"
    elif reason == "invalid_used_days":
        result["message"] = "无法计算：已用天数必须是非负整数且不超过所填上限。"
    else:
        result["message"] = "无法计算：输入无效。"
    return result


def _add_reason(reasons, text):
    if text not in reasons:
        reasons.append(text)


def _collect_conflicts(raw_conflicts):
    return sorted(raw_conflicts, key=lambda item: (item["date"], item["reason"]))


def _iso(value, default_year):
    parsed, problem = parse_date(value, default_year)
    return parsed.isoformat() if parsed and not problem else None


def _confirmed_premise(inp, default_year):
    cap = inp["cap"]
    conf = inp["confirmations"]
    validity = inp["validity"]
    parts = ["含首尾"]
    if cap["type"] == "fixed_total":
        parts.append(f"固定总额上限{cap['days']}天·已用{cap['used_days']}天")
    elif cap["type"] == "single_entry":
        parts.append(f"单次上限{cap['days']}天")
    history = conf["history"]
    if history == "confirmed_deduplicated":
        parts.append("历史汇总已确认去重")
    elif cap["type"] == "fixed_total":
        parts.append("历史已确认完整")
    else:
        parts.append("单次不适用历史")
    scope = conf["validity_scope"]
    entry_deadline = _iso(validity["entry_deadline"], default_year) if validity["entry_deadline"] else None
    exit_deadline = _iso(validity["exit_deadline"], default_year) if validity["exit_deadline"] else None
    if scope == "not_applicable":
        parts.append("不涉及有效期")
    elif scope == "entry_only":
        parts.append(f"有效期仅限入境使用（入境截止{entry_deadline}，不截短停留天数）")
        if exit_deadline:
            parts.append(f"另有已确认离境上限{exit_deadline}")
    elif scope == "exit_deadline":
        parts.append(f"已确认离境上限{exit_deadline}")
    return "按你确认的条件试算：" + "·".join(parts) + "（非官方裁决）"


def evaluate(case_id, inp, default_year=2027):
    """Pure evaluation: fresh state per call, no history writes, no clock use."""
    mode = inp["mode"]
    trip = inp["trip"]
    time_zone = trip["time_zone"]
    entry_date, e_problem = parse_date(trip["entry"], default_year)
    exit_date, x_problem = parse_date(trip["exit"], default_year)
    result = _blank_result(
        case_id,
        mode,
        entry_date.isoformat() if entry_date else None,
        exit_date.isoformat() if exit_date else None,
        time_zone,
    )
    if e_problem or x_problem:
        reason = e_problem or x_problem
        raw = trip["entry"] if e_problem else trip["exit"]
        return _invalid_result(result, reason, raw)
    if exit_date < entry_date:
        return _invalid_result(result, "invalid_date_range")

    cap = inp["cap"]
    conf = inp["confirmations"]
    validity = inp["validity"]
    cap_type = cap["type"]
    days = cap["days"]
    if type(days) is not int or days <= 0:
        return _invalid_result(result, "invalid_cap")
    if cap_type == "fixed_total":
        used_days = cap["used_days"]
        if type(used_days) is not int or used_days < 0 or used_days > days:
            return _invalid_result(result, "invalid_used_days")

    inclusive_ok = conf["inclusive_entry_exit"] == "confirmed"
    span_days = (exit_date - entry_date).days + 1 if inclusive_ok else None
    result["span_days"] = span_days

    missing = []
    unsupported = []
    reasons = []
    conflicts = []
    review = []

    if cap_type in UNSUPPORTED_CAP_TYPES:
        reason_code, review_text = UNSUPPORTED_CAP_TYPES[cap_type]
        unsupported.append(cap_type)
        _add_reason(reasons, reason_code)
        review.append(review_text)
    if conf["cap_basis"] != "confirmed":
        missing.append("cap_basis")
        _add_reason(reasons, "missing_cap_basis")
    if conf["positive_integer_days"] != "confirmed":
        missing.append("positive_integer_days")
        _add_reason(reasons, "missing_positive_integer_days")
    if conf["inclusive_entry_exit"] == "unconfirmed":
        missing.append("day_counting")
        _add_reason(reasons, "missing_day_counting")
    elif conf["inclusive_entry_exit"] == "declined":
        unsupported.append("day_counting")
        _add_reason(reasons, "unsupported_day_counting")
    if cap_type == "fixed_total":
        if conf["history"] not in {"confirmed_complete", "confirmed_deduplicated"}:
            missing.append("history")
            if conf["history"] == "summary_unconfirmed":
                _add_reason(reasons, "history_dedup_unconfirmed")
            else:
                _add_reason(reasons, "missing_history")
        if cap["same_permission"] is not True:
            missing.append("same_permission")
            _add_reason(reasons, "missing_same_permission")
    elif cap_type == "single_entry" and conf["history"] != "confirmed_not_applicable":
        missing.append("history")
        if conf["history"] == "summary_unconfirmed":
            _add_reason(reasons, "history_dedup_unconfirmed")
        else:
            _add_reason(reasons, "missing_history")
    scope = conf["validity_scope"]
    if scope == "unconfirmed":
        missing.append("validity_scope")
        _add_reason(reasons, "missing_validity_scope")
    elif scope == "entry_only":
        if validity["entry_deadline"] is None:
            missing.append("entry_deadline")
            _add_reason(reasons, "missing_entry_deadline")
    elif scope == "exit_deadline":
        if validity["exit_deadline"] is None:
            missing.append("exit_deadline")
            _add_reason(reasons, "missing_exit_deadline")

    # Validate optional deadlines as calendar dates when present and interpreted.
    scope = conf["validity_scope"]
    entry_deadline = None
    exit_deadline = None
    if validity["entry_deadline"] is not None:
        parsed, problem = parse_date(validity["entry_deadline"], default_year)
        if problem:
            return _invalid_result(result, problem, validity["entry_deadline"])
        if scope == "entry_only":
            entry_deadline = parsed
    if validity["exit_deadline"] is not None:
        parsed, problem = parse_date(validity["exit_deadline"], default_year)
        if problem:
            return _invalid_result(result, problem, validity["exit_deadline"])
        if scope in {"entry_only", "exit_deadline"}:
            exit_deadline = parsed

    # Independent confirmed deadline conflicts are always surfaced, even with unknowns.
    if entry_deadline is not None and entry_date > entry_deadline:
        conflicts.append({"date": entry_date.isoformat(), "reason": "entry_deadline_exceeded"})
    if exit_deadline is not None and exit_date > exit_deadline:
        first_conflict = exit_deadline + dt.timedelta(days=1)
        conflicts.append({"date": first_conflict.isoformat(), "reason": "exit_deadline_exceeded"})

    # Validate actual history records for duplicates/overlaps before any quota math.
    history_problem = False
    parsed_records = []
    for record in inp["history_records"]:
        rec_entry, rec_e_problem = parse_date(record["entry"], default_year)
        rec_exit, rec_x_problem = parse_date(record["exit"], default_year)
        if rec_e_problem or rec_x_problem:
            reason = rec_e_problem or rec_x_problem
            raw = record["entry"] if rec_e_problem else record["exit"]
            return _invalid_result(result, reason, raw)
        if rec_exit < rec_entry:
            return _invalid_result(result, "invalid_date_range")
        parsed_records.append((rec_entry, rec_exit))
    history_conflict_reasons = []
    for i, (a_entry, a_exit) in enumerate(parsed_records):
        for b_entry, b_exit in parsed_records[i + 1 :]:
            if a_entry == b_entry and a_exit == b_exit:
                conflict = {"date": a_entry.isoformat(), "reason": "history_duplicate"}
                conflicts.append(conflict)
                if "history_duplicate" not in history_conflict_reasons:
                    history_conflict_reasons.append("history_duplicate")
            else:
                overlap_start = max(a_entry, b_entry)
                overlap_end = min(a_exit, b_exit)
                if overlap_start <= overlap_end:
                    conflict = {"date": overlap_start.isoformat(), "reason": "history_overlap"}
                    conflicts.append(conflict)
                    if "history_overlap" not in history_conflict_reasons:
                        history_conflict_reasons.append("history_overlap")
    if history_conflict_reasons:
        history_problem = True
        for code in history_conflict_reasons:
            _add_reason(reasons, code)

    deterministic_ready = (
        not unsupported
        and not missing
        and not history_problem
        and inclusive_ok
        and cap_type in {"fixed_total", "single_entry"}
    )
    if not deterministic_ready:
        result["status"] = "needs_review"
        result["missing"] = missing
        result["unsupported"] = unsupported
        result["conflicts"] = _collect_conflicts(conflicts)
        result["first_conflict_date"] = (
            result["conflicts"][0]["date"] if result["conflicts"] else None
        )
        # Include conflict reasons after missing/unsupported reasons.
        for conflict in result["conflicts"]:
            _add_reason(reasons, conflict["reason"])
        result["reasons"] = reasons
        result["premise"] = (
            "待核：条件未完整确认或规则不支持，仅给出已知跨度、缺项与复核入口，"
            "不作额度判断（非官方裁决）"
        )
        if missing:
            review_from_missing = list(review)
            for key in missing:
                if key == "history" and "history_dedup_unconfirmed" in reasons:
                    text = REVIEW_TEXT["history_dedup_unconfirmed"]
                elif key == "history":
                    text = REVIEW_TEXT["missing_history"]
                else:
                    text = REVIEW_TEXT.get(
                        {
                            "cap_basis": "missing_cap_basis",
                            "positive_integer_days": "missing_positive_integer_days",
                            "day_counting": "missing_day_counting",
                            "same_permission": "missing_same_permission",
                            "validity_scope": "missing_validity_scope",
                            "entry_deadline": "missing_entry_deadline",
                            "exit_deadline": "missing_exit_deadline",
                        }[key],
                        "",
                    )
                if text and text not in review_from_missing:
                    review_from_missing.append(text)
            review = review_from_missing
        for code in history_conflict_reasons:
            text = REVIEW_TEXT[code]
            if text not in review:
                review.append(text)
        for code in reasons:
            if code.startswith("unsupported_"):
                text = REVIEW_TEXT.get(code)
                if text and text not in review:
                    review.append(text)
        result["review"] = review
        result["message"] = _needs_review_message(
            inp,
            span_days,
            reasons,
            missing,
            unsupported,
            result["first_conflict_date"],
            exit_deadline.isoformat() if exit_deadline else None,
            exit_date.isoformat(),
        )
        return result

    # All required conditions are confirmed and supported: compute quota.
    if cap_type == "fixed_total":
        available = days - cap["used_days"]
    else:
        available = days
    span = span_days
    cap_over_by = max(0, span - available)
    remaining = max(0, available - span)
    cap_latest = (
        entry_date + dt.timedelta(days=available - 1) if available > 0 else None
    )
    if cap_over_by > 0:
        first_cap_conflict = entry_date + dt.timedelta(days=available)
        conflicts.append({"date": first_cap_conflict.isoformat(), "reason": "cap_exceeded"})
    conflicts = _collect_conflicts(conflicts)
    exit_over_by = 0
    if exit_deadline is not None and exit_date > exit_deadline:
        exit_over_by = (exit_date - exit_deadline).days
    entry_over_by = 0
    if entry_deadline is not None and entry_date > entry_deadline:
        entry_over_by = (entry_date - entry_deadline).days
    over_by = max(cap_over_by, exit_over_by, entry_over_by)

    latest = cap_latest
    if latest is not None and exit_deadline is not None:
        latest = min(latest, exit_deadline)
    if latest is not None and latest < entry_date:
        latest = None

    if conflicts:
        status = "over"
        reasons_for_status = []
        for conflict in conflicts:
            _add_reason(reasons_for_status, conflict["reason"])
        reasons = reasons_for_status
    elif span == available:
        status = "at_limit"
        reasons = ["at_limit"]
    else:
        status = "within"
        reasons = ["within_cap"]

    result["status"] = status
    result["remaining_days"] = remaining
    result["over_by_days"] = over_by
    result["latest_departure_date"] = latest.isoformat() if latest else None
    result["reasons"] = reasons
    result["conflicts"] = conflicts
    result["first_conflict_date"] = conflicts[0]["date"] if conflicts else None
    result["premise"] = _confirmed_premise(inp, default_year)
    result["message"] = _confirmed_message(
        inp,
        status,
        span,
        remaining,
        over_by,
        latest.isoformat() if latest else None,
        conflicts,
        result["first_conflict_date"],
        entry_date.isoformat(),
        exit_date.isoformat(),
        entry_deadline.isoformat() if entry_deadline else None,
        exit_deadline.isoformat() if exit_deadline else None,
        available,
    )
    result["review"] = []
    return result


def _needs_review_message(
    inp,
    span_days,
    reasons,
    missing,
    unsupported,
    first_conflict_date,
    exit_deadline_iso,
    exit_date_iso,
):
    conf = inp["confirmations"]
    date_span = f"已知含首尾跨度{span_days}天。" if span_days is not None else ""
    if "missing_validity_scope" in reasons:
        text = "待核：缺有效期用途，暂不试算。"
        if span_days is not None:
            text += f"已知含首尾跨度{span_days}天；"
        text += "请先确认有效期用途（仅限入境使用、已确认离境上限或不涉及有效期）。"
    elif "missing_history" in reasons:
        text = "待核：缺历史完整确认，暂不试算。"
        if span_days is not None:
            text += f"已知含首尾跨度{span_days}天；"
        text += "请确认历史完整（固定总额需已用天数及同一许可；单次明确不适用）。"
    elif "history_dedup_unconfirmed" in reasons:
        text = "待核：仅填历史汇总数，无法替你查重；请确认该汇总数已去重，暂不试算。"
        if span_days is not None:
            text += f"已知含首尾跨度{span_days}天。"
    elif "missing_day_counting" in reasons:
        text = (
            "待核：缺计日口径，暂不试算；日期区间已填，但入离境日是否都计入尚未确认，"
            "不给出天数和额度判断。"
        )
    elif "unsupported_rolling_window" in reasons:
        text = "待核：滚动90/180规则不支持按固定额度继续推算；" + date_span + "请按该规则官方口径另行核对。"
    elif "unsupported_cross_jurisdiction_sum" in reasons:
        text = "待核：不同辖区额度不能相加后当作固定额度继续推算；" + date_span + "请按各辖区规则分别核对。"
    elif "unsupported_pending_extension" in reasons:
        text = "待核：延期仅提交申请，不能把期望延期当作固定额度继续推算；" + date_span + "请以获批结果为准。"
    elif "history_duplicate" in reasons:
        text = f"待核：既往记录存在重复（首次冲突日 {first_conflict_date}），请先核对并去重，不静默双计。" + date_span
    elif "history_overlap" in reasons:
        text = f"待核：既往记录日期重叠（首次重叠日 {first_conflict_date}），请先核对并去重，不静默双计。" + date_span
    elif "missing_cap_basis" in reasons:
        text = "待核：缺本次上限或同一许可内固定总额确认，暂不试算。"
    elif "missing_positive_integer_days" in reasons:
        text = "待核：缺正整数天数确认，暂不试算。"
    elif "missing_same_permission" in reasons:
        text = "待核：缺同一许可内固定总额确认，暂不试算。"
    elif "missing_entry_deadline" in reasons:
        text = "待核：缺已确认的入境截止日期，暂不试算。"
    elif "missing_exit_deadline" in reasons:
        text = "待核：缺已确认的离境上限日期，暂不试算。"
    elif "unsupported_day_counting" in reasons:
        text = "待核：仅支持入离境日都计入的计日口径，当前口径不支持，暂不试算。"
    else:
        text = "待核：条件未完整确认，暂不试算。"

    unsupported_notes = {
        "unsupported_rolling_window": "滚动90/180规则不支持按固定额度继续推算",
        "unsupported_cross_jurisdiction_sum": "不同辖区额度不能相加后当作固定额度继续推算",
        "unsupported_pending_extension": "延期仅提交申请，不能把期望延期当作固定额度继续推算",
    }
    unsupported_in_reasons = [code for code in unsupported_notes if code in reasons]
    already_unsupported_branch = any(
        phrase in text for phrase in ("滚动90/180", "不同辖区额度", "延期仅提交申请")
    )
    if unsupported_in_reasons and not already_unsupported_branch:
        notes = "；".join(unsupported_notes[code] for code in unsupported_in_reasons)
        text = text.rstrip("。") + f"。 另：{notes}。"
        if not text.endswith("。"):
            text += "。"

    if exit_deadline_iso and "exit_deadline_exceeded" in reasons:
        conflict_first = first_conflict_date or exit_date_iso
        text += (
            f" 同时已确认离境上限 {exit_deadline_iso} 与离境日期 {exit_date_iso} "
            f"存在独立冲突（首次冲突日 {conflict_first}），未知项不掩盖该冲突。"
        )
    if not text.endswith("。"):
        text += "。"
    text += "非官方裁决。"
    return text


def _confirmed_message(
    inp,
    status,
    span,
    remaining,
    over_by,
    latest_iso,
    conflicts,
    first_conflict_date,
    entry_iso,
    exit_iso,
    entry_deadline_iso,
    exit_deadline_iso,
    available,
):
    cap = inp["cap"]
    conf = inp["confirmations"]
    scope = conf["validity_scope"]
    prefix = "按你确认的条件试算："
    validity_note = ""
    if scope == "entry_only" and entry_deadline_iso:
        validity_note = (
            f"有效期截止 {entry_deadline_iso} 仅用于入境核对（入境日 {entry_iso} 在其内），"
            "不截短停留天数；"
        )
    elif scope == "exit_deadline" and exit_deadline_iso and not any(
        item["reason"] == "exit_deadline_exceeded" for item in conflicts
    ):
        validity_note = f"已确认离境上限 {exit_deadline_iso} 未被超过；"
    conflict_reasons = [item["reason"] for item in conflicts]
    if status == "within":
        return (
            f"{prefix}共{span}天，在所填天数内，余{remaining}天；"
            f"{validity_note}按所填上限最晚离境日 {latest_iso}。非官方裁决。"
        )
    if status == "at_limit":
        return (
            f"{prefix}共{span}天，已达所填上限（余0天）；"
            f"{validity_note}按所填上限最晚离境日 {latest_iso}。非官方裁决。"
        )
    # status == over
    cap_name = "固定总额上限" if cap["type"] == "fixed_total" else "单次上限"
    if "exit_deadline_exceeded" in conflict_reasons and "cap_exceeded" not in conflict_reasons:
        return (
            f"{prefix}共{span}天，{cap_name}内余{remaining}天，但已确认离境上限 "
            f"{exit_deadline_iso} 被超过{over_by}天（首次冲突日 {first_conflict_date}）；"
            f"受该上限约束最晚离境日 {latest_iso}。非官方裁决。"
        )
    if "entry_deadline_exceeded" in conflict_reasons and "cap_exceeded" not in conflict_reasons:
        return (
            f"{prefix}共{span}天，已确认入境截止 {entry_deadline_iso} 被超过"
            f"（首次冲突日 {first_conflict_date}）。非官方裁决。"
        )
    if "cap_exceeded" in conflict_reasons:
        if latest_iso is None:
            return (
                f"{prefix}共{span}天，按所填上限超{over_by}天；当前已无可用日期，"
                "不输出入境前日期。非官方裁决。"
            )
        return (
            f"{prefix}共{span}天，按所填上限超{over_by}天；"
            f"按所填上限最晚离境日 {latest_iso}。非官方裁决。"
        )
    return f"{prefix}共{span}天，与已确认条件存在冲突（首次冲突日 {first_conflict_date}）。非官方裁决。"


def recompute_and_check(doc):
    validate_document(doc)
    default_year = doc["defaultYear"]
    failures = []
    for case in doc["cases"]:
        case_id = case["id"]
        computed = evaluate(case_id, case["input"], default_year)
        expected = case["expected"]
        if computed == expected:
            continue
        diffs = []
        for key in EXPECTED_KEYS:
            exp_val = expected.get(key)
            got_val = computed.get(key)
            if exp_val == got_val:
                continue
            note = ""
            if key in {"span_days", "remaining_days"} and isinstance(exp_val, int) and isinstance(got_val, int):
                if abs(exp_val - got_val) == 1:
                    note = " (off-by-one day)"
            if key == "latest_departure_date" and exp_val and got_val:
                try:
                    exp_date = dt.date.fromisoformat(exp_val)
                    got_date = dt.date.fromisoformat(got_val)
                    if abs((exp_date - got_date).days) == 1:
                        note = " (off-by-one day)"
                except ValueError:
                    pass
            diffs.append(f"{key}: expected {exp_val!r}, computed {got_val!r}{note}")
        extra = [key for key in computed if key not in expected]
        if extra:
            diffs.append(f"unexpected computed keys: {', '.join(extra)}")
        extra_expected = [key for key in expected if key not in EXPECTED_KEYS]
        if extra_expected:
            diffs.append(f"unexpected expected keys: {', '.join(extra_expected)}")
        failures.append((case_id, diffs))
    return failures


def main(argv=None):
    parser = argparse.ArgumentParser(description="Verify stay-check-v1 vectors offline")
    parser.add_argument(
        "--cases",
        default=str(Path(__file__).resolve().with_name("cases.json")),
        help="path to cases.json (default: next to verify.py)",
    )
    args = parser.parse_args(argv)
    path = Path(args.cases)
    try:
        doc, raw = load_document(path)
        failures = recompute_and_check(doc)
    except VerifyError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    digest = hashlib.sha256(raw).hexdigest()
    if failures:
        for case_id, diffs in failures:
            for diff in diffs:
                print(f"FAIL {case_id}: {diff}", file=sys.stderr)
        print(
            f"FAILED: {len(failures)}/{len(doc['cases'])} case(s) mismatch; "
            f"vector_sha256={digest}",
            file=sys.stderr,
        )
        return 1
    print(
        f"OK: {len(doc['cases'])} cases verified; version={doc['version']}; "
        f"contractVersion={doc['contractVersion']}; vector_sha256={digest}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
