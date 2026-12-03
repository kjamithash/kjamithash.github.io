// amithash.com: the stage animation.
// The page is complete without this file. It adds the drawing, which plays once by itself
// when the page loads: noise settles into a dot grid, white lines weave lozenges through it,
// a gold check completes them, and the three cities light up along the way.
// Every frame is a pure function of progress p (plus a slow drift while the points are noise).

const root = document.documentElement;
const wrap = document.querySelector(".stage-wrap");
const stage = document.querySelector(".stage");
const art = stage && stage.querySelector(".art");
const weaveCanvas = art && art.querySelector(".weave");
const pointsCanvas = art && art.querySelector(".points");
const cities = stage ? [...stage.querySelectorAll(".city")] : [];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const GOLD = "#DDB85C";
const TINT = 0.09;
const CITY_AT = [0.36, 0.62, 0.82];
const NOISE_END = 0.12, SETTLE_END = 0.40, LINES_END = 0.66, GOLD_END = 0.86;
const WAVE_POINTS = 1.5;   // stagger of the settling wave
const WAVE_LINES = 3;      // stagger of the line and gold reveals
const HOLD = 900;          // ms of drifting noise before the drawing starts
const RUN = 10500;         // ms from noise to the finished pattern

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - (1 - t) ** 3;                       // no overshoot
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const phase = (p, a, b) => clamp((p - a) / (b - a));
const local = (ph, d, s) => clamp(ph * (1 + s) - s * d);   // staggered by distance d in 0..1

// Seeded random numbers, stable for a given dot, so resizing does not reshuffle.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (i, j, k) => (Math.imul(i + 1000, 73856093) ^ Math.imul(j + 1000, 19349663) ^ Math.imul(k + 7, 83492791)) >>> 0;
function gauss(r) {
  const u = Math.max(1e-9, r()), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Lozenge geometry, shared with the CSS (which uses the same formulas as a fallback).
function metrics() {
  const t = clamp((window.innerWidth - 720) / 560);
  const W = 2 * Math.round((44 + 20 * t) / 2);
  const H = Math.floor(W * 1.375);
  return { W, H, ox: Math.round(W * 0.75), oy: Math.round(H * 0.6), dot: (3.4 * W) / 64 };
}

const state = {
  w: 0, h: 0, dpr: 1, m: null, points: [], lozenges: [],
  start: performance.now(), lastWeave: "", lastPoints: "", lit: -1,
  onScreen: true, raf: 0, ready: false, done: false,
};

function layout() {
  const m = metrics();
  root.style.setProperty("--W", m.W + "px");
  root.style.setProperty("--H", m.H + "px");
  root.style.setProperty("--ox", m.ox + "px");
  root.style.setProperty("--oy", m.oy + "px");
  if (!art) return;

  const w = art.clientWidth, h = art.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (state.m && w === state.w && h === state.h && dpr === state.dpr && m.W === state.m.W && m.oy === state.m.oy) return;
  Object.assign(state, { w, h, dpr, m, lastWeave: "", lastPoints: "" });
  for (const c of [weaveCanvas, pointsCanvas]) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }

  const { W, H, ox, oy } = m;
  // The settling wave and the reveals start at the text block, bottom left.
  const O = { x: 0, y: h };
  const far = Math.hypot(w, h) || 1;
  const dist = (x, y) => Math.hypot(x - O.x, y - O.y) / far;

  // Dots on screen (a little past the edges); two points share each dot.
  const points = [];
  const i0 = Math.ceil((-4 - ox) / W), i1 = Math.floor((w + 4 - ox) / W);
  const j0 = Math.ceil((-4 - oy) / H), j1 = Math.floor((h + 4 - oy) / H);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const tx = ox + i * W, ty = oy + j * H;
      for (let k = 0; k < 2; k++) {
        const r = rng(hash(i, j, k));
        const sx = tx + gauss(r) * 2 * W, sy = ty + gauss(r) * 1.5 * H;
        const freq = 0.12 + r() * 0.16;                 // rad/s
        const amp = Math.min(40, 7 / freq);             // drift speed <= 7 px/s
        const dir = r() * Math.PI * 2;
        points.push({
          tx, ty, sx, sy, second: k === 1, d: dist(tx, ty),
          amp, freq, dir, ph: r() * Math.PI * 2,
          jf1: 0.5 + r() * 0.3, jf2: 0.5 + r() * 0.3, jp1: r() * 6.28, jp2: r() * 6.28,  // jitter <= 4.8 px/s
        });
      }
    }
  }
  state.points = points;

  // Tinted lozenges (no dot) covering the art, plus one ring outside so lines run off every edge.
  // Every lattice edge belongs to exactly one tinted lozenge, so drawing their outlines draws each line once.
  const lozenges = [];
  const a0 = Math.floor((-W - ox) / W) - 1, a1 = Math.ceil((w - ox) / W) + 1;
  const b0 = Math.floor((-H - oy) / H) - 1, b1 = Math.ceil((h - oy) / H) + 1;
  for (let i = a0; i <= a1; i++) {
    for (let j = b0; j <= b1; j++) {
      const cx = ox + (i + 0.5) * W, cy = oy + (j + 0.5) * H;
      if (cx < -W || cx > w + W || cy < -H || cy > h + H) continue;
      const v = [[cx, cy - H / 2], [cx + W / 2, cy], [cx, cy + H / 2], [cx - W / 2, cy]];
      // each edge grows from its end nearer the text block
      const edges = [[v[0], v[1]], [v[1], v[2]], [v[2], v[3]], [v[3], v[0]]].map(([a, b]) =>
        dist(a[0], a[1]) <= dist(b[0], b[1]) ? [a, b] : [b, a]);
      const checks = [
        [[cx - W / 4, cy + H / 4], [cx + W / 4, cy - H / 4]],
        [[cx - W / 4, cy - H / 4], [cx + W / 4, cy + H / 4]],
      ].map(([a, b]) => (dist(a[0], a[1]) <= dist(b[0], b[1]) ? [a, b] : [b, a]));
      lozenges.push({ cx, cy, d: dist(cx, cy), edges, checks });
    }
  }
  state.lozenges = lozenges;
}

