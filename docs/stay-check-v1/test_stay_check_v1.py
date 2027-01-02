"""Offline tests for docs/stay-check-v1 (Python standard library only)."""
from __future__ import annotations

import ast
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
VERIFY = HERE / "verify.py"
CASES = HERE / "cases.json"
CONTRACT = HERE / "contract.md"

spec = importlib.util.spec_from_file_location("stay_check_verify", VERIFY)
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)


def load_cases():
    return json.loads(CASES.read_text(encoding="utf-8"))


def case_by_id(case_id, doc=None):
    doc = doc or load_cases()
    for case in doc["cases"]:
        if case["id"] == case_id:
            return case
    raise KeyError(case_id)


def run_cli(cases_path=None, env=None):
    cmd = [sys.executable, str(VERIFY)]
    if cases_path is not None:
        cmd += ["--cases", str(cases_path)]
    full_env = os.environ.copy()
    if env:
        full_env.update(env)
    return subprocess.run(cmd, text=True, capture_output=True, env=full_env)


class VerifierCliTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.tmp = Path(self.temp.name)
        self.original_bytes = CASES.read_bytes()

    def write_doc(self, doc, name="cases.json"):
        path = self.tmp / name
        path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return path

    def test_normal_verification_passes(self):
        result = run_cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        digest = hashlib.sha256(self.original_bytes).hexdigest()
        self.assertIn("OK: 25 cases verified", result.stdout)
        self.assertIn("version=1.0.0", result.stdout)
        self.assertIn("contractVersion=1", result.stdout)
        self.assertIn(f"vector_sha256={digest}", result.stdout)

    def test_contract_records_vector_hash(self):
        digest = hashlib.sha256(self.original_bytes).hexdigest()
        contract = CONTRACT.read_text(encoding="utf-8")
        self.assertIn(digest, contract)
        self.assertIn("1.0.0", contract)

    def test_timezone_environment_does_not_change_dates(self):
        outputs = []
        for tz in ("Asia/Shanghai", "America/New_York", "UTC"):
            result = run_cli(env={"TZ": tz})
            self.assertEqual(result.returncode, 0, result.stderr)
            outputs.append(result.stdout)
        self.assertEqual(len(set(outputs)), 1)
        s08 = case_by_id("S08")["expected"]
        self.assertEqual(s08["span_days"], 3)
        self.assertEqual(s08["time_zone"], "America/New_York")

    def test_temporary_broken_expectation_fails_nonzero_original_untouched(self):
        doc = load_cases()
        s01 = next(c for c in doc["cases"] if c["id"] == "S01")
        s01["expected"]["span_days"] = 12  # off by one day
        broken = self.write_doc(doc, "broken.json")
        result = run_cli(broken)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("FAIL S01", result.stderr)
        self.assertIn("off-by-one day", result.stderr)
        self.assertEqual(CASES.read_bytes(), self.original_bytes)
        self.assertEqual(run_cli().returncode, 0)

    def test_off_by_one_latest_departure_copy_fails(self):
        doc = load_cases()
        s01 = next(c for c in doc["cases"] if c["id"] == "S01")
        s01["expected"]["latest_departure_date"] = "2027-03-16"
        broken = self.write_doc(doc, "broken-latest.json")
        result = run_cli(broken)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("off-by-one day", result.stderr)
        self.assertEqual(CASES.read_bytes(), self.original_bytes)

    def test_duplicate_json_key_rejected(self):
        raw = self.original_bytes.decode("utf-8")
        needle = '"version": "1.0.0",'
        self.assertIn(needle, raw)
        dup = raw.replace(needle, needle + '\n  "version": "1.0.0",', 1)
        path = self.tmp / "duplicate-key.json"
        path.write_text(dup, encoding="utf-8")
        result = run_cli(path)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("duplicate JSON key", result.stderr)
        self.assertEqual(CASES.read_bytes(), self.original_bytes)

    def test_duplicate_case_id_rejected(self):
        doc = load_cases()
        doc["cases"][1]["id"] = doc["cases"][0]["id"]
        path = self.write_doc(doc, "duplicate-id.json")
        result = run_cli(path)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("duplicate case id", result.stderr)

    def test_missing_required_fields_rejected(self):
        mutations = [
            ("confirmations.validity_scope", "validity_scope"),
            ("trip.entry", "entry"),
            ("expected.status", "status"),
        ]
        for label, token in mutations:
            with self.subTest(field=label):
                doc = load_cases()
                if label == "confirmations.validity_scope":
                    del doc["cases"][0]["input"]["confirmations"]["validity_scope"]
                elif label == "trip.entry":
                    del doc["cases"][0]["input"]["trip"]["entry"]
                elif label == "expected.status":
                    del doc["cases"][0]["expected"]["status"]
                path = self.write_doc(doc, f"missing-{token}.json")
                result = run_cli(path)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(token, result.stderr)
                self.assertIn("missing required field", result.stderr)

    def test_missing_required_case_family_rejected(self):
        doc = load_cases()
        doc["cases"] = [c for c in doc["cases"] if not c["id"].startswith("S14")]
        path = self.write_doc(doc, "missing-s14.json")
        result = run_cli(path)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("missing required case(s): S14", result.stderr)

    def test_history_record_must_be_actual_not_plan(self):
        doc = load_cases()
        s14a = next(c for c in doc["cases"] if c["id"] == "S14a")
        s14a["input"]["history_records"][0]["kind"] = "plan"
        path = self.write_doc(doc, "plan-history.json")
        result = run_cli(path)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("must be 'actual'", result.stderr)


