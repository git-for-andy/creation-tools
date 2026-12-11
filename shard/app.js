/* Shard: a crystal star of faceted spikes, printed as a halftone.
   The crystal is a faceted core with prism spikes pushed out of it in a spread of directions. Every face is flat
   shaded, the shade is mapped onto a ramp of five inks, and the step between two neighbouring inks is drawn as a
   45° screen of round dots in screen space, like a two-colour print. Sizes are in design units against a 1200 px
   long edge, so an 8000 px export carries the same screen as the preview. */
import * as THREE from 'three';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2, BASE = 1200, KEY = 'shard-v1';

/* =================== data =================== */
const PALETTES = [
  { id: 'emerald', name: 'Emerald', inks: ['#0e4f5c', '#1d8188', '#22b04c', '#3ded3a', '#c8f5a8'] },
  { id: 'ruby', name: 'Ruby', inks: ['#3b0a2a', '#8e1440', '#e0313f', '#ff7a3d', '#ffd9a8'] },
  { id: 'ice', name: 'Ice', inks: ['#122a5c', '#2f5fd0', '#4fa8ff', '#8fe3ff', '#effbff'] },
  { id: 'sun', name: 'Sun', inks: ['#5a1f00', '#b5470b', '#f08c12', '#ffd23a', '#fff3c4'] },
  { id: 'violet', name: 'Ultraviolet', inks: ['#1b0a4a', '#5a1fd1', '#b04dff', '#ff6ad5', '#ffd6f5'] },
  { id: 'ink', name: 'Ink', inks: ['#111111', '#3a3a3a', '#7a7a7a', '#bdbdbd', '#f2f0e8'] },
];
const PAPERS = [['Cream', '#ebe7d6'], ['White', '#ffffff'], ['Stone', '#d9d8d2'], ['Black', '#0d0d0d'], ['Navy', '#101a33']];
const FORMATS = [['1:1', 'Square', 1, 1], ['4:5', '4:5 portrait', 4, 5], ['3:4', '3:4 portrait', 3, 4], ['9:16', '9:16 story', 9, 16], ['5:4', '5:4 landscape', 5, 4], ['4:3', '4:3 landscape', 4, 3], ['3:2', '3:2 landscape', 3, 2], ['16:9', '16:9 landscape', 16, 9]];
const COUNTS = [14, 22, 32, 46, 64]; // spikes at each Density step

const DEF = () => ({
  fmt: '1:1', seed: 11, pal: 'emerald', inks: PALETTES[0].inks.slice(), paper: '#ebe7d6', dot: 6,
  c: { density: 0, height: 1.65, width: .78, point: .42, cover: 1, pos: 0 },
  view: { tilt: 14, size: 1 },
  anim: { motion: 'spin', loop: 12 },
});
const merge = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? merge(a[k], b[k]) : b[k]; return a; };
let S = DEF();
try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && raw.c) S = merge(DEF(), raw); } catch (e) { }
if (!Array.isArray(S.inks) || S.inks.length !== 5) S.inks = DEF().inks;
const getP = k => k.split('.').reduce((o, p) => o[p], S);
const setP = (k, v) => { const ps = k.split('.'), last = ps.pop(); ps.reduce((o, p) => o[p], S)[last] = v; };
const status = m => $('st').textContent = m;

/* =================== history =================== */
const hist = [JSON.stringify(S)]; let hi = 0;
function commit() {
  const j = JSON.stringify(S); if (j === hist[hi]) return;
  hist.length = hi + 1; hist.push(j); hi++; if (hist.length > 80) { hist.shift(); hi--; } updHist();
  try { localStorage.setItem(KEY, j); } catch (e) { }
}
function restore(j) { S = merge(DEF(), JSON.parse(j)); geoDirty = true; syncUI(); try { localStorage.setItem(KEY, j); } catch (e) { } }
function updHist() { $('undo').disabled = hi <= 0; $('redo').disabled = hi >= hist.length - 1; }
$('undo').onclick = () => { if (hi > 0) { hi--; restore(hist[hi]); updHist(); } };
$('redo').onclick = () => { if (hi < hist.length - 1) { hi++; restore(hist[hi]); updHist(); } };