function progress(now) {
  if (reducedMotion.matches) return 1;
  return clamp((now - state.start - HOLD) / RUN);
}

function drawWeave(p) {
  const pl = phase(p, SETTLE_END, LINES_END), pg = phase(p, LINES_END, GOLD_END);
  const key = pl.toFixed(4) + "/" + pg.toFixed(4);
  if (key === state.lastWeave) return;
  state.lastWeave = key;

  const ctx = weaveCanvas.getContext("2d");
  const { W, H } = state.m;
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  ctx.clearRect(0, 0, state.w, state.h);
  if (pl <= 0) return;

  const seg = (path, a, b, t) => {
    path.moveTo(a[0], a[1]);
    path.lineTo(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
  };
  const lines = new Path2D(), gold = new Path2D();
  ctx.fillStyle = "#FFFFFF";
  for (const z of state.lozenges) {
    const rl = local(pl, z.d, WAVE_LINES);
    if (rl <= 0) continue;
    const tint = clamp((rl - 0.3) / 0.7);        // tints follow behind the lines
    if (tint > 0) {
      ctx.globalAlpha = TINT * tint;
      ctx.beginPath();
      ctx.moveTo(z.cx, z.cy - H / 2);
      ctx.lineTo(z.cx + W / 2, z.cy);
      ctx.lineTo(z.cx, z.cy + H / 2);
      ctx.lineTo(z.cx - W / 2, z.cy);
      ctx.closePath();
      ctx.fill();
    }
    const e = easeInOut(rl);
    for (const [a, b] of z.edges) seg(lines, a, b, e);
    const rg = local(pg, z.d, WAVE_LINES);
    if (rg > 0) {
      const g = easeInOut(rg);
      for (const [a, b] of z.checks) seg(gold, a, b, g);
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
  ctx.lineCap = "butt";
  ctx.strokeStyle = "#FFFFFF";
  ctx.stroke(lines);
  if (pg > 0) {
    ctx.strokeStyle = GOLD;
    ctx.stroke(gold);
  }
}

function drawPoints(p, now) {
  const pc = phase(p, NOISE_END, SETTLE_END);
  const pl = phase(p, SETTLE_END, LINES_END);
  const t = (now - state.start) / 1000;
  const fadeIn = reducedMotion.matches ? 1 : clamp(t / 1.2);
  const moving = pc < 1 && !reducedMotion.matches;
  const key = moving ? "" : pc.toFixed(4) + "/" + pl.toFixed(4) + "/" + fadeIn.toFixed(3);
  if (key && key === state.lastPoints) return;
  state.lastPoints = key;

  const ctx = pointsCanvas.getContext("2d");
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  ctx.clearRect(0, 0, state.w, state.h);
  ctx.fillStyle = "#FFFFFF";
  const settledAlpha = lerp(1, 0.7, pl);   // the dots join the pattern's 70% strength
  const dotR = state.m.dot / 2;
  const { w, h } = state;
  for (const pt of state.points) {
    const q = local(pc, pt.d, WAVE_POINTS);
    const e = easeOut(q);
    let x, y;
    if (q >= 1) {
      x = pt.tx; y = pt.ty;
    } else {
      const s = Math.sin(pt.freq * t + pt.ph) * pt.amp;
      const nx = pt.sx + Math.cos(pt.dir) * s, ny = pt.sy + Math.sin(pt.dir) * s;
      const jit = 6 * (1 - q);
      x = lerp(nx, pt.tx, e) + Math.sin(pt.jf1 * t + pt.jp1) * jit;
      y = lerp(ny, pt.ty, e) + Math.cos(pt.jf2 * t + pt.jp2) * jit;
    }
    const r = lerp(1.2, dotR, e);
    if (x < -r || y < -r || x > w + r || y > h + r) continue;
    let a = lerp(0.55, 1, e) * fadeIn * (q >= 1 ? settledAlpha : 1);
    if (pt.second) a *= 1 - e;               // the pair merges into one dot
    if (a <= 0.002) continue;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function setCities(p) {
  let lit = 0;
  for (const at of CITY_AT) if (p >= at) lit++;
  if (lit === state.lit) return;
  state.lit = lit;
  cities.forEach((c, k) => c.classList.toggle("lit", k < lit));
}

function render(now) {
  const p = progress(now);
  state.done = p >= 1;
  drawWeave(p);
  drawPoints(p, now);
  setCities(p);
  if (!state.ready) {
    state.ready = true;
    art.classList.add("drawn");
  }
}

function frame(now) {
  state.raf = 0;
  render(now);
  schedule();
}
function schedule() {
  if (state.raf || state.done || !state.onScreen || document.hidden || reducedMotion.matches) return;
  state.raf = requestAnimationFrame(frame);
}
function stop() {
  if (state.raf) cancelAnimationFrame(state.raf);
  state.raf = 0;
}

// Optional: re-render the link rows from links.json (the static rows already match it).
async function renderLinks() {
  const list = document.querySelector("[data-links]");
  if (!list) return;
  try {
    const res = await fetch("/links.json", { cache: "no-cache" });
    if (!res.ok) return;
    const links = (await res.json()).filter((l) => l && l.enabled && l.url);
    if (!links.length) return;
    const arrow = list.querySelector(".row-meta svg");
    const arrowHTML = arrow ? arrow.outerHTML : "";
    list.replaceChildren(...links.map((l) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.className = "row";
      a.href = l.url;
      a.rel = "me noopener";
      const label = document.createElement("span");
      label.className = "row-label";
      label.textContent = l.label;
      const meta = document.createElement("span");
      meta.className = "row-meta";
      meta.textContent = l.meta + " ";
      meta.insertAdjacentHTML("beforeend", arrowHTML);
      a.append(label, meta);
      li.append(a);
      return li;
    }));
  } catch (_) {
    /* keep the static rows */
  }
}

function init() {
  if (!wrap || !stage || !art || !weaveCanvas.getContext || !pointsCanvas.getContext) return;
  layout();
  render(performance.now());
  schedule();

  let timer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { layout(); render(performance.now()); }, 150);
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      state.onScreen = entries[entries.length - 1].isIntersecting;
      if (state.onScreen) schedule(); else stop();
    }).observe(wrap);
  }
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : schedule()));
  reducedMotion.addEventListener?.("change", () => {
    state.lastWeave = state.lastPoints = "";
    requestAnimationFrame(() => { layout(); render(performance.now()); schedule(); });
  });

  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  window.addEventListener("load", () => idle(renderLinks), { once: true });
}

init();
