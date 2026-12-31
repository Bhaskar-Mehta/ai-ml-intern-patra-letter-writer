"use strict";
/* Extra tools on top of app.js: voice typing, reading aloud, the letter check,
   designs, signature, comparing versions, sharing, backup and installing.
   Uses the helpers and the open letter (doc, current) from app.js. */
const make = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children); return n; };
const version = () => doc.versions[current];
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

/* ------------------------------------------- after each drawn letter */
let comparing = false;
const drawLetter = showLetter;
showLetter = function () {
  drawLetter();
  comparing = false;
  stopReading();
  dress();
  runCheck();
  $("compare").hidden = current === 0 || doc.versions[current - 1].language !== version().language;
  $("compare").setAttribute("aria-pressed", false);
};
/* Design, letterhead and signature are part of the open letter. */
function dress() {
  const paper = $("paper"), design = doc.design || "classic";
  paper.dataset.design = design;
  paper.querySelectorAll(".l-head, .l-sign").forEach((n) => n.remove());
  if (design === "office" && doc.form.sender) {
    const [name, ...rest] = doc.form.sender.split(",").map((s) => s.trim());
    paper.prepend(make("div", { className: "l-head" }, make("b", { textContent: name }), rest.join(", ")));
  }
  if (PNG.test(doc.signature || "")) paper.querySelector(".l-closing").after(make("img", { className: "l-sign", src: doc.signature, alt: "Signature" }));
  setRadio("design", design);
  $("sign").textContent = doc.signature ? "Change signature" : "Add signature";
  $("unsign").hidden = !doc.signature;
}
const drawPreview = preview;
preview = function () { drawPreview(); delete $("paper").dataset.design; };

/* A design change fades from one sheet to the other where supported. */
function morph(work) {
  if (document.startViewTransition && !Scene.still) document.startViewTransition(work); else work();
}

/* --------------------------------------------------------------- tabs */
document.querySelectorAll("input[name=tool]").forEach((r) => r.addEventListener("change", () => {
  for (const id of ["change", "check", "design"]) $(id).hidden = id !== r.value;
  if (!Scene.still) $(r.value).animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.9,.25,1)" });
  if (r.value === "check") runCheck(true);
}));

