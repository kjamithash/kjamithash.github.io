// Point clouds: each still image is redrawn in WebGL and shifted by a small depth map,
// so the object turns a few degrees in a slow loop. Without WebGL the still image stays.

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const VS = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const FS = `precision mediump float;
varying vec2 v;
uniform sampler2D img, dep;
uniform vec2 tilt, res;
uniform float show, time;
float hash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  float d = texture2D(dep, v).r - .5;
  d = texture2D(dep, v - d * tilt).r - .5;
  vec2 uv = v - d * tilt;
  float r = texture2D(img, uv).r;
  float ink = clamp((0.972 - r) / 0.925, 0., 1.);
  float n = hash(floor(uv * res / 2.5));
  ink *= 1. + .12 * sin(time * 1.1 + n * 6.2832);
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
  const amp = still ? 0 : 0.05 * (0.4 + 0.6 * show);
  gl.uniform2f(c.u.tilt, amp * Math.sin(a), amp * 0.32 * Math.sin(a * 0.7 + 1.3));
  gl.uniform1f(c.u.show, show);
  gl.uniform1f(c.u.time, still ? 0 : now / 1000);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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
  const [image, depth] = await Promise.all([load(img.currentSrc || img.src), load(`/img/cloud/${name}-depth.png`)]);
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
  const u = {}; for (const k of ["img", "dep", "tilt", "res", "show", "time"]) u[k] = gl.getUniformLocation(prog, k);
  gl.clearColor(0, 0, 0, 0);
  texture(gl, 1, depth);
  gl.uniform1i(u.img, 0); gl.uniform1i(u.dep, 1);
  const c = { el, canvas, gl, u, image, w: 0, h: 0, tex: null, t0: null, phase: index * 1.7, visible: false, ready: false };
  size(c);
  c.ready = true;
  clouds.push(c);
  canvas.addEventListener("webglcontextlost", () => { c.ready = false; el.classList.remove("live"); });
  new IntersectionObserver((entries) => {
    c.visible = entries[entries.length - 1].isIntersecting;
    if (c.visible) { draw(c, performance.now()); el.classList.add("live"); kick(); }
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
