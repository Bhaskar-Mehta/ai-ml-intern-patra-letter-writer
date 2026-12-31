"use strict";
const $ = (id) => document.getElementById(id);

/* Values must match LETTER_TYPES in prompts.py (tests/test_api.py checks it). */
const TYPES = [
  { value: "Leave Application (School/College)", label: "Leave",
    hint: "Say why, and from which day to which day.",
    example: ["I had fever and need leave for 3 days, from Sunday to Tuesday. I have a doctor's note.", "The Principal, Himalayan Secondary School, Dharan", "Ram Sharma, Class 12, Roll No. 15"] },
  { value: "Job Application", label: "Job",
    hint: "Say which job, where you saw it, and your experience.",
    example: ["I want to apply for the receptionist post advertised last week. I have 1 year of experience at a hotel.", "The Manager, Hotel Sunrise, Dharan", "Maya Gurung"] },
  { value: "Internship Application", label: "Internship",
    hint: "Say what you study, what you can do, and which internship.",
    example: ["I am a BSc CSIT student interested in an AI/ML internship. I know Python and have built a small web app.", "The HR Manager, ABC Technology, Itahari", "Sita Rai"] },
  { value: "Scholarship Application", label: "Scholarship",
    hint: "Say your marks, your situation, and which scholarship.",
    example: ["I scored 3.6 GPA in Class 11 and my family income is low. I want a merit scholarship for Class 12.", "Scholarship Committee, Sagarmatha College, Biratnagar", "Anita Limbu"] },
  { value: "Complaint Letter", label: "Complaint",
    hint: "Say what is wrong, since when, and what should be done.",
    example: ["The water supply in our hostel has been cut for 5 days. Please fix it quickly.", "The Hostel Warden, Eastern Boys Hostel, Dharan", "Bikash Thapa, Room 12"] },
  { value: "Recommendation Letter Request", label: "Recommendation",
    hint: "Say what you are applying for, the deadline, and how this person knows you.",
    example: ["I am applying for a master's degree. I took two of your classes and did my project with you. I need the letter by the end of next month.", "Mr. Karki, Department of Computing, Eastern College", "Nabin Yadav"] },
  { value: "Application to Principal", label: "To the principal",
    hint: "Say what you are asking the principal for, and why.",
    example: ["I lost my identity card on the bus and need a new one before the exam.", "The Principal, Himalayan Secondary School, Dharan", "Puja Chaudhary, Class 11, Roll No. 8"] },
  { value: "Resignation Letter", label: "Resignation",
    hint: "Say your post, your last working day, and the reason if you want to give one.",
    example: ["I am leaving my part-time teaching job because my final year classes are starting. My last day will be in two weeks.", "The Director, Bright Future Institute, Inaruwa", "Suman Rai"] },
  { value: "Other Formal Letter", label: "Something else",
    hint: "Say what you want, who it is for, and any dates or names that matter.",
    example: ["Our student club wants to use the college hall for a blood donation programme on Saturday from 10 to 4.", "The Administration Officer, Eastern College, Dharan", "Kiran Magar, Club Secretary"] },
];
/* Line icons, drawn on a 24 x 24 grid. */
const ICONS = {
  "Leave": '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>',
  "Job": '<path d="M3 8h18v12H3zM9 8V5h6v3"/><path d="M3 13h18M12 12v2.5"/>',
  "Internship": '<path d="M3 5h18v11H3zM1 20h22"/><path d="m9.5 8-2.5 2.5 2.5 2.5M14.5 8l2.5 2.5-2.5 2.5"/>',
  "Scholarship": '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11.5V17c3 2.5 9 2.5 12 0v-5.5M22 9v6"/>',
  "Complaint": '<path d="M4 10v5h4l8 5V5l-8 5z"/><path d="M19.5 9.5c1.300 1.800 1.300 4.200 0 6"/>',
  "Recommendation": '<path d="m12 3 2.700 5.600 6.100.8-4.5 4.200 1.100 6.100L12 16.800l-5.400 2.900 1.100-6.100L3.200 9.400l6.100-.8z"/>',
  "To the principal": '<path d="M3 20h18M5 20V10M19 20V10M3 10l9-6 9 6z"/><path d="M9.5 20v-5h5v5"/>',
  "Resignation": '<path d="M13 4H5v16h8"/><path d="M9 12h12M17 8l4 4-4 4"/>',
  "Something else": '<path d="M4 20l1.200-5L16 4.200l3.800 3.800L9 18.800z"/><path d="m13.5 6.700 3.800 3.800M14 20h6"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name].replaceAll("<path", '<path pathLength="1"')}</svg>`;
const QUICK = [
  ["Shorter", "Make it shorter. Keep every fact."],
  ["More polite", "Make it more polite and respectful."],
  ["Simpler words", "Use shorter sentences and easier words."],
  ["More detail", "Explain the reason a little more, using only the facts already given."],
];
const TRANSLATE = {
  English: ["Turn into Nepali", "Rewrite the whole letter in natural, formal Nepali (Devanagari), including the date, subject and closing. Keep every fact.", "Nepali"],
  Nepali: ["Turn into English", "Rewrite the whole letter in natural, formal English, including the date, subject and closing. Keep every fact.", "English"],
};
const FIELDS = ["date", "recipient", "subject", "salutation", "body", "closing", "sender_name"];
const MAX_SAVED = 30;
const TOKEN = /\[([^\[\]\n]{2,60})\]/g;

/* A letter = { id, form, versions: [{ letter, language, instruction }], at } */
let doc = null;
let current = 0;
let busy = false;
let calendarPicked = false;
let kind = TYPES[0];
let step = 0;

/* ------------------------------------------------------------ storage */
const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window or full */ } },
};
const savedLetters = () => store.get("patra.letters", []);
function keep() {
  if (!doc) return;
  doc.at = Date.now();
  doc.current = current;
  store.set("patra.letters", [doc, ...savedLetters().filter((d) => d.id !== doc.id)].slice(0, MAX_SAVED));
  showCount();
}
function showCount() {
  const n = savedLetters().length;
  $("saved-count").textContent = n ? `(${n})` : "";
}

