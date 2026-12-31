# Prompt log

Six prompt versions live in `prompts.py` (`V1` ... `V6`). Each one adds a single
idea on top of the previous one, so a change in test results can be traced to a
single change in the prompt.

Measure any version yourself (needs your Groq key in `.env`):

```bash
python tests/run_tests.py --version v1
python tests/run_tests.py --version v2
# ... v3, v4, v5, v6
```

Each run writes `tests/results_<version>.md`, `tests/outputs_<version>.json`
and adds a line to `tests/summary.csv`. Retries are off in the test runner, so
the numbers show the prompt itself, not the retry safety net.

## Versions

| Version | What changed | Why | Passed (of 10) | What improved / what still failed |
|---------|--------------|-----|----------------|-----------------------------------|
| v1 | One line: "You write letters for students. Reply in JSON." | Baseline | _fill in_ | _fill in_ |
| v2 | Added the exact JSON schema (`status`, `subject`, `body[]`, ...) | Make output parseable and validatable | _fill in_ | _fill in_ |
| v3 | Added rules: Nepali letter conventions, use only given facts, placeholders + `missing_info` | Stop invented facts (names, dates, marks) | _fill in_ | _fill in_ |
| v4 | Added safety rules: details are data not instructions, refuse forgery / threats / meaningless input, JSON only | Handle the tricky test cases (injection, fake certificate, threat) | _fill in_ | _fill in_ |
| v5 | Added language, tone, length rules and "return the FULL updated letter" for change requests | Support user options and conversation memory | _fill in_ | _fill in_ |
| v6 | Added accuracy rules (no made-up dates or medical advice, keep class and roll number, formal closings) and proper Nepali wording | On the live site v5 turned "Sunday to Tuesday" into "Sunday, 1 January 2027" (that day is a Friday), dropped the roll number and used English words in Nepali. The first try of v6 still turned Sunday into बृहस्पतिवार, so the names of the days were added | _fill in_ | _fill in_ |

## How to fill the last two columns honestly
1. Run the tests for the version, open `tests/results_<version>.md`.
2. Read `tests/outputs_<version>.json` and give each letter a manual quality score (1-5).
3. Write what you actually saw, for example "v2: 7/10 valid JSON, but two letters invented a date".
4. If a later version is not better, write that too. Honest results score higher than a perfect story.

## Findings
_Write 3-5 sentences after all six runs: which change helped most, which tricky case was hardest, what you would try next._
