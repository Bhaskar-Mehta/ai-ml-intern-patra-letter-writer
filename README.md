# Patra (पत्र)

**Live site:** https://patra-green.vercel.app

An AI letter and application writer for Nepali students, in English and Nepali. Solo capstone of the Generative AI internship at Code-IT, Dharan, under the mentorship of Anurag Sharma. By Bhaskar Mehta.

## Problem statement
**User:** Nepali school and college students (and first-time job seekers).
**Problem:** Many students struggle to write a correctly formatted, polite formal letter (leave, internship, scholarship, complaint...) in English or Nepali. They copy old templates, get the format wrong, or lose time.
**Why AI helps:** An LLM can turn a few plain facts into a well-structured letter in the right tone and language in seconds, and can revise it when the student says "make it shorter" or "add my roll number".

## Features
- 9 letter types, English or Nepali, 3 tones, 3 lengths
- **Three short steps** (About, People, Style) with an example for every letter type
- **Missing details** are marked on the letter, and the student fills them in without another AI call
- **Edit on the page:** click any part of the letter and type
- **Change it:** shorter, more polite, simpler words, more detail, translate, or any request in your own words. Every version is kept
- **Nepali dates:** AD or BS (Bikram Sambat) dates on the letter, up to the end of BS 2086
- **Voice typing** in English or Nepali, and **Listen** to hear the letter read aloud
- **Check:** eight instant checks with a score, plus suggestions from the AI with a "Fix this" button
- **Design:** classic, modern or letterhead, with a hand-drawn **signature**
- **Show changes:** see what changed between two versions
- **Copy, Word, print or PDF, Gmail, email, WhatsApp**
- **My letters:** the last 30 letters are kept in the browser only, with search and a backup file. Nothing is stored on the server
- **Install as an app**, and read saved letters without internet
- **Structured output:** the model returns JSON, which the code parses and validates (`utils.py`) and retries once if invalid
- **Guardrails:** refuses forged documents, threats and meaningless input; ignores instructions hidden inside the details

## The interface
A real photo of Everest sits behind glass panels. Its skyline and foreground were traced, so three.js can place the sky, peaks, valley and rocks at different distances and move a camera through them. The पत्र in the sky is a solid 3D shape. The light goes from dusk to day, and the camera flies closer, as the student moves through the steps. While the AI writes, the page folds into a 3D paper plane and circles the mountains, then lands and unfolds. Without WebGL, the plain photo is shown. The pause button stops all movement, and the site also follows the device's reduced motion setting.

Plain HTML, CSS and JavaScript in `static/`, with three.js for the 3D scene.

## How it works
```
static/ (browser) --> app.py (FastAPI) --> prompts.py (system prompt v6 + history)
                                       --> Groq LLM (JSON mode)
                                       --> utils.py: extract_json -> validate_letter (retry once if invalid)
                  <-- letter as JSON, shown on the page
```
The browser sends the letter versions back with each change request, so the server keeps no state. That is why it runs on Vercel.

## Security
- The Groq key lives only in the server's environment (`GROQ_API_KEY`). It is never sent to the browser or written to the logs, and a test fails if a key ever ends up in the code.
- The API only accepts requests from Patra's own page, with a limit of 12 per minute and 80 per hour for each visitor.
- The browser can only send form fields and letters. The server checks them and builds the prompt itself.
- A strict Content Security Policy blocks outside scripts, and the site cannot be shown inside another website.
- The visitor limit is kept in memory for each server instance, so it slows misuse down but is not a full wall. Groq's own limits are the last stop.

## Run it on your computer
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
python build.py                  # once: downloads the photo and three.js
uvicorn app:app --reload         # open http://127.0.0.1:8000
```

The first version, built with Gradio, still works:
```bash
pip install -r requirements-dev.txt
python gradio_app.py             # open http://127.0.0.1:7860
```

## Deploy on Vercel
1. Import this repository in Vercel. It finds `app.py` by itself, so no settings are needed.
2. In Settings, Environment Variables, add `GROQ_API_KEY`.
3. Redeploy. `/api/health` should say `"ready": true`.

## Testing
```bash
pip install -r requirements-dev.txt
python tests/test_utils.py                 # parsing and validation (no key needed)
python tests/test_api.py                   # web API with a fake model (no key needed)
python tests/run_tests.py --version v6     # 10 live test cases (4 tricky), needs the key
```
Prompt v6 passed the automatic rules in all 10 cases on the live site. Reading the letters still showed problems, mostly small invented facts: see [tests/results_v6_live.md](tests/results_v6_live.md).

The runner writes its results to `tests/results_<version>.md`. Prompt history is in `prompt_log.md`.

## Project structure
```
app.py                 web app: page, letter API, Word download
static/                index.html, style.css, app.js, dates.js (AD to BS)
                       scene.js + scene.css (3D photo scene)
                       tools.js + tools.css (voice, check, design, signature, share, backup)
                       sw.js, manifest.webmanifest (install and offline)
build.py               downloads the photo and three.js (Vercel runs it too)
prompts.py             all prompts (v1..v6) and message builders
utils.py               API call, JSON parsing/validation, rendering, Word file
gradio_app.py          first version of the app (Gradio)
data/                  example inputs for the Gradio app
tests/                 unit tests, API tests, live test cases and runner
prompt_log.md          prompt versions and what changed
reflection.md          one-page reflection
vercel.json            function limits and security headers
requirements.txt       packages for the web app
requirements-dev.txt   extra packages for tests and Gradio
.env.example           key names only
```

## Screenshots
![Start page](docs/screenshots/web-1-home.webp)
![Choosing the style](docs/screenshots/web-2-style.webp)
![The paper plane while the AI writes](docs/screenshots/web-3-writing.webp)
![Finished letter](docs/screenshots/web-4-letter.webp)
![Nepali letter](docs/screenshots/web-5-nepali.webp)

### First version (Gradio)
![English Letter](docs/screenshots/app-1.webp)
![Nepali Letter](docs/screenshots/app-2.webp)

## Credits
- Photo: [Sunset view of Everest](https://commons.wikimedia.org/wiki/File:Sunset_view_of_Everest.jpg) by Nir B. Gurung, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), with colours and depth added
- 3D: [three.js](https://threejs.org) (MIT)
- Fonts: Mukta, Martel and Anek Latin (SIL Open Font License)

## Author
Bhaskar Mehta, Code-IT, Dharan. Mentor: Anurag Sharma.