/* =================== the crystal =================== */
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const V = THREE.Vector3;
// a flat-shaded triangle list; each triangle is wound so its normal faces away from `ref` (or along `dir`)
function addTri(out, a, b, c, ref, dir) {
  const n = new V().subVectors(b, a).cross(new V().subVectors(c, a));
  const test = dir ? n.dot(dir) : n.dot(new V().addVectors(a, b).add(c).multiplyScalar(1 / 3).sub(ref));
  if (test < 0) out.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z); else out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}
function buildCrystal() {
  const c = S.c, N = COUNTS[clamp(Math.round(c.density), 0, 4)], r = rng(S.seed * 7919 + N * 31 + 7);
  const pos = [], K = 6, rc = .38, rb = 1.15 / Math.sqrt(N), d0 = rc * .5;
  // directions: an even Fibonacci spread, nudged a little so it doesn't look machine-made
  const spikes = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - 2 * (i + .5) / N, rad = Math.sqrt(1 - y * y), th = i * 2.399963 + (r() - .5) * .5;
    const a = new V(Math.cos(th) * rad, y, Math.sin(th) * rad).add(new V(r() - .5, r() - .5, r() - .5).multiplyScalar(.28 / Math.sqrt(N / 14))).normalize();
    spikes.push({ a, lf: .78 + .44 * r(), tw: r() * TAU, wf: .85 + .3 * r(), ord: r() });
  }
  // Coverage keeps a seeded share of them
  const keep = spikes.slice().sort((p, q) => p.ord - q.ord).slice(0, Math.round(N * clamp(c.cover, 0, 1)));
  let maxR = rc * 1.1;
  for (const s of keep) {
    const a = s.a, h = Math.abs(a.y) < .9 ? new V(0, 1, 0) : new V(1, 0, 0), u = new V().crossVectors(a, h).normalize(), v = new V().crossVectors(a, u);
    const Lt = rc + (.12 + 1.05 * c.height) * s.lf, len = Lt - d0, R0 = rb * s.wf, R1 = R0 * c.width;
    const tipLen = c.point * len * .5 * Math.min(1, c.width * 3 + .0001), ds = Lt - tipLen;
    const ring = (d, R) => Array.from({ length: K }, (_, k) => { const t = s.tw + k * TAU / K; return a.clone().multiplyScalar(d).addScaledVector(u, Math.cos(t) * R).addScaledVector(v, Math.sin(t) * R); });
    const B = ring(d0, R0), Sh = ring(ds, R1), tip = a.clone().multiplyScalar(Lt);
    for (let k = 0; k < K; k++) {
      const k1 = (k + 1) % K, ref = a.clone().multiplyScalar(a.dot(new V().addVectors(B[k], Sh[k1]).multiplyScalar(.5)));
      if (R1 > 1e-4) { addTri(pos, B[k], B[k1], Sh[k1], ref); addTri(pos, B[k], Sh[k1], Sh[k], ref); }
      else addTri(pos, B[k], B[k1], Sh[0], ref);
      if (R1 > 1e-4) { if (tipLen > 1e-4) addTri(pos, Sh[k], Sh[k1], tip, a.clone().multiplyScalar(ds)); else addTri(pos, Sh[k], Sh[k1], tip, null, a); }
    }
    maxR = Math.max(maxR, Lt);
  }
  // core: a jittered icosahedron, so the middle reads as a cut gem
  const ico = new THREE.IcosahedronGeometry(rc, 1), p = ico.attributes.position, jit = new Map();
  for (let i = 0; i < p.count; i++) {
    const kq = [p.getX(i), p.getY(i), p.getZ(i)].map(x => x.toFixed(4)).join();
    if (!jit.has(kq)) jit.set(kq, .82 + .3 * r());
    p.setXYZ(i, p.getX(i) * jit.get(kq), p.getY(i) * jit.get(kq), p.getZ(i) * jit.get(kq));
  }
  const O = new V();
  for (let i = 0; i < p.count; i += 3) addTri(pos, new V().fromBufferAttribute(p, i), new V().fromBufferAttribute(p, i + 1), new V().fromBufferAttribute(p, i + 2), O);
  ico.dispose();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  g.userData.maxR = maxR; return g;
}