/* -------------------------------------------------------------- check */
const NEPALI = /[\u0900-\u097f]/g;
function checks() {
  const { letter: l, language } = version(), n = words(), all = asText(), letters = all.replace(/[^\p{L}\p{M}]/gu, "");
  const share = (letters.match(NEPALI) || []).length / (letters.length || 1), subject = l.subject.trim().split(/\s+/).length;
  return [
    [!tokens(l).length, "No details left to fill in", "Some details are still in [brackets]"],
    [!!l.date.trim(), "It has a date", "Add a date"],
    [!!l.recipient.trim(), "It says who it is to", "Add who the letter is to"],
    [subject >= 2 && subject <= 14, "The subject is clear and short", "Make the subject 2 to 14 words long"],
    [!!l.salutation.trim() && !!l.closing.trim(), "It has a greeting and a closing", "Add a greeting and a closing"],
    [!!l.sender_name.trim(), "Your name is at the end", "Add your name at the end"],
    [n >= 40 && n <= 320, `The length is right (${n} words)`, n < 40 ? `It is very short (${n} words)` : `It is long (${n} words)`],
    [language === "Nepali" ? share > 0.7 : share < 0.1, "It stays in one language", "It mixes English and Nepali"],
  ];
}
let cheered = "";
function runCheck(show) {
  const list = checks(), good = list.filter((c) => c[0]).length, ring = $("ring");
  $("check-count").textContent = `${good}/${list.length}`;
  $("check-title").textContent = good === list.length ? "Ready to send" : `${list.length - good} ${list.length - good === 1 ? "thing" : "things"} to look at`;
  ring.style.setProperty("--score", good / list.length);
  $("check-list").replaceChildren(...list.sort((a, b) => a[0] - b[0]).map(([ok, yes, no], i) => {
    const li = make("li", { className: ok ? "ok" : "", textContent: ok ? yes : no });
    li.style.setProperty("--n", i);
    return li;
  }));
  if (show && good === list.length && cheered !== doc.id) { cheered = doc.id; sparkle(ring); }
}
function sparkle(node) {
  if (Scene.still) return;
  for (let i = 0; i < 18; i++) {
    const s = make("i", { className: "spark" }), a = (i / 18) * Math.PI * 2, d = 60 + (i % 3) * 26;
    node.append(s);
    s.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(0)`, opacity: 0 }],
      { duration: 900 + (i % 4) * 130, delay: 350, easing: "cubic-bezier(.1,.7,.3,1)", fill: "backwards" }).finished.then(() => s.remove(), () => s.remove());
  }
}
const keepAndCheck = keep;
keep = function () { keepAndCheck(); if (doc && $("stage").dataset.state === "ready") { runCheck(); $("ai-tips").replaceChildren(); } };
$("ai-check").addEventListener("click", async () => {
  if (busy) return;
  fail("check-error", "");
  const button = $("ai-check"), { letter, language } = version(), asked = version();
  button.disabled = true; button.textContent = "Reading your letter";
  try {
    const { suggestions } = await (await post("/api/review", { letter: { ...letter, body: cleanBody(letter) }, language })).json();
    if (!doc || version() !== asked) return;
    $("ai-tips").replaceChildren(...(suggestions.length ? suggestions.map(({ problem, fix }, i) => {
      const go = make("button", { type: "button", className: "quiet", textContent: "Fix this" });
      go.addEventListener("click", () => { document.querySelector("input[name=tool][value=change]").click(); $("instruction").value = fix.slice(0, 500); change(fix.slice(0, 500), null, $("change-apply")); });
      const li = make("li", {}, make("p", { textContent: problem }), go);
      li.style.setProperty("--n", i);
      return li;
    }) : [make("li", {}, make("p", { textContent: "No problems found. Read it once yourself before you send it." }))]));
  } catch (err) { fail("check-error", err.message); } finally { button.disabled = false; button.textContent = "Ask AI for suggestions"; }
});

/* ------------------------------------------------------------- design */
document.querySelectorAll("input[name=design]").forEach((r) => r.addEventListener("change", () => morph(() => { doc.design = r.value; dress(); keep(); })));

/* ---------------------------------------------------------- signature */
const pad = $("pad"), pen = pad.getContext("2d");
let strokes = [];
function redraw() {
  pen.clearRect(0, 0, pad.width, pad.height);
  pen.lineCap = pen.lineJoin = "round"; pen.strokeStyle = "#14264f";
  for (const s of strokes) for (let i = 1; i < s.length; i++) {
    const [a, b] = [s[i - 1], s[i]], speed = Math.hypot(b[0] - a[0], b[1] - a[1]);
    pen.lineWidth = Math.max(2.4, 7 - speed * 0.12);
    pen.beginPath(); pen.moveTo(...a); pen.lineTo(...b); pen.stroke();
  }
  $("pad-use").disabled = !strokes.some((s) => s.length > 2);
}
const spot = (e) => { const b = pad.getBoundingClientRect(); return [(e.clientX - b.x) * pad.width / b.width, (e.clientY - b.y) * pad.height / b.height]; };
pad.addEventListener("pointerdown", (e) => { pad.setPointerCapture(e.pointerId); strokes.push([spot(e)]); redraw(); });
pad.addEventListener("pointermove", (e) => { if (pad.hasPointerCapture(e.pointerId)) { strokes.at(-1).push(spot(e)); redraw(); } });
$("sign").addEventListener("click", () => { strokes = []; redraw(); $("pad-old").hidden = !PNG.test(store.get("patra.signature", "")); $("sign-box").showModal(); });
$("pad-clear").addEventListener("click", () => { strokes = []; redraw(); });
$("pad-undo").addEventListener("click", () => { strokes.pop(); redraw(); });
$("pad-close").addEventListener("click", () => $("sign-box").close());
function useSignature(url) { doc.signature = url; dress(); keep(); $("sign-box").close(); toast("Signature added"); }
$("pad-old").addEventListener("click", () => useSignature(store.get("patra.signature", "")));
$("pad-use").addEventListener("click", () => {
  /* cut away the empty space around the strokes */
  const p = strokes.flat(), m = 10, x = Math.max(0, Math.min(...p.map((q) => q[0])) - m), y = Math.max(0, Math.min(...p.map((q) => q[1])) - m);
  const w = Math.min(pad.width, Math.max(...p.map((q) => q[0])) + m) - x, h = Math.min(pad.height, Math.max(...p.map((q) => q[1])) + m) - y;
  const out = make("canvas", { width: Math.ceil(w), height: Math.ceil(h) });
  out.getContext("2d").drawImage(pad, -x, -y);
  const url = out.toDataURL("image/png");
  store.set("patra.signature", url);
  useSignature(url);
});
$("unsign").addEventListener("click", () => { doc.signature = ""; dress(); keep(); });
$("delete-all").addEventListener("click", () => { if (!savedLetters().length) { try { localStorage.removeItem("patra.signature"); } catch { /* private window */ } } });

/* Word file with the design and signature */
const plainPost = post;
post = function (url, body) {
  if (url === "/api/docx" && doc) body = { ...body, design: doc.design || "classic", sender: doc.form.sender, signature: PNG.test(doc.signature || "") ? doc.signature : "" };
  return plainPost(url, body);
};

/* --------------------------------------------------- compare versions */
function difference(a, b) {
  const x = a.split(/(\s+)/), y = b.split(/(\s+)/), t = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = [];
  const add = (tag, text) => { const last = out.at(-1); if (last?.tag === tag) last.text += text; else out.push({ tag, text }); };
  let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { add("", x[i]); i++; j++; }
    else if (j >= y.length || (i < x.length && t[i + 1][j] >= t[i][j + 1])) add("del", x[i++]);
    else add("ins", y[j++]);
  }
  return out.map(({ tag, text }) => (tag ? make(tag, { textContent: text }) : text));
}
$("compare").addEventListener("click", () => {
  if (busy) return;
  if (comparing) return showLetter();
  comparing = true;
  $("compare").setAttribute("aria-pressed", true);
  const old = doc.versions[current - 1].letter, now = version().letter, paper = $("paper");
  const row = (cls, key) => { const n = el(cls, undefined, key); n.append(...difference(old[key] || "", now[key] || "")); return n; };
  const body = el("l-body", undefined, "body");
  body.append(...difference(cleanBody(old).join("\n\n"), cleanBody(now).join("\n\n")));
  paper.replaceChildren(row("l-date", "date"), row("l-recipient", "recipient"), row("l-subject", "subject"), row("l-salutation", "salutation"), body, row("l-closing", "closing"), row("l-name", "sender_name"));
  [...paper.children].forEach((n, i) => n.style.setProperty("--n", i));
  inkIn();
  $("paper-note").textContent = `Version ${current} to version ${current + 1}. Green is new, red was removed.`;
});

/* -------------------------------------------------------- read aloud */
const speech = window.speechSynthesis;
$("listen").hidden = !speech;
function stopReading() {
  if (!speech || $("listen").getAttribute("aria-pressed") !== "true") return;
  $("listen").setAttribute("aria-pressed", false); $("listen").textContent = "Listen";
  speech.cancel();
  document.querySelectorAll(".speaking").forEach((n) => n.classList.remove("speaking"));
}
$("listen").addEventListener("click", () => {
  if ($("listen").getAttribute("aria-pressed") === "true") return stopReading();
  const nepali = version().language === "Nepali", voices = speech.getVoices();
  const voice = nepali ? voices.find((v) => v.lang.startsWith("ne")) || voices.find((v) => v.lang.startsWith("hi")) : voices.find((v) => /en[-_](IN|GB)/.test(v.lang)) || voices.find((v) => v.lang.startsWith("en"));
  if (!voice) return toast(nepali ? "This device has no Nepali or Hindi voice." : "This device has no English voice.");
  if (nepali && !voice.lang.startsWith("ne")) toast("No Nepali voice here, so a Hindi voice is reading.");
  if (comparing) showLetter();
  const parts = [...$("paper").children].filter((n) => n.textContent.trim() && !n.matches(".l-head"));
  $("listen").setAttribute("aria-pressed", true); $("listen").textContent = "Stop";
  const next = (i) => {
    parts[i - 1]?.classList.remove("speaking");
    if ($("listen").getAttribute("aria-pressed") !== "true") return;
    if (i >= parts.length) return stopReading();
    parts[i].classList.add("speaking");
    const say = new SpeechSynthesisUtterance(parts[i].textContent);
    say.voice = voice; say.lang = voice.lang; say.rate = 0.95;
    say.onend = () => next(i + 1);
    say.onerror = stopReading;
    speech.speak(say);
  };
  speech.cancel();
  next(0);
});
addEventListener("pagehide", () => speech?.cancel());

/* ------------------------------------------------------ voice typing */
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let ear = null;
$("speak").hidden = !Recognition;
const heard = () => (radio("speak-in") === "ne" ? "ne-NP" : "en-US");
function stopEar() { const e = ear; ear = null; e?.stop(); $("speak").setAttribute("aria-pressed", false); $("ear").hidden = true; }
function startEar() {
  const before = $("details").value.trim();
  let sure = "";
  const mine = ear = new Recognition();
  mine.lang = heard(); mine.continuous = true; mine.interimResults = true;
  mine.onresult = (e) => {
    if (ear !== mine) return;
    let maybe = "";
    for (let i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) sure += e.results[i][0].transcript + " "; else maybe += e.results[i][0].transcript; }
    $("details").value = `${before} ${sure}${maybe}`.replace(/\s+/g, " ").trim().slice(0, 2000);
    $("details").dispatchEvent(new Event("input", { bubbles: true }));
  };
  mine.onerror = (e) => {
    if (e.error === "aborted" || e.error === "no-speech") return;
    toast({ "not-allowed": "Allow the microphone in your browser to speak.", "language-not-supported": "This browser cannot hear that language.", network: "Voice typing needs internet." }[e.error] || "Voice typing stopped. Try again.");
    stopEar();
  };
  mine.onend = () => { if (ear === mine) stopEar(); };
  mine.start();
  $("speak").setAttribute("aria-pressed", true);
  $("ear").hidden = false;
}
$("speak").addEventListener("click", () => (ear ? stopEar() : startEar()));
document.querySelectorAll("input[name=speak-in]").forEach((r) => r.addEventListener("change", (e) => { e.stopPropagation(); if (ear) { stopEar(); startEar(); } }));
const plainStep = goStep;
goStep = function (n) { stopEar(); plainStep(n); };

/* -------------------------------------------------------------- share */
const share = $("share");
const openSite = (url) => window.open(url, "_blank", "noopener");
async function sendTo(url, text, limit) {
  if (url(text).length < limit) return openSite(url(text));
  const ok = await copy(text);
  openSite(url(""));
  toast(ok ? "Letter copied. Paste it there." : "The letter is too long to send this way. Copy it first.");
}
$("whatsapp").addEventListener("click", () => sendTo((t) => `https://wa.me/${t ? `?text=${encodeURIComponent(t)}` : ""}`, asText(), 6000));
$("gmail").addEventListener("click", () => sendTo((t) => `https://mail.google.com/mail/?view=cm&su=${encodeURIComponent(version().letter.subject)}&body=${encodeURIComponent(t)}`, asText(false), 7000));
$("more").hidden = !navigator.share;
$("more").addEventListener("click", () => navigator.share({ title: version().letter.subject, text: asText() }).catch(() => {}));
share.addEventListener("click", (e) => { if (e.target.closest("button")) share.open = false; });
document.addEventListener("click", (e) => { if (!share.contains(e.target)) share.open = false; });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && share.open) { share.open = false; share.querySelector("summary").focus(); }
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target.closest("#form")) { e.preventDefault(); $("form").requestSubmit(); }
});

