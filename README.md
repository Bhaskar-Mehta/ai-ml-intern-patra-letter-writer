# ai-ml-intern-patra-letter-writer

Patra (पत्र): an AI letter and application writer for Nepali students, built with Groq and Gradio. Solo capstone of the Generative AI internship at Code-IT, Dharan, under the mentorship of Anurag Sharma. By Bhaskar Mehta.

## Problem statement
**User:** Nepali school and college students (and first-time job seekers).
**Problem:** Many students struggle to write a correctly formatted, polite formal letter (leave, internship, scholarship, complaint...) in English or Nepali. They copy old templates, get the format wrong, or lose time.
**Why AI helps:** An LLM can turn a few plain facts into a well-structured letter in the right tone and language in seconds, and can revise it when the student says "make it shorter" or "add my roll number".

## Features
- 9 letter types (leave, job, internship, scholarship, complaint, recommendation request, principal application, resignation, other)
- **User options:** language (English / Nepali), tone (Formal / Very Formal / Polite & Simple), length (Short / Medium / Long)
- **Conversation memory:** ask for changes ("make it shorter") and the app revises the same letter; it remembers earlier turns (first message + last 8)
- **Structured output:** the model returns JSON, which the code parses and validates (`utils.py`), retries once if invalid, then renders the letter itself
- **Missing details** are shown as placeholders and listed ("Fill in before sending")
- **Guardrails:** refuses forged documents, threats, and meaningless input; ignores instructions hidden inside the details
- Copy button and download as `.txt` / `.docx`

## How it works
```
user form --> prompts.py (system prompt v5 + user message)
          --> Groq LLM (JSON mode)
          --> utils.py: extract_json -> validate_letter (retry once if invalid)
          --> render_letter -> Gradio output + .txt/.docx
```

## Setup
```bash
git clone https://github.com/Bhaskar-Mehta/ai-ml-intern-patra-letter-writer.git
cd ai-ml-intern-patra-letter-writer
python -m venv venv
venv\Scripts\activate            # Mac/Linux: source venv/bin/activate
pip install -r requirements.txt
copy .env.example .env           # Mac/Linux: cp .env.example .env
```
Put your free key from https://console.groq.com/keys into `.env`. Never commit `.env`.

```bash
python app.py                    # open http://127.0.0.1:7860
```

## Testing
```bash
python tests/test_utils.py                 # offline unit tests for parsing/validation (no key needed)
python tests/run_tests.py --version v5     # 10 live test cases (4 tricky), needs the key
```
Test cases are in `tests/test_cases.json`: 6 normal and 4 tricky ones (prompt injection, forged medical certificate, meaningless input, threatening letter). Results go to `tests/results_<version>.md`. Prompt history is in `prompt_log.md`.

## Project structure
```
app.py            Gradio app (form, memory, refine, downloads)
prompts.py        all prompts (v1..v5) and message builders
utils.py          API call, JSON parsing/validation, rendering, files
data/             example inputs for the app
tests/            test cases, runner, offline unit tests, results
prompt_log.md     prompt versions and what changed
reflection.md     one-page reflection
requirements.txt
.env.example      key names only
```

## Screenshots
_Add your own screenshots to `docs/screenshots/` and link them here:_
```
![Main screen](docs/screenshots/main.png)
![Refining a letter](docs/screenshots/refine.png)
![Nepali letter](docs/screenshots/nepali.png)
![Refusal of a forged request](docs/screenshots/refusal.png)
```

## Demo
_Add your Hugging Face Space link or demo video link here._

## Limits
- The Nepali output should be checked by a fluent speaker before sending; the model can use unnatural phrasing.
- The AI can still make mistakes. Always read the letter and fill the placeholders.
- Guardrails are prompt-based, so a very clever input may still get through.
- Memory is kept only in the browser session (no accounts, no saved letters).
- Free Groq keys have rate limits; the app shows an error when the limit is hit.
- It is a writing helper, not legal advice, and not meant for official legal documents.

## Lessons learned
_Fill in after you run the tests (see `prompt_log.md` and `reflection.md`)._

## Author
Bhaskar Mehta, Code-IT, Dharan. Mentor: Anurag Sharma.