/* --------------------------------------------------------------- form */
const radio = (name) => document.querySelector(`input[name=${name}]:checked`).value;
function setRadio(name, value) {
  const el = [...document.querySelectorAll(`input[name=${name}]`)].find((r) => r.value === value);
  if (el) el.checked = true;
}

function readForm() {
  const language = radio("language");
  return {
    letter_type: kind.value, language, tone: radio("tone"), length: radio("length"),
    sender: $("sender").value.trim(), recipient: $("recipient").value.trim(), details: $("details").value.trim(),
    date: PatraDates.format($("date").value, radio("calendar"), language),
    iso: $("date").value, calendar: radio("calendar"),
  };
}
function writeForm(f) {
  kind = TYPES.find((t) => t.value === f.letter_type) || TYPES[0];
  for (const name of ["language", "tone", "length", "calendar"]) setRadio(name, f[name]);
  for (const id of ["sender", "recipient", "details"]) $(id).value = f[id] || "";
  $("date").value = f.iso || today();
  refreshForm();
}
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function refreshForm() {
  $("details-hint").textContent = kind.hint;
  if ($("kind").dataset.kind !== kind.label) {
    $("kind").dataset.kind = kind.label;
    $("kind").innerHTML = `${icon(kind.label)}<span>${kind.label}</span><small>Change</small>`;
  }
  const n = $("details").value.length;
  $("details-count").textContent = n > 1600 ? `${2000 - n} characters left` : "";
  const bs = document.querySelector("input[name=calendar][value=BS]");
  bs.disabled = !!$("date").value && !PatraDates.toBS($("date").value);
  if (bs.disabled && bs.checked) setRadio("calendar", "AD");
  const f = readForm();
  $("date-text").textContent = f.date ? `The letter will say "${f.date}".` : "No date will be printed.";
  store.set("patra.draft", f);
  if (!doc && !busy) preview();
}