/* ------------------------------------------------- my letters: search */
const plainList = listSaved;
listSaved = function () { plainList(); $("find").hidden = savedLetters().length < 4; $("find").value = ""; };
$("find").addEventListener("input", () => {
  const q = $("find").value.trim().toLowerCase(), all = savedLetters();
  [...$("saved-list").children].forEach((li, i) => { li.hidden = !!q && !JSON.stringify([all[i]?.versions, all[i]?.form.letter_type]).toLowerCase().includes(q); });
});
/* backup file */
$("backup").addEventListener("click", () => {
  const all = savedLetters();
  if (!all.length) return toast("There are no letters to back up yet.");
  const a = make("a", { href: URL.createObjectURL(new Blob([JSON.stringify({ patra: 1, letters: all })], { type: "application/json" })), download: `patra-letters-${today()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast("Backup downloaded");
});
const TEXTS = ["date", "recipient", "subject", "salutation", "closing", "sender_name"];
function sound(d) {
  const text = (v) => typeof v === "string" && v.length < 5000;
  return d && text(d.id) && typeof d.at === "number" && d.form && TYPES.some((t) => t.value === d.form.letter_type) && ["sender", "recipient", "details"].every((k) => text(d.form[k]))
    && (!d.signature || PNG.test(d.signature)) && Array.isArray(d.versions) && d.versions.length > 0
    && d.versions.every((v) => ["English", "Nepali"].includes(v.language) && text(v.instruction) && v.letter && TEXTS.every((k) => text(v.letter[k])) && Array.isArray(v.letter.body) && v.letter.body.every(text));
}
$("restore").addEventListener("click", () => $("restore-file").click());
$("restore-file").addEventListener("change", async () => {
  const file = $("restore-file").files[0];
  $("restore-file").value = "";
  try {
    const good = JSON.parse(await file.text()).letters.filter(sound);
    if (!good.length) throw 0;
    const ids = new Set(good.map((d) => d.id));
    store.set("patra.letters", [...good, ...savedLetters().filter((d) => !ids.has(d.id))].sort((a, b) => b.at - a.at).slice(0, MAX_SAVED));
    showCount(); listSaved();
    toast(`${good.length} ${good.length === 1 ? "letter" : "letters"} restored`);
  } catch { toast("That file is not a Patra backup."); }
});

/* ------------------------------------------------- install and offline */
let installer = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installer = e; $("install").hidden = false; });
addEventListener("appinstalled", () => { $("install").hidden = true; toast("Patra is installed"); });
$("install").addEventListener("click", () => { installer?.prompt(); installer = null; $("install").hidden = true; });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

/* --------------------------------------------- tiles lean to the mouse */
$("types").addEventListener("pointermove", (e) => {
  const tile = e.target.closest(".tile");
  if (!tile || e.pointerType !== "mouse" || Scene.still) return;
  const b = tile.getBoundingClientRect();
  tile.style.setProperty("--rx", `${((e.clientY - b.y) / b.height - 0.5) * -22}deg`);
  tile.style.setProperty("--ry", `${((e.clientX - b.x) / b.width - 0.5) * 26}deg`);
});
