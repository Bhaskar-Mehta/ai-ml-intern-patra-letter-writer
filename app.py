"""Patra - AI letter and application writer for Nepali students (web app).

FastAPI serves the page in static/ and three small JSON routes. Vercel finds
the `app` object in this file by itself. The prompts, parsing and validation
are the same ones the Gradio version uses (prompts.py, utils.py).
"""
import base64
import binascii
import io
import json
import logging
import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import utils
from prompts import LETTER_TYPES, build_first_message, build_refine_message
from utils import LetterError, build_docx, count_body_words, recipient_lines, validate_letter

STATIC = Path(__file__).parent / "static"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
LIMITS = ((12, 60), (80, 3600))  # requests per visitor, seconds

log = logging.getLogger("patra")
app = FastAPI(title="Patra", docs_url=None, redoc_url=None, openapi_url=None)

Language = Literal["English", "Nepali"]


class Version(BaseModel):
    letter: dict
    instruction: str = Field("", max_length=500)


class LetterRequest(BaseModel):
    letter_type: str = Field(max_length=60)
    language: Language = "English"
    tone: Literal["Formal", "Very Formal", "Polite & Simple"] = "Formal"
    length: Literal["Short", "Medium", "Long"] = "Medium"
    sender: str = Field("", max_length=200)
    recipient: str = Field("", max_length=300)
    date: str = Field("", max_length=60)
    details: str = Field(max_length=2000)
    # Only for changes: the letter so far (oldest first) and what to change.
    versions: list[Version] = Field(default_factory=list, max_length=12)
    instruction: str = Field("", max_length=500)
    target_language: Language | None = None


class ReviewRequest(BaseModel):
    letter: dict
    language: Language = "English"


class DocxRequest(ReviewRequest):
    design: Literal["classic", "modern", "office"] = "classic"
    sender: str = Field("", max_length=200)
    signature: str = Field("", max_length=400_000)  # PNG as a data URL


# ------------------------------------------------------------ protection
def same_site(request: Request):
    """Only Patra's own page may use the API, not other websites."""
    origin = request.headers.get("origin")
    if request.headers.get("sec-fetch-site") == "cross-site" or (origin and urlsplit(origin).netloc != request.headers.get("host")):
        raise HTTPException(403, "This request did not come from Patra.")


# Best effort: the counter lives in one server instance. Groq's own limits on
# the API key are the hard stop.
_hits: dict[str, deque] = defaultdict(deque)


def check_rate(request: Request):
    ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else "?")
    now = time.monotonic()
    if len(_hits) > 5000:
        _hits.clear()
    hits = _hits[ip]
    while hits and now - hits[0] > LIMITS[-1][1]:
        hits.popleft()
    for most, seconds in LIMITS:
        if sum(now - t < seconds for t in hits) >= most:
            wait = "a minute" if seconds == 60 else "an hour"
            raise HTTPException(429, f"That is a lot of letters. Wait {wait}, then try again.")
    hits.append(now)


# --------------------------------------------------------------- history
def checked(letter: dict) -> dict:
    """The browser sends letters back to us, so they are validated again."""
    try:
        clean = validate_letter({**letter, "status": "ok"})
    except LetterError as e:
        raise HTTPException(422, f"This letter cannot be used: {e}.")
    return clean


def build_history(req: LetterRequest) -> list[dict]:
    first = build_first_message(req.letter_type, req.language, req.tone, req.length,
                                req.sender, req.recipient, req.date, req.details)
    history = [{"role": "user", "content": first}]
    for i, v in enumerate(req.versions):
        if i:
            history.append({"role": "user", "content": build_refine_message(v.instruction or "Improve the letter.")})
        history.append({"role": "assistant", "content": json.dumps(checked(v.letter), ensure_ascii=False)})
    if req.versions:
        history.append({"role": "user", "content": build_refine_message(req.instruction, req.target_language)})
    return history


def user_text(req: LetterRequest) -> str:
    """Everything the student wrote or accepted, to compare the dates with."""
    parts = [req.details, req.sender, req.recipient, req.instruction]
    for v in req.versions:
        parts += [v.instruction, v.letter.get("subject", ""), *v.letter.get("body", [])]
    return "\n".join(map(str, parts))


def signature_file(data_url: str):
    if not data_url:
        return None
    head, _, data = data_url.partition(",")
    try:
        png = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        png = b""
    if head != "data:image/png;base64" or not png.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(422, "The signature could not be read. Draw it again.")
    return io.BytesIO(png)


def ask_model(work):
    """Run a call to the model and turn every failure into a plain message."""
    try:
        return work()
    except LetterError as e:
        log.warning("unusable model output: %s", e)
        raise HTTPException(502, "The answer came back incomplete. Try again.")
    except Exception as e:  # rate limit, wrong key, network
        status = getattr(e, "status_code", None)
        log.error("Groq call failed: %s (status %s)", type(e).__name__, status)
        if status == 429:
            raise HTTPException(429, "Too many people are writing letters right now. Wait a minute, then try again.")
        raise HTTPException(502, "The letter writer did not answer. Check your internet and try again.")


def need_key():
    if not os.getenv("GROQ_API_KEY"):
        raise HTTPException(503, "The letter writer is not connected yet. The site owner needs to add GROQ_API_KEY.")


# ---------------------------------------------------------------- routes
@app.get("/", include_in_schema=False)
def index():
    return FileResponse(STATIC / "index.html")


@app.get("/sw.js", include_in_schema=False)
def service_worker():
    # Served from the root so that it covers the whole site.
    return FileResponse(STATIC / "sw.js", media_type="text/javascript", headers={"Cache-Control": "no-cache"})


@app.get("/api/health")
def health():
    return {"ready": bool(os.getenv("GROQ_API_KEY")), "model": utils.MODEL}


@app.post("/api/letter", dependencies=[Depends(same_site)])
def letter(req: LetterRequest, request: Request):
    if req.letter_type not in LETTER_TYPES:
        raise HTTPException(422, "Choose one of the letter types.")
    if not req.details.strip():
        raise HTTPException(422, "Write what the letter is about first.")
    if req.versions and not req.instruction.strip():
        raise HTTPException(422, "Write what you want to change first.")
    history = build_history(req)
    need_key()
    check_rate(request)
    result, _, _ = ask_model(lambda: utils.generate_letter(history, source=user_text(req), letter_date=req.date.strip()))

    if result["status"] == "refused":
        return {"status": "refused", "reason": result["refusal_reason"]}
    if not req.versions and req.date.strip():
        result["date"] = req.date.strip()  # the date the student picked, exactly
    result["recipient"] = recipient_lines(result["recipient"])
    return {"status": "ok", "letter": result, "words": count_body_words(result)}


@app.post("/api/review", dependencies=[Depends(same_site)])
def review(req: ReviewRequest, request: Request):
    letter = checked(req.letter)
    need_key()
    check_rate(request)
    return {"suggestions": ask_model(lambda: utils.review_letter(letter, req.language))}


@app.post("/api/docx", dependencies=[Depends(same_site)])
def docx(req: DocxRequest):
    buf = io.BytesIO()
    signature = signature_file(req.signature)
    try:
        build_docx(checked(req.letter), req.language, req.design, req.sender, signature).save(buf)
    except HTTPException:
        raise
    except Exception:
        if not signature:
            raise
        raise HTTPException(422, "The signature could not be read. Draw it again.")
    return Response(buf.getvalue(), media_type=DOCX,
                    headers={"Content-Disposition": 'attachment; filename="patra-letter.docx"'})


app.mount("/static", StaticFiles(directory=STATIC), name="static")
