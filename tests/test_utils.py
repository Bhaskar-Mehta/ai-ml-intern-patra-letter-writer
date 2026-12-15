"""Offline unit tests for parsing and validation (no API key needed).

    python tests/test_utils.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from utils import LetterError, extract_json, render_letter, trim_history, validate_letter  # noqa: E402

GOOD = {
    "status": "ok", "date": "2026-12-15", "recipient": "The Principal", "subject": "Leave request",
    "salutation": "Respected Sir,", "body": ["I was ill.", "Please grant leave."],
    "closing": "Yours faithfully,", "sender_name": "Ram", "missing_info": [],
}


def raises(fn, *a):
    try:
        fn(*a)
    except LetterError:
        return True
    return False


def test_extract_plain():
    assert extract_json('{"a": 1}') == {"a": 1}


def test_extract_fenced_and_chatty():
    assert extract_json('Here you go:\n```json\n{"a": 1}\n```') == {"a": 1}


def test_extract_garbage():
    assert raises(extract_json, "no json here")
    assert raises(extract_json, '{"a": ')


def test_validate_ok():
    out = validate_letter(dict(GOOD))
    assert out["subject"] == "Leave request" and len(out["body"]) == 2


def test_validate_refused():
    out = validate_letter({"status": "refused", "refusal_reason": "forgery"})
    assert out["status"] == "refused"
    assert raises(validate_letter, {"status": "refused"})  # reason required


def test_validate_bad_status_and_types():
    assert raises(validate_letter, {**GOOD, "status": "maybe"})
    assert raises(validate_letter, {**GOOD, "body": "not a list"})
    assert raises(validate_letter, {**GOOD, "body": []})
    assert raises(validate_letter, {**GOOD, "body": ["ok", 5]})
    assert raises(validate_letter, {**GOOD, "subject": ""})
    assert raises(validate_letter, {**GOOD, "missing_info": "x"})
    assert raises(validate_letter, ["list"])


def test_validate_too_long():
    assert raises(validate_letter, {**GOOD, "body": ["word " * 500]})


def test_render():
    text = render_letter(validate_letter(dict(GOOD)))
    assert "Subject: Leave request" in text and text.rstrip().endswith("Ram")
    assert "विषय:" in render_letter(validate_letter(dict(GOOD)), "Nepali")


def test_trim_history():
    h = []
    for i in range(12):
        h += [{"role": "user", "content": f"u{i}"}, {"role": "assistant", "content": f"a{i}"}]
    t = trim_history(h)
    assert t[0]["content"] == "u0" and len(t) <= 9 and t[1]["role"] == "user"


if __name__ == "__main__":
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for fn in fns:
        fn()
        print("ok  ", fn.__name__)
    print(f"\n{len(fns)} tests passed")
