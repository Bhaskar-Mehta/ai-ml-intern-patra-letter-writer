"use strict";
/* The sunrise behind the glass. Everything is drawn on one canvas.
   Scene.sun(0..1)   night -> dawn -> day
   Scene.word(bool)  the big पत्र behind the peaks
   Scene.fly(box)    the paper plane loops while a letter is being written
   Scene.land(box)   the plane flies to the page, then resolves
   Scene.pause(bool) stops all movement */
const Scene = (() => {
  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let W = 0, H = 0, layers = [], stars = [], windows = [], mist = null;
  let paused = false, raf = 0, last = 0, clock = 0;
  let sun = 0, sunTo = 0.05, word = 0, wordTo = 1, px = 0, py = 0, pxTo = 0, pyTo = 0;
  let plane = null, trail = [], nextPass = 5;

  /* night, dawn, day */
  const SKY = [
    [[5, 16, 40], [16, 44, 88], [66, 104, 146]],
    [[18, 50, 98], [196, 118, 104], [255, 201, 128]],
    [[36, 112, 176], [118, 186, 224], [255, 232, 196]],
  ];
  const SNOW = [
    { lit: "#8fabd2", shade: "#45639a", low: "#1d3a68" },
    { lit: "#ffd2a8", shade: "#7a7ba0", low: "#4a5a82" },
    { lit: "#ffffff", shade: "#a3c1dd", low: "#6d99bb" },
  ];
  const HILLS = [["#17335e", "#0f264a", "#071831"], ["#4f5f80", "#2c4460", "#142a40"], ["#5f97a8", "#33756f", "#14494a"]];

  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  function seeded(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  function sky(row) {
    const i = sun < 0.5 ? 0 : 1, t = sun < 0.5 ? sun * 2 : sun * 2 - 1;
    return `rgb(${SKY[i][row].map((v, k) => Math.round(mix(v, SKY[i + 1][row][k], t)))})`;
  }

  /* Rough line between two points, like a rock edge. */
  function jag(a, b, rough, rnd, depth) {
    if (!depth) return [b];
    const m = [mix(a[0], b[0], 0.4 + rnd() * 0.2), mix(a[1], b[1], 0.5) + (rnd() - 0.5) * rough];
    return [...jag(a, m, rough * 0.52, rnd, depth - 1), ...jag(m, b, rough * 0.52, rnd, depth - 1)];
  }
  function sheet(paint) {
    const c = document.createElement("canvas");
    c.width = Math.ceil(Math.max(W * 1.08, H * 1.2)); c.height = H + 24;
    paint(c.getContext("2d"), c.width);
    return c;
  }

  /* x, y of peaks and valleys as parts of the screen. Peaks are the odd ones. */
  const RANGE = [[-0.02, 0.6], [0.07, 0.49], [0.13, 0.57], [0.22, 0.42], [0.31, 0.56], [0.39, 0.47], [0.46, 0.55],
    [0.565, 0.40], [0.585, 0.425], [0.61, 0.385], [0.72, 0.57], [0.8, 0.45], [0.87, 0.55], [0.95, 0.46], [1.03, 0.6]];

  function snowRange(col) {
    return sheet((g, w) => {
      const rnd = seeded(4711), pts = RANGE.map(([x, y]) => [x * w, y * H]), base = H * 0.86;
      const sides = [];
      let edge = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const seg = [pts[i], ...jag(pts[i], pts[i + 1], H * 0.05, rnd, 5)];
        sides.push(seg);
        edge = edge.concat(seg.slice(1));
      }
      const body = () => {
        g.beginPath(); g.moveTo(edge[0][0], base);
        edge.forEach((p) => g.lineTo(p[0], p[1]));
        g.lineTo(edge.at(-1)[0], base); g.closePath();
      };
      const lit = g.createLinearGradient(0, H * 0.38, 0, base);
      lit.addColorStop(0, col.lit); lit.addColorStop(0.5, col.shade); lit.addColorStop(1, col.low);
      g.fillStyle = lit; body(); g.fill();
      g.save(); body(); g.clip();
      const dark = g.createLinearGradient(0, H * 0.38, 0, base);
      dark.addColorStop(0, col.shade); dark.addColorStop(0.2, col.shade); dark.addColorStop(0.46, `${col.shade}00`); // melts into the haze
      for (let i = 1; i < pts.length - 1; i += 2) {
        /* the side away from the sun */
        const p = pts[i], foot = [p[0] - w * 0.02 + rnd() * w * 0.03, base];
        const spine = [p, ...jag(p, foot, w * 0.02, rnd, 5)].map(([x, y], k, a) => [x + Math.sin(k * 1.9) * w * 0.006 * (k / a.length), y]);
        g.fillStyle = dark; g.globalAlpha = 0.85;
        g.beginPath(); g.moveTo(...p); sides[i].forEach((q) => g.lineTo(...q));
        g.lineTo(pts[i + 1][0], base); [...spine].reverse().forEach((q) => g.lineTo(...q)); g.closePath(); g.fill();
        /* gullies that catch light on the dark side and shade on the bright side */
        for (let k = 0; k < 9; k++) {
          const s = k % 2 ? -1 : 1, t = 0.06 + rnd() * 0.42;
          const x = p[0] + s * rnd() * w * 0.035, y = mix(p[1], base, t), len = H * (0.05 + rnd() * 0.09);
          g.fillStyle = s > 0 ? col.lit : col.shade; g.globalAlpha = (s > 0 ? 0.5 : 0.6) * (1 - t * 1.7);
          if (g.globalAlpha <= 0) continue;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * len * 0.3, y + len); g.lineTo(x + s * len * 0.12, y + len * 0.8);
          g.lineTo(x - s * len * 0.05, y + len * 0.55); g.closePath(); g.fill();
        }
      }
      g.restore();
    });
  }
  function hill(color, y, amp, seed, terraces) {
    return sheet((g, w) => {
      const f = (x) => { const u = x / w; return H * y - H * amp * (Math.sin(u * 5.1 + seed) * 0.5 + Math.sin(u * 11.7 + seed * 2.3) * 0.24 + Math.sin(u * 27 + seed * 5) * 0.07); };
      g.fillStyle = color; g.beginPath(); g.moveTo(0, H + 24);
      for (let x = 0; x <= w; x += 5) g.lineTo(x, f(x));
      g.lineTo(w, H + 24); g.closePath(); g.fill();
      if (!terraces) return;
      /* terraced fields */
      g.strokeStyle = "#ffffff"; g.lineWidth = 1;
      for (let k = 1; k < 13; k++) {
        g.globalAlpha = 0.11 - k * 0.006; g.beginPath();
        for (let x = 0; x <= w; x += 7) { const yy = f(x) + k * k * 1.1 + k * 8 + Math.sin(x / 70 + k) * 3; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
        g.stroke();
      }
      windows = [0.12, 0.15, 0.17, 0.33, 0.35, 0.63, 0.66, 0.69, 0.88, 0.9].map((u, i) => [u * w, f(u * w) + 16 + (i % 3) * 13]);
    });
  }

  function build() {
    const dpr = Math.min(devicePixelRatio || 1, innerWidth < 960 ? 1.25 : 1.5);
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layers = [0, 1, 2].map((i) => [
      snowRange(SNOW[i]), hill(HILLS[i][0], 0.68, 0.06, 1.2), hill(HILLS[i][1], 0.78, 0.06, 3.9), hill(HILLS[i][2], 0.91, 0.07, 5.6, true),
    ]);
    const rnd = seeded(99);
    stars = Array.from({ length: Math.round(W / 9) }, () => [rnd() * W, rnd() * H * 0.55, 0.4 + rnd() * 1.1, rnd() * 6.3]);
    mist = document.createElement("canvas"); mist.width = 512; mist.height = 128;
    const g = mist.getContext("2d");
    g.scale(1, 0.25);
    const r = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    r.addColorStop(0, "rgba(255,255,255,.55)"); r.addColorStop(0.5, "rgba(255,255,255,.2)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 512, 512);
    draw();
  }

  /* Paper plane seen from the side, nose to the right. */
  function drawPlane(x, y, angle, size) {
    const flip = Math.cos(angle) < 0 ? -1 : 1;
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(size, size * flip);
    const face = (color, ...p) => { ctx.fillStyle = color; ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); ctx.closePath(); ctx.fill(); };
    face("#c3d2e6", [1, 0], [-0.8, 0.1], [-0.5, 0.48]);
    face("#ffffff", [1, 0], [-1, -0.62], [-0.8, 0.1]);
    face("#e3ebf6", [1, 0], [-0.8, 0.1], [-0.62, 0.02], [-1, -0.62]);
    ctx.restore();
  }
  function stepPlane(dt) {
    if (!plane) {
      nextPass -= dt;
      if (nextPass > 0 || word < 0.5) return;
      plane = { mode: "pass", t: 0, y: H * (0.16 + Math.random() * 0.14) }; trail = [];
    }
    const p = plane, old = [p.x, p.y2];
    p.t += dt;
    if (p.mode === "pass") {
      const u = p.t / 13;
      p.x = mix(-60, W + 60, u); p.y2 = p.y + Math.sin(u * 9) * H * 0.045 - u * H * 0.05;
      if (u >= 1) { plane = null; trail = []; nextPass = 9; return; }
    } else if (p.mode === "loop") {
      const a = p.t * 1.9, grow = clamp(p.t / 0.9);
      p.x = p.cx + Math.sin(a) * p.rx * grow; p.y2 = p.cy + Math.sin(a * 2) * p.ry * grow;
    } else {
      const u = clamp(p.t / 0.65), e = 1 - Math.pow(1 - u, 3);
      p.x = mix(p.fx, p.cx, e); p.y2 = mix(p.fy, p.cy, e) - Math.sin(u * Math.PI) * 50;
      p.size = mix(1, 1.7, e);
      if (u >= 1) { const done = p.done; plane = null; trail = []; nextPass = 12; done(); return; }
    }
    if (old[0] !== undefined) {
      const dx = p.x - old[0], dy = p.y2 - old[1];
      if (Math.hypot(dx, dy) > 0.05) p.angle = Math.atan2(dy, dx);
    }
    p.dot = (p.dot || 0) + dt;
    if (p.dot > 0.055) { p.dot = 0; trail.push([p.x, p.y2]); if (trail.length > 34) trail.shift(); }
  }

  function draw() {
    if (!layers.length) return;
    const bg = ctx.createLinearGradient(0, 0, 0, H * 0.82);
    bg.addColorStop(0, sky(0)); bg.addColorStop(0.62, sky(1)); bg.addColorStop(1, sky(2));
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    const dim = clamp(1 - sun * 2.4);
    if (dim > 0) {
      ctx.fillStyle = "#fff";
      for (const [x, y, r, ph] of stars) { ctx.globalAlpha = dim * (0.45 + 0.45 * Math.sin(clock * 1.3 + ph)); ctx.beginPath(); ctx.arc(x - px * 4, y, r, 0, 7); ctx.fill(); }
    }

    const sx = W * 0.7 - px * 10, sy = mix(H * 0.66, H * 0.17, clamp((sun - 0.05) / 0.95)), R = Math.max(W, H) * 0.55;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
    glow.addColorStop(0, "rgba(255,226,166,.95)"); glow.addColorStop(0.08, "rgba(255,205,128,.55)"); glow.addColorStop(0.35, "rgba(255,176,98,.2)"); glow.addColorStop(1, "rgba(255,160,90,0)");
    ctx.globalAlpha = clamp(0.35 + sun * 0.8); ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = clamp(sun * 3); ctx.fillStyle = "#fff3d6"; ctx.beginPath(); ctx.arc(sx, sy, 30, 0, 7); ctx.fill();

    if (word > 0.01) {
      const size = Math.min(W * 0.46, H * 0.58);
      ctx.font = `800 ${size}px "Anek Devanagari", "Noto Sans Devanagari", "Nirmala UI", sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      const e = 1 - Math.pow(1 - word, 3), y = H * (W < 700 ? 0.435 : 0.465) + (1 - e) * H * 0.4;
      const ink = ctx.createLinearGradient(0, y - size * 0.75, 0, y);
      ink.addColorStop(0, "#ffffff"); ink.addColorStop(1, "#ffcf8c");
      ctx.globalAlpha = e; ctx.fillStyle = ink; ctx.fillText("पत्र", W / 2 - px * 14, y - py * 6);
    }

    const i = sun < 0.5 ? 0 : 1, t = sun < 0.5 ? sun * 2 : sun * 2 - 1;
    for (let k = 0; k < 4; k++) {
      const x = (W - layers[0][k].width) / 2 - px * (6 + k * 9), y = -6 - py * (2 + k * 3);
      ctx.globalAlpha = 1; ctx.drawImage(layers[i][k], x, y);
      if (t > 0.004) { ctx.globalAlpha = t; ctx.drawImage(layers[i + 1][k], x, y); }
      if (k === 3 && sun < 0.75) {
        ctx.fillStyle = "#ffd079";
        for (const [wx, wy] of windows) { ctx.globalAlpha = clamp(1 - sun * 1.35); ctx.fillRect(wx + x, wy + y, 3, 3.5); ctx.globalAlpha *= 0.22; ctx.beginPath(); ctx.arc(wx + x + 1.5, wy + y + 2, 8, 0, 7); ctx.fill(); }
      }
      if (k < 3) {
        for (let m = 0; m < 3; m++) {
          const mw = W * (0.7 + m * 0.2), span = W + mw * 2;
          const mx = ((clock * (5 + k * 4 + m * 2) + m * span * 0.37 + k * 210) % span) - mw;
          ctx.globalAlpha = (0.2 + sun * 0.24) * (1 - k * 0.2);
          ctx.drawImage(mist, mx, H * (0.6 + k * 0.095 + m * 0.012), mw, H * 0.16);
        }
      }
    }

    trail.forEach(([x, y], n) => { ctx.globalAlpha = (n / trail.length) * 0.75; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.fill(); });
    ctx.globalAlpha = 1;
    if (plane && plane.x !== undefined) drawPlane(plane.x, plane.y2, plane.angle || 0, (plane.mode === "pass" ? 17 : 30) * (plane.size || 1));
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const gap = now - last;
    if (gap < (innerWidth < 960 && !plane ? 40 : 15)) return;
    last = now;
    const dt = Math.min(gap / 1000, 0.06);
    clock += dt;
    sun += (sunTo - sun) * (1 - Math.exp(-dt * 1.5));
    word += clamp(wordTo - word, -dt * 1.3, dt * 0.75);
    px += (pxTo - px) * (1 - Math.exp(-dt * 3)); py += (pyTo - py) * (1 - Math.exp(-dt * 3));
    stepPlane(dt); draw();
  }
  const still = () => paused || calm.matches;
  function jump() {
    sun = sunTo; word = wordTo; trail = [];
    if (plane?.done) plane.done();
    plane = null; draw();
  }
  function run() {
    cancelAnimationFrame(raf);
    if (still()) jump(); else if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  let resizing;
  addEventListener("resize", () => {
    /* phones fire this when the address bar hides */
    if (innerWidth === W && Math.abs(innerHeight - H) < 130) return;
    clearTimeout(resizing); resizing = setTimeout(build, 120);
  });
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { pxTo = e.clientX / W * 2 - 1; pyTo = e.clientY / H * 2 - 1; } }, { passive: true });
  document.addEventListener("visibilitychange", run);
  calm.addEventListener("change", run);
  build(); run();
  document.fonts.load('800 100px "Anek Devanagari"', "पत्र").then(draw, () => {});

  return {
    sun(v) { sunTo = v; if (still()) jump(); },
    word(on) { wordTo = on ? 1 : 0; if (still()) jump(); },
    fly(b) {
      if (still()) return;
      trail = [];
      plane = { mode: "loop", t: 0, cx: b.x + b.width / 2, cy: Math.min(b.y + b.height / 2, H * 0.42), rx: Math.min(b.width * (W < 700 ? 0.36 : 0.55), 330), ry: Math.min(H * 0.13, 110) };
    },
    land(b) {
      if (still() || !plane) { plane = null; return Promise.resolve(); }
      return new Promise((done) => { plane = { mode: "land", t: 0, fx: plane.x, fy: plane.y2, angle: plane.angle, cx: b.x + b.width / 2, cy: Math.min(b.y + b.height / 2, H * 0.5), done }; });
    },
    stop() { if (plane && plane.mode !== "pass") { plane = null; trail = []; } },
    pause(on) { paused = on; run(); },
    get still() { return still(); },
  };
})();
