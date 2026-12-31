"use strict";
/* A real photo of Everest and Nuptse turned into a 3D scene with three.js.
   The skyline and the rocky foreground were traced from the photo, so the sky,
   the peaks, the valley and the rocks sit at different distances and move
   against each other when the camera moves. The letters are solid 3D shapes.

   Scene.sun(0..1)   dusk -> dawn -> day; the camera also flies closer
   Scene.word(bool)  the 3D पत्र in the sky
   Scene.fly(box)    the paper plane loops while a letter is being written
   Scene.land(box)   the plane flies to the page, then resolves
   Scene.pause(bool) stops all movement

   Without WebGL the plain photo and a flat पत्र (index.html) stay visible. */
const Scene = (() => {
  /* Height of the skyline at 240 points from left to right, in 1/1000. */
  const SKY = [522,521,519,515,508,507,507,511,512,510,508,507,504,503,504,504,507,510,512,519,521,526,529,536,534,534,535,535,537,543,544,542,540,535,535,531,528,525,524,519,514,512,510,508,507,502,500,499,502,502,504,506,511,516,522,525,527,535,537,538,540,544,550,554,555,558,558,558,558,555,552,548,545,538,534,531,529,526,525,520,520,516,512,520,510,504,501,494,492,485,481,477,474,473,475,474,471,468,464,460,457,450,445,440,435,435,436,441,442,445,451,458,463,470,477,483,489,494,496,501,504,504,497,495,493,490,489,484,482,480,478,472,471,470,459,449,438,430,426,423,419,416,413,411,406,401,393,389,390,398,404,413,423,433,444,450,457,460,461,463,463,464,467,482,488,496,495,487,489,494,489,488,486,484,484,493,496,496,494,493,492,492,493,499,501,499,501,503,504,507,512,509,508,512,519,523,529,532,540,537,540,542,546,548,553,553,553,554,555,554,553,553,553,548,546,545,544,545,546,547,548,548,546,544,541,539,539,539,539,540,543,546,550,553,557,561,566,569,572,573];
  /* Edge of the near rocks: [x, y] as parts of the photo. */
  const ROCKS = [[0, .702], [.1, .735], [.2, .752], [.3, .772], [.4, .8], [.47, .825], [.6, .862], [.75, .9], [.9, .945], [1, .972]];
  /* Outline of पत्र from the Mukta typeface (SIL Open Font License). */
  const GLYPH = "M461 -538H861V-368L831 -395Q790 -432 754 -445Q718 -458 676 -458Q595 -458 531 -412L592 -299Q615 -316 644 -327Q672 -338 702 -338Q728 -338 749 -328Q770 -317 793 -299L829 -271L581 -137L650 -27L861 -174V0H997V-538H1075V-642H-10V-538H40V-355Q40 -309 55 -277Q70 -245 96 -224Q121 -204 154 -195Q188 -186 226 -186Q264 -186 290 -193Q315 -200 323 -206V0H461V-538ZM199 -309Q178 -325 178 -362V-538H323V-318Q313 -308 295 -300Q277 -293 249 -293Q220 -293 199 -309Z";

  const canvas = document.getElementById("scene");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const TAN = Math.tan((40 / 2) * Math.PI / 180);

  let T, renderer, scene, camera, photo, letters, sunLight, fill, plane, trail, snow, mist = [];
  let W = innerWidth, H = innerHeight, paused = false, raf = 0, last = 0, clock = 0;
  let sun = 0.05, sunTo = 0.05, word = 0, wordTo = 1, near = 0, px = 0, py = 0, pxTo = 0, pyTo = 0;
  let flight = null, dots = [], nextPass = 6;
  const still = () => paused || calm.matches;

  /* ------------------------------------------------------ the photo in 3D */
  const mirror = (u) => { const m = Math.abs(u) % 2; return m > 1 ? 2 - m : m; };
  function skyline(u) {
    const x = mirror(u) * (SKY.length - 1), i = Math.min(Math.floor(x), SKY.length - 2);
    return mix(SKY[i], SKY[i + 1], x - i) / 1000;
  }
  function rocks(u) {
    const x = mirror(u);
    let i = 0;
    while (i < ROCKS.length - 2 && x > ROCKS[i + 1][0]) i++;
    return mix(ROCKS[i][1], ROCKS[i + 1][1], (x - ROCKS[i][0]) / (ROCKS[i + 1][0] - ROCKS[i][0]));
  }
  const bump = (u, at, wide) => Math.exp(-(((u - at) / wide) ** 2));
  /* Distance of a point: t is 0 on the skyline and 1 where the rocks begin. */
  function distance(u, t) {
    const m = mirror(u);
    const ridge = 58 + 26 * bump(m, 0.445, 0.05) * (1 - smooth(0.1, 0.4, t)) - 9 * bump(m, 0.62, 0.12) + 9 * bump(m, 0.95, 0.12);
    const spurs = 7 * bump(m, 0.585, 0.07) * bump(t, 0.68, 0.25) + 6 * bump(m, 0.14, 0.08) * bump(t, 0.7, 0.3);
    return mix(ridge, 25, t ** 1.35) - spurs;
  }

  const VERTEX = `
    attribute vec2 at; attribute float far; attribute float top;
    uniform vec2 size, off; varying vec2 vAt; varying float vTop;
    void main() {
      vAt = at; vTop = top;
      vec2 ray = vec2(at.x - .5, .5 - at.y) * 2. * size + off;
      gl_Position = projectionMatrix * viewMatrix * vec4(ray * far, -far, 1.);
    }`;
  const FRAGMENT = `
    precision highp float;
    uniform sampler2D map; uniform float sun, dim, sky; uniform vec2 screen;
    varying vec2 vAt; varying float vTop;
    float luma(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
    void main() {
      vec2 at = vAt;
      if (sky > .5) at = vec2(at.x, clamp(at.y, .004, vTop - .022));
      vec3 c = texture2D(map, vec2(at.x, 1. - at.y)).rgb;
      float dawn = smoothstep(.12, .55, sun), day = smoothstep(.5, 1., sun);
      float glow = exp(-max(0., .5 - vAt.y) * 4.5);
      vec3 morning, noon;
      if (sky > .5) {
        morning = mix(c * 1.35 + vec3(.05, .07, .12), vec3(1., .66, .42), glow * .8);
        noon = mix(vec3(.16, .43, .72), vec3(.78, .89, .96), pow(glow, .8));
      } else {
        float lit = smoothstep(.22, .55, c.r - c.b);
        vec3 lift = pow(c, vec3(.78)) * 1.3;
        morning = mix(lift, luma(lift) * vec3(1.35, 1.02, .8), .5);
        lift = pow(c, vec3(.62)) * 1.32;
        noon = mix(lift, luma(lift) * vec3(1.05, 1.02, 1.), .72);
        noon = mix(noon, vec3(1., .93, .8), lit * .65);
      }
      c = mix(mix(c, morning, dawn), noon, day);
      float low = 1. - gl_FragCoord.y / screen.y;
      c *= 1. - dim * .5 * smoothstep(.5, .85, low);
      gl_FragColor = vec4(c, 1.);
    }`;

  function layer(isSky, rows, cols, u0, u1, point) {
    const at = [], far = [], top = [], index = [];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const u = mix(u0, u1, c / cols), [v, z] = point(u, r / rows);
      at.push(u, v); far.push(z); top.push(skyline(u));
      if (r < rows && c < cols) { const i = r * (cols + 1) + c, j = i + cols + 1; index.push(i, j, i + 1, i + 1, j, j + 1); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(far.length * 3), 3));
    g.setAttribute("at", new T.Float32BufferAttribute(at, 2));
    g.setAttribute("far", new T.Float32BufferAttribute(far, 1));
    g.setAttribute("top", new T.Float32BufferAttribute(top, 1));
    g.setIndex(index);
    const material = new T.ShaderMaterial({ uniforms: { ...photo, sky: { value: isSky ? 1 : 0 } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: T.DoubleSide });
    const mesh = new T.Mesh(g, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  /* --------------------------------------------------------------- letters */
  function makeLetters() {
    const path = new T.ShapePath();
    let x = 0, y = 0;
    for (const [, cmd, args] of GLYPH.matchAll(/([MLHVQZ])([^MLHVQZ]*)/g)) {
      const n = (args.match(/-?\d+/g) || []).map(Number);
      if (cmd === "Z") continue;
      if (cmd === "H") n.push(y); else if (cmd === "V") n.unshift(x);
      const step = cmd === "Q" ? 4 : 2;
      for (let i = 0; i < n.length; i += step) {
        if (cmd === "Q") path.quadraticCurveTo(n[i], -n[i + 1], n[i + 2], -n[i + 3]);
        else if (cmd === "M") path.moveTo(n[i], -n[i + 1]);
        else path.lineTo(n[i], -n[i + 1]);
        x = n[i + step - 2]; y = n[i + step - 1];
      }
    }
    const geometry = new T.ExtrudeGeometry(path.toShapes(true), { depth: 150, bevelEnabled: true, bevelThickness: 16, bevelSize: 9, bevelSegments: 4, curveSegments: 10 });
    geometry.center();
    geometry.scale(1 / 1085, 1 / 1085, 1 / 1085);
    letters = new T.Mesh(geometry, [
      new T.MeshStandardMaterial({ color: 0xffe3a6, metalness: 0.1, roughness: 0.38, emissive: 0xffa52e, emissiveIntensity: 0.2 }),
      new T.MeshStandardMaterial({ color: 0xf0862a, metalness: 0.5, roughness: 0.3, emissive: 0xc2410c, emissiveIntensity: 0.22 }),
    ]);
    scene.add(letters);
  }

  /* ------------------------------------------------- plane, snow and mist */
  function makePlane() {
    const N = [0, 0, 1.3], L = [-0.85, 0.14, -0.9], R = [0.85, 0.14, -0.9], l = [-0.07, 0.1, -0.9], r = [0.07, 0.1, -0.9], K = [0, -0.36, -0.75];
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute([N, L, l, N, l, K, N, K, r, N, r, R].flat(), 3));
    g.computeVertexNormals();
    plane = new T.Mesh(g, new T.MeshStandardMaterial({ color: 0xffffff, side: T.DoubleSide, flatShading: true, roughness: 0.75, emissive: 0x8a97b8, emissiveIntensity: 0.55 }));
    plane.visible = false;
    plane.scale.setScalar(W < 700 ? 0.65 : 0.9);
    camera.add(plane);
    trail = points(40, 0.2);
    camera.add(trail);
  }
  function dotTexture(size, soft) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d");
    const blob = (x, y, r, a) => { const d = g.createRadialGradient(x, y, 0, x, y, r); d.addColorStop(0, `rgba(255,255,255,${a})`); d.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = d; g.fillRect(0, 0, size, size); };
    if (soft) for (let i = 0; i < 26; i++) { const a = i * 2.4, k = Math.sqrt(i / 26) * size * 0.3; blob(size / 2 + Math.cos(a) * k, size / 2 + Math.sin(a) * k * 0.45, size * (0.1 + (i * 37 % 10) / 90), 0.16); }
    else blob(size / 2, size / 2, size / 2, 1);
    return new T.CanvasTexture(c);
  }
  function points(n, size) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("color", new T.Float32BufferAttribute(new Float32Array(n * 3), 3));
    const p = new T.Points(g, new T.PointsMaterial({ size, map: dotTexture(32), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    p.frustumCulled = false;
    return p;
  }
  function makeWeather() {
    snow = points(W < 700 ? 130 : 260, 0.13);
    const pos = snow.geometry.attributes.position, col = snow.geometry.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, (Math.random() - 0.5) * 34, (Math.random() - 0.5) * 20, -4 - Math.random() * 20);
      const b = 0.25 + Math.random() * 0.6; col.setXYZ(i, b, b, b);
    }
    camera.add(snow);
    const cloud = dotTexture(256, true);
    mist = [[-26, 34, 40, 0.5], [6, 30, 34, 0.7], [30, 40, 46, 0.45], [-4, 44, 52, 0.35]].map(([x, z, w, speed]) => {
      const m = new T.Sprite(new T.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false, opacity: 0.3 }));
      m.scale.set(w, w * 0.32, 1);
      m.userData = { x, z, speed };
      scene.add(m);
      return m;
    });
  }

  /* ----------------------------------------------------------------- setup */
  function fit() {
    W = innerWidth; H = innerHeight;
    const aspect = W / H, tall = aspect < 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, W < 960 ? 1.4 : 1.5));
    renderer.setSize(W, H, false);
    camera.aspect = aspect; camera.updateProjectionMatrix();
    const h = Math.max(TAN, TAN * aspect / 1.5) * 1.1;
    const peak = tall ? 0.37 : 0.455; // where the highest summit sits on the screen
    photo.size.value.set(h * 1.5, h);
    photo.off.value.set(tall ? -(0.55 - 0.5) * 2 * h * 1.5 : 0, (0.5 - peak) * 2 * TAN - (0.5 - 0.389) * 2 * h);
    photo.screen.value.set(renderer.domElement.width, renderer.domElement.height);
    const wide = Math.min(tall ? W * 0.7 : W * 0.4, H * 0.3 * 1.69);
    letters.userData = { size: wide / H * 2 * TAN * 21, y: (0.5 - (tall ? 0.215 : 0.255)) * 2 * TAN * 21 };
  }
  async function start() {
    T = await import("/static/vendor/three.module.min.js");
    const src = Math.max(W, H * 1.5) * Math.min(devicePixelRatio || 1, 1.5) > 1500 ? "/static/everest.jpg" : "/static/everest-small.jpg";
    const map = await new T.TextureLoader().loadAsync(src);
    renderer = new T.WebGLRenderer({ canvas, antialias: true }); // nothing below waits, so a set renderer means a ready scene
    map.wrapS = map.wrapT = T.MirroredRepeatWrapping;
    map.anisotropy = 4;
    photo = { map: { value: map }, sun: { value: sun }, dim: { value: 1 }, size: { value: new T.Vector2() }, off: { value: new T.Vector2() }, screen: { value: new T.Vector2() } };
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(40, W / H, 0.5, 400);
    scene.add(camera);
    layer(true, 24, 320, -0.35, 1.35, (u, t) => [mix(-0.6, 0.8, t), 170]);
    layer(false, 46, 420, -0.35, 1.35, (u, t) => {
      const top = skyline(u) + 0.003, edge = rocks(u); // a hair lower, to leave no purple fringe
      return t < 0.9 ? [mix(top, edge, t / 0.9), distance(u, t / 0.9)] : [edge + (t - 0.9), 25];
    });
    layer(false, 16, 200, -0.35, 1.35, (u, t) => [mix(rocks(u), 1.35, t), mix(17, 8, t)]);

    /* the letters reflect the photo itself */
    const mirrorMap = map.clone();
    mirrorMap.mapping = T.EquirectangularReflectionMapping; mirrorMap.colorSpace = T.SRGBColorSpace; mirrorMap.needsUpdate = true;
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(mirrorMap).texture;
    pmrem.dispose(); mirrorMap.dispose();
    sunLight = new T.DirectionalLight(0xffb070, 3.4); sunLight.position.set(7, 6, 10);
    fill = new T.DirectionalLight(0x8f9cff, 1.5); fill.position.set(-8, 2, 6);
    scene.add(sunLight, sunLight.target, fill);
    makeLetters(); makePlane(); makeWeather();
    fit(); place(0); renderer.render(scene, camera);
    document.body.classList.add("scene-ready");
    canvas.addEventListener("webglcontextlost", () => { cancelAnimationFrame(raf); renderer = null; document.body.classList.remove("scene-ready"); flight?.done?.(); flight = null; });
    run();
  }

  /* ----------------------------------------------------------------- frame */
  /* A point on the screen (in pixels), seen from the camera at a distance. */
  const at = (x, y, d) => [(x / W * 2 - 1) * TAN * W / H * d, (1 - y / H * 2) * TAN * d, -d];
  function stepPlane(dt) {
    if (!flight) {
      nextPass -= dt;
      if (nextPass > 0 || word < 0.6) return;
      flight = { mode: "pass", t: 0 }; dots = [];
    }
    const f = flight;
    f.t += dt;
    let p;
    if (f.mode === "pass") {
      const u = f.t / 12;
      if (u >= 1) { flight = null; dots = []; nextPass = 8; return; }
      p = at(mix(-0.12, 1.12, u) * W, H * (0.5 - u * 0.3 + Math.sin(u * 8) * 0.05), 19 - Math.sin(u * Math.PI) * (W < 700 ? 1 : 8));
    } else if (f.mode === "loop") {
      const a = f.t * 1.7, grow = smooth(0, 1, f.t);
      const [x, y] = at(f.cx, f.cy, 14);
      p = [x + Math.sin(a) * f.rx * grow, y + Math.sin(a * 2) * f.ry * grow, -14 + Math.cos(a) * 5 * grow];
    } else {
      const u = clamp(f.t / 0.75), e = 1 - (1 - u) ** 3, to = at(f.cx, f.cy, 6);
      p = f.from.map((v, i) => mix(v, to[i], e));
      p[1] += Math.sin(u * Math.PI) * 0.9;
      if (u >= 1) { const { done } = f; flight = null; dots = []; nextPass = 12; done(); return; }
    }
    if (f.at) {
      const dir = p.map((v, i) => v - f.at[i]);
      if (Math.hypot(...dir) > 0.002) {
        const turn = f.dir ? clamp((f.dir[0] - dir[0]) / dt * 0.05, -1, 1) : 0;
        f.roll = mix(f.roll || 0, turn, 0.08); f.dir = dir;
        plane.position.set(...p);
        plane.up.set(0, 1, 0);
        const ahead = new T.Vector3(p[0] + dir[0], p[1] + dir[1], p[2] + dir[2]);
        camera.updateMatrixWorld(); plane.lookAt(ahead.applyMatrix4(camera.matrixWorld));
        plane.rotateZ(f.roll);
      }
    }
    f.at = p;
    f.dot = (f.dot || 0) + dt;
    if (f.dot > 0.05) { f.dot = 0; dots.push(p); if (dots.length > 40) dots.shift(); }
  }

  function place(dt) {
    photo.sun.value = sun; photo.dim.value = word;
    const swing = still() ? 0 : 1;
    const x = px * 1.5 + Math.sin(clock * 0.23) * 0.7 * swing, y = -py * 0.55 + Math.sin(clock * 0.31) * 0.2 * swing;
    camera.position.set(x, y + near * 0.12, -near);
    camera.lookAt(0, near * 0.02, -near - 46);

    const { size, y: up } = letters.userData, e = 1 - (1 - word) ** 3;
    letters.visible = word > 0.01;
    letters.scale.setScalar(size * (0.6 + 0.4 * e));
    letters.position.set(x * 0.62, up + (1 - e) * 12, -21 - near * 0.2);
    letters.rotation.set(py * 0.12 + (1 - e) * 0.9, px * 0.34 + Math.sin(clock * 0.45) * 0.2 * swing - (1 - e) * 2.2, 0);

    const day = smooth(0.4, 1, sun);
    sunLight.color.setRGB(1, mix(0.74, 0.93, day), mix(0.48, 0.82, day));
    fill.intensity = mix(1.5, 2.2, day);
    scene.environmentIntensity = mix(1.5, 2.2, day);

    for (const m of mist) {
      const { x: x0, z, speed } = m.userData, span = z * 2.6;
      m.position.set((((x0 + clock * speed + span * 50) % span) - span / 2), (photo.off.value.y - photo.size.value.y * 0.42) * z, -z - near * 0.3);
      m.material.opacity = mix(0.16, 0.34, day);
    }
    const pos = snow.geometry.attributes.position;
    for (let i = 0; i < pos.count && dt; i++) {
      let sx = pos.getX(i) + dt * (0.35 + (i % 7) * 0.05) + Math.sin(clock + i) * dt * 0.2, sy = pos.getY(i) - dt * (0.45 + (i % 5) * 0.12);
      if (sy < -10) sy = 10;
      if (sx > 17) sx = -17;
      pos.setXY(i, sx, sy);
    }
    pos.needsUpdate = true;

    plane.visible = !!(flight && flight.dir);
    const tp = trail.geometry.attributes.position, tc = trail.geometry.attributes.color;
    for (let i = 0; i < tp.count; i++) { const d = dots[i], b = d ? i / dots.length * 0.8 : 0; tp.setXYZ(i, ...(d || [0, 0, 9])); tc.setXYZ(i, b, b, b); }
    tp.needsUpdate = tc.needsUpdate = true;
  }
  const closeness = () => (1 - word) * (1.5 + sun * 7.5);
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const gap = now - last;
    if (gap < (W < 960 && !flight ? 30 : 14)) return;
    last = now;
    const dt = Math.min(gap / 1000, 0.06);
    clock += dt;
    sun += (sunTo - sun) * (1 - Math.exp(-dt * 1.5));
    word += clamp(wordTo - word, -dt * 1.2, dt * 0.6);
    near += (closeness() - near) * (1 - Math.exp(-dt * 1.6));
    px += (pxTo - px) * (1 - Math.exp(-dt * 2.6)); py += (pyTo - py) * (1 - Math.exp(-dt * 2.6));
    stepPlane(dt); place(dt);
    renderer.render(scene, camera);
  }
  function jump() {
    sun = sunTo; word = wordTo; near = closeness(); dots = [];
    flight?.done?.();
    flight = null;
    if (renderer) { place(0); renderer.render(scene, camera); }
  }
  function run() {
    cancelAnimationFrame(raf);
    if (!renderer) return;
    if (still()) jump(); else if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  let resizing;
  addEventListener("resize", () => {
    /* phones fire this when the address bar hides */
    if (innerWidth === W && Math.abs(innerHeight - H) < 130) return;
    clearTimeout(resizing);
    resizing = setTimeout(() => { if (renderer) { fit(); place(0); renderer.render(scene, camera); } }, 100);
  });
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { pxTo = e.clientX / W * 2 - 1; pyTo = e.clientY / H * 2 - 1; } }, { passive: true });
  /* tilting the phone moves the camera, where the browser allows it */
  addEventListener("deviceorientation", (e) => { if (e.gamma !== null && W < 960) { pxTo = clamp(e.gamma / 28, -1, 1); pyTo = clamp((e.beta - 45) / 40, -1, 1); } });
  document.addEventListener("visibilitychange", run);
  calm.addEventListener("change", run);
  start().catch((e) => { renderer = null; console.warn("3D scene is off, showing the photo instead.", e.message); });

  return {
    sun(v) { sunTo = v; if (still()) jump(); },
    word(on) { wordTo = on ? 1 : 0; if (still()) jump(); },
    fly(b) {
      if (still() || !renderer) return;
      dots = [];
      flight = { mode: "loop", t: 0, cx: b.x + b.width / 2, cy: Math.min(b.y + b.height / 2, H * 0.4), rx: Math.min(b.width * (W < 700 ? 0.3 : 0.5), 330) / H * 2 * TAN * 14, ry: 1.25 };
    },
    land(b) {
      if (still() || !renderer || !flight?.at) { flight = null; return Promise.resolve(); }
      return new Promise((done) => { flight = { mode: "land", t: 0, from: flight.at, at: flight.at, dir: flight.dir, roll: flight.roll, cx: b.x + b.width / 2, cy: Math.min(b.y + b.height / 2, H * 0.5), done }; });
    },
    stop() { if (flight && flight.mode !== "pass") { flight = null; dots = []; } },
    pause(on) { paused = on; run(); },
    get still() { return still(); },
  };
})();
