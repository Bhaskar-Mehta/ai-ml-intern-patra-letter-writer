"""Patra - AI letter and application writer for Nepali students (Gradio app)."""
import json
from datetime import date as _date
from pathlib import Path

import gradio as gr

from prompts import (ACTIVE_VERSION, LANGUAGES, LENGTHS, LETTER_TYPES, TONES,
                     build_first_message, build_refine_message)
from utils import LetterError, count_body_words, generate_letter, render_letter, save_files

MAX_DETAILS_CHARS = 2000
EXAMPLES = json.loads((Path(__file__).parent / "data" / "examples.json").read_text(encoding="utf-8"))


def _run(history, language, revision):
    try:
        letter, raw, _ = generate_letter(history)
    except LetterError as e:
        raise gr.Error(f"The AI gave an unusable answer. Please try again. ({e})")
    except Exception as e:  # missing key, rate limit, network
        raise gr.Error(f"Could not reach the AI service: {e}")

    if letter["status"] == "refused":
        return "", f"⚠️ **Request declined:** {letter['refusal_reason']}", None, [], "", language

    history = history + [{"role": "assistant", "content": raw}]
    text = render_letter(letter, language)
    notes = f"**Version {revision}** · {count_body_words(letter)} words in the body"
    if letter["missing_info"]:
        notes += "\n\n⚠️ **Fill in before sending:** " + "; ".join(letter["missing_info"])
    return text, notes, save_files(text), history, "", language


def write_letter(letter_type, language, tone, length, sender, recipient, date, details):
    if not details or not details.strip():
        raise gr.Error("Please describe what the letter is about.")
    if len(details) > MAX_DETAILS_CHARS:
        raise gr.Error(f"Details are too long (max {MAX_DETAILS_CHARS} characters).")
    first = build_first_message(letter_type, language, tone, length, sender or "", recipient or "", date or "", details)
    return _run([{"role": "user", "content": first}], language, 1)


def refine_letter(instruction, history, language):
    if not history:
        raise gr.Error("Write a letter first, then ask for changes.")
    if not instruction or not instruction.strip():
        raise gr.Error("Type what you want to change, e.g. 'make it shorter'.")
    if len(instruction) > 500:
        raise gr.Error("Change request is too long (max 500 characters).")
    revision = sum(1 for m in history if m["role"] == "assistant") + 1
    history = history + [{"role": "user", "content": build_refine_message(instruction)}]
    return _run(history, language, revision)


def reset():
    return "", "", None, [], "", "English"


with gr.Blocks(title="Patra - AI Letter Writer", theme=gr.themes.Soft()) as demo:
    history_state = gr.State([])
    language_state = gr.State("English")

    gr.Markdown(
        "# ✉️ Patra (पत्र)\n"
        "**Who it is for:** Nepali students who struggle to write formal letters and applications.  \n"
        "Fill in the details, get a ready letter, then ask for changes (it remembers the conversation). "
        f"_Prompt version: {ACTIVE_VERSION}_"
    )
    with gr.Row():
        with gr.Column():
            letter_type = gr.Dropdown(list(LETTER_TYPES), value="Leave Application (School/College)", label="Letter type")
            with gr.Row():
                language = gr.Dropdown(LANGUAGES, value="English", label="Language")
                tone = gr.Dropdown(TONES, value="Formal", label="Tone")
                length = gr.Dropdown(list(LENGTHS), value="Medium", label="Length")
            sender = gr.Textbox(label="Your name (class / roll no. if needed)")
            recipient = gr.Textbox(label="Recipient (name, designation, institution)")
            date = gr.Textbox(label="Date", value=str(_date.today()))
            details = gr.Textbox(label="What is the letter about?", lines=5, max_length=MAX_DETAILS_CHARS)
            with gr.Row():
                write_btn = gr.Button("Write my letter", variant="primary")
                reset_btn = gr.Button("Start over")
            gr.Examples(examples=EXAMPLES, inputs=[letter_type, language, tone, length, sender, recipient, date, details])
        with gr.Column():
            output = gr.Textbox(label="Your letter", lines=20, show_copy_button=True)
            notes = gr.Markdown()
            files = gr.File(label="Download (.txt / .docx)", file_count="multiple")
            with gr.Row():
                change = gr.Textbox(label="Ask for a change", placeholder="Make it shorter / add that I have a doctor's note / more polite", scale=4)
                change_btn = gr.Button("Apply change", scale=1)

    outs = [output, notes, files, history_state, change, language_state]
    write_btn.click(write_letter, [letter_type, language, tone, length, sender, recipient, date, details], outs)
    change_btn.click(refine_letter, [change, history_state, language_state], outs)
    change.submit(refine_letter, [change, history_state, language_state], outs)
    reset_btn.click(reset, None, outs)

if __name__ == "__main__":
    demo.launch()