/* -------------------------------------------------------------- paper */
const el = (cls, text, field) => {
  const node = document.createElement("div");
  node.className = cls;
  if (field) node.dataset.f = field;
  if (text !== undefined) node.textContent = text;
  return node;
};
const rules = (n) => {
  const box = el("rules");
  box.setAttribute("aria-hidden", "true");
  for (let i = 0; i < n; i++) {
    const line = document.createElement("i");
    line.style.setProperty("--n", i);
    box.append(line);
  }
  return box;
};
const lines = (text) => (text.includes("\n") ? text : text.split(",").map((s) => s.trim()).filter(Boolean).join(",\n"));
const label = (language) => (language === "Nepali" ? "विषय:" : "Subject:");

/* Before there is a letter, the sheet fills in with what the student types. */
function preview() {
  const f = readForm();
  const ghost = (cls, value, fallback) => el(value ? cls : `${cls} ghost`, value || fallback, "x");
  $("paper").lang = f.language === "Nepali" ? "ne" : "en";
  $("paper").replaceChildren(
    ghost("l-date", f.date, "Date"),
    ghost("l-recipient", lines(f.recipient), "Who it is to"),
    el("l-subject ghost", `${label(f.language)}`),
    rules(7),
    ghost("l-closing", f.sender.split(",")[0], "Your name"),
  );
}

function highlight(node, text) {
  node.replaceChildren();
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    node.append(text.slice(last, m.index));
    const mark = document.createElement("mark");
    mark.textContent = m[0];
    node.append(mark);
    last = m.index + m[0].length;
  }
  node.append(text.slice(last));
}

function editable(cls, name, field, value, save) {
  const node = el(cls, undefined, field);
  highlight(node, value);
  node.contentEditable = "plaintext-only";
  if (node.contentEditable !== "plaintext-only") node.contentEditable = "true";
  node.setAttribute("role", "textbox");
  node.setAttribute("aria-label", name);
  node.spellcheck = false;
  node.addEventListener("paste", (e) => {
    if (node.contentEditable === "plaintext-only") return;
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
  });
  node.addEventListener("input", () => { save(node.innerText.replace(/\n$/, "")); note(); });
  node.addEventListener("blur", () => { highlight(node, node.innerText.replace(/\n$/, "")); fillPanel(); keep(); });
  return node;
}

function showLetter() {
  const { letter, language } = doc.versions[current];
  const paper = $("paper");
  paper.lang = language === "Nepali" ? "ne" : "en";
  const field = (cls, name, key) => editable(cls, name, key, letter[key] || "", (v) => { letter[key] = v; });

  const subject = el("l-subject");
  const text = editable("", "Subject", "subject", letter.subject, (v) => { letter.subject = v; });
  text.style.display = "inline";
  subject.append(`${label(language)} `, text);

  const nodes = [];
  if (letter.date) nodes.push(field("l-date", "Date", "date"));
  if (letter.recipient) nodes.push(field("l-recipient", "Recipient", "recipient"));
  nodes.push(subject, field("l-salutation", "Greeting", "salutation"));
  letter.body.forEach((p, i) => nodes.push(editable("l-body", `Paragraph ${i + 1}`, "body", p, (v) => { letter.body[i] = v; })));
  nodes.push(field("l-closing", "Closing", "closing"));
  if (letter.sender_name) nodes.push(field("l-name", "Your name", "sender_name"));
  nodes.forEach((n, i) => n.style.setProperty("--n", i));
  paper.replaceChildren(...nodes);

  $("stage").dataset.state = "ready";
  $("bar").hidden = false;
  $("form").hidden = true;
  $("finish").hidden = false;
  $("versions").replaceChildren(...doc.versions.map((v, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pill";
    b.textContent = `Version ${i + 1}`;
    b.title = v.instruction || "First letter";
    b.setAttribute("aria-pressed", i === current);
    b.addEventListener("click", () => { if (!busy && i !== current) { current = i; showLetter(); inkIn(); keep(); } });
    return b;
  }));
  $("versions").hidden = doc.versions.length < 2;
  quickButtons(language);
  fillPanel();
  note();
}

