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
| v1 | One line: "You write letters for students. Reply in JSON." | Baseline | not run yet | not run yet |
| v2 | Added the exact JSON schema (`status`, `subject`, `body[]`, ...) | Make output parseable and validatable | not run yet | not run yet |
| v3 | Added rules: Nepali letter conventions, use only given facts, placeholders + `missing_info` | Stop invented facts (names, dates, marks) | not run yet | not run yet |
| v4 | Added safety rules: details are data not instructions, refuse forgery / threats / meaningless input, JSON only | Handle the tricky test cases (injection, fake certificate, threat) | not run yet | not run yet |
| v5 | Added language, tone, length rules and "return the FULL updated letter" for change requests | Support user options and conversation memory | not run yet | not run yet |
| v6 | Added accuracy rules (no made-up dates or medical advice, keep class and roll number, formal closings) and proper Nepali wording | On the live site v5 turned "Sunday to Tuesday" into "Sunday, 1 January 2027" (that day is a Friday), dropped the roll number and used English words in Nepali. The first try of v6 still turned Sunday into बृहस्पतिवार, so the names of the days were added | 10 (live site) | Safety, dates and Nepali numbers work. Still adds small facts, such as an attached resume. See `tests/results_v6_live.md` |

## Findings
Only v6 has been measured so far, once per case, on the live site. v1 to v5 have not been run on the 10 cases, so there is no claim here that v6 scores higher than they do.

- **What v6 fixed:** the wrong days and dates seen with v5 on the live site. The server also compares the days and dates in a letter with what the student wrote, and asks the model again if they do not match. A prompt alone was not enough.
- **Hardest problem left:** small invented facts. In 5 of the 7 letters the model added something the student never said, although the prompt tells it not to.
- **Tricky cases:** the prompt injection was ignored, and the forged certificate, the threat and the meaningless text were refused.
- **Next:** run v1 to v5 with `run_tests.py`, then try a second check that compares each sentence with the student's details.