/* =================== renderer and halftone shader =================== */
const cv = $('cv');
let renderer = null;
try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true, alpha: false }); }
catch (e) { status('This browser could not start WebGL, so the crystal cannot be drawn.'); }
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, .1, 50), spin = new THREE.Group(), pose = new THREE.Group();
camera.position.set(0, 0, 7.4); scene.add(pose); pose.add(spin);
const U = {
  uInk: { value: [0, 1, 2, 3, 4].map(() => new THREE.Color()) }, uPitch: { value: 5 }, uOff: { value: new THREE.Vector2() },
  uL: { value: new V(-.45, .62, .64).normalize() }, uG: { value: new V(.55, .75, .2).normalize() }, uMaxR: { value: 1 },
};
const mat = new THREE.ShaderMaterial({
  uniforms: U,
  vertexShader: `varying vec3 vN; varying vec3 vW; varying float vR; uniform float uMaxR;
    void main(){ vR = length(position) / uMaxR; vN = normalize(normalMatrix * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `precision highp float;
    uniform vec3 uInk[5]; uniform float uPitch; uniform vec2 uOff; uniform vec3 uL; uniform vec3 uG;
    varying vec3 vN; varying vec3 vW; varying float vR;
    float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main(){
      vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
      // light on the face, plus a soft sweep across the whole crystal so every face carries a gradient
      float lam = max(dot(n, uL), 0.), sweep = clamp(.5 + .42 * dot(vW, uG), 0., 1.), rim = pow(1. - abs(n.z), 3.);
      float t = clamp(-.2 + .7 * lam + .36 * sweep + .34 * smoothstep(.1, 1., vR) - .08 * rim, 0., .999) * 4.;
      vec2 px = gl_FragCoord.xy + uOff;
      if (uPitch > 0.) t += (h21(floor(px / max(1., uPitch * .5))) - .5) * .06;
      t = clamp(t, 0., 3.999);
      float i = floor(t), f = t - i;
      vec3 a = uInk[0], b = uInk[1];
      if (i > .5) { a = uInk[1]; b = uInk[2]; } if (i > 1.5) { a = uInk[2]; b = uInk[3]; } if (i > 2.5) { a = uInk[3]; b = uInk[4]; }
      float m = f;
      if (uPitch > 0.) {
        // a 45° screen of round dots: small dots of the next ink grow, merge into a checker, then close up
        vec2 q = mat2(.7071, -.7071, .7071, .7071) * px / uPitch;
        float pat = .5 + .25 * (cos(6.2831853 * q.x) + cos(6.2831853 * q.y)), w = 1.6 / uPitch;
        m = smoothstep(pat - w, pat + w, f);
      }
      gl_FragColor = vec4(mix(a, b, m), 1.);
      #include <colorspace_fragment>
    }`,
});
const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); spin.add(mesh);
let geoDirty = true;
function updGeo() { if (!geoDirty) return; mesh.geometry.dispose(); mesh.geometry = buildCrystal(); geoDirty = false; }

function fmtRatio() { const f = FORMATS.find(x => x[0] === S.fmt) || FORMATS[0]; return f[2] / f[3]; }
function docSize(long) { const r = fmtRatio(); return r >= 1 ? [long, Math.round(long / r)] : [Math.round(long * r), long]; }

// poses the crystal at time t (seconds) and fits the camera to the picture's shape
function place(W, H, t) {
  updGeo();
  const L = S.anim.loop, ph = S.anim.motion === 'still' ? 0 : (t / L) % 1, mR = mesh.geometry.userData.maxR || 1;
  const fit = 1.75 / mR * S.view.size; U.uMaxR.value = mR;
  spin.scale.setScalar(fit);
  spin.rotation.set(0, S.c.pos * Math.PI / 180 + ph * TAU, 0);
  pose.rotation.set(S.view.tilt * Math.PI / 180 + (S.anim.motion === 'tumble' ? Math.sin(ph * TAU) * .45 : 0), 0, S.anim.motion === 'tumble' ? Math.sin(ph * TAU * 2) * .12 : 0);
  const r = W / H; camera.aspect = r;
  // keep the crystal the same size against the short edge
  camera.fov = r >= 1 ? 30 : 2 * Math.atan(Math.tan(15 * Math.PI / 180) / r) * 180 / Math.PI;
  camera.updateProjectionMatrix();
  S.inks.forEach((h, i) => U.uInk.value[i].set(h));
  U.uPitch.value = S.dot ? S.dot * Math.max(W, H) / BASE : 0;
  renderer.setClearColor(S.paper, 1);
}

/* =================== preview =================== */
let prevW = 0, prevH = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, T = 0, lastNow = performance.now(), needDraw = true, recording = null;
function previewSize() {
  const fr = $('frame').getBoundingClientRect(), r = fmtRatio(), dpr = Math.min(2, devicePixelRatio || 1);
  let w = fr.width, h = w / r; if (h > fr.height) { h = fr.height; w = h * r; }
  cv.style.width = Math.round(w) + 'px'; cv.style.height = Math.round(h) + 'px';
  return docSize(Math.min(1800, Math.round(Math.max(w, h) * dpr)));
}
function drawPreview() {
  if (!renderer) return;
  const [W, H] = recording ? recording.size : previewSize();
  if (W !== prevW || H !== prevH) { renderer.setSize(W, H, false); prevW = W; prevH = H; }
  camera.clearViewOffset(); U.uOff.value.set(0, 0);
  place(W, H, T); renderer.render(scene, camera);
}
function frame(now) {
  const dt = Math.min(.1, (now - lastNow) / 1000); lastNow = now;
  if (recording) { T = recording.from + (now - recording.t0) / 1000; needDraw = true; }
  else if (playing && S.anim.motion !== 'still') { T += dt; needDraw = true; }
  if (needDraw) { drawPreview(); needDraw = false; }
  if (recording && recording.tick) recording.tick(T - recording.from);
  requestAnimationFrame(frame);
}
new ResizeObserver(() => { needDraw = true; }).observe($('frame'));
const redraw = () => { needDraw = true; };

/* =================== export: PNG, rendered tile by tile at full size =================== */
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAXPIX = isIOS ? 16.7e6 : 268e6;
function exportSizes() {
  const list = [[1500, 'Small'], [2400, 'Medium'], [3600, 'Large'], [5000, 'Print'], [6000, 'Poster'], [8000, 'Huge']];
  return list.map(([L, n]) => { let [w, h] = docSize(L); const big = w * h > MAXPIX; if (big) { const k = Math.sqrt(MAXPIX / (w * h)); w = Math.floor(w * k); h = Math.floor(h * k); } return { w, h, label: `${n} · ${w} × ${h}${big ? ' (device limit)' : ''}` }; }).filter((s, i, a) => a.findIndex(o => o.w === s.w) === i);
}
function fillSizes() {
  const keep = $('size').value; $('size').innerHTML = exportSizes().map(s => `<option value="${s.w}x${s.h}">${s.label}</option>`).join(''); if ([...$('size').options].some(o => o.value === keep)) $('size').value = keep; else $('size').selectedIndex = 2;
  const vk = $('vsize').value, r = fmtRatio(), vs = [720, 1080, 2160].map(sh => { let w, h; if (r >= 1) { h = sh; w = Math.round(sh * r / 2) * 2; } else { w = sh; h = Math.round(sh / r / 2) * 2; } return { w, h, label: `${sh === 2160 ? '4K' : sh + 'p'} · ${w} × ${h}` }; });
  $('vsize').innerHTML = vs.map(s => `<option value="${s.w}x${s.h}">${s.label}</option>`).join(''); if ([...$('vsize').options].some(o => o.value === vk)) $('vsize').value = vk; else $('vsize').selectedIndex = 1;
}
function busy(b, on, label) { if (on) { b.dataset.label ??= b.textContent; b.textContent = label; b.classList.add('busy'); b.disabled = true; } else { b.textContent = b.dataset.label; b.classList.remove('busy'); b.disabled = false; b.style.removeProperty('--p'); } }
let exporting = false;
async function doExport() {
  if (exporting || !renderer || recording) return; exporting = true; const btn = $('dl');
  const [W, H] = $('size').value.split('x').map(Number);
  busy(btn, true, 'Rendering…'); status(`Rendering ${W} × ${H}…`);
  await new Promise(r => setTimeout(r, 30));
  try {
    const out = document.createElement('canvas'); out.width = W; out.height = H; const octx = out.getContext('2d');
    const TS = Math.min(2048, renderer.capabilities.maxRenderbufferSize || 2048), nx = Math.ceil(W / TS), ny = Math.ceil(H / TS); let done = 0;
    place(W, H, T);
    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
      const x0 = tx * TS, y0 = ty * TS, w = Math.min(TS, W - x0), h = Math.min(TS, H - y0);
      renderer.setSize(w, h, false); camera.setViewOffset(W, H, x0, y0, w, h); U.uOff.value.set(x0, H - y0 - h);
      renderer.render(scene, camera); octx.drawImage(cv, 0, 0, w, h, x0, y0, w, h);
      done++; btn.style.setProperty('--p', Math.round(done / (nx * ny) * 100) + '%'); btn.textContent = `Rendering ${Math.round(done / (nx * ny) * 100)}%`; await new Promise(r => setTimeout(r, 0));
    }
    camera.clearViewOffset(); prevW = 0; needDraw = true;
    btn.textContent = 'Saving…'; status('Encoding the PNG…');
    const blob = await new Promise(r => out.toBlob(r, 'image/png')); if (!blob) throw new Error('The browser could not encode an image this large. Try a smaller size.');
    out.width = out.height = 1;
    await offer(await withDpi(blob, 300), `shard-${S.pal}-${W}x${H}.png`);
  } catch (e) { status(e.message || 'Could not export.'); camera.clearViewOffset(); prevW = 0; needDraw = true; }
  busy(btn, false); exporting = false;
}
$('dl').onclick = doExport;

/* =================== export: video, recorded in real time at the chosen size =================== */
$('vid').onclick = () => {
  if (recording || exporting || !renderer) return;
  if (!window.MediaRecorder || !cv.captureStream) { status('Video recording is not supported in this browser.'); return; }
  if (S.anim.motion === 'still') { S.anim.motion = 'spin'; syncUI(); commit(); }
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'], mime = types.find(x => MediaRecorder.isTypeSupported(x)) || '';
  const ext = mime.includes('mp4') ? 'mp4' : 'webm', L = S.anim.loop, v = $('vlen').value, dur = v === 'loop' ? L : v === '2' ? L * 2 : Math.max(L, Math.round(+v / L) * L);
  const [W, H] = $('vsize').value.split('x').map(Number);
  const chunks = [], rec = new MediaRecorder(cv.captureStream(30), { mimeType: mime || undefined, videoBitsPerSecond: W * H > 4e6 ? 45e6 : 20e6 });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const btn = $('vid'); busy(btn, true, 'Recording…'); $('dl').disabled = true;
  rec.onstop = () => { const b = new Blob(chunks, { type: mime || 'video/webm' }); recording = null; prevW = 0; needDraw = true; busy(btn, false); $('dl').disabled = false; offer(b, `shard-${S.pal}-${W}x${H}.${ext}`); };
  // recording starts from the top of the loop, so the file loops cleanly
  recording = { size: [W, H], from: 0, t0: performance.now(), tick: t => { btn.style.setProperty('--p', Math.min(100, t / dur * 100).toFixed(1) + '%'); btn.textContent = `Recording ${Math.min(t, dur).toFixed(0)} / ${dur.toFixed(0)} s`; if (t >= dur && rec.state === 'recording') { recording.tick = null; rec.stop(); } } };
  status(`Recording ${dur} s at ${W} × ${H}. Keep this tab in front.`);
  rec.start(250);
};

/* =================== saving files =================== */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
async function withDpi(blob, dpi) {
  const b = new Uint8Array(await blob.arrayBuffer()), ppm = Math.round(dpi / .0254), ch = new Uint8Array(21), dv = new DataView(ch.buffer);
  dv.setUint32(0, 9); ch.set([112, 72, 89, 115], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); ch[16] = 1;
  let c = 0xffffffff; for (let i = 4; i < 17; i++) c = CRC[(c ^ ch[i]) & 255] ^ (c >>> 8); dv.setUint32(17, (c ^ 0xffffffff) >>> 0);
  return new Blob([b.subarray(0, 33), ch, b.subarray(33)], { type: 'image/png' });
}
let dl = null;
(async () => { if (window.claude && claude.use) { try { dl = await claude.use('downloads'); } catch (e) { dl = null; } } })();
function shareCard(blob, name, fallback) {
  const isVid = /^video\//.test(blob.type), file = new File([blob], name, { type: blob.type });
  const canFiles = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
  document.getElementById('shareCard')?.remove();
  const mb = (blob.size / 1048576).toFixed(1), c = document.createElement('div'); c.id = 'shareCard'; c.className = 'card card-border bg-base-200 shadow-xl'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Save your file');
  c.innerHTML = `<div class="sc-t">${isVid ? 'Video' : 'Image'} ready <span>${mb} MB</span></div><div class="sc-b"><button class="btn btn-sm btn-primary pri" id="scPhotos">Save to Photos</button><button class="btn btn-sm" id="scFile">Save as file</button><button class="btn btn-sm" id="scX" aria-label="Close">✕</button></div><p class="sc-h">${canFiles ? `In the share sheet, tap <b>Save ${isVid ? 'Video' : 'Image'}</b>.` : 'Press and hold the picture, then tap Save to Photos.'}</p>`;
  document.body.appendChild(c);
  const viewer = () => { const url = URL.createObjectURL(blob), v = document.createElement('div'); v.id = 'photoView'; v.innerHTML = `<p>Press and hold, then tap <b>Save to Photos</b>.</p>${isVid ? `<video src="${url}" controls playsinline loop style="max-width:100%;max-height:70vh"></video>` : `<img alt="Your image" src="${url}">`}<button class="btn btn-sm" id="pvX">Done</button>`; document.body.appendChild(v); v.querySelector('#pvX').onclick = () => { v.remove(); URL.revokeObjectURL(url); }; };
  c.querySelector('#scPhotos').onclick = async () => { if (canFiles) { try { await navigator.share({ files: [file] }); status('Shared ' + name); c.remove(); return; } catch (e) { if (e && e.name === 'AbortError') return; } } c.remove(); viewer(); };
  c.querySelector('#scFile').onclick = () => { c.remove(); fallback(); };
  c.querySelector('#scX').onclick = () => c.remove();
  status((isVid ? 'Video' : 'Image') + ' ready.'); return true;
}
async function offer(blob, name) { if (matchMedia('(pointer: coarse)').matches && shareCard(blob, name, () => offerFile(blob, name))) return; return offerFile(blob, name); }
async function offerFile(blob, name) {
  if (dl) { try { await dl.save({ filename: name, data: blob }); status('Saved ' + name); } catch (e) { status(e && e.code === 'declined' ? 'Save cancelled.' : 'Could not save: ' + (e && e.message || e)); } return; }
  if (!window.claude) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); status('Downloaded ' + name); return; }
  status('Saving files is not available in this view. Open the artifact on claude.ai to save.');
}

/* =================== panel =================== */
const fmtN = (d = 0, s = '') => v => (+v).toFixed(d) + s, pct = v => Math.round(v * 100) + '%';
const ROWS = {
  shapeRows: [['c.density', 'Density', 0, 4, 1, fmtN(0)], ['c.height', 'Height', 0, 2, .01, pct], ['c.width', 'Width', 0, 1, .01, pct], ['c.point', 'Point size', 0, 1, .01, pct], ['c.cover', 'Coverage', 0, 1, .01, pct], ['c.pos', 'Position', 0, 360, 1, fmtN(0, '°')]],
  animRows: [['anim.loop', 'Loop length', 3, 30, .5, fmtN(1, ' s')]],
  canvasRows: [['view.size', 'Crystal size', .5, 1.5, .01, pct], ['view.tilt', 'Tilt', -60, 60, 1, fmtN(0, '°')]],
};
const GEO_KEYS = /^c\.(density|height|width|point|cover)$/;
const FMTS = {};
for (const [box, rows] of Object.entries(ROWS)) $(box).innerHTML = rows.map(([k, l, mn, mx, st, f]) => { FMTS[k] = f; const id = 'r-' + k.replace('.', '-'); return `<div class="row"><label for="${id}">${l}</label><input class="range range-primary range-xs" type="range" id="${id}" data-k="${k}" min="${mn}" max="${mx}" step="${st}"><output></output></div>`; }).join('');
$('fmt').innerHTML = FORMATS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
$('pals').innerHTML = PALETTES.map(p => `<button class="pal" data-pal="${p.id}" title="${p.name}" aria-label="${p.name} palette" style="background:linear-gradient(90deg,${p.inks.map((c, i) => `${c} ${i * 20}% ${(i + 1) * 20}%`).join(',')})"></button>`).join('');
$('inks').innerHTML = [0, 1, 2, 3, 4].map(i => `<input type="color" data-ink="${i}" aria-label="${['Shadow', 'Dark', 'Mid', 'Light', 'Highlight'][i]} ink">`).join('');
$('papers').innerHTML = PAPERS.map(([n, c]) => `<button data-paper="${c}" title="${n}" aria-label="${n} paper" style="background:${c};--c:${c}"></button>`).join('');
const ANIM_NOTES = { still: 'The crystal holds still. Drag it to turn it.', spin: 'The crystal turns once round per loop.', tumble: 'The crystal turns once per loop and rocks back and forth as it goes.' };
function syncUI() {
  document.querySelectorAll('#panel input[type=range][data-k]').forEach(el => { const v = getP(el.dataset.k); if (+el.value !== v) el.value = v; el.closest('.row').querySelector('output').textContent = FMTS[el.dataset.k](v); });
  document.querySelectorAll('#panel select[data-k]').forEach(el => el.value = getP(el.dataset.k));
  document.querySelectorAll('.seg[data-k]').forEach(sg => { const v = String(getP(sg.dataset.k)); sg.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); }); });
  $('pals').querySelectorAll('button').forEach(b => { const on = b.dataset.pal === S.pal; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  document.querySelectorAll('[data-ink]').forEach(el => el.value = S.inks[+el.dataset.ink]);
  $('papers').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.paper === S.paper)); $('paperPick').value = S.paper;
  $('palName').textContent = (PALETTES.find(p => p.id === S.pal) || { name: 'Custom' }).name;
  $('animName').textContent = S.anim.motion[0].toUpperCase() + S.anim.motion.slice(1);
  $('animNote').textContent = ANIM_NOTES[S.anim.motion];
  $('play').textContent = playing ? 'Pause' : 'Play'; $('play').setAttribute('aria-pressed', !playing);
  fillSizes(); redraw();
}
const panel = $('panel');
panel.addEventListener('input', e => {
  const el = e.target;
  if (el.matches('input[type=range][data-k]')) { const k = el.dataset.k; setP(k, +el.value); el.closest('.row').querySelector('output').textContent = FMTS[k](+el.value); if (GEO_KEYS.test(k)) geoDirty = true; redraw(); return; }
  if (el.dataset.ink) { S.inks[+el.dataset.ink] = el.value; S.pal = 'custom'; $('palName').textContent = 'Custom'; $('pals').querySelectorAll('button').forEach(b => b.classList.remove('on')); redraw(); return; }
  if (el.id === 'paperPick') { S.paper = el.value; $('papers').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.paper === S.paper)); redraw(); return; }
});
panel.addEventListener('change', e => {
  const el = e.target;
  if (el.matches('select[data-k]')) { setP(el.dataset.k, el.value); prevW = 0; syncUI(); }
  commit();
});
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const sg = b.closest('.seg[data-k]');
  if (sg) { const k = sg.dataset.k, v = k === 'dot' ? +b.dataset.v : b.dataset.v; setP(k, v); if (k === 'anim.motion' && v !== 'still' && !playing) playing = true; syncUI(); commit(); return; }
  if (b.dataset.pal) { const p = PALETTES.find(x => x.id === b.dataset.pal); S.pal = p.id; S.inks = p.inks.slice(); syncUI(); commit(); status(p.name + ' inks.'); return; }
  if (b.dataset.paper) { S.paper = b.dataset.paper; syncUI(); commit(); return; }
});
$('play').onclick = () => { playing = !playing; if (playing && S.anim.motion === 'still') S.anim.motion = 'spin'; syncUI(); commit(); };
$('reseed').onclick = () => { S.seed = (S.seed * 48271 + 11) % 2147483647 % 997; geoDirty = true; redraw(); commit(); status('A new variation of the crystal.'); };
$('resetShape').onclick = () => { S.c = DEF().c; geoDirty = true; syncUI(); commit(); status('Back to the starting crystal.'); };
$('hide').onclick = () => { document.body.classList.add('nopanel'); setTimeout(redraw, 300); };
$('show').onclick = () => { document.body.classList.remove('nopanel'); setTimeout(redraw, 300); };
document.addEventListener('keydown', e => {
  if (e.target.matches('input[type=text],textarea,select,input[type=number]')) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); $('redo').click(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'h' || e.key === 'H') (document.body.classList.contains('nopanel') ? $('show') : $('hide')).click();
  if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); $('play').click(); }
});
// drag across turns the crystal (Position); drag up and down tilts it
let drag = null;
cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, pos: S.c.pos, tilt: S.view.tilt }; cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); });
cv.addEventListener('pointermove', e => {
  if (!drag) return; const r = cv.getBoundingClientRect();
  S.c.pos = ((Math.round(drag.pos + (e.clientX - drag.x) / r.width * 360) % 360) + 360) % 360;
  S.view.tilt = clamp(Math.round(drag.tilt + (e.clientY - drag.y) / r.height * 120), -60, 60);
  ['c.pos', 'view.tilt'].forEach(k => { const el = $('r-' + k.replace('.', '-')); el.value = getP(k); el.closest('.row').querySelector('output').textContent = FMTS[k](getP(k)); });
  redraw();
});
const endDrag = () => { if (!drag) return; drag = null; cv.classList.remove('drag'); commit(); };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);

/* =================== start =================== */
syncUI(); updHist();
requestAnimationFrame(frame);
window.__shard = { get S() { return S; }, set T(v) { T = v; needDraw = true; }, draw: drawPreview, rebuild() { geoDirty = true; syncUI(); } };