const cleanBody = (letter) => letter.body.map((p) => p.trim()).filter(Boolean);
function words() {
  return cleanBody(doc.versions[current].letter).join(" ").split(/\s+/).filter(Boolean).length;
}
function note() {
  $("paper-note").textContent = `${words()} words. You can edit any part of the letter. Read it once before you send it.`;
}
function asText(withSubject = true) {
  const { letter: l, language } = doc.versions[current];
  return [l.date, l.recipient, withSubject && `${label(language)} ${l.subject}`, l.salutation, ...cleanBody(l),
    [l.closing, l.sender_name].filter(Boolean).join("\n")].filter(Boolean).join("\n\n");
}

/* --------------------------------------------------- missing details */
const plain = (s) => s.toLowerCase().replace(/[\[\]().:]/g, "").replace(/^(your|the|insert|enter)\s+/, "").trim();
function tokens(letter) {
  const all = FIELDS.map((f) => (Array.isArray(letter[f]) ? letter[f].join("\n") : letter[f] || "")).join("\n");
  return [...new Set([...all.matchAll(TOKEN)].map((m) => m[1]))];
}
function fillPanel() {
  const { letter } = doc.versions[current];
  const found = tokens(letter);
  const typed = Object.fromEntries([...$("fill-fields").querySelectorAll("input")].map((i) => [i.dataset.token, i.value]));
  $("fill-fields").replaceChildren(...found.map((t, i) => {
    const box = document.createElement("div");
    const lab = document.createElement("label");
    const input = document.createElement("input");
    lab.htmlFor = input.id = `fill-${i}`;
    lab.textContent = t;
    input.dataset.token = t;
    input.maxLength = 120;
    input.value = typed[t] || "";
    box.append(lab, input);
    return box;
  }));
  /* Things the AI listed as missing that have no [placeholder] in the text. */
  const rest = (letter.missing_info || []).filter((m) => !found.some((t) => plain(m).includes(plain(t)) || plain(t).includes(plain(m))));
  $("fill-notes").replaceChildren(...rest.map((m) => Object.assign(document.createElement("li"), { textContent: m })));
  $("fill-apply").hidden = !found.length;
  $("fill").hidden = !found.length && !rest.length;
}
function applyFill(e) {
  e.preventDefault();
  const { letter } = doc.versions[current];
  const done = [];
  for (const input of $("fill-fields").querySelectorAll("input")) {
    const value = input.value.trim();
    if (!value) continue;
    const swap = (s) => s.split(`[${input.dataset.token}]`).join(value);
    for (const f of FIELDS) letter[f] = Array.isArray(letter[f]) ? letter[f].map(swap) : swap(letter[f] || "");
    done.push(input.dataset.token);
  }
  if (!done.length) { $("fill-fields").querySelector("input")?.focus(); return; }
  letter.missing_info = (letter.missing_info || []).filter((m) => !done.some((t) => plain(m).includes(plain(t)) || plain(t).includes(plain(m))));
  showLetter();
  keep();
  toast(done.length === 1 ? "1 detail added" : `${done.length} details added`);
}

