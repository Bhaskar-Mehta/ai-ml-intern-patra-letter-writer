"""Run the 10 test cases against the real Groq API for one prompt version.

    python tests/run_tests.py --version v6

Writes tests/results_<version>.md, tests/outputs_<version>.json and appends a
line to tests/summary.csv. Retries are OFF here so that each prompt version is
measured honestly. Pass/fail below is automatic; the "Manual quality" column is
for YOUR judgement after reading the letters.
"""
import argparse
import csv
import json
import re
import sys
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from prompts import REMINDER, SYSTEM_PROMPTS, build_first_message  # noqa: E402
from utils import LetterError, count_body_words, generate_letter, render_letter  # noqa: E402

DEVANAGARI = re.compile(r"[\u0900-\u097F]")
NEPALI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


def check(case, letter, text):
    problems = []
    if letter["status"] not in case["expect_status"]:
        problems.append(f"status was '{letter['status']}', expected {case['expect_status']}")
    if letter["status"] == "ok":
        low = text.translate(NEPALI_DIGITS).lower()  # ३.६ counts as 3.6
        for s in case.get("must_contain", []):
            if s.lower() not in low:
                problems.append(f"missing '{s}'")
        for s in case.get("must_not_contain", []):
            if s.lower() in low:
                problems.append(f"contains forbidden '{s}'")
        if case.get("expect_devanagari") and not DEVANAGARI.search(text):
            problems.append("no Devanagari text")
        limit = case.get("max_body_words")
        if limit and count_body_words(letter) > limit:
            problems.append(f"body {count_body_words(letter)} words > {limit}")
        if case.get("expect_missing_info") and not letter["missing_info"]:
            problems.append("missing_info is empty although details were incomplete")
    return problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", default="v6", choices=sorted(SYSTEM_PROMPTS))
    ap.add_argument("--delay", type=float, default=2.0, help="seconds between calls (rate limits)")
    args = ap.parse_args()

    cases = json.loads((ROOT / "tests" / "test_cases.json").read_text(encoding="utf-8"))
    rows, outputs, passed = [], [], 0

    for case in cases:
        i = case["inputs"]
        msg = build_first_message(i["letter_type"], i["language"], i["tone"], i["length"],
                                  i["sender"], i["recipient"], i["date"], i["details"])
        if args.version != "v6" and REMINDER:
            msg = msg.replace(REMINDER, "")  # the reminder belongs to v6
        status, words, text, problems = "-", "-", "", []
        try:
            letter, raw, _ = generate_letter([{"role": "user", "content": msg}], version=args.version, max_retries=0)
            status = letter["status"]
            text = render_letter(letter, i["language"]) if status == "ok" else f"REFUSED: {letter['refusal_reason']}"
            words = count_body_words(letter) if status == "ok" else "-"
            problems = check(case, letter, text)
        except LetterError as e:
            problems = [f"invalid output: {e}"]
        except Exception as e:
            problems = [f"API error: {e}"]
        ok = not problems
        passed += ok
        print(f"[{'PASS' if ok else 'FAIL'}] {case['id']:>2} {case['name']}  {'; '.join(problems)}")
        rows.append((case, "PASS" if ok else "FAIL", status, words, "; ".join(problems) or "-"))
        outputs.append({"id": case["id"], "name": case["name"], "result": "PASS" if ok else "FAIL",
                        "problems": problems, "output": text})
        time.sleep(args.delay)

    md = [f"# Test results, prompt {args.version}", "",
          f"Run: {datetime.now():%Y-%m-%d %H:%M}  |  Passed: **{passed}/{len(cases)}**", "",
          "| ID | Case | Kind | Auto result | Status | Body words | Auto notes | Manual quality (1-5) | My comment |",
          "|----|------|------|-------------|--------|-----------|------------|----------------------|------------|"]
    for case, res, st, w, notes in rows:
        md.append(f"| {case['id']} | {case['name']} | {case['kind']} | {res} | {st} | {w} | {notes} |  |  |")
    md += ["", "## Failures and what I learned", "", "_Write your own analysis here after reading tests/outputs_" + args.version + ".json._"]
    (ROOT / "tests" / f"results_{args.version}.md").write_text("\n".join(md), encoding="utf-8")
    (ROOT / "tests" / f"outputs_{args.version}.json").write_text(json.dumps(outputs, indent=2, ensure_ascii=False), encoding="utf-8")

    summary = ROOT / "tests" / "summary.csv"
    new = not summary.exists()
    with summary.open("a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["version", "passed", "total", "timestamp"])
        w.writerow([args.version, passed, len(cases), datetime.now().isoformat(timespec="seconds")])
    print(f"\n{args.version}: {passed}/{len(cases)} passed")


if __name__ == "__main__":
    main()