class SemanticsTests(unittest.TestCase):
    def setUp(self):
        self.doc = load_cases()
        self.year = self.doc["defaultYear"]

    def test_required_coverage_and_unique_ids(self):
        ids = [case["id"] for case in self.doc["cases"]]
        self.assertEqual(len(ids), len(set(ids)))
        for root in verify.REQUIRED_CASE_ROOTS:
            self.assertTrue(any(case_id.startswith(root) for case_id in ids), root)
        self.assertEqual(self.doc["statusVocabulary"], verify.STATUS_VOCABULARY)

    def test_s01_s02_s03_boundary_and_no_accumulation(self):
        s01 = case_by_id("S01", self.doc)["expected"]
        s02 = case_by_id("S02", self.doc)["expected"]
        s03 = case_by_id("S03", self.doc)["expected"]
        self.assertEqual((s01["status"], s01["span_days"], s01["over_by_days"], s01["latest_departure_date"]), ("over", 13, 1, "2027-03-17"))
        self.assertEqual((s02["status"], s02["span_days"], s02["remaining_days"]), ("at_limit", 12, 0))
        self.assertEqual((s03["status"], s03["span_days"], s03["remaining_days"]), ("within", 11, 1))
        inputs = [copy.deepcopy(case_by_id(cid, self.doc)["input"]) for cid in ("S01", "S02", "S03")]
        before = copy.deepcopy(inputs)
        results = [verify.evaluate(cid, inp, self.year) for cid, inp in zip(("S01", "S02", "S03"), inputs)]
        self.assertEqual(inputs, before)
        self.assertEqual(results[2], s03)
        self.assertEqual(verify.evaluate("S03", inputs[2], self.year), s03)

    def test_s04_s05_s06_s07_s08_calendar_spans(self):
        expect = {
            "S04": ("at_limit", 1, 0, "2027-07-02"),
            "S05": ("over", 31, 1, "2027-01-30"),
            "S06": ("at_limit", 3, 0, "2028-03-01"),
            "S07": ("at_limit", 3, 0, "2027-01-02"),
            "S08": ("at_limit", 3, 0, "2027-03-15"),
        }
        for case_id, (status, span, over, latest) in expect.items():
            with self.subTest(case_id=case_id):
                exp = case_by_id(case_id, self.doc)["expected"]
                self.assertEqual((exp["status"], exp["span_days"], exp["over_by_days"], exp["latest_departure_date"]), (status, span, over, latest))

    def test_s09_invalid_has_no_stale_fields(self):
        verify.evaluate("S08", case_by_id("S08", self.doc)["input"], self.year)
        for case_id in ("S09a", "S09b"):
            with self.subTest(case_id=case_id):
                exp = case_by_id(case_id, self.doc)["expected"]
                self.assertEqual(exp["status"], "invalid")
                for key in ("span_days", "remaining_days", "over_by_days", "latest_departure_date"):
                    self.assertIsNone(exp[key])
                fresh = verify.evaluate(case_id, case_by_id(case_id, self.doc)["input"], self.year)
                self.assertEqual(fresh["status"], "invalid")
                self.assertIsNone(fresh["latest_departure_date"])
        self.assertEqual(case_by_id("S09a", self.doc)["expected"]["reasons"], ["invalid_date_range"])
        self.assertEqual(case_by_id("S09b", self.doc)["expected"]["reasons"], ["invalid_calendar_date"])

    def test_s10_no_pre_entry_departure_date(self):
        exp = case_by_id("S10", self.doc)["expected"]
        self.assertEqual((exp["status"], exp["span_days"], exp["over_by_days"]), ("over", 1, 1))
        self.assertIsNone(exp["latest_departure_date"])
        self.assertEqual(exp["conflicts"], [{"date": "2027-03-06", "reason": "cap_exceeded"}])
        self.assertNotIn("2027-03-05", json.dumps(case_by_id("S10", self.doc), ensure_ascii=False))

    def test_s11_missing_conditions_need_review_without_exhausted_verdict(self):
        for case_id in ("S11a", "S11b", "S11c"):
            with self.subTest(case_id=case_id):
                exp = case_by_id(case_id, self.doc)["expected"]
                self.assertEqual(exp["status"], "needs_review")
                for key in ("remaining_days", "over_by_days", "latest_departure_date"):
                    self.assertIsNone(exp[key])
                self.assertNotIn("余", exp["message"])
                self.assertNotIn("用尽", exp["message"])
                self.assertNotIn("已达所填上限", exp["message"])
                self.assertNotIn("最晚离境日", exp["message"])
        self.assertEqual(case_by_id("S11a", self.doc)["expected"]["missing"], ["validity_scope"])
        self.assertTrue(case_by_id("S11a", self.doc)["expected"]["message"].startswith("待核：缺有效期用途，暂不试算"))
        self.assertEqual(case_by_id("S11b", self.doc)["expected"]["missing"], ["history"])
        self.assertEqual(case_by_id("S11c", self.doc)["expected"]["missing"], ["day_counting"])
        self.assertIsNone(case_by_id("S11c", self.doc)["expected"]["span_days"])

    def test_s12_entry_deadline_does_not_truncate_stay_and_conflict_is_independent(self):
        s12a = case_by_id("S12a", self.doc)["expected"]
        self.assertEqual((s12a["status"], s12a["span_days"], s12a["remaining_days"], s12a["latest_departure_date"]), ("within", 5, 5, "2027-03-15"))
        self.assertIn("不截短停留天数", s12a["message"])
        self.assertEqual(s12a["conflicts"], [])
        s12b = case_by_id("S12b", self.doc)["expected"]
        self.assertEqual(s12b["status"], "over")
        self.assertEqual(s12b["conflicts"], [{"date": "2027-03-10", "reason": "exit_deadline_exceeded"}])
        self.assertEqual(s12b["first_conflict_date"], "2027-03-10")
        self.assertEqual(s12b["latest_departure_date"], "2027-03-09")
        s12c = case_by_id("S12c", self.doc)["expected"]
        self.assertEqual(s12c["status"], "needs_review")
        self.assertEqual(s12c["missing"], ["history"])
        self.assertEqual(s12c["conflicts"], [{"date": "2027-03-10", "reason": "exit_deadline_exceeded"}])
        self.assertEqual(s12c["first_conflict_date"], "2027-03-10")
        self.assertIsNone(s12c["remaining_days"])

    def test_s13_unsupported_rules_never_produce_fixed_quota_verdict(self):
        expect_reason = {
            "S13a": ("rolling_window", "unsupported_rolling_window"),
            "S13b": ("cross_jurisdiction_sum", "unsupported_cross_jurisdiction_sum"),
            "S13c": ("pending_extension", "unsupported_pending_extension"),
        }
        for case_id, (cap_type, reason) in expect_reason.items():
            with self.subTest(case_id=case_id):
                exp = case_by_id(case_id, self.doc)["expected"]
                self.assertEqual(exp["status"], "needs_review")
                self.assertEqual(exp["unsupported"], [cap_type])
                self.assertEqual(exp["reasons"], [reason])
                self.assertIsNone(exp["remaining_days"])
                self.assertIsNone(exp["latest_departure_date"])
                self.assertTrue(exp["review"])

    def test_s14_history_duplicates_overlaps_and_summary_confirmation(self):
        s14a = case_by_id("S14a", self.doc)["expected"]
        self.assertEqual(s14a["status"], "needs_review")
        self.assertEqual(s14a["conflicts"], [{"date": "2027-01-10", "reason": "history_duplicate"}])
        self.assertEqual(s14a["first_conflict_date"], "2027-01-10")
        s14b = case_by_id("S14b", self.doc)["expected"]
        self.assertEqual(s14b["status"], "needs_review")
        self.assertEqual(s14b["conflicts"], [{"date": "2027-01-12", "reason": "history_overlap"}])
        self.assertEqual(s14b["first_conflict_date"], "2027-01-12")
        s14c = case_by_id("S14c", self.doc)["expected"]
        self.assertEqual(s14c["status"], "needs_review")
        self.assertEqual(s14c["reasons"], ["history_dedup_unconfirmed"])
        self.assertIsNone(s14c["remaining_days"])
        s14d = case_by_id("S14d", self.doc)["expected"]
        self.assertEqual((s14d["status"], s14d["span_days"], s14d["remaining_days"]), ("at_limit", 12, 0))
        self.assertIn("历史汇总已确认去重", s14d["premise"])

    def test_shared_vocabulary_and_no_adjudication_words(self):
        banned = ["合规", "允许入境", "可入境", "保证通关", "官方背书", "用尽", "已用尽", "官方结论"]
        for case in self.doc["cases"]:
            exp = case["expected"]
            with self.subTest(case_id=case["id"]):
                self.assertIn(exp["status"], verify.STATUS_VOCABULARY)
                self.assertEqual(exp["id"], case["id"])
                self.assertEqual(exp["mode"], case["input"]["mode"])
                self.assertIn("非官方裁决", exp["premise"])
                combined = exp["premise"] + exp["message"]
                for word in banned:
                    self.assertNotIn(word, combined)
                if exp["status"] in {"over", "at_limit", "within"}:
                    self.assertTrue(exp["message"].startswith("按你确认的条件试算："))
                    self.assertEqual(exp["review"], [])
                elif exp["status"] == "needs_review":
                    self.assertTrue(exp["message"].startswith("待核："))
                    self.assertTrue(exp["review"])
                elif exp["status"] == "invalid":
                    self.assertTrue(exp["message"].startswith("无法计算："))

    def test_span_only_mode_needs_no_quota_confirmation(self):
        self.assertEqual(verify.count_span_days("03-06", "03-18", 2027), 13)
        self.assertEqual(verify.count_span_days("07-02", "07-02", 2027), 1)
        self.assertEqual(verify.count_span_days("2028-02-28", "2028-03-01", 2027), 3)
        self.assertEqual(verify.count_span_days("2027-03-13", "2027-03-15", 2027, "America/New_York"), 3)
        with self.assertRaises(ValueError):
            verify.count_span_days("03-18", "03-06", 2027)
        with self.assertRaises(ValueError):
            verify.count_span_days("2027-02-29", "03-05", 2027)

    def test_plan_and_actual_modes_are_separate_and_pure(self):
        plan_input = copy.deepcopy(case_by_id("S03", self.doc)["input"])
        snapshot = copy.deepcopy(plan_input)
        result = verify.evaluate("PLAN", plan_input, self.year)
        self.assertEqual(result["mode"], "plan")
        self.assertEqual(plan_input, snapshot)
        self.assertEqual(plan_input["history_records"], [])
        actual_input = copy.deepcopy(case_by_id("S04", self.doc)["input"])
        actual_input["mode"] = "actual"
        actual_snapshot = copy.deepcopy(actual_input)
        actual = verify.evaluate("ACTUAL", actual_input, self.year)
        self.assertEqual(actual["mode"], "actual")
        self.assertEqual(actual["status"], "at_limit")
        self.assertEqual(actual_input, actual_snapshot)
        self.assertEqual(actual_input["history_records"], [])

    def test_invalid_inputs_rejected(self):
        base = copy.deepcopy(case_by_id("S04", self.doc)["input"])
        bad_format = copy.deepcopy(base)
        bad_format["trip"]["entry"] = "2027/07/02"
        out = verify.evaluate("BADFMT", bad_format, self.year)
        self.assertEqual((out["status"], out["reasons"]), ("invalid", ["invalid_date_format"]))
        zero_cap = copy.deepcopy(base)
        zero_cap["cap"]["days"] = 0
        out = verify.evaluate("BADCAP", zero_cap, self.year)
        self.assertEqual((out["status"], out["reasons"]), ("invalid", ["invalid_cap"]))
        bad_used = copy.deepcopy(case_by_id("S01", self.doc)["input"])
        bad_used["cap"]["used_days"] = 20
        out = verify.evaluate("BADUSED", bad_used, self.year)
        self.assertEqual((out["status"], out["reasons"]), ("invalid", ["invalid_used_days"]))

    def test_unsupported_rule_still_lists_unconfirmed_conditions(self):
        inp = copy.deepcopy(case_by_id("S13a", self.doc)["input"])
        inp["confirmations"]["validity_scope"] = "unconfirmed"
        out = verify.evaluate("S13_MIX", inp, self.year)
        self.assertEqual(out["status"], "needs_review")
        self.assertEqual(out["unsupported"], ["rolling_window"])
        self.assertEqual(out["missing"], ["validity_scope"])
        self.assertIn("unsupported_rolling_window", out["reasons"])
        self.assertIn("missing_validity_scope", out["reasons"])
        self.assertIsNone(out["remaining_days"])
        self.assertIsNone(out["latest_departure_date"])
        self.assertIn("缺有效期用途", out["message"])
        self.assertIn("滚动90/180", out["message"])
        self.assertTrue(out["message"].endswith("非官方裁决。"))

    def test_confirmed_cap_over_is_withheld_when_condition_missing(self):
        inp = copy.deepcopy(case_by_id("S01", self.doc)["input"])
        inp["confirmations"]["validity_scope"] = "unconfirmed"
        out = verify.evaluate("S01_MISSING", inp, self.year)
        self.assertEqual(out["status"], "needs_review")
        self.assertEqual(out["missing"], ["validity_scope"])
        self.assertEqual(out["conflicts"], [])
        self.assertIsNone(out["remaining_days"])
        self.assertIsNone(out["latest_departure_date"])
        self.assertIn("待核：缺有效期用途，暂不试算", out["message"])
        self.assertNotIn("超1天", out["message"])
        self.assertNotIn("余", out["message"])

    def test_verifier_uses_calendar_dates_not_elapsed_seconds(self):
        source = VERIFY.read_text(encoding="utf-8")
        tree = ast.parse(source)
        numeric_constants = [
            node.value
            for node in ast.walk(tree)
            if isinstance(node, ast.Constant) and isinstance(node.value, (int, float))
        ]
        self.assertNotIn(86400, numeric_constants)
        for banned in ("total_seconds", "fromtimestamp", "utcfromtimestamp", "time.time", "timegm"):
            self.assertNotIn(banned, source)
        imports = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imports.update(alias.name.split(".")[0] for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                imports.add(node.module.split(".")[0])
        self.assertTrue(
            imports <= {"__future__", "argparse", "datetime", "hashlib", "json", "re", "sys", "pathlib"},
            imports,
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