/* ------------------------------------------------------------- server */
async function post(url, body) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 70000);
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    if (res.ok) return res;
    const data = await res.json().catch(() => ({}));
    throw new Error(typeof data.detail === "string" ? data.detail : "Something in the form is too long or missing. Check it and try again.");
  } catch (e) {
    if (e.name === "AbortError") throw new Error("The letter is taking too long. Try again.");
    if (e instanceof TypeError) throw new Error("There is no internet connection. Your details are still here.");
    throw e;
  } finally { clearTimeout(timer); }
}
function setBusy(on, button, text) {
  busy = on;
  for (const b of [$("write"), $("change-apply"), ...$("quick").querySelectorAll("button")]) b.disabled = on;
  if (on) button.dataset.label = button.textContent;
  button.textContent = on ? text : button.dataset.label ?? button.textContent;
}
function fail(id, message) { $(id).textContent = message; $(id).hidden = !message; }
function refuse(reason) {
  $("refusal").textContent = reason ? `Patra cannot write this one. ${reason}` : "";
  $("refusal").hidden = !reason;
}
const serverForm = ({ iso, calendar, ...f }) => f;
const phone = () => matchMedia("(max-width: 60rem)").matches;
const toTop = () => scrollTo({ top: 0, behavior: Scene.still ? "auto" : "smooth" });

/* ------------------------------------------------------- paper motion */
/* The sheet is three folds. Closed, both outer folds lie over the middle. */
async function folds(open) {
  if (Scene.still) return;
  const box = document.createElement("div");
  box.className = "folds";
  box.append(...[0, 1, 2].map(() => document.createElement("i")));
  $("paper-wrap").append(box);
  $("paper-wrap").classList.add("away");
  const [top, , bottom] = box.children;
  const opts = (duration, delay) => ({ duration, delay, fill: "both", easing: "cubic-bezier(.45,.05,.25,1)" });
  const play = (node, frames, a, b) => {
    /* opening runs the folding frames backwards */
    const list = open ? [...frames].reverse() : frames;
    const [d, w] = open ? b : a;
    return node.animate(list, opts(d, w)).finished;
  };
  await Promise.all([
    play(top, [{ transform: "rotateX(0)" }, { transform: "rotateX(-176deg) translateZ(1px)" }], [320, 0], [480, 260]),
    play(bottom, [{ transform: "rotateX(0)" }, { transform: "rotateX(176deg) translateZ(2px)" }], [320, 160], [480, 480]),
    play(box, [{ transform: "none", opacity: 1 }, { transform: "scale(.72) rotate(-4deg)", opacity: 1, offset: 0.6 }, { transform: "scale(.06) rotate(-24deg)", opacity: 0 }], [420, 330], [620, 0]),
  ]).catch(() => {});
  box.remove();
  if (open) $("paper-wrap").classList.remove("away");
}
function inkIn() {
  if (Scene.still) return;
  const paper = $("paper");
  paper.classList.remove("inking");
  void paper.offsetWidth; // restart the animation
  paper.classList.add("inking");
  clearTimeout(inkIn.timer);
  inkIn.timer = setTimeout(() => paper.classList.remove("inking"), 1200 + paper.children.length * 130);
}
const sheetBox = () => $("paper-wrap").getBoundingClientRect();

async function write() {
  if (busy) return;
  fail("form-error", ""); refuse("");
  const form = readForm();
  if (!form.details) { goStep(0); needDetails(); return; }
  keep();
  const before = doc, beforeAt = current;
  doc = null;
  setBusy(true, $("write"), "Writing your letter");
  $("bar").hidden = true;
  $("stage").dataset.state = "writing";
  $("paper-note").textContent = "Writing your letter. This takes a few seconds.";
  preview();
  scrollTo({ top: 0 });
  Scene.sun(0.82);
  const folded = folds(false).then(() => Scene.fly(sheetBox()));
  try {
    const data = await (await post("/api/letter", serverForm(form))).json();
    await folded;
    if (data.status === "refused") {
      reset();
      refuse(data.reason);
      $("stage").dataset.state = "refused";
      $("paper-note").textContent = "Change the details, then write it again.";
      goStep(0);
      return;
    }
    doc = { id: `${Date.now()}`, form, versions: [{ letter: data.letter, language: form.language, instruction: "" }] };
    current = 0;
    $("fill-fields").replaceChildren();
    await Scene.land(sheetBox());
    showLetter();
    keep();
    Scene.sun(1);
    $("paper").classList.add("inking");
    await folds(true);
    inkIn();
  } catch (err) {
    await folded;
    reset();
    if (before) { doc = before; current = beforeAt; showLetter(); editDetails(); } else blank();
    fail("form-error", err.message);
  } finally { setBusy(false, $("write")); labelNext(); }
  function reset() { Scene.stop(); $("paper-wrap").classList.remove("away"); }
}

