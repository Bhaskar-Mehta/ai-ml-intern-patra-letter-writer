"""Patra - AI letter and application writer for Nepali students (web app).

FastAPI serves the page in static/ and three small JSON routes. Vercel finds
the `app` object in this file by itself. The prompts, parsing and validation
are the same ones the Gradio version uses (prompts.py, utils.py).
"""
import io
import json
import logging
import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import utils
from prompts import LETTER_TYPES, build_first_message, build_refine_message
from utils import LetterError, build_docx, count_body_words, recipient_lines, validate_letter

STATIC = Path(__file__).parent / "static"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
RATE_LIMIT, RATE_WINDOW = 12, 60  # letters per visitor, seconds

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


class DocxRequest(BaseModel):
    letter: dict
    language: Language = "English"


# ------------------------------------------------------------ rate limit
# Best effort: the counter lives in one server instance. Groq's own limits on
# the API key are the hard stop.
_hits: dict[str, deque] = defaultdict(deque)


def check_rate(request: Request):
    ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else "?")
    now = time.monotonic()
    if len(_hits) > 5000:
        _hits.clear()
    hits = _hits[ip]
    while hits and now - hits[0] > RATE_WINDOW:
        hits.popleft()
    if len(hits) >= RATE_LIMIT:
        raise HTTPException(429, "That is a lot of letters in one minute. Wait a moment, then try again.")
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


# ---------------------------------------------------------------- routes
@app.get("/", include_in_schema=False)
def index():
    return FileResponse(STATIC / "index.html")


@app.get("/api/health")
def health():
    return {"ready": bool(os.getenv("GROQ_API_KEY")), "model": utils.MODEL}


@app.post("/api/letter")
def letter(req: LetterRequest, request: Request):
    if req.letter_type not in LETTER_TYPES:
        raise HTTPException(422, "Choose one of the letter types.")
    if not req.details.strip():
        raise HTTPException(422, "Write what the letter is about first.")
    if req.versions and not req.instruction.strip():
        raise HTTPException(422, "Write what you want to change first.")
    history = build_history(req)
    if not os.getenv("GROQ_API_KEY"):
        raise HTTPException(503, "The letter writer is not connected yet. The site owner needs to add GROQ_API_KEY.")
    check_rate(request)

    try:
        result, _, _ = utils.generate_letter(history)
    except LetterError as e:
        log.warning("unusable model output: %s", e)
        raise HTTPException(502, "The letter came back incomplete. Try again.")
    except Exception as e:  # rate limit, wrong key, network
        status = getattr(e, "status_code", None)
        log.error("Groq call failed: %s (status %s)", type(e).__name__, status)
        if status == 429:
            raise HTTPException(429, "Too many people are writing letters right now. Wait a minute, then try again.")
        raise HTTPException(502, "The letter writer did not answer. Check your internet and try again.")

    if result["status"] == "refused":
        return {"status": "refused", "reason": result["refusal_reason"]}
    if not req.versions and req.date.strip():
        result["date"] = req.date.strip()  # the date the student picked, exactly
    result["recipient"] = recipient_lines(result["recipient"])
    return {"status": "ok", "letter": result, "words": count_body_words(result)}


@app.post("/api/docx")
def docx(req: DocxRequest):
    buf = io.BytesIO()
    build_docx(checked(req.letter), req.language).save(buf)
    return Response(buf.getvalue(), media_type=DOCX,
                    headers={"Content-Disposition": 'attachment; filename="patra-letter.docx"'})


app.mount("/static", StaticFiles(directory=STATIC), name="static")
