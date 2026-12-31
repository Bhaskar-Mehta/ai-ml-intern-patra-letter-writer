"""API call, JSON parsing, validation, rendering and file helpers for Patra."""
import json
import os
import re
import tempfile

from dotenv import load_dotenv

from prompts import ACTIVE_VERSION, REVIEW, SYSTEM_PROMPTS

load_dotenv()
MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
MAX_HISTORY_MESSAGES = 8      # conversation memory window (besides the first message)
MAX_BODY_WORDS = 450
MAX_PARAGRAPHS = 8


class LetterError(Exception):
    """The model output could not be parsed or failed validation."""


# ------------------------------------------------------------------ API
def get_client():
    from groq import Groq  # imported here so offline tests do not need the package

    key = os.getenv("GROQ_API_KEY")
    if not key:
        raise RuntimeError("GROQ_API_KEY is missing. Add it to your .env file.")
    return Groq(api_key=key)


def call_llm(messages):
    extra = {}
    if "gpt-oss" in MODEL:
        extra["reasoning_effort"] = "low"
    resp = get_client().chat.completions.create(
        model=MODEL,
        messages=messages,
        temperature=0.4,
        max_completion_tokens=4000,
        response_format={"type": "json_object"},
        **extra,
    )
    return resp.choices[0].message.content


# -------------------------------------------------------------- parsing
def extract_json(text):
    """Pull one JSON object out of the model reply (handles ``` fences)."""
    text = (text or "").strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.I).strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise LetterError("no JSON object found in the reply")
    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError as e:
        raise LetterError(f"invalid JSON: {e}")


def _text(data, key, required=False, max_len=2000):
    value = data.get(key, "")
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise LetterError(f'"{key}" must be a string')
    value = value.strip()
    if required and not value:
        raise LetterError(f'"{key}" is empty')
    if len(value) > max_len:
        raise LetterError(f'"{key}" is too long')
    return value


def validate_letter(data):
    """Check the schema and return a cleaned dict. Raises LetterError."""
    if not isinstance(data, dict):
        raise LetterError("top level must be a JSON object")
    status = _text(data, "status", required=True).lower()
    if status not in ("ok", "refused"):
        raise LetterError('"status" must be "ok" or "refused"')

    if status == "refused":
        return {"status": "refused", "refusal_reason": _text(data, "refusal_reason", required=True, max_len=500)}

    body = data.get("body")
    if not isinstance(body, list) or not body:
        raise LetterError('"body" must be a non-empty list of paragraphs')
    if len(body) > MAX_PARAGRAPHS:
        raise LetterError('"body" has too many paragraphs')
    paragraphs = []
    for p in body:
        if not isinstance(p, str) or not p.strip():
            raise LetterError('every item in "body" must be a non-empty string')
        paragraphs.append(p.strip())
    if sum(len(p.split()) for p in paragraphs) > MAX_BODY_WORDS:
        raise LetterError('"body" is too long')

    missing = data.get("missing_info", [])
    if missing is None:
        missing = []
    if not isinstance(missing, list) or not all(isinstance(m, str) for m in missing):
        raise LetterError('"missing_info" must be a list of strings')

    return {
        "status": "ok",
        "refusal_reason": "",
        "date": _text(data, "date", max_len=100),
        "recipient": _text(data, "recipient", max_len=500),
        "subject": _text(data, "subject", required=True, max_len=250),
        "salutation": _text(data, "salutation", required=True, max_len=150),
        "body": paragraphs,
        "closing": _text(data, "closing", required=True, max_len=150),
        "sender_name": _text(data, "sender_name", max_len=200),
        "missing_info": [m.strip() for m in missing if m.strip()],
    }


def count_body_words(letter):
    return sum(len(p.split()) for p in letter.get("body", []))


def render_letter(letter, language="English"):
    label = "विषय:" if language == "Nepali" else "Subject:"
    lines = []
    if letter["date"]:
        lines += [letter["date"], ""]
    if letter["recipient"]:
        lines += [letter["recipient"], ""]
    lines += [f"{label} {letter['subject']}", "", letter["salutation"], ""]
    for p in letter["body"]:
        lines += [p, ""]
    lines.append(letter["closing"])
    if letter["sender_name"]:
        lines.append(letter["sender_name"])
    return "\n".join(lines)


def recipient_lines(text):
    """'The Principal, ABC School, Dharan' -> one line per part, as in a letter."""
    if "\n" in text:
        return text
    return ",\n".join(part.strip() for part in text.split(",") if part.strip())


# ------------------------------------------------------------ generation
def trim_history(history):
    """Memory window: keep the first message (the facts) + the latest ones."""
    if len(history) <= MAX_HISTORY_MESSAGES + 1:
        return list(history)
    tail = history[-MAX_HISTORY_MESSAGES:]
    while tail and tail[0]["role"] != "user":
        tail = tail[1:]
    return [history[0]] + tail


