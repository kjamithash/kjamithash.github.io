// Point clouds: each still image is redrawn in WebGL and shifted by a small depth map,
// so the object turns a few degrees in a slow loop. Without WebGL the still image stays.

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const VS = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform sampler2D img, dep;
uniform vec2 tilt, res;
uniform float show, time, kind, anim;
uniform vec3 mouse;
float hash(vec2 q){ vec3 p = fract(vec3(q.xyx) * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
void main(){
  vec2 w = v;
  float ring = 0., rho = 0.;
  if (kind > 2.5) {
    // car: the scan rings on the ground stay put and pulse; the car eases forward and back
    vec2 q = (v - vec2(.5, .686)) / vec2(.494, .138);
    rho = length(q);
    // only the near half and the far ends of the rings show; the rest is hidden behind the car
    ring = smoothstep(.80, .84, rho) * (1. - smoothstep(1.04, 1.08, rho)) * max(smoothstep(-.05, .1, q.y), smoothstep(.84, .9, abs(q.x)));
    w += vec2(-.995, .1) * .006 * sin(mod(time * .9, 6.2832)) * (1. - ring) * anim;
  }
  // pointer: dots near it are nudged outward and shimmer more (the portrait only shimmers)
  vec2 dm = (v - mouse.xy) * vec2(res.x / res.y, 1.);
  float near = exp(-dot(dm, dm) / .03) * mouse.z;
  if ((kind < .5 || kind > 1.5) && near > .001) w -= dm / max(length(dm), .001) / vec2(res.x / res.y, 1.) * .016 * near * (1. - ring);
  float d = texture2D(dep, w).r - .5;
  d = texture2D(dep, w - d * tilt).r - .5;
  vec2 uv = w - d * tilt;
  float r = texture2D(img, uv).r;
  float ink = clamp((0.972 - r) / 0.925, 0., 1.);
  float n = hash(floor(uv * res / 2.5));
  ink *= 1. + (.12 + .10 * near) * sin(mod(time * 1.1, 6.2832) + n * 6.2832 + near * 2.5);
  if (kind > 2.5 && ring > 0.) {
    float wave = .5 + .5 * sin(mod(time * 2.1, 6.2832) - rho * 30.);
    ink *= mix(1., .12 + 1.9 * wave * wave, ring * anim);
  }
  if (kind > 1.5 && kind < 2.5) {
    // watch: a beat travels along the heart trace on the screen
    float x = (uv.x - .285) / .205;
    float box = step(0., x) * step(x, 1.) * step(.34, uv.y) * step(uv.y, .555);
    float bx = (x - (fract(time * .42) * 1.5 - .25)) / .17;
    float beat = exp(-bx * bx);
    ink *= mix(1., .45 + 1.25 * beat, box * smoothstep(.22, .5, ink) * anim);
  }
  float a = clamp(ink, 0., 1.) * smoothstep(n - .2, n + .2, show * 1.4 - .2);
  gl_FragColor = vec4(vec3(0.0392, 0.1843, 0.6196) * a, a);
}`;

const clouds = [];
let raf = 0;

function load(src) {
  return new Promise((ok, no) => { const i = new Image(); i.decoding = "async"; i.onload = () => ok(i); i.onerror = no; i.src = src; });
}

function texture(gl, unit, source) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
  return t;
}

function size(c) {
  // Redraw the still at the exact canvas size first, so the fine dots are scaled cleanly.
  const box = c.el.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(2, Math.round(box.width * dpr)), h = Math.max(2, Math.round(box.height * dpr));
  if (w === c.w && h === c.h) return;
  c.w = c.canvas.width = w; c.h = c.canvas.height = h;
  const s = document.createElement("canvas"); s.width = w; s.height = h;
  const g = s.getContext("2d");
  g.fillStyle = "#FCFDFF"; g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = "high";
  g.drawImage(c.image, 0, 0, w, h);
  const gl = c.gl;
  if (c.tex) gl.deleteTexture(c.tex);
  c.tex = texture(gl, 0, s);
  gl.viewport(0, 0, w, h);
  gl.uniform2f(c.u.res, w / dpr, h / dpr);
}

function draw(c, now) {
  const gl = c.gl, still = reduced.matches;
  if (c.t0 === null) c.t0 = now;
  const show = still ? 1 : Math.min(1, (now - c.t0) / 1800);
  const a = now / 1000 * 0.62 + c.phase;
  const amp = still || c.fixed ? 0 : 0.036 * (0.4 + 0.6 * show);
  // ease the pointer in and out, and lean the cloud a little towards it
  c.m += ((c.over && !still ? 1 : 0) - c.m) * 0.08;
  c.px += (c.tx - c.px) * 0.12; c.py += (c.ty - c.py) * 0.12;
  const lean = c.fixed ? 0 : 0.03 * c.m;
  gl.uniform2f(c.u.tilt, amp * Math.sin(a) + lean * (c.px - 0.5), amp * 0.32 * Math.sin(a * 0.7 + 1.3) + lean * 0.7 * (c.py - 0.5));
  gl.uniform3f(c.u.mouse, c.px, c.py, c.m);
  gl.uniform1f(c.u.show, show);
  gl.uniform1f(c.u.time, still ? 0 : now / 1000);
  gl.uniform1f(c.u.anim, still ? 0 : show);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  if (show >= 1 && !c.checked) {
    // Safety net: if this device draws the cloud empty, show the still image instead.
    c.checked = true;
    const px = new Uint8Array(c.w * c.h * 4);
    gl.readPixels(0, 0, c.w, c.h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let inked = 0;
    for (let i = 3; i < px.length; i += 16) if (px[i] > 40) inked++;
    if (inked < px.length / 16 * 0.01) { c.ready = false; c.el.classList.remove("live"); }
  }
}

function frame(now) {
  raf = 0;
  let any = false;
  for (const c of clouds) if (c.ready && c.visible) { draw(c, now); any = true; }
  if (any && !reduced.matches && !document.hidden) raf = requestAnimationFrame(frame);
}
const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

async function start(el, index) {
  const canvas = el.querySelector("canvas"), img = el.querySelector("img");
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return;
  const name = el.dataset.cloud;
  const [image, depth] = await Promise.all([load(img.currentSrc || img.src), load(`/img/cloud/${name}-depth.png?v=4`)]);
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return;
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = {}; for (const k of ["img", "dep", "tilt", "res", "show", "time", "kind", "anim", "mouse"]) u[k] = gl.getUniformLocation(prog, k);
  gl.clearColor(0, 0, 0, 0);
  texture(gl, 1, depth);
  gl.uniform1i(u.img, 0); gl.uniform1i(u.dep, 1);
  // The portrait never moves; the car eases along its own length instead of turning.
  gl.uniform1f(u.kind, { portrait: 1, watch: 2, car: 3 }[name] || 0);
  const c = { el, canvas, gl, u, image, w: 0, h: 0, tex: null, t0: null, phase: index * 1.7, fixed: name === "portrait" || name === "car", checked: false, over: false, m: 0, px: 0.5, py: 0.5, tx: 0.5, ty: 0.5, visible: false, ready: false };
  size(c);
  c.ready = true;
  clouds.push(c);
  el.addEventListener("pointermove", (e) => {
    const b = el.getBoundingClientRect();
    c.tx = (e.clientX - b.left) / b.width; c.ty = (e.clientY - b.top) / b.height;
    if (!c.over) { c.px = c.tx; c.py = c.ty; c.over = true; }
  }, { passive: true });
  for (const ev of ["pointerleave", "pointercancel"]) el.addEventListener(ev, () => { c.over = false; }, { passive: true });
  canvas.addEventListener("webglcontextlost", () => { c.ready = false; el.classList.remove("live"); });
  new IntersectionObserver((entries) => {
    c.visible = entries[entries.length - 1].isIntersecting;
    if (c.visible && c.ready) { draw(c, performance.now()); el.classList.add("live"); kick(); }
  }, { rootMargin: "80px" }).observe(el);
}

function init() {
  const els = [...document.querySelectorAll("[data-cloud]")];
  if (!els.length || !("IntersectionObserver" in window)) return;
  // Start each cloud only when it is close to the screen.
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); start(e.target, els.indexOf(e.target)).catch(() => {}); }
  }, { rootMargin: "600px" });
  els.forEach((el) => io.observe(el));
  let timer = 0;
  window.addEventListener("resize", () => { clearTimeout(timer); timer = setTimeout(() => { clouds.forEach((c) => c.ready && size(c)); kick(); }, 150); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });
  reduced.addEventListener?.("change", kick);
}

init();