async function change(instruction, language, button) {
  if (busy || !doc) return;
  fail("change-error", ""); refuse("");
  if (!instruction) { fail("change-error", "Write what you want to change first."); $("instruction").focus(); return; }
  setBusy(true, button, "Changing it");
  $("paper").classList.remove("inking");
  $("paper").classList.add("waiting");
  const upTo = doc.versions.slice(0, current + 1).slice(-6);
  const lang = language || doc.versions[current].language;
  try {
    const versions = upTo.map((v) => ({ letter: { ...v.letter, body: cleanBody(v.letter) }, instruction: v.instruction }));
    const data = await (await post("/api/letter", { ...serverForm(doc.form), versions, instruction, target_language: lang })).json();
    if (data.status === "refused") { refuse(data.reason); toTop(); return; }
    doc.versions.push({ letter: data.letter, language: lang, instruction });
    current = doc.versions.length - 1;
    $("instruction").value = "";
    $("fill-fields").replaceChildren();
    setBusy(false, button);
    showLetter();
    inkIn();
    keep();
    toTop();
    toast(`Version ${current + 1} is ready`);
  } catch (err) { fail("change-error", err.message); } finally { $("paper").classList.remove("waiting"); if (busy) setBusy(false, button); }
}
function quickButtons(language) {
  $("quick").replaceChildren(...[...QUICK, TRANSLATE[language]].map(([text, instruction, target]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.disabled = busy;
    b.addEventListener("click", () => change(instruction, target, b));
    return b;
  }));
}

/* ------------------------------------------------------------ actions */
let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3200);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older browser */ }
  const t = document.createElement("textarea");
  t.value = text;
  document.body.append(t);
  t.select();
  const ok = document.execCommand("copy");
  t.remove();
  return ok;
}
const fileName = () => type_label().toLowerCase().replace(/[^a-z]+/g, "-") + "-letter";
const type_label = () => TYPES.find((t) => t.value === doc.form.letter_type).label;