def generate_letter(history, version=None, max_retries=1):
    """history = list of user/assistant messages (no system message).
    Returns (letter_dict, raw_reply, attempts). Retries once on invalid output."""
    system = SYSTEM_PROMPTS[version or ACTIVE_VERSION]
    messages = [{"role": "system", "content": system}] + trim_history(history)
    last_error = None
    attempts = 0
    while attempts <= max_retries:
        attempts += 1
        raw = call_llm(messages)
        try:
            return validate_letter(extract_json(raw)), raw, attempts
        except LetterError as e:
            last_error = e
            messages += [
                {"role": "assistant", "content": raw},
                {"role": "user", "content": f"Your last reply was invalid ({e}). Return ONLY one valid JSON object that follows the schema."},
            ]
    raise LetterError(f"model gave invalid output after {attempts} attempt(s): {last_error}")


def review_letter(letter, language):
    """Ask the model what to improve. Returns [{"problem", "fix"}, ...]."""
    raw = call_llm([
        {"role": "system", "content": REVIEW},
        {"role": "user", "content": f"Check this letter.\n<letter>\n{render_letter(letter, language)}\n</letter>"},
    ])
    items = extract_json(raw).get("suggestions")
    if not isinstance(items, list):
        raise LetterError('"suggestions" must be a list')
    clean = []
    for item in items[:4]:
        if isinstance(item, dict):
            clean.append({"problem": _text(item, "problem", required=True, max_len=400),
                          "fix": _text(item, "fix", required=True, max_len=400)})
    return clean


# ----------------------------------------------------------------- files
def save_files(text):
    from docx import Document

    folder = tempfile.mkdtemp()
    txt_path = os.path.join(folder, "patra_letter.txt")
    docx_path = os.path.join(folder, "patra_letter.docx")
    with open(txt_path, "w", encoding="utf-8") as f:
        f.write(text)
    doc = Document()
    for line in text.split("\n"):
        doc.add_paragraph(line)
    doc.save(docx_path)
    return [txt_path, docx_path]


def build_docx(letter, language="English", design="classic", sender="", signature=None):
    """A4 Word document laid out as a formal letter (used by the web app).

    design: classic, modern or office. signature: PNG file object or None.
    """
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml.ns import qn
    from docx.shared import Cm, Pt

    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Cm(21), Cm(29.7)
    page.left_margin = page.right_margin = page.top_margin = page.bottom_margin = Cm(2.54)

    style = doc.styles["Normal"]
    style.font.name, style.font.size = ("Calibri" if design == "modern" else "Times New Roman"), Pt(12)
    # Word uses the "cs" font for Devanagari; Nirmala UI ships with Windows.
    style.element.rPr.rFonts.set(qn("w:cs"), "Nirmala UI")
    size = style.element.rPr.makeelement(qn("w:szCs"), {qn("w:val"): "24"})
    style.element.rPr.append(size)
    style.paragraph_format.space_after = Pt(10)
    style.paragraph_format.line_spacing = 1.15

    def add(text, align=None, bold=False, after=None):
        p = doc.add_paragraph()
        run = p.add_run(text)
        run.bold = run.font.cs_bold = bold  # cs_* covers Devanagari
        if align is not None:
            p.alignment = align
        if after is not None:
            p.paragraph_format.space_after = Pt(after)
        return run

    if design == "office" and sender.strip():
        name, _, rest = sender.partition(",")
        add(name.strip(), WD_ALIGN_PARAGRAPH.CENTER, bold=True, after=0).font.size = Pt(18)
        add(rest.strip() or " ", WD_ALIGN_PARAGRAPH.CENTER, after=2)
        add("_" * 74, WD_ALIGN_PARAGRAPH.CENTER, after=12)
    label = "विषय:" if language == "Nepali" else "Subject:"
    if letter["date"]:
        add(letter["date"], None if design == "modern" else WD_ALIGN_PARAGRAPH.RIGHT)
    if letter["recipient"]:
        add(letter["recipient"], after=16)
    add(f"{label} {letter['subject']}", None if design == "modern" else WD_ALIGN_PARAGRAPH.CENTER, bold=True, after=16)
    add(letter["salutation"])
    for paragraph in letter["body"]:
        add(paragraph)
    add(letter["closing"], after=0)
    if signature:
        doc.add_paragraph().add_run().add_picture(signature, height=Cm(1.6))
        doc.paragraphs[-1].paragraph_format.space_after = Pt(0)
    if letter["sender_name"]:
        add(letter["sender_name"])
    return doc
