"""Offline tests for the web API. The Groq call is faked, no key needed.

    pip install -r requirements-dev.txt
    python tests/test_api.py
"""
import io
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ["GROQ_API_KEY"] = "test"

from fastapi.testclient import TestClient  # noqa: E402

import app as web  # noqa: E402
import utils  # noqa: E402
from prompts import LETTER_TYPES  # noqa: E402

client = TestClient(web.app)
LETTER = {
    "status": "ok", "refusal_reason": "", "date": "x", "recipient": "The Principal, ABC School, Dharan",
    "subject": "Leave", "salutation": "Respected Sir,", "body": ["I was ill.", "Please grant leave."],
    "closing": "Yours faithfully,", "sender_name": "Ram", "missing_info": [],
}
FORM = {"letter_type": "Leave Application (School/College)", "details": "I was ill.", "date": "31 December 2026"}
seen = []


def fake(reply):
    def call(messages):
        seen.append(messages)
        if isinstance(reply, Exception):
            raise reply
        return reply if isinstance(reply, str) else json.dumps(reply)
    utils.call_llm = call
    seen.clear()
    web._hits.clear()


def test_page_and_files():
    assert "Patra" in client.get("/").text
    for f in ("app.js", "dates.js", "scene.js", "style.css", "scene.css", "tools.js", "tools.css", "favicon.svg", "manifest.webmanifest"):
        assert client.get(f"/static/{f}").status_code == 200, f


def test_letter_types_match_page():
    js = (ROOT / "static" / "app.js").read_text(encoding="utf-8")
    assert re.findall(r'\{ value: "([^"]+)"', js) == list(LETTER_TYPES)


def test_write():
    fake(LETTER)
    r = client.post("/api/letter", json=FORM).json()
    assert r["status"] == "ok" and r["words"] == 6
    assert r["letter"]["date"] == "31 December 2026"
    assert r["letter"]["recipient"] == "The Principal,\nABC School,\nDharan"


def test_change_keeps_history():
    fake(LETTER)
    body = {**FORM, "versions": [{"letter": LETTER}, {"letter": {**LETTER, "subject": "Sick leave"}, "instruction": "shorter"}],
            "instruction": "in Nepali", "target_language": "Nepali"}
    assert client.post("/api/letter", json=body).status_code == 200
    roles = [m["role"] for m in seen[0]]
    assert roles == ["system", "user", "assistant", "user", "assistant", "user"]
    assert "Nepali" in seen[0][-1]["content"] and "Sick leave" in seen[0][-2]["content"]


def test_made_up_dates_are_sent_back():
    wrong = {**LETTER, "body": ["I need leave from Sunday, 1 January 2027."]}
    replies = [wrong, LETTER]
    fake(LETTER)
    utils.call_llm = lambda m: (seen.append(list(m)), json.dumps(replies.pop(0)))[1]
    r = client.post("/api/letter", json={**FORM, "details": "Leave from Sunday"}).json()
    assert r["letter"]["body"] == LETTER["body"] and "2027" in seen[1][-1]["content"]
    fake(wrong)  # still wrong after the second try: the student is told
    r = client.post("/api/letter", json={**FORM, "details": "Leave from Sunday"}).json()
    assert len(seen) == 2 and r["letter"]["missing_info"] == ["Check the dates in the letter"]
    fake(wrong)
    assert client.post("/api/letter", json={**FORM, "details": "Leave from Sunday, 1 January 2027"}).status_code == 200 and len(seen) == 1


def test_refused():
    fake({"status": "refused", "refusal_reason": "Forgery."})
    assert client.post("/api/letter", json=FORM).json() == {"status": "refused", "reason": "Forgery."}


def test_bad_requests():
    fake(LETTER)
    for bad in ({"details": " "}, {"letter_type": "Poem"}, {"details": "x" * 2001}, {"language": "French"},
                {"versions": [{"letter": LETTER}]}, {"versions": [{"letter": {"subject": "x"}}], "instruction": "y"}):
        assert client.post("/api/letter", json={**FORM, **bad}).status_code == 422, bad
    assert not seen


def test_errors_are_plain():
    fake("not json")
    assert client.post("/api/letter", json=FORM).status_code == 502
    fake(RuntimeError("secret detail"))
    r = client.post("/api/letter", json=FORM)
    assert r.status_code == 502 and "secret" not in r.text


def test_review():
    fake({"suggestions": [{"problem": "Too short.", "fix": "Explain the reason."}] * 6})
    r = client.post("/api/review", json={"letter": LETTER, "language": "English"}).json()
    assert len(r["suggestions"]) == 4 and r["suggestions"][0]["fix"] == "Explain the reason."
    assert "I was ill." in seen[0][1]["content"]
    fake({"suggestions": "none"})
    assert client.post("/api/review", json={"letter": LETTER}).status_code == 502


def test_service_worker():
    r = client.get("/sw.js")
    assert r.status_code == 200 and "javascript" in r.headers["content-type"]


def test_other_websites_are_refused():
    fake(LETTER)
    for bad in ({"Origin": "https://evil.example"}, {"Origin": "null"}, {"Sec-Fetch-Site": "cross-site"}):
        assert client.post("/api/letter", json=FORM, headers=bad).status_code == 403, bad
    assert client.post("/api/letter", json=FORM, headers={"Origin": "http://testserver"}).status_code == 200


def test_no_keys_in_the_code():
    for path in ROOT.rglob("*"):
        if path.is_file() and path.suffix in {".py", ".js", ".html", ".css", ".json", ".md", ".txt", ".example"} and ".git" not in path.parts and "venv" not in path.parts and ".venv" not in path.parts:
            assert not re.search(r"gsk_[A-Za-z0-9]{20}", path.read_text(encoding="utf-8")), path


def test_rate_limit():
    fake(LETTER)
    codes = [client.post("/api/letter", json=FORM).status_code for _ in range(web.LIMITS[0][0] + 1)]
    assert codes[-1] == 429 and set(codes[:-1]) == {200}


def test_missing_key():
    fake(LETTER)
    del os.environ["GROQ_API_KEY"]
    try:
        assert client.post("/api/letter", json=FORM).status_code == 503
        assert client.get("/api/health").json()["ready"] is False
    finally:
        os.environ["GROQ_API_KEY"] = "test"


def test_docx():
    from docx import Document
    r = client.post("/api/docx", json={"letter": {**LETTER, "subject": "बिदा"}, "language": "Nepali"})
    text = "\n".join(p.text for p in Document(io.BytesIO(r.content)).paragraphs)
    assert r.status_code == 200 and "विषय: बिदा" in text and text.endswith("Ram")


def test_docx_designs_and_signature():
    from docx import Document
    png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    for design in ("classic", "modern", "office"):
        r = client.post("/api/docx", json={"letter": LETTER, "design": design, "sender": "Ram Sharma, Class 12", "signature": png})
        doc = Document(io.BytesIO(r.content))
        assert r.status_code == 200 and len(doc.inline_shapes) == 1, design
        assert (doc.paragraphs[0].text == "Ram Sharma") == (design == "office")
    for bad in ("hello", "data:image/png;base64,AAAA", "data:image/svg+xml;base64,PHN2Zz4="):
        assert client.post("/api/docx", json={"letter": LETTER, "signature": bad}).status_code == 422, bad


if __name__ == "__main__":
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for fn in fns:
        fn()
        print("ok  ", fn.__name__)
    print(f"\n{len(fns)} tests passed")