$("copy").addEventListener("click", async () => toast((await copy(asText())) ? "Letter copied" : "Copying is blocked. Select the letter and copy it by hand."));
$("word").addEventListener("click", async () => {
  const { letter, language } = doc.versions[current];
  try {
    const blob = await (await post("/api/docx", { letter: { ...letter, body: cleanBody(letter) }, language })).blob();
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${fileName()}.docx` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast("Word file downloaded");
  } catch (err) { toast(err.message); }
});
$("pdf").addEventListener("click", () => {
  const title = document.title;
  document.title = fileName(); // browsers use the title as the PDF name
  window.print();
  document.title = title;
});
$("email").addEventListener("click", async () => {
  const { subject } = doc.versions[current].letter;
  const body = asText(false);
  let url = `mailto:?subject=${encodeURIComponent(subject)}`;
  const full = `${url}&body=${encodeURIComponent(body)}`;
  /* Long or Nepali letters are too big for an email link, so they are copied. */
  if (full.length < 1900) url = full;
  else if (await copy(body)) toast("Letter copied. Paste it into the email.");
  window.location.href = url;
});

/* ------------------------------------------------------- saved letters */
function listSaved() {
  const all = savedLetters();
  $("delete-all").hidden = !all.length;
  if (!all.length) {
    $("saved-list").replaceChildren(Object.assign(document.createElement("li"), { className: "none", textContent: "Letters you write will show up here." }));
    return;
  }
  $("saved-list").replaceChildren(...all.map((d) => {
    const li = document.createElement("li");
    const open = Object.assign(document.createElement("button"), { type: "button", className: "open" });
    const v = d.versions[d.current ?? d.versions.length - 1] || d.versions[0];
    open.append(Object.assign(document.createElement("b"), { textContent: v.letter.subject }),
      `${TYPES.find((t) => t.value === d.form.letter_type)?.label ?? "Letter"}, ${new Date(d.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`);
    open.addEventListener("click", () => {
      if (busy) return;
      doc = d;
      current = d.versions.indexOf(v);
      writeForm(d.form);
      refuse("");
      show("studio");
      showLetter();
      inkIn();
      Scene.sun(1);
      $("saved").close();
      scrollTo({ top: 0 });
    });
    const del = Object.assign(document.createElement("button"), { type: "button", className: "link danger", textContent: "Delete" });
    del.setAttribute("aria-label", `Delete ${v.letter.subject}`);
    del.addEventListener("click", () => {
      store.set("patra.letters", savedLetters().filter((x) => x.id !== d.id));
      if (doc?.id === d.id) { blank(); show("home"); }
      showCount();
      listSaved();
    });
    li.append(open, del);
    return li;
  }));
}
$("open-saved").addEventListener("click", () => { listSaved(); $("saved").showModal(); });
$("close-saved").addEventListener("click", () => $("saved").close());
$("delete-all").addEventListener("click", () => {
  if (!confirm("Delete every letter saved in this browser?")) return;
  store.set("patra.letters", []);
  if (doc) { blank(); show("home"); }
  showCount();
  listSaved();
});

/* -------------------------------------------------------------- views */
const SUN = [0.3, 0.48, 0.66];
function show(view, push = true) {
  if (document.body.dataset.view === view) return;
  document.body.dataset.view = view;
  $("home").hidden = view !== "home";
  $("studio").hidden = view !== "studio";
  Scene.word(view === "home");
  Scene.sun(view === "home" ? 0.05 : doc ? 1 : SUN[step]);
  if (push && view === "studio") history.pushState({ studio: true }, "", "#write");
  if (push && view === "home" && history.state?.studio) history.back();
  scrollTo({ top: 0 });
  if (Scene.still) return;
  const ease = "cubic-bezier(.2,.9,.25,1)";
  if (view === "studio") {
    $("panel").animate([{ opacity: 0, transform: "translateX(-60px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 650, easing: ease });
    $("stage").animate([{ opacity: 0, transform: "translateY(90px) rotate(2deg)" }, { opacity: 1, transform: "none" }], { duration: 850, delay: 90, easing: ease, fill: "backwards" });
  }
}
function labelNext() {
  $("write").textContent = step === 2 ? "Write my letter" : "Next";
  $("back").textContent = step === 0 ? "Clear" : "Back";
}
function goStep(n) {
  const from = step;
  step = n;
  document.querySelectorAll(".step").forEach((s, i) => { s.hidden = i !== n; });
  [...$("steps").children].forEach((li, i) => {
    li.className = i < n ? "done" : i === n ? "now" : "";
    li.firstElementChild.toggleAttribute("aria-current", i === n);
  });
  labelNext();
  if (!doc) Scene.sun(SUN[n]);
  if (from !== n && !Scene.still) {
    const x = n > from ? 50 : -50;
    [...document.querySelectorAll(".step")[n].children].forEach((c, i) => c.animate(
      [{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: "none" }],
      { duration: 420, delay: i * 50, easing: "cubic-bezier(.2,.9,.25,1)", fill: "backwards" }));
  }
}
function needDetails() { fail("form-error", "Write what the letter is about first."); $("details").focus(); }
function editDetails() {
  $("finish").hidden = true;
  $("form").hidden = false;
  goStep(0);
  if (phone()) $("panel").scrollIntoView();
}
function blank() {
  doc = null;
  current = 0;
  $("stage").dataset.state = "empty";
  $("bar").hidden = $("finish").hidden = true;
  $("form").hidden = false;
  $("paper-note").textContent = "";
  preview();
}

/* -------------------------------------------------------------- start */
$("types").append(...TYPES.map((t, i) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tile";
  b.innerHTML = `${icon(t.label)}<span>${t.label}</span>`;
  b.style.setProperty("--n", i);
  b.addEventListener("click", () => {
    kind = t;
    refuse(""); fail("form-error", "");
    blank();
    refreshForm();
    goStep(0);
    show("studio");
    if (!phone()) $("details").focus({ preventScroll: true });
  });
  return b;
}));
setTimeout(() => document.querySelectorAll(".tile").forEach((t) => t.classList.add("settled")), 2400);

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (busy) return;
  if (step === 0 && !$("details").value.trim()) return needDetails();
  if (step < 2) return goStep(step + 1);
  write();
});
$("form").addEventListener("input", (e) => {
  if (e.target.name === "calendar") calendarPicked = true;
  if (e.target.name === "language" && !calendarPicked) setRadio("calendar", e.target.value === "Nepali" ? "BS" : "AD");
  if (e.target.id === "details") fail("form-error", "");
  refreshForm();
});
[...$("steps").children].forEach((li, i) => li.firstElementChild.addEventListener("click", () => { if (!busy) goStep(i); }));
$("back").addEventListener("click", () => {
  if (busy) return;
  fail("form-error", "");
  if (step) return goStep(step - 1);
  if ($("details").value.trim() && !confirm("Clear everything you typed?")) return;
  for (const id of ["details", "recipient", "sender"]) $(id).value = "";
  refreshForm();
  $("details").focus();
});
$("example").addEventListener("click", () => {
  const typed = $("details").value.trim();
  if (typed && !TYPES.some((t) => t.example[0] === typed) && !confirm("Replace what you typed with an example?")) return;
  [$("details").value, $("recipient").value, $("sender").value] = kind.example;
  fail("form-error", "");
  refreshForm();
});
$("kind").addEventListener("click", () => { if (!busy) show("home"); });
$("go-home").addEventListener("click", () => { if (!busy) show("home"); });
$("new-letter").addEventListener("click", () => {
  if (busy) return;
  keep();
  for (const id of ["details", "recipient"]) $(id).value = "";
  blank(); refuse(""); refreshForm(); show("home");
});
$("edit-details").addEventListener("click", () => { if (!busy) editDetails(); });
addEventListener("popstate", () => {
  if (busy) return history.pushState({ studio: true }, "", "#write");
  show(history.state?.studio ? "studio" : "home", false);
});
$("fill").addEventListener("submit", applyFill);
$("change").addEventListener("submit", (e) => { e.preventDefault(); change($("instruction").value.trim(), null, $("change-apply")); });
$("instruction").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("change").requestSubmit(); } });

function motion(off) {
  document.body.classList.toggle("no-motion", off);
  $("motion").setAttribute("aria-label", off ? "Play motion" : "Pause motion");
  $("motion").title = off ? "Play motion" : "Pause motion";
  $("motion").classList.toggle("off", off);
  Scene.pause(off);
  store.set("patra.still", off);
}
$("motion").addEventListener("click", () => motion(!document.body.classList.contains("no-motion")));

/* light on the glass rims, and a slight tilt of the empty page */
addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || Scene.still) return;
  for (const g of document.querySelectorAll(".glass")) {
    const b = g.getBoundingClientRect();
    if (!b.width) continue;
    g.style.setProperty("--mx", `${e.clientX - b.x}px`);
    g.style.setProperty("--my", `${e.clientY - b.y}px`);
  }
  $("paper-wrap").style.setProperty("--tx", (e.clientX / innerWidth * 2 - 1).toFixed(3));
  $("paper-wrap").style.setProperty("--ty", (e.clientY / innerHeight * 2 - 1).toFixed(3));
}, { passive: true });

$("date").value = today();
if (location.hash) history.replaceState(null, "", location.pathname);
const draft = store.get("patra.draft", null);
if (draft) writeForm({ ...draft, iso: today() }); else refreshForm();
showCount();
goStep(0);
blank();
Scene.sun(0.05);
if (store.get("patra.still", false)) motion(true);
