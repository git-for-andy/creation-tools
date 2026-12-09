'use strict';
/* Tube: analogue video and CRT emulation for an image, a video or a generator, with a title on top.
   The picture goes through the same chain a real signal does, at a real line count:
     source + titler -> mixer (feedback, Rorschach generator, Chroma Crusher, WJ-AVE5 effects)
     -> composite encode (Y + U/V on a colour subcarrier, PAL V-switch) -> channel (noise, sync, circuit bend)
     -> decode (luma filter and trap, chroma demodulation, PAL delay line) -> phosphor persistence
     -> screen: beams per gun with convergence, scanline beam profile, mask or pixel shape, glow, halation.
   The signal runs at its own line count and frame rate (25 or 30 frames a second); only the screen is drawn at
   the output size, so a 8000 px export shows the same picture as the preview with sharper scanlines and mask. */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const BASE = 1200;

/* =================== data =================== */
// CRT, terminal and pixel faces first, then display faces
const FONTS = [['Archivo Black', '400', 'Display'], ['VT323', '400', 'CRT and pixel'], ['Sixtyfour', '400', 'CRT and pixel'], ['Workbench', '400', 'CRT and pixel'], ['Press Start 2P', '400', 'CRT and pixel'], ['Silkscreen', '400', 'CRT and pixel'], ['Jersey 10', '400', 'CRT and pixel'], ['Pixelify Sans', '600', 'CRT and pixel'], ['Tiny5', '400', 'CRT and pixel'], ['Micro 5', '400', 'CRT and pixel'], ['Doto', '900', 'CRT and pixel'], ['Share Tech Mono', '400', 'CRT and pixel'], ['Major Mono Display', '400', 'CRT and pixel'], ['Monoton', '400', 'Display'], ['Bebas Neue', '400', 'Display'], ['Instrument Serif', '400', 'Display'], ['Space Grotesk', '700', 'Display'], ['JetBrains Mono', '800', 'Display'], ['Allo', '800', 'Display']];
const FORMATS = [['4:3', '4:3 television', 4, 3], ['16:9', '16:9 widescreen', 16, 9], ['1:1', 'Square', 1, 1], ['4:5', '4:5 portrait', 4, 5], ['9:16', '9:16 story', 9, 16], ['3:2', '3:2 landscape', 3, 2], ['src', 'Match the source', 0, 0]];
const SAMPLES = [
  { id: 'orb', name: 'Moon', css: 'radial-gradient(circle at 50% 42%,#fff 22%,#0b0a10 24%),#0b0a10' },
  { id: 'bars', name: 'Colour bars', css: 'linear-gradient(90deg,#bfbfbf 0 14%,#bfbf00 14% 28%,#00bfbf 28% 42%,#00bf00 42% 56%,#bf00bf 56% 70%,#bf0000 70% 84%,#0000bf 84%)' },
  { id: 'sunset', name: 'Sunset', css: 'radial-gradient(circle at 30% 30%,#ff5a1f,transparent 60%),radial-gradient(circle at 70% 70%,#ff2d8a,#1a0f3d 70%)' },
  { id: 'grid', name: 'Grid', css: 'repeating-linear-gradient(90deg,#ddd 0 2px,transparent 2px 8px),repeating-linear-gradient(0deg,#ddd 0 2px,#222 2px 8px)' },
  { id: 'bands', name: 'Neon bands', css: 'linear-gradient(180deg,#000 0 40%,#ff3c1e 40% 50%,#000 50% 51%,#ffe128 51% 57%,#000 57% 58%,#3c6eff 58% 68%,#000 68%)' },
  { id: 'neon', name: 'Neon', css: 'radial-gradient(circle at 30% 35%,#29ff9a,transparent 55%),radial-gradient(circle at 70% 60%,#b14dff,#05060d 70%)' },
];
const PALS = {
  magenta: ['#000000', '#3d0018', '#c3124a', '#ff58a8', '#fff2f8'],
  heat: ['#000000', '#5a0000', '#ff3b00', '#ffd400', '#ffffff'],
  acid: ['#000000', '#003d1a', '#21ff5a', '#e9ff3a', '#ffffff'],
  ice: ['#00010a', '#08206e', '#1e8bff', '#7ff5ff', '#ffffff'],
  violet: ['#05000d', '#2a0a6b', '#7a3dff', '#ff7ae0', '#fff6ff'],
  green: ['#000000', '#00200c', '#0a8a3a', '#5cff8f', '#eaffef'],
  amber: ['#000000', '#2a1200', '#a85a00', '#ffb02e', '#fff4dc'],
};
const PAL_NAMES = { magenta: 'Magenta', heat: 'Heat', acid: 'Acid', ice: 'Ice', violet: 'Violet', green: 'Green phosphor', amber: 'Amber' };
const TCOLS = [['White', '#ffffff'], ['Yellow', '#ffe14a'], ['Cyan', '#5ff2ff'], ['Magenta', '#ff4fd8'], ['Green', '#4dff7a'], ['Black', '#111111']];
const MASKS = { none: 0, grille: 1, shadow: 2, slot: 3, plasma: 4, led: 5 };
// screen looks: what the panel's Screen section sets
const LOOKS = {
  crt: { name: 'Consumer CRT', mask: 'slot', maskAmt: .55, pitch: 340, scan: .6, sharp: .45, curve: .35, vign: .35, black: .03, flicker: .04, grain: .05, film: false },
  pvm: { name: 'Sony PVM', mask: 'grille', maskAmt: .5, pitch: 560, scan: .8, sharp: .85, curve: .06, vign: .12, black: .01, flicker: 0, grain: .02, film: false },
  arcade: { name: 'Arcade', mask: 'shadow', maskAmt: .6, pitch: 260, scan: .85, sharp: .6, curve: .5, vign: .4, black: .02, flicker: .03, grain: .04, film: false },
  plasma: { name: 'Plasma', mask: 'plasma', maskAmt: .75, pitch: 200, scan: 0, sharp: .9, curve: 0, vign: .06, black: .02, flicker: 0, grain: .02, film: false },
  led: { name: 'LED wall', mask: 'led', maskAmt: 1, pitch: 128, scan: 0, sharp: 1, curve: 0, vign: 0, black: 0, flicker: 0, grain: 0, film: false },
  film: { name: 'Film screen', mask: 'none', maskAmt: 0, pitch: 340, scan: 0, sharp: .3, curve: .12, vign: .6, black: .05, flicker: .18, grain: .35, film: true },
  flat: { name: 'No screen', mask: 'none', maskAmt: 0, pitch: 340, scan: 0, sharp: .6, curve: 0, vign: 0, black: 0, flicker: 0, grain: 0, film: false },
};
const lookSet = id => { const { name, ...r } = LOOKS[id]; return { look: id, ...r }; };

const DEF = () => ({
  fmt: '4:3', preset: 'broadcast',
  src: { sample: 'orb', fit: 'fill', zoom: 1, x: 0, y: 0, bright: 0, contrast: 1, sat: 1 },
  txt: { show: true, text: 'PAL', font: 'Archivo Black', color: '#ffffff', edge: 'shadow', scroll: 'none', speed: .3, size: .26, track: .04, lead: .95, x: .5, y: .5 },
  mix: { fb: 'off', step: 1, amt: .9, zoom: .04, rot: 0, dx: 0, dy: 0, hue: 0, decay: .92, key: .12, mosaic: 0, paint: 0, strobe: 0, neg: false, mono: false, still: false },
  ror: { mode: 'off', mirror: 'none', scale: .5, speed: .3, detail: .5, ink: .5, soft: .12 },
  crush: { amt: 0, pal: 'magenta', bands: 6, cycle: 0, hold: 0 },
  sig: { std: 'pal', dec: 'delay', lines: 288, luma: .6, chroma: .4, cdelay: 1, sat: 1, hue: 0, phase: 0, trap: .7, ghost: 0, drift: 0, hum: 0 },
  bend: { amt: 0, thr: .6, drag: .5, warp: .5, fold: .5, bits: 0, stripes: 0 },
  noise: { snow: .08, wobble: .15, track: 0, head: .3, roll: 0, drop: .15, herr: 0 },
  scr: { ...lookSet('crt'), interlace: false, cellFlick: 0, cellVar: 0 },
  beam: { rx: .6, ry: 0, bx: -.6, by: 0, edge: .3 },
  glow: { glow: .35, hal: .25, radius: .5, persist: .25 },
  logo: { show: false, paint: 'solid', color: '#ffffff', bg: 'picture', size: .55, x: .5, y: .5, rot: 0, anim: 'still', loop: 9.2, bands: 'classic', bandH: 1, trail: .5, boost: .6 },
  flare: { amt: 0, h: .7, w: .12, fall: .55, core: .35, sat: 1.25, haze: .25, flick: .15 },
});
// presets set the effect chain and keep your source, title and canvas shape
const PRESETS = [
  { id: 'broadcast', name: 'Broadcast', set: {} },
  { id: 'handicam', name: 'Handicam', set: { src: { contrast: 1.1, sat: 1.1 }, sig: { luma: .4, chroma: .15, cdelay: 3, sat: 1.15, hue: .04, trap: .35, ghost: .25, drift: .15, hum: .12 }, noise: { snow: .18, wobble: .35, track: .25, head: .7, drop: .35 }, beam: { rx: 1.2, bx: -1, edge: .5 }, glow: { glow: .4, hal: .35, radius: .55, persist: .3 } } },
  { id: 'feedback', name: 'Feedback', set: { mix: { fb: 'key', step: 4, amt: 1, zoom: .03, rot: -1, dx: .03, dy: -.025, hue: .12, decay: .88, key: .1 }, sig: { chroma: .25, sat: 1.3, cdelay: 2 }, noise: { snow: .05, wobble: .1 }, scr: { curve: .45 }, glow: { glow: .5, hal: .45, radius: .6, persist: .2 } } },
  { id: 'tear', name: 'Tracking', set: { crush: { amt: .8, pal: 'magenta', bands: 6 }, bend: { amt: .6, thr: .55, drag: .7, warp: .25, fold: .2 }, sig: { chroma: .1, cdelay: 4, trap: .2 }, noise: { snow: .12, wobble: .6, track: .55, head: .8, drop: .5 }, scr: { mask: 'shadow', pitch: 300 } } },
  { id: 'bent', name: 'Bent', set: { bend: { amt: .85, thr: .55, drag: .25, warp: .7, fold: .4, bits: .15, stripes: .8 }, sig: { dec: 'simple', phase: .25, hue: -.08, sat: 1.8, trap: 0 }, noise: { snow: .1, herr: .3 }, glow: { glow: .5 } } },
  { id: 'pvm', name: 'Sony PVM', set: { sig: { lines: 576, luma: .9, chroma: .7, cdelay: 0, trap: .95 }, noise: { snow: .02, wobble: .03, head: 0, drop: 0 }, scr: lookSet('pvm'), beam: { rx: .2, bx: -.2, edge: .1 }, glow: { glow: .22, hal: .12, persist: .1 } } },
  { id: 'arcade', name: 'Arcade', set: { sig: { std: 'ntsc', lines: 240, luma: .75, chroma: .5, trap: .6 }, noise: { snow: .03, wobble: .05, head: 0, drop: 0 }, scr: lookSet('arcade'), glow: { glow: .55, hal: .3 } } },
  { id: 'rorschach', name: 'Rorschach', set: { ror: { mode: 'replace', scale: .45, speed: .35, detail: .6, ink: .5, soft: .1 }, mix: { fb: 'lighten', amt: .6, zoom: .02, decay: .82 }, sig: { sat: 0 }, glow: { glow: .45, persist: .35 } } },
  { id: 'crusher', name: 'Crusher', set: { crush: { amt: 1, pal: 'heat', bands: 5, cycle: .15, hold: .45 }, sig: { chroma: .2 } } },
  { id: 'mixer', name: 'AV mixer', set: { mix: { fb: 'add', amt: .45, zoom: -.03, decay: .8, hue: .1, paint: .55, strobe: .3 } } },
  { id: 'phosphor', name: 'Phosphor', set: { crush: { amt: 1, pal: 'green', bands: 16 }, scr: { mask: 'none', scan: .75 }, glow: { glow: .6, hal: .2, persist: .55 } } },
  { id: 'film', name: 'Film', set: { noise: { snow: .02, wobble: .05, head: 0, drop: 0 }, scr: lookSet('film'), glow: { glow: .3, hal: .5 } } },
  { id: 'plasma', name: 'Plasma', set: { sig: { lines: 480 }, noise: { snow: .02, head: 0, drop: 0 }, scr: lookSet('plasma') } },
  { id: 'flare', name: 'Neon flare', set: { sig: { luma: .7, chroma: .45, cdelay: .5, sat: 1.15, trap: .8 }, noise: { snow: .03, wobble: .06, head: 0, drop: .03 }, scr: { ...lookSet('crt'), look: 'custom', mask: 'slot', maskAmt: .7, pitch: 300, scan: .65, sharp: .55, curve: .15, vign: .3, black: .015, flicker: .05, grain: .04, cellFlick: .35, cellVar: .25 }, beam: { rx: .4, bx: -.4, edge: .2 }, glow: { glow: .25, hal: .15, radius: .4, persist: .3 }, flare: { amt: .8, h: .62, w: .5, fall: .6, core: .4, sat: 1.35, haze: .3, flick: .2 } } },
  { id: 'ledflare', name: 'LED flare', set: { sig: { luma: .7, chroma: .45, cdelay: .5, sat: 1.15, trap: .8, lines: 480 }, noise: { snow: .03, wobble: .06, head: 0, drop: .03 }, scr: { ...lookSet('crt'), look: 'custom', mask: 'led', maskAmt: .95, pitch: 165, scan: .3, sharp: .55, curve: .15, vign: .3, black: .015, flicker: .05, grain: .04, cellFlick: .45, cellVar: .3 }, beam: { rx: .4, bx: -.4, edge: .2 }, glow: { glow: .55, hal: .2, radius: .4, persist: .3 }, flare: { amt: 1, h: .72, w: .12, fall: .6, core: .7, sat: 1.35, haze: .3, flick: .2 } } },
  { id: 'led', name: 'LED wall', set: { noise: { snow: .02, head: 0, drop: 0 }, scr: lookSet('led'), glow: { glow: .6, hal: .2 } } },
];
const PRESET = Object.fromEntries(PRESETS.map(p => [p.id, p]));

const merge = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? merge(a[k], b[k]) : b[k]; return a; };
let S = DEF();
try { const raw = JSON.parse(localStorage.getItem('tube-v1') || 'null'); if (raw && raw.sig) S = merge(DEF(), raw); } catch (e) { }
const getP = k => k.split('.').reduce((o, p) => o[p], S);
const setP = (k, v) => { const ps = k.split('.'), last = ps.pop(); ps.reduce((o, p) => o[p], S)[last] = v; };

/* =================== history =================== */
const hist = [JSON.stringify(S)]; let hi = 0;
function commit() {
  const j = JSON.stringify(S); if (j === hist[hi]) return;
  hist.length = hi + 1; hist.push(j); hi++; if (hist.length > 80) { hist.shift(); hi--; } updHist();
  try { localStorage.setItem('tube-v1', j); } catch (e) { }
}
function restore(j) { S = merge(DEF(), JSON.parse(j)); srcDirty = true; syncUI(); try { localStorage.setItem('tube-v1', j); } catch (e) { } }
function updHist() { $('undo').disabled = hi <= 0; $('redo').disabled = hi >= hist.length - 1; }
$('undo').onclick = () => { if (hi > 0) { hi--; restore(hist[hi]); updHist(); } };
$('redo').onclick = () => { if (hi < hist.length - 1) { hi++; restore(hist[hi]); updHist(); } };
const status = m => $('st').textContent = m;

/* =================== source: sample, image or video, plus the title =================== */
let IMG = null, VID = null, srcName = 'Sample';
async function loadFile(file) {
  if (!file) return;
  if (/svg/.test(file.type) || /\.svg$/i.test(file.name || '')) { loadLogo(await file.text(), file.name || 'Logo'); return; }
  if (/^video\//.test(file.type) || /\.(mp4|mov|webm|m4v)$/i.test(file.name || '')) {
    const v = document.createElement('video'); v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
    v.src = URL.createObjectURL(file);
    try {
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('bad')); setTimeout(() => no(new Error('slow')), 15000); });
      if (VID) { VID.pause(); URL.revokeObjectURL(VID.src); }
      VID = v; IMG = null; srcName = file.name || 'Video'; if (playing) v.play().catch(() => { });
      S.src.sample = null; S.src.zoom = 1; S.src.x = 0; S.src.y = 0; srcDirty = true; syncUI(); $('vlen').value = 'clip'; commit(); status(`Video loaded: ${srcName} (${v.duration.toFixed(1)} s).`);
    } catch (e) { status('Could not open that video. Try an MP4 or WebM file.'); }
    return;
  }
  try {
    const bmp = await createImageBitmap(file); IMG = bmp; if (VID) { VID.pause(); URL.revokeObjectURL(VID.src); VID = null; }
    srcName = file.name || 'Pasted image';
    S.src.sample = null; S.src.zoom = 1; S.src.x = 0; S.src.y = 0; srcDirty = true; syncUI(); commit(); status('Image loaded: ' + srcName + '.');
  } catch (e) { status('Could not open that image.'); }
}
/* the logo: an SVG drawn into the source like the picture, so it runs through the whole chain */
const SAMPLE_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M60 3 17 57h29l-8 40 45-58H54z" fill="#fff"/></svg>';
let LOGO = null; // { img, w, h, name }
const logoCache = { key: '', c: null };
async function loadLogo(text, name, quiet) {
  try {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement;
    if (svg.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new Error('bad');
    let vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const UNITS = { mm: 3.7795, cm: 37.795, in: 96, pt: 4 / 3, pc: 16, px: 1, '': 1 };
    const len = v => { const m = /^\s*([\d.]+)\s*(mm|cm|in|pt|pc|px|)\s*$/i.exec(v || ''); return m ? parseFloat(m[1]) * UNITS[m[2].toLowerCase()] : NaN; };
    let w = len(svg.getAttribute('width')), h = len(svg.getAttribute('height'));
    if (vb.length !== 4 || vb.some(isNaN)) vb = null;
    if (!(w > 0 && h > 0)) { if (vb) { w = vb[2]; h = vb[3]; } else { w = h = 300; } }
    if (!vb) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
    const img = new Image(); img.src = url; await img.decode();
    if (LOGO) URL.revokeObjectURL(LOGO.img.src);
    LOGO = { img, w, h, name }; logoCache.key = '';
    try { localStorage.setItem('tube-logo', JSON.stringify({ name, text })); } catch (e) { }
    if (!quiet) { S.logo.show = true; S.txt.show = false; syncUI(); commit(); status('Logo loaded: ' + name + '.'); }
    else { syncUI(); }
  } catch (e) { if (!quiet) status('Could not open that SVG. Try saving it again as a plain SVG file.'); }
}
// draws the logo, filled with one colour if asked, at its real pixel size so edges stay clean
function drawLogo(c, W, H, pxScale, cx) {
  const L = S.logo; if (!L.show || !LOGO) return;
  const k = L.size * Math.min(W / LOGO.w, H / LOGO.h), w = LOGO.w * k, h = LOGO.h * k;
  const pw = Math.max(1, Math.round(w * pxScale)), ph = Math.max(1, Math.round(h * pxScale));
  let src = LOGO.img;
  if (L.paint === 'solid') {
    const key = [pw, ph, L.color, LOGO.img.src].join();
    if (logoCache.key !== key) {
      const t = logoCache.c || (logoCache.c = document.createElement('canvas')); t.width = pw; t.height = ph;
      const x = t.getContext('2d'); x.clearRect(0, 0, pw, ph); x.drawImage(LOGO.img, 0, 0, pw, ph);
      x.globalCompositeOperation = 'source-in'; x.fillStyle = L.color; x.fillRect(0, 0, pw, ph); x.globalCompositeOperation = 'source-over';
      logoCache.key = key;
    }
    src = logoCache.c;
  }
  c.save(); c.translate(cx ?? L.x * W, L.y * H); c.rotate(L.rot * Math.PI / 180); c.imageSmoothingQuality = 'high';
  c.drawImage(src, -w / 2, -h / 2, w, h); c.restore();
}
/* the sweep: colour bands race in, the logo flies in on them and settles, then the bands wipe across it and leave.
   Timed from a 9.2 s reference and stretched to the loop length; positions are fractions of the screen width. */
const BANDS = { classic: ['#d32b1a', '#d9942a', '#2d5bf3'], rainbow: ['#e0261b', '#f08a1c', '#f4d22a', '#3fb54a', '#2d5bf3'], logo: null };
let sweepBoost = 1;
function sweepAt(tau, lw) {
  const L = S.logo, restL = L.x - lw / 2, restR = restL + lw, gap = .013, margin = .05, ex = Math.exp, segs = [];
  let logoL = -2, clipL = -2;
  if (tau < 1.2) { const head = 1.06 * (1 - ex(-Math.max(0, tau - .15) / .12)); if (tau > .15) segs.push([-1, head]); }
  else if (tau < 6.1) {
    const r = restR * (1 - ex(-(tau - 1.2) / .57)); logoL = r - lw;
    const lead = r + .003 + .22 * Math.max(0, tau - 1.45); if (lead < 1.02) segs.push([lead, 2]);
    const tl = margin + .15 * ex(-Math.max(0, tau - 1.45) / .35), tr = logoL - gap; if (tr > tl) segs.push([tl, tr]);
  } else {
    const d = tau - 6.1, right = restL - gap + .024 * (ex(1.8 * d) - 1), left = margin + .012 * (ex(1.5 * Math.max(0, tau - 6)) - 1);
    logoL = restL; clipL = right + gap;
    const rr = right >= restR ? 2 : right; if (rr > left && left < 1.02) segs.push([left, rr]);
  }
  return { logoL, clipL, segs };
}
function drawSweepFrame(c, W, H, tau, pxScale, alpha) {
  const L = S.logo, k = L.size * Math.min(W / LOGO.w, H / LOGO.h), w = LOGO.w * k, h = LOGO.h * k, lw = w / W;
  const st = sweepAt(tau, lw), cy = L.y * H, cols = BANDS[L.bands] || [L.color], n = cols.length;
  const bh = h * L.bandH, unit = bh / (n * 48 + (n - 1) * 14), y0 = cy - bh / 2;
  c.globalAlpha = alpha;
  for (const [a, b] of st.segs) cols.forEach((col, i) => { c.fillStyle = col; c.fillRect(a * W, y0 + i * 62 * unit, (b - a) * W, 48 * unit); });
  if (st.logoL > -1.5 && st.logoL * W + w > 0) {
    c.save();
    if (st.clipL > -1.5) { c.beginPath(); c.rect(st.clipL * W, 0, W * 3, H); c.clip(); }
    drawLogo(c, W, H, pxScale, (st.logoL + lw / 2) * W);
    c.restore();
  }
  c.globalAlpha = 1;
}
function drawSweep(c, W, H, t, pxScale) {
  const L = S.logo, tau = ((t % L.loop) + L.loop) % L.loop * 9.2 / L.loop;
  // echoes: the frame a moment ago, fainter, so moving edges leave a stepped trail
  const ne = Math.round(L.trail * 5);
  for (let i = ne; i >= 1; i--) drawSweepFrame(c, W, H, Math.max(0, tau - i * .045), pxScale, .55 * Math.pow(.62, i - 1) * (.4 + L.trail * .6));
  drawSweepFrame(c, W, H, tau, pxScale, 1);
  // how fast things move now: the flare grows with it
  const k = L.size * Math.min(W / LOGO.w, H / LOGO.h), lw = LOGO.w * k / W, a = sweepAt(tau, lw), b = sweepAt(Math.max(0, tau - .05), lw);
  const ends = s => s.segs.flat().filter(v => v > -.5 && v < 1.5).concat(s.logoL > -1.5 ? [s.logoL] : [], s.clipL > -1.5 ? [s.clipL] : []);
  const ea = ends(a), eb = ends(b); let v = 0; for (let i = 0; i < Math.min(ea.length, eb.length); i++) v = Math.max(v, Math.abs(ea[i] - eb[i]) / .05);
  sweepBoost = 1 + L.boost * Math.min(2, v / .8);
}
const media = () => VID || IMG;
const mediaSize = () => VID ? [VID.videoWidth || 4, VID.videoHeight || 3] : IMG ? [IMG.width, IMG.height] : [4, 3];
function fmtRatio() {
  if (S.fmt === 'src') { const [w, h] = mediaSize(); return media() ? w / h : 4 / 3; }
  const f = FORMATS.find(x => x[0] === S.fmt) || FORMATS[0]; return f[2] / f[3];
}
function docSize(long) { const r = fmtRatio(); return r >= 1 ? [long, Math.round(long / r)] : [Math.round(long * r), long]; }
const fontCSS = (f, px) => `${(FONTS.find(x => x[0] === f) || FONTS[0])[1]} ${px}px "${f}"`;
// samples are drawn in a square-pixel design space W x H (H = 1000)
function drawSample(c, W, H, id) {
  if (id === 'bars') {
    const cols = ['#bfbfbf', '#bfbf00', '#00bfbf', '#00bf00', '#bf00bf', '#bf0000', '#0000bf', '#101010'];
    cols.forEach((k, i) => { c.fillStyle = k; c.fillRect(i * W / 8, 0, W / 8 + 1, H * .67); });
    for (let i = 0; i < 8; i++) { const v = Math.round(i / 7 * 235); c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(i * W / 8, H * .67, W / 8 + 1, H * .16); }
    const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); c.fillStyle = g; c.fillRect(0, H * .83, W, H * .17); return;
  }
  if (id === 'bands') {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    for (const [y, h, k] of [[.4, .1, '#ff3c1e'], [.51, .06, '#ffe128'], [.58, .1, '#3c6eff']]) { c.fillStyle = k; c.fillRect(0, y * H, W, h * H); }
    return;
  }
  if (id === 'grid') {
    c.fillStyle = '#1d1d1f'; c.fillRect(0, 0, W, H); c.strokeStyle = '#e8e8e8'; c.lineWidth = 4; const s = H / 10;
    for (let x = (W / 2) % s; x < W; x += s) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = s / 2; y < H; y += s) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    c.lineWidth = 8; c.beginPath(); c.arc(W / 2, H / 2, H * .4, 0, Math.PI * 2); c.stroke(); return;
  }
  if (id === 'sunset' || id === 'neon') {
    const blobs = id === 'sunset' ? ['#1a0f3d', ['#ff5a1f', .3, .3, .45], ['#ff2d8a', .72, .42, .4], ['#ffd23a', .45, .78, .35], ['#6a2bff', .85, .85, .4]] : ['#05060d', ['#29ff9a', .25, .35, .35], ['#1fd1ff', .7, .3, .35], ['#b14dff', .55, .75, .45]];
    c.fillStyle = blobs[0]; c.fillRect(0, 0, W, H); const m = Math.max(W, H);
    for (const [k, x, y, r] of blobs.slice(1)) { const g = c.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * m); g.addColorStop(0, k); g.addColorStop(.55, k + 'aa'); g.addColorStop(1, k + '00'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    return;
  }
  // moon over a horizon
  c.fillStyle = '#07060b'; c.fillRect(0, 0, W, H);
  const hz = H * .6, gr = c.createLinearGradient(0, hz, 0, H); gr.addColorStop(0, '#d0105a'); gr.addColorStop(.35, '#7a0a3c'); gr.addColorStop(1, '#14040e'); c.fillStyle = gr; c.fillRect(0, hz, W, H - hz);
  for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect((i * 0.6180339 % 1) * W, (i * 0.4142 % 1) * hz * .85, 3, 3); }
  const r = H * .2, cx = W / 2, cy = hz - r * .35, mg = c.createRadialGradient(cx - r * .35, cy - r * .35, r * .1, cx, cy, r);
  mg.addColorStop(0, '#ffffff'); mg.addColorStop(.7, '#f1ece4'); mg.addColorStop(1, '#8d8890');
  c.fillStyle = mg; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(7,6,11,.85)'; c.beginPath(); c.arc(cx + r * .55, cy + r * .1, r * .95, 0, Math.PI * 2); c.fill();
  c.fillStyle = gr; c.fillRect(0, hz, W, H - hz);
}
function drawPicture(c, W, H) {
  const m = media();
  if (!m) { drawSample(c, W, H, S.src.sample || 'orb'); return; }
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  const [iw, ih] = mediaSize(), k = (S.src.fit === 'fit' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih)) * S.src.zoom, w = iw * k, h = ih * k;
  c.imageSmoothingQuality = 'high'; try { c.drawImage(m, (W - w) / 2 + S.src.x * W, (H - h) / 2 + S.src.y * H, w, h); } catch (e) { }
}
function drawTitle(c, W, H, t) {
  const T = S.txt; if (!T.show || !T.text.trim()) return;
  const size = T.size * H, lines = T.text.split('\n'), lh = size * T.lead;
  c.font = fontCSS(T.font, size); c.textBaseline = 'middle'; c.textAlign = 'center';
  const hasLS = 'letterSpacing' in c; if (hasLS) c.letterSpacing = (T.track * size) + 'px';
  const widths = lines.map(l => c.measureText(l).width), bw = Math.max(...widths), bh = lh * lines.length;
  let cx = T.x * W, cy = T.y * H; const sp = .03 + T.speed * .4;
  if (T.scroll === 'roll') { const span = H + bh; cy = H + bh / 2 - ((t * sp * H) % span); }
  if (T.scroll === 'crawl') { const span = W + bw; cx = W + bw / 2 - ((t * sp * H) % span); }
  lines.forEach((l, i) => {
    const y = cy + (i - (lines.length - 1) / 2) * lh, x = cx;
    if (T.edge === 'box') { c.fillStyle = '#000'; c.fillRect(x - widths[i] / 2 - size * .2, y - lh / 2, widths[i] + size * .4, lh); }
    if (T.edge === 'shadow') { c.fillStyle = '#000'; c.fillText(l, x + size * .07, y + size * .07); }
    if (T.edge === 'outline') { c.strokeStyle = '#000'; c.lineWidth = size * .1; c.lineJoin = 'round'; c.strokeText(l, x, y); }
    c.fillStyle = T.color; c.fillText(l, x, y);
  });
  if (hasLS) c.letterSpacing = '0px';
}
const srcC = document.createElement('canvas'), srcX = srcC.getContext('2d');
function drawSource(t) {
  const [sw, sh] = sigSize(); if (srcC.width !== sw || srcC.height !== sh) { srcC.width = sw; srcC.height = sh; }
  const H = 1000, W = Math.round(H * fmtRatio());
  srcX.setTransform(sw / W, 0, 0, sh / H, 0, 0);
  if (S.logo.show && LOGO && S.logo.bg === 'black') { srcX.fillStyle = '#000'; srcX.fillRect(0, 0, W, H); } else drawPicture(srcX, W, H);
  sweepBoost = 1;
  if (S.logo.show && LOGO && S.logo.anim === 'sweep') drawSweep(srcX, W, H, t, Math.max(sw / W, sh / H)); else drawLogo(srcX, W, H, Math.max(sw / W, sh / H));
  drawTitle(srcX, W, H, t); srcX.setTransform(1, 0, 0, 1, 0, 0);
}

/* =================== shaders =================== */
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const LIB = `precision highp float;
const float PI=3.14159265;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 rgb2yuv(vec3 c){float y=luma(c);return vec3(y,.492*(c.b-y),.877*(c.r-y));}
vec3 yuv2rgb(vec3 y){return vec3(y.x+1.140*y.z,y.x-.395*y.y-.581*y.z,y.x+2.032*y.y);}
`;
// 1. mixer: source, Rorschach, AVE5 effects, Chroma Crusher and optical feedback, at signal resolution
const FS_MIX = LIB + `
uniform sampler2D uSrc,uPrev;uniform vec2 uSig;uniform float uT,uAsp;
uniform float uFb,uFbAmt,uZoom,uRot,uHue,uDecay,uKey;uniform vec2 uShift;
uniform float uMos,uPaint,uNeg,uMono;uniform vec3 uAdj;
uniform float uRor,uRScale,uRSpeed,uRDetail,uRInk,uRSoft,uMirror;
uniform float uCrush,uBands,uCycle,uHold;uniform vec3 uPal[5];
vec3 hueRot(vec3 c,float a){float y=dot(c,vec3(.299,.587,.114)),i=dot(c,vec3(.596,-.274,-.322)),q=dot(c,vec3(.211,-.523,.312));float ca=cos(a),sa=sin(a);vec2 iq=vec2(i*ca-q*sa,i*sa+q*ca);return vec3(y+.956*iq.x+.621*iq.y,y-.272*iq.x-.647*iq.y,y-1.106*iq.x+1.703*iq.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+17.1;a*=.5;}return s;}
float inkblot(vec2 uv){
  float sc=mix(2.,9.,uRScale);vec2 q=vec2(abs(uv.x-.5)*uAsp,uv.y-.5)*sc;float t=uT*mix(.04,.7,uRSpeed);
  vec2 w=vec2(fbm(q+vec2(t,0.)),fbm(q+vec2(5.2,1.3)-vec2(0.,t*.8)));
  float n=fbm(q+(w-.5)*mix(.6,4.5,uRDetail)+vec2(0.,t*.25));
  n+=.18*(1.-smoothstep(0.,.9,abs(uv.x-.5)*2.))-.09; // ink gathers at the fold
  return smoothstep(uRInk-uRSoft*.5-.002,uRInk+uRSoft*.5+.002,n);
}
vec3 src(vec2 uv){vec3 c=texture2D(uSrc,uv).rgb;c=(c-.5)*uAdj.y+.5+uAdj.x;return mix(vec3(luma(c)),c,uAdj.z);}
vec3 pal(float x){x=clamp(x,0.,1.)*4.;vec3 c=mix(uPal[0],uPal[1],clamp(x,0.,1.));c=mix(c,uPal[2],clamp(x-1.,0.,1.));c=mix(c,uPal[3],clamp(x-2.,0.,1.));return mix(c,uPal[4],clamp(x-3.,0.,1.));}
void main(){
  vec2 uv=gl_FragCoord.xy/uSig;
  if(uMirror==1.||uMirror==3.)uv.x=.5-abs(uv.x-.5);
  if(uMirror==2.||uMirror==3.)uv.y=.5-abs(uv.y-.5);
  vec2 su=uv;
  if(uMos>0.){vec2 n=vec2(uAsp,1.)*mix(110.,5.,sqrt(uMos));su=(floor(su*n)+.5)/n;}
  vec3 c=src(su);
  if(uRor>0.){float r=inkblot(uv);if(uRor==1.)c=vec3(r);else if(uRor==2.)c=1.-(1.-c)*(1.-r);else c*=r;}
  if(uPaint>0.){float lv=floor(mix(10.,2.,uPaint));c=floor(c*lv+.5)/lv;}
  if(uMono>.5)c=vec3(luma(c));
  if(uNeg>.5)c=1.-c;
  if(uCrush>0.){
    vec3 cc=c;
    if(uHold>0.){float n=mix(160.,10.,uHold)*uAsp;vec3 h=src(vec2((floor(su.x*n)+.5)/n,su.y));cc=yuv2rgb(vec3(rgb2yuv(c).x,rgb2yuv(h).yz*1.6));}
    float l=clamp(luma(cc)+length(rgb2yuv(cc).yz)*.35,0.,1.);
    float x=uBands>=16.?l:floor(l*uBands*.999)/(uBands-1.);
    if(uCycle>0.)x=1.-abs(fract(x*.5+uT*uCycle*.25)*2.-1.);
    c=mix(c,pal(x),uCrush);
  }
  if(uFb>0.){
    vec2 f=uv-.5;f.x*=uAsp;float a=uRot;f=mat2(cos(a),sin(a),-sin(a),cos(a))*f;f/=1.+uZoom;f.x/=uAsp;f+=.5-uShift;
    vec3 p=vec3(0.);if(f.x>0.&&f.x<1.&&f.y>0.&&f.y<1.)p=texture2D(uPrev,f).rgb;
    p=clamp(hueRot(p,uHue),0.,1.)*uDecay;
    vec3 o;
    if(uFb==1.)o=mix(p,c,smoothstep(uKey,uKey+.06,luma(c)));
    else if(uFb==2.)o=mix(c,p,.5);
    else if(uFb==3.)o=c+p*.85;
    else o=max(c,p);
    c=mix(c,o,uFbAmt);
  }
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`;
// 2. composite: encode to a single signal, damage it, decode it again
const FS_COMP = LIB + `
uniform sampler2D uMix,uPrevDec;uniform vec2 uSig;uniform float uT,uFrame,uSx;
uniform float uFsc,uLineAdv,uPalOn,uDelayLine;
uniform float uLumaS,uCStep,uCDelay,uSat,uHue,uPhase,uTrap,uGhost,uDrift,uHum;
uniform float uBend,uThr,uDrag,uWarp,uFold,uBits,uStripes;
uniform float uSnow,uWob,uTrack,uHead,uRoll,uDrop,uHerr,uPersist;
float rowB(float L){float s=0.;for(int i=0;i<6;i++)s+=luma(texture2D(uMix,vec2((float(i)+.5)/6.,(L+.5)/uSig.y)).rgb);return s/6.;}
float band(float L){float bc=fract(uT*.09)*uSig.y*1.5-uSig.y*.25;float d=(L-bc)/(uSig.y*.05);return exp(-d*d);}
float shiftFor(float L){
  float sh=uWob*((vnoise(vec2(L*.045,uT*2.3))-.5)*14.+(hash(vec2(L,uFrame))-.5)*2.2);
  sh+=uTrack*band(L)*((vnoise(vec2(L*.35,uT*9.))-.5)*90.+28.);
  sh+=uHead*smoothstep(uSig.y*.962,uSig.y,L)*(36.+(hash(vec2(L,uFrame*1.3))-.5)*30.);
  if(uBend>0.&&uDrag>0.)sh+=uBend*uDrag*smoothstep(uThr-.3,uThr+.15,rowB(L))*70.*(.55+.45*sin(L*.07+uT*1.7));
  return sh*uSx;
}
float phase(float x,float L){return 2.*PI*(uFsc*x+L*uLineAdv+uFrame*.5);}
float vsw(float L){return uPalOn>.5?(mod(L,2.)<1.?1.:-1.):1.;}
float comp(float x,float L,float Ls){
  vec2 uv=vec2((x+.5)/uSig.x,(Ls+.5)/uSig.y);
  vec3 c=texture2D(uMix,uv).rgb;
  if(uBend>0.&&uWarp>0.){float w=smoothstep(uThr,1.,luma(c));uv.x-=uBend*uWarp*w*(.012+.03*vnoise(vec2(Ls*.12,uT*3.)));c=texture2D(uMix,uv).rgb;}
  vec3 y=rgb2yuv(c);float ph=phase(x,L);
  float s=y.x+uSat*(y.y*sin(ph)+vsw(L)*y.z*cos(ph));
  if(uHerr>0.)s+=uHerr*.12*sin(2.*PI*(x*.031/uSx+L*.27-uT*1.7));
  if(uSnow>0.)s+=(hash(vec2(x*1.37+uFrame*7.31,L*.91+uFrame))-.5)*uSnow*.9;
  if(uBend>0.&&uFold>0.&&s>uThr){float o=s-uThr;s=uThr+o*(1.-uFold)-o*uFold*1.5;}
  if(uBits>0.){float q=exp2(mix(7.,1.6,uBits));s=floor(s*q+.5)/q;}
  return s;
}
vec2 demod(float xs,float L,float Ls){
  vec2 acc=vec2(0.);float w=0.;float sg=3.;
  for(int k=-6;k<=6;k++){float fk=float(k);float xk=xs+uCDelay+fk*uCStep;float s=comp(xk,L,Ls);float ph=phase(xk,L)+uPhase;float g=exp(-fk*fk/(2.*sg*sg));acc+=s*vec2(sin(ph),cos(ph)*vsw(L))*g;w+=g;}
  return 2.*acc/w;
}
void main(){
  float x=gl_FragCoord.x-.5,L=gl_FragCoord.y-.5,Ls=L;
  if(uRoll>0.){float vb=uSig.y*.08,off=mod(uT*uRoll*uSig.y*.5,uSig.y+vb);Ls=mod(L+off,uSig.y+vb);if(Ls>=uSig.y){gl_FragColor=vec4(0.,0.,0.,1.);return;}}
  float xs=x-shiftFor(Ls);
  // luma: low-passed composite
  float ys=0.,wy=0.;
  for(int k=-6;k<=6;k++){float fk=float(k);float g=exp(-fk*fk/(2.*uLumaS*uLumaS));ys+=comp(xs+fk,L,Ls)*g;wy+=g;}
  float Y=ys/wy;
  vec2 C=demod(xs,L,Ls);
  if(uDelayLine>.5&&L>0.)C=(C+demod(xs,L-1.,max(Ls-1.,0.)))*.5;
  // the luma filter lets part of the carrier through: the trap takes it back out (less trap = dot crawl)
  float ph0=phase(xs,L);float car=C.x*sin(ph0)+vsw(L)*C.y*cos(ph0);
  Y-=uTrap*exp(-2.*PI*PI*uLumaS*uLumaS*uFsc*uFsc)*car;
  if(uStripes>0.){float st=sin(2.*PI*(x*uFsc*.34/uSx+uT*.21));Y+=uStripes*(length(C)*2.2+.012)*st;C*=1.+uStripes*.9*st;}
  if(uGhost>0.)Y+=uGhost*.45*(comp(xs-16.*uSx,L,Ls)-.25);
  // tint, drift across rows, hum bar
  float hue=uHue*PI+uDrift*(sin(Ls*.021+uT*.9)*1.3+sin(uT*.37)*.8);
  C=mat2(cos(hue),sin(hue),-sin(hue),cos(hue))*C;
  Y*=1.+uHum*.38*sin(2.*PI*(Ls/uSig.y-uT*.23));
  vec3 rgb=yuv2rgb(vec3(Y,C));
  // dropouts: short white streaks on random lines
  if(uDrop>0.){float fr=floor(uFrame);float r=hash(vec2(Ls*1.13,fr));if(r<uDrop*.05){float x0=hash(vec2(Ls,fr+3.))*uSig.x,len=(15.+hash(vec2(Ls,fr+9.))*170.)*uSx,d=(x-x0)/len;if(d>0.&&d<1.)rgb=mix(rgb,vec3(.96),smoothstep(0.,.04,d)*(1.-smoothstep(.5,1.,d))*.92);}}
  float hb=smoothstep(uSig.y*.962,uSig.y,Ls);rgb+=uHead*hb*(hash(vec2(x,L+uFrame))-.5)*.7;
  if(uTrack>0.)rgb+=uTrack*band(Ls)*step(.94,hash(vec2(floor(x/3.),L+uFrame*3.)))*.8;
  vec3 prev=texture2D(uPrevDec,gl_FragCoord.xy/uSig).rgb;
  rgb=max(clamp(rgb,0.,1.),prev*uPersist);
  gl_FragColor=vec4(rgb,1.);
}`;
// 3. glow: a separable blur at low resolution
const FS_BLUR = LIB + `
uniform sampler2D uTex;uniform vec2 uRes,uDir;
void main(){vec2 uv=gl_FragCoord.xy/uRes;vec3 s=vec3(0.);float w=0.;for(int k=-6;k<=6;k++){float fk=float(k);float g=exp(-fk*fk/18.);s+=texture2D(uTex,uv+uDir*fk).rgb*g;w+=g;}gl_FragColor=vec4(s/w,1.);}`;
// 3b. flare: a tall, soft, coloured bloom, built as three blurred levels, each half the size of the last
const FS_FLARE = LIB + `
uniform sampler2D uTex;uniform vec2 uRes,uDir;uniform float uPre,uSat;
vec3 pre(vec3 c){c=pow(max(c,0.),vec3(2.2));float l=dot(c,vec3(.2126,.7152,.0722));return max(mix(vec3(l),c,uSat),0.);}
void main(){vec2 uv=gl_FragCoord.xy/uRes;vec3 s=vec3(0.);float w=0.;for(int k=-6;k<=6;k++){float fk=float(k);float g=exp(-fk*fk/14.);vec3 t=texture2D(uTex,uv+uDir*fk).rgb;s+=(uPre>.5?pre(t):t)*g;w+=g;}gl_FragColor=vec4(s/w,1.);}`;
// 4. the screen, at output size (drawn in tiles for big exports)
const FS_CRT = LIB + `
uniform sampler2D uDec,uGlow;uniform vec2 uFull,uSig;uniform vec3 uTile;
uniform float uMask,uPitch,uMaskAmt,uScan,uSharp,uCurve,uVign,uBlack,uFlick,uGrain,uGlowA,uHal,uField,uFrame,uFilm,uKs;
uniform vec2 uCR,uCB,uWeave;uniform float uEdge;
uniform sampler2D uF1,uF2,uF3;uniform float uFlare,uFlFall,uFlCore,uFlHaze,uFlFlick,uCellFlick,uCellVar;
vec3 tap(vec2 uv){return texture2D(uDec,uv).rgb;}
float pick(vec3 c,int i){return i==0?c.r:i==1?c.g:c.b;}
float beam(vec2 uv,int ch){
  float y=uv.y*uSig.y-.5+uField;float l0=floor(y),f=y-l0;
  float tx=uv.x*uSig.x-.5;float fx=fract(tx);float k=mix(.5,.06,uSharp);fx=smoothstep(.5-k,.5+k,fx);
  float xs=(floor(tx)+fx+.5)/uSig.x;
  float a=pick(tap(vec2(xs,(l0+.5)/uSig.y)),ch),b=pick(tap(vec2(xs,(l0+1.5)/uSig.y)),ch);
  float fl=mix(a,b,f);
  if(uScan<=0.)return fl;
  float wd=mix(1.25,.72,uScan);
  float sa=mix(.26,.5,sqrt(a))*wd,sb=mix(.26,.5,sqrt(b))*wd;
  float g=a*exp(-f*f/(2.*sa*sa))+b*exp(-(1.-f)*(1.-f)/(2.*sb*sb));
  g*=1./(mix(.26,.5,sqrt(max(a,b)))*wd*2.2);
  return mix(fl,g,uScan);
}
vec3 stripes(float x){return pow(vec3(.5+.5*cos(2.*PI*(x-vec3(0.,1.,2.)/3.))),vec3(1.4));}
vec3 mask(vec2 pp){
  float per=uFull.x/uPitch;vec2 p=pp/per;
  if(uMask==1.)return stripes(p.x)*2.2;
  if(uMask==2.){float row=floor(p.y*1.5);float ox=mod(row,2.)*.5;vec3 s=stripes(p.x+ox);float vy=pow(.5+.5*cos(2.*PI*p.y*1.5),.6);return s*vy*3.;}
  if(uMask==3.){float cell=floor(p.x+1./6.);float g=abs(fract(p.y*.55+.5*mod(cell,2.))-.5);return stripes(p.x)*(1.-.92*smoothstep(.4,.5,g))*2.4;}
  if(uMask==4.){vec2 f=fract(p);float sx=f.x*3.;float idx=floor(sx),fx=fract(sx);float cx=smoothstep(0.,.14,fx)*(1.-smoothstep(.86,1.,fx)),cy=smoothstep(0.,.07,f.y)*(1.-smoothstep(.93,1.,f.y));return vec3(idx==0.?1.:0.,idx==1.?1.:0.,idx==2.?1.:0.)*cx*cy*3.6;}
  if(uMask==5.){vec2 f=fract(p)-.5;float r=.3;return vec3((1.-smoothstep(r*.45,r,length(f-vec2(-.2,.12)))),(1.-smoothstep(r*.45,r,length(f-vec2(.2,.12)))),(1.-smoothstep(r*.45,r,length(f-vec2(0.,-.21)))))*4.2+.18;}
  return vec3(1.);
}
// each phosphor or LED gets its own brightness: a fixed unevenness, a few dim ones, and a flicker that changes every frame.
// Cells are whole triads; the three colours in a cell flicker separately.
vec3 cellLight(vec2 pp){
  float per=uFull.x/uPitch;vec2 p=pp/per;float o=1./6.;
  vec2 id=uMask==1.?floor(vec2(p.x+o,p.y*1.2)):uMask==2.?floor(vec2(p.x+o+mod(floor(p.y*1.5),2.)*.5,p.y*1.5)):uMask==3.?floor(vec2(p.x+o,p.y*.55+.5*mod(floor(p.x+o),2.))):floor(p);
  float fr=floor(uFrame);vec3 v;
  for(int c=0;c<3;c++){float fc=float(c);vec2 ic=id+vec2(fc*17.31,fc*5.13);
    float a=1.-uCellVar*.55*hash(ic+.37);if(hash(ic+9.1)<uCellVar*.05)a*=.12;
    float f=hash(ic+vec2(fr*1.31,fr*.73));a*=1.+uCellFlick*(f-.5)*1.5+uCellFlick*.9*step(.985,f);
    if(c==0)v.r=a;else if(c==1)v.g=a;else v.b=a;}
  return v;
}
void main(){
  vec2 pix=vec2(uTile.x+gl_FragCoord.x,uTile.y+uTile.z-gl_FragCoord.y);
  vec2 c=pix/uFull*2.-1.;
  vec2 c2=c*(1.+uCurve*.16*(c.yx*c.yx));c2*=1.-uCurve*.04;
  vec2 suv=c2*.5+.5+uWeave;
  vec2 q=abs(c2);float rad=.015+uCurve*.09;float d=length(max(q-1.+rad,0.))-rad;float soft=2.5/min(uFull.x,uFull.y);
  float scr=(1.-smoothstep(-soft,soft,d));
  if(scr<=0.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
  vec2 pp=suv*uFull;
  if(uMask>=4.){float per=uFull.x/uPitch;suv=(floor(pp/per)+.5)*per/uFull;}
  vec2 cen=suv-.5;
  vec2 oR=uCR/uSig+cen*uEdge*.012,oB=uCB/uSig-cen*uEdge*.012;
  vec3 col=vec3(beam(suv+oR,0),beam(suv,1),beam(suv+oB,2));
  vec3 g=texture2D(uGlow,suv).rgb;
  col+=uGlowA*g*g*1.7+uHal*g*vec3(1.,.5,.38)*.6;
  if(uFlare>0.){
    vec3 f=texture2D(uF1,suv).rgb*.9+texture2D(uF2,suv).rgb*mix(.15,.85,uFlFall)+texture2D(uF3,suv).rgb*(mix(.03,.55,uFlFall)+uFlHaze*.9);
    f*=1.+uFlFlick*(hash(vec2(uFrame,7.7))-.5)*.7;
    vec3 fl=pow(f,vec3(.8))*uFlare;
    float hot=max(max(col.r,col.g),col.b);
    col=col*(1.+uFlCore*uFlare*.8*smoothstep(.35,1.,hot))+fl;
    float m=max(max(col.r,col.g),col.b);if(m>1.)col=col/m*(1.+(m-1.)*(.1+uFlCore*.25));
  }
  if(uMask>0.){float per=uFull.x/uPitch;float fade=uMask>=4.?smoothstep(3.,7.,per):smoothstep(2.,4.5,per);vec3 m=mask(pp);if(uCellFlick+uCellVar>0.)m*=mix(vec3(1.),cellLight(pp),fade);col*=mix(vec3(1.),m,uMaskAmt*fade);}
  else if(uCellFlick>0.)col*=1.+uCellFlick*(hash(floor(pp/max(2.,uFull.x/uPitch))+floor(uFrame)*1.7)-.5)*.5;
  if(uFilm>.5){col=pow(max(col,0.),vec3(.94,1.,1.08))*vec3(1.04,1.,.93);}
  col=col*(1.-uBlack)+uBlack*vec3(.8,.86,.92);
  col*=1.+uFlick*(hash(vec2(uFrame,3.1))-.5)*.3;
  col*=1.-uVign*smoothstep(.45,1.45,length(c2*vec2(.92,1.)));
  if(uFilm<.5)col+=uCurve*.045*(1.-smoothstep(0.,.8,length(c2-vec2(-.55,-.62))));
  vec2 gp=pix*uKs;col+=(vnoise(gp*.9+uFrame*37.)+vnoise(gp*2.1-uFrame*11.)-1.)*uGrain*.14;
  gl_FragColor=vec4(clamp(col,0.,1.)*scr,1.);
}`;

/* =================== WebGL plumbing =================== */
const cv = $('cv');
const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, alpha: false, premultipliedAlpha: false });
let MAXTEX = 4096, MAXRB = 4096;
const P = {};
if (!gl) status('This browser has WebGL turned off, so the tube cannot be drawn here.');
else {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const vs = sh(gl.VERTEX_SHADER, VS);
  for (const [n, fs] of [['mix', FS_MIX], ['comp', FS_COMP], ['blur', FS_BLUR], ['flare', FS_FLARE], ['crt', FS_CRT]]) {
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    P[n] = { p, u: {} };
  }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  MAXTEX = gl.getParameter(gl.MAX_TEXTURE_SIZE); MAXRB = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_VIEWPORT_DIMS)[0]);
}
let cur = null;
function use(n) { cur = P[n]; gl.useProgram(cur.p); }
function U(name, ...v) {
  let l = cur.u[name]; if (l === undefined) l = cur.u[name] = gl.getUniformLocation(cur.p, name); if (l === null) return;
  if (typeof v[0] === 'object') gl.uniform3fv(l, v[0]); else [gl.uniform1f, gl.uniform2f, gl.uniform3f][v.length - 1].call(gl, l, ...v);
}
function Ui(name, v) { let l = cur.u[name]; if (l === undefined) l = cur.u[name] = gl.getUniformLocation(cur.p, name); if (l !== null) gl.uniform1i(l, v); }
function mkTex(w, h, filter = gl.LINEAR) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return t;
}
function mkTarget(w, h) { const tex = mkTex(w, h), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return { tex, fb, w, h }; }
function bindTex(unit, tex, name) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); Ui(name, unit); }
function draw(target) { if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); gl.viewport(0, 0, target.w, target.h); } gl.drawArrays(gl.TRIANGLES, 0, 3); }

// signal size: lines down, samples across (enough for the colour subcarrier to be resolved)
function sigSize() {
  const r = fmtRatio(), L = +S.sig.lines, ref = Math.max(576, L);
  return [clamp(Math.round(ref * r * 1.25), 64, Math.min(2560, MAXTEX)), L];
}
let R = null; // render targets
function ensureTargets() {
  const [sw, sh] = sigSize(), gh = 200, gw = Math.max(16, Math.round(gh * fmtRatio()));
  if (R && R.sw === sw && R.sh === sh && R.gw === gw) return;
  if (R) for (const t of [...R.mix, ...R.dec, R.ga, R.gb, ...R.fl]) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
  const fl = []; for (let i = 0; i < 3; i++) { const h = 180 >> i, w = Math.max(8, Math.round(h * fmtRatio())); fl.push(mkTarget(w, h), mkTarget(w, h)); }
  if (!R) R = { src: mkTex(0, 0) };
  Object.assign(R, { sw, sh, gw, gh, mix: [mkTarget(sw, sh), mkTarget(sw, sh)], dec: [mkTarget(sw, sh), mkTarget(sw, sh)], ga: mkTarget(gw, gh), gb: mkTarget(gw, gh), fl, mi: 0, di: 0, mIn: null, dIn: null });
  srcDirty = true;
}
const hex3 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/* =================== the signal chain =================== */
let frameNo = 0, sigT = 0, srcDirty = true, holdN = 0;
const fps = () => S.sig.std === 'ntsc' ? 30 : 25;
function updateSource(force) {
  const moving = !!VID || (S.txt.show && S.txt.scroll !== 'none') || (S.logo.show && !!LOGO && S.logo.anim === 'sweep');
  if (!force && !srcDirty && !moving) return;
  if (!force && S.mix.still && !srcDirty) return;
  const hold = Math.round(S.mix.strobe * 10); holdN++;
  if (!force && !srcDirty && hold > 0 && holdN % (hold + 1)) return;
  drawSource(sigT);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.src);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcC);
  srcDirty = false;
}
// advance: true steps the feedback and persistence on by one frame; false redraws the current frame in place
function runSignal(advance) {
  ensureTargets(); updateSource(false);
  const [sw, sh] = [R.sw, R.sh], asp = fmtRatio(), t = sigT, M = S.mix, Ro = S.ror, Cr = S.crush, G = S.sig, B = S.bend, N = S.noise;
  const prevMix = advance ? R.mi : (R.mIn ?? R.mi), outMix = 1 - prevMix;
  use('mix');
  bindTex(0, R.src, 'uSrc'); bindTex(1, R.mix[prevMix].tex, 'uPrev');
  U('uSig', sw, sh); U('uT', t); U('uAsp', asp);
  U('uFb', { off: 0, key: 1, mix: 2, add: 3, lighten: 4 }[M.fb]); U('uFbAmt', M.amt); U('uZoom', M.zoom); U('uRot', M.rot * Math.PI / 180); U('uHue', M.hue * Math.PI); U('uDecay', M.decay); U('uKey', M.key); U('uShift', M.dx, M.dy);
  U('uMos', M.mosaic); U('uPaint', M.paint); U('uNeg', M.neg ? 1 : 0); U('uMono', M.mono ? 1 : 0); U('uAdj', [S.src.bright, S.src.contrast, S.src.sat]);
  U('uRor', { off: 0, replace: 1, blend: 2, mask: 3 }[Ro.mode]); U('uRScale', Ro.scale); U('uRSpeed', Ro.speed); U('uRDetail', Ro.detail); U('uRInk', .35 + Ro.ink * .3); U('uRSoft', Ro.soft); U('uMirror', { none: 0, h: 1, v: 2, quad: 3 }[Ro.mirror]);
  U('uCrush', Cr.amt); U('uBands', Cr.bands); U('uCycle', Cr.cycle); U('uHold', Cr.hold); U('uPal', new Float32Array((PALS[Cr.pal] || PALS.magenta).flatMap(hex3)));
  draw(R.mix[outMix]); if (advance) { R.mIn = prevMix; if (frameNo % Math.max(1, M.step) === 0) R.mi = outMix; }
  // composite
  const prevDec = advance ? R.di : (R.dIn ?? R.di), outDec = 1 - prevDec, ntsc = G.std === 'ntsc';
  use('comp');
  bindTex(0, R.mix[outMix].tex, 'uMix'); bindTex(1, R.dec[prevDec].tex, 'uPrevDec');
  U('uSig', sw, sh); U('uT', t); U('uFrame', frameNo % 1000); U('uSx', Math.max(576, sh) / 576);
  U('uFsc', ntsc ? .195 : .24); U('uLineAdv', ntsc ? .5 : .75); U('uPalOn', ntsc ? 0 : 1); U('uDelayLine', !ntsc && G.dec === 'delay' ? 1 : 0);
  U('uLumaS', .45 + (1 - G.luma) * 2.6); U('uCStep', 1 + (1 - G.chroma) * 2.2); U('uCDelay', G.cdelay); U('uSat', G.sat); U('uHue', G.hue); U('uPhase', G.phase * Math.PI * .5);
  U('uTrap', G.trap); U('uGhost', G.ghost); U('uDrift', G.drift); U('uHum', G.hum);
  U('uBend', B.amt); U('uThr', B.thr); U('uDrag', B.drag); U('uWarp', B.warp); U('uFold', B.fold); U('uBits', B.bits); U('uStripes', B.stripes);
  U('uSnow', N.snow); U('uWob', N.wobble); U('uTrack', N.track); U('uHead', N.head); U('uRoll', N.roll); U('uDrop', N.drop); U('uHerr', N.herr); U('uPersist', S.glow.persist * .92);
  draw(R.dec[outDec]); if (advance) { R.dIn = prevDec; R.di = outDec; }
  // glow
  const rad = .006 + S.glow.radius * .05;
  use('blur');
  bindTex(0, R.dec[outDec].tex, 'uTex'); U('uRes', R.gw, R.gh); U('uDir', rad / asp / 6 * 2, 0); draw(R.ga);
  bindTex(0, R.ga.tex, 'uTex'); U('uDir', 0, rad / 6 * 2); draw(R.gb);
  // flare: three levels, each blurred from the last, wider than tall by the Height and Width settings
  const F = S.flare;
  if (F.amt > 0) {
    use('flare'); U('uSat', F.sat);
    let srcT = R.dec[outDec].tex;
    for (let i = 0; i < 3; i++) {
      const a = R.fl[i * 2], b = R.fl[i * 2 + 1], sx = (.1 + F.w * 2.2) / a.w, sy = (.4 + F.h * 3.6) / a.h;
      bindTex(0, srcT, 'uTex'); U('uRes', a.w, a.h); U('uPre', i === 0 ? 1 : 0); U('uDir', sx, 0); draw(a);
      bindTex(0, a.tex, 'uTex'); U('uPre', 0); U('uDir', 0, sy); draw(b);
      srcT = b.tex;
    }
  }
  R.out = outDec;
}
function screenUniforms(W, H) {
  const C = S.scr, Bm = S.beam;
  use('crt');
  bindTex(0, R.dec[R.out].tex, 'uDec'); bindTex(1, R.gb.tex, 'uGlow');
  U('uFull', W, H); U('uSig', R.sw, R.sh);
  U('uMask', MASKS[C.mask] || 0); U('uPitch', C.pitch); U('uMaskAmt', C.maskAmt); U('uScan', C.scan); U('uSharp', C.sharp); U('uCurve', C.curve); U('uVign', C.vign); U('uBlack', C.black); U('uFlick', C.flicker); U('uGrain', C.grain);
  U('uGlowA', S.glow.glow); U('uHal', S.glow.hal); U('uField', C.interlace ? (frameNo % 2 ? .25 : -.25) : 0); U('uFrame', frameNo % 1000); U('uFilm', C.film ? 1 : 0); U('uKs', BASE / Math.max(W, H));
  const wv = C.film ? [(Math.sin(sigT * 7.3) + Math.sin(sigT * 3.1)) * .0009, (Math.sin(sigT * 5.7) + Math.cos(sigT * 2.3)) * .0012] : [0, 0];
  U('uWeave', ...wv); U('uCR', Bm.rx, Bm.ry); U('uCB', Bm.bx, Bm.by); U('uEdge', Bm.edge);
  const F = S.flare; bindTex(2, R.fl[1].tex, 'uF1'); bindTex(3, R.fl[3].tex, 'uF2'); bindTex(4, R.fl[5].tex, 'uF3');
  U('uFlare', F.amt * sweepBoost); U('uFlFall', F.fall); U('uFlCore', F.core); U('uFlHaze', F.haze); U('uFlFlick', F.flick); U('uCellFlick', C.cellFlick || 0); U('uCellVar', C.cellVar || 0);
}

/* =================== preview loop =================== */
let prevW = 0, prevH = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, lastNow = performance.now(), acc = 0, needSig = true, needDraw = true, recording = null;
function previewSize() {
  const fr = $('frame').getBoundingClientRect(), r = fmtRatio(), dpr = Math.min(2, devicePixelRatio || 1);
  let w = fr.width, h = w / r; if (h > fr.height) { h = fr.height; w = h * r; }
  cv.style.width = Math.round(w) + 'px'; cv.style.height = Math.round(h) + 'px';
  return docSize(Math.min(1800, Math.round(Math.max(w, h) * dpr)));
}
function drawScreen() {
  const [W, H] = recording ? recording.size : previewSize();
  if (W !== prevW || H !== prevH) { cv.width = W; cv.height = H; prevW = W; prevH = H; }
  screenUniforms(W, H); U('uTile', 0, 0, H);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function tick() { frameNo++; sigT += 1 / fps(); runSignal(true); }
function frame(now) {
  const dt = Math.min(.25, (now - lastNow) / 1000); lastNow = now;
  if (gl && !exporting) {
    if (playing || recording) {
      acc += dt; const step = 1 / fps(); let n = 0;
      while (acc >= step && n < 3) { acc -= step; tick(); n++; }
      if (acc > step) acc = 0;
      if (n) { needDraw = true; needSig = false; }
    }
    if (needSig) { runSignal(false); needSig = false; needDraw = true; }
    if (needDraw) { drawScreen(); needDraw = false; }
    if (recording && recording.tick) recording.tick((now - recording.t0) / 1000);
  }
  requestAnimationFrame(frame);
}
new ResizeObserver(() => { needDraw = true; }).observe($('frame'));
const render = () => { srcDirty = true; needSig = true; };
const redraw = () => { needSig = true; };

/* =================== export: PNG, the screen drawn tile by tile =================== */
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAXPIX = isIOS ? 16.7e6 : 268e6;
function exportSizes() {
  const list = [[1500, 'Small'], [2400, 'Medium'], [3600, 'Large'], [5000, 'Print'], [6000, 'Poster'], [8000, 'Huge']];
  return list.map(([L, n]) => { let [w, h] = docSize(L); const big = w * h > MAXPIX; if (big) { const k = Math.sqrt(MAXPIX / (w * h)); w = Math.floor(w * k); h = Math.floor(h * k); } return { w, h, label: `${n} · ${w} × ${h}${big ? ' (device limit)' : ''}` }; }).filter((s, i, a) => a.findIndex(o => o.w === s.w) === i);
}
function fillSizes() {
  const keep = $('size').value; $('size').innerHTML = exportSizes().map(s => `<option value="${s.w}x${s.h}">${s.label}</option>`).join(''); if ([...$('size').options].some(o => o.value === keep)) $('size').value = keep; else $('size').selectedIndex = 2;
  const vk = $('vsize').value, vs = [720, 1080, 2160].map(sh => { const r = fmtRatio(); let w, h; if (r >= 1) { h = sh; w = Math.round(sh * r / 2) * 2; } else { w = sh; h = Math.round(sh / r / 2) * 2; } return { w, h, label: `${sh === 2160 ? '4K' : sh + 'p'} · ${w} × ${h}` }; });
  $('vsize').innerHTML = vs.map(s => `<option value="${s.w}x${s.h}">${s.label}</option>`).join(''); if ([...$('vsize').options].some(o => o.value === vk)) $('vsize').value = vk; else $('vsize').selectedIndex = 1;
  const sw = S.logo.show && S.logo.anim === 'sweep', lk = $('vlen').value, opts = (VID ? [['clip', `Whole clip (${VID.duration.toFixed(1)} s)`]] : []).concat(sw ? [['sweep', `One sweep (${S.logo.loop.toFixed(1)} s)`]] : [], [['5', '5 s'], ['10', '10 s'], ['15', '15 s'], ['30', '30 s']]);
  $('vlen').innerHTML = opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join(''); if (opts.some(o => o[0] === lk) && !(sw && lk !== 'sweep' && fillSizes.sw !== sw)) $('vlen').value = lk; else $('vlen').value = VID ? 'clip' : sw ? 'sweep' : '10'; fillSizes.sw = sw;
  $('sndRow').hidden = !VID;
}
function busy(b, on, label) { if (on) { b.dataset.label ??= b.textContent; b.textContent = label; b.classList.add('busy'); b.disabled = true; } else { b.textContent = b.dataset.label; b.classList.remove('busy'); b.disabled = false; b.style.removeProperty('--p'); } }
let exporting = false;
async function doExport() {
  if (exporting || !gl || recording) return; exporting = true; const btn = $('dl');
  const [W, H] = $('size').value.split('x').map(Number);
  busy(btn, true, 'Rendering…'); status(`Rendering ${W} × ${H}…`);
  await new Promise(r => setTimeout(r, 30));
  try {
    if (!R) runSignal(false);
    const out = document.createElement('canvas'); out.width = W; out.height = H; const octx = out.getContext('2d');
    const TS = Math.min(1024, MAXRB), tgt = mkTarget(TS, TS);
    const px = new Uint8Array(TS * TS * 4), nx = Math.ceil(W / TS), ny = Math.ceil(H / TS); let done = 0;
    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
      const x0 = tx * TS, y0 = ty * TS, w = Math.min(TS, W - x0), h = Math.min(TS, H - y0);
      screenUniforms(W, H); U('uTile', x0, y0, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.fb); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const img = new ImageData(w, h); for (let r = 0; r < h; r++) img.data.set(px.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4);
      octx.putImageData(img, x0, y0);
      if (++done % 4 === 0) { btn.style.setProperty('--p', Math.round(done / (nx * ny) * 100) + '%'); btn.textContent = `Rendering ${Math.round(done / (nx * ny) * 100)}%`; await new Promise(r => setTimeout(r, 0)); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(tgt.fb); gl.deleteTexture(tgt.tex);
    btn.textContent = 'Saving…'; status('Encoding the PNG…');
    const blob = await new Promise(r => out.toBlob(r, 'image/png')); if (!blob) throw new Error('The browser could not encode an image this large. Try a smaller size.');
    out.width = out.height = 1;
    await offer(await withDpi(blob, 300), `tube-${S.preset}-${W}x${H}.png`);
  } catch (e) { status(e.message || 'Could not export.'); }
  busy(btn, false); exporting = false; needDraw = true;
}
$('dl').onclick = doExport;

/* =================== export: video, recorded in real time =================== */
$('vid').onclick = async () => {
  if (recording || !gl || exporting) return;
  if (!window.MediaRecorder || !cv.captureStream) { status('Video recording is not supported in this browser.'); return; }
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'], mime = types.find(x => MediaRecorder.isTypeSupported(x)) || '';
  const ext = mime.includes('mp4') ? 'mp4' : 'webm', v = $('vlen').value, dur = v === 'clip' && VID ? VID.duration : v === 'sweep' ? S.logo.loop : +v;
  if (v === 'sweep') { sigT = 0; frameNo = 0; srcDirty = true; }
  const [W, H] = $('vsize').value.split('x').map(Number);
  if (VID) { VID.loop = v !== 'clip'; VID.currentTime = 0; await new Promise(r => { VID.onseeked = r; setTimeout(r, 1500); }); VID.play().catch(() => { }); }
  const stream = cv.captureStream(30);
  if (VID && $('snd').checked) { try { const as = (VID.captureStream || VID.mozCaptureStream).call(VID); as.getAudioTracks().forEach(t => stream.addTrack(t)); VID.muted = false; VID.volume = 0.0001; } catch (e) { } }
  const chunks = [], rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: W * H > 4e6 ? 45e6 : 20e6 });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const btn = $('vid'); busy(btn, true, 'Recording…'); $('dl').disabled = true; playing = true; syncPlay();
  rec.onstop = () => { const b = new Blob(chunks, { type: mime || 'video/webm' }); recording = null; needDraw = true; busy(btn, false); $('dl').disabled = false; if (VID) { VID.loop = true; VID.muted = true; if (!playing) VID.pause(); else VID.play().catch(() => { }); } offer(b, `tube-${S.preset}-${W}x${H}.${ext}`); };
  recording = { size: [W, H], t0: performance.now(), tick: t => { btn.style.setProperty('--p', Math.min(100, t / dur * 100).toFixed(1) + '%'); btn.textContent = `Recording ${Math.min(t, dur).toFixed(0)} / ${dur.toFixed(0)} s`; if ((t >= dur || (VID && v === 'clip' && VID.ended)) && rec.state === 'recording') { recording.tick = null; rec.stop(); } } };
  status(`Recording ${dur.toFixed(1)} s at ${W} × ${H}. Keep this tab in front.`);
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
  c.innerHTML = `<div class="sc-t">${isVid ? 'Video' : 'Image'} ready <span>${mb} MB</span></div><div class="sc-b"><button class="btn btn-sm btn-primary pri" id="scPhotos">Save to Photos</button><button class="btn btn-sm" id="scFile">Save as file</button><button class="btn btn-sm" id="scX" aria-label="Close">✕</button></div><p class="sc-h">${canFiles ? `In the share sheet, tap <b>Save ${isVid ? 'Video' : 'Image'}</b>.` : 'Opens it: press and hold, then tap <b>Save to Photos</b>.'}</p>`;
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
const fmtN = (d = 0, s = '') => v => (+v).toFixed(d) + s, pct = v => Math.round(v * 100) + '%', sgn = v => (v > 0 ? '+' : '') + (+v).toFixed(1);
const ROWS = {
  srcRows: [['src.zoom', 'Zoom', .5, 3, .01, pct], ['src.x', 'Move across', -.6, .6, .005, pct], ['src.y', 'Move down', -.6, .6, .005, pct], ['src.bright', 'Brightness', -.5, .5, .01, pct], ['src.contrast', 'Contrast', .3, 2.5, .01, pct], ['src.sat', 'Saturation', 0, 2, .01, pct]],
  txtRows: [['txt.size', 'Size', .03, .6, .002, pct], ['txt.track', 'Letter spacing', -.1, .5, .005, fmtN(2)], ['txt.lead', 'Line height', .7, 1.6, .01, fmtN(2)], ['txt.x', 'Across', 0, 1, .002, pct], ['txt.y', 'Down', 0, 1, .002, pct], ['txt.speed', 'Scroll speed', 0, 1, .01, pct]],
  fbRows: [['mix.amt', 'Amount', 0, 1, .01, pct], ['mix.step', 'Echo spacing', 1, 8, 1, v => v + ' fr'], ['mix.zoom', 'Zoom', -.15, .15, .001, v => sgn(v * 100) + '%'], ['mix.rot', 'Rotate', -10, 10, .1, v => sgn(v) + '°'], ['mix.dx', 'Move across', -.05, .05, .001, v => sgn(v * 100) + '%'], ['mix.dy', 'Move down', -.05, .05, .001, v => sgn(v * 100) + '%'], ['mix.hue', 'Hue drift', -1, 1, .01, v => sgn(v * 180) + '°'], ['mix.decay', 'Decay', .5, 1, .005, pct], ['mix.key', 'Key level', 0, .8, .01, pct]],
  mixRows: [['mix.mosaic', 'Mosaic', 0, 1, .01, pct], ['mix.paint', 'Paint', 0, 1, .01, pct], ['mix.strobe', 'Strobe', 0, 1, .1, v => Math.round(v * 10) ? 'hold ' + Math.round(v * 10) : 'off']],
  rorRows: [['ror.scale', 'Scale', 0, 1, .01, pct], ['ror.speed', 'Speed', 0, 1, .01, pct], ['ror.detail', 'Detail', 0, 1, .01, pct], ['ror.ink', 'Ink', 0, 1, .01, pct], ['ror.soft', 'Softness', 0, .6, .01, pct]],
  crushRows: [['crush.amt', 'Amount', 0, 1, .01, pct], ['crush.bands', 'Bands', 2, 16, 1, v => +v >= 16 ? 'smooth' : fmtN(0)(v)], ['crush.cycle', 'Cycle', 0, 1, .01, pct], ['crush.hold', 'Colour hold', 0, 1, .01, pct]],
  sigRows: [['sig.luma', 'Luma sharpness', 0, 1, .01, pct], ['sig.chroma', 'Colour bandwidth', 0, 1, .01, pct], ['sig.cdelay', 'Colour delay', -6, 6, .1, sgn], ['sig.sat', 'Saturation', 0, 2.5, .01, pct], ['sig.hue', 'Hue', -1, 1, .01, v => sgn(v * 180) + '°'], ['sig.phase', 'Phase error', -1, 1, .01, v => sgn(v * 90) + '°'], ['sig.trap', 'Luma trap', 0, 1, .01, pct], ['sig.ghost', 'Ghost', 0, 1, .01, pct], ['sig.drift', 'Colour drift', 0, 1, .01, pct], ['sig.hum', 'Hum bar', 0, 1, .01, pct]],
  bendRows: [['bend.amt', 'Amount', 0, 1, .01, pct], ['bend.thr', 'Threshold', .2, 1, .01, pct], ['bend.drag', 'Drag', 0, 1, .01, pct], ['bend.warp', 'Warp', 0, 1, .01, pct], ['bend.fold', 'Fold', 0, 1, .01, pct], ['bend.bits', 'Bit crush', 0, 1, .01, pct], ['bend.stripes', 'Carrier bars', 0, 1, .01, pct]],
  noiseRows: [['noise.snow', 'Snow', 0, 1, .01, pct], ['noise.wobble', 'Sync wobble', 0, 1, .01, pct], ['noise.track', 'Tracking', 0, 1, .01, pct], ['noise.head', 'Head switching', 0, 1, .01, pct], ['noise.roll', 'Vertical roll', 0, 1, .01, pct], ['noise.drop', 'Dropouts', 0, 1, .01, pct], ['noise.herr', 'Interference', 0, 1, .01, pct]],
  scrRows: [['scr.maskAmt', 'Mask strength', 0, 1, .01, pct], ['scr.pitch', 'Mask pitch', 60, 900, 1, fmtN(0, ' across')], ['scr.scan', 'Scanlines', 0, 1, .01, pct], ['scr.sharp', 'Sharpness', 0, 1, .01, pct], ['scr.curve', 'Curvature', 0, 1, .01, pct], ['scr.vign', 'Vignette', 0, 1, .01, pct], ['scr.black', 'Black level', 0, .3, .005, pct], ['scr.flicker', 'Flicker', 0, 1, .01, pct], ['scr.grain', 'Grain', 0, 1, .01, pct]],
  beamRows: [['beam.rx', 'Red across', -4, 4, .05, sgn], ['beam.ry', 'Red down', -2, 2, .05, sgn], ['beam.bx', 'Blue across', -4, 4, .05, sgn], ['beam.by', 'Blue down', -2, 2, .05, sgn], ['beam.edge', 'Edge spread', 0, 1, .01, pct]],
  sweepRows: [['logo.loop', 'Loop length', 4, 20, .1, fmtN(1, ' s')], ['logo.bandH', 'Band height', .3, 1.6, .01, pct], ['logo.trail', 'Trail', 0, 1, .01, pct], ['logo.boost', 'Motion glow', 0, 1.5, .01, pct]],
  logoRows: [['logo.size', 'Size', .05, 1.2, .005, pct], ['logo.x', 'Across', 0, 1, .002, pct], ['logo.y', 'Down', 0, 1, .002, pct], ['logo.rot', 'Rotate', -180, 180, 1, fmtN(0, '°')]],
  flareRows: [['flare.amt', 'Amount', 0, 1, .01, pct], ['flare.h', 'Height', 0, 1, .01, pct], ['flare.w', 'Width', 0, 1, .01, pct], ['flare.fall', 'Falloff', 0, 1, .01, pct], ['flare.core', 'Core', 0, 1, .01, pct], ['flare.sat', 'Saturation', 0, 2, .01, pct], ['flare.haze', 'Haze', 0, 1, .01, pct], ['flare.flick', 'Flicker', 0, 1, .01, pct]],
  cellRows: [['scr.cellFlick', 'Cell flicker', 0, 1, .01, pct], ['scr.cellVar', 'Cell variation', 0, 1, .01, pct]],
  glowRows: [['glow.glow', 'Glow', 0, 1, .01, pct], ['glow.hal', 'Halation', 0, 1, .01, pct], ['glow.radius', 'Radius', 0, 1, .01, pct], ['glow.persist', 'Persistence', 0, 1, .01, pct]],
};
const SRC_KEYS = /^(src\.(zoom|x|y|fit)|txt\.|logo\.|fmt|sig\.lines)/;
const FMTS = {};
for (const [box, rows] of Object.entries(ROWS)) $(box).innerHTML = rows.map(([k, l, mn, mx, st, f]) => { FMTS[k] = f; const id = 'r-' + k.replace('.', '-'); return `<div class="row"><label for="${id}">${l}</label><input class="range range-primary range-xs" type="range" id="${id}" data-k="${k}" min="${mn}" max="${mx}" step="${st}"><output></output></div>`; }).join('');
$('font').innerHTML = ['CRT and pixel', 'Display'].map(g => `<optgroup label="${g}">${FONTS.filter(f => f[2] === g).map(([f]) => `<option value="${f}">${f}</option>`).join('')}</optgroup>`).join('');
$('fmt').innerHTML = FORMATS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
$('presets').innerHTML = PRESETS.map(p => `<button class="btn btn-sm" data-preset="${p.id}">${p.name}</button>`).join('');
$('looks').innerHTML = Object.entries(LOOKS).map(([k, l]) => `<button data-look="${k}">${l.name}</button>`).join('');
$('samples').innerHTML = SAMPLES.map(s => `<button class="grad" data-smp="${s.id}" title="${s.name}" aria-label="${s.name} sample" style="background:${s.css};--c:${s.css}"></button>`).join('');
$('pals').innerHTML = Object.entries(PALS).map(([k, c]) => { const g = `linear-gradient(135deg,${c.slice(1).join(',')})`; return `<button class="grad" data-pal="${k}" title="${PAL_NAMES[k]}" aria-label="${PAL_NAMES[k]} palette" style="background:${g};--c:${g}"></button>`; }).join('');
$('lcol').innerHTML = TCOLS.filter(t => t[1] !== '#111111').concat([['Red', '#ff3c1e'], ['Blue', '#3c6eff']]).map(([n, c]) => `<button data-lc="${c}" title="${n}" aria-label="${n} logo" style="background:${c};--c:${c}"></button>`).join('');
$('tcol').innerHTML = TCOLS.map(([n, c]) => `<button data-tc="${c}" title="${n}" aria-label="${n} title" style="background:${c};--c:${c}"></button>`).join('');
function syncPlay() { $('play').textContent = playing ? 'Pause' : 'Play'; $('play').setAttribute('aria-pressed', !playing); if (VID) { if (playing) VID.play().catch(() => { }); else VID.pause(); } $('vidPlay').hidden = true; }
function syncUI() {
  document.querySelectorAll('#panel input[type=range][data-k]').forEach(el => { const v = getP(el.dataset.k); if (+el.value !== v) el.value = v; const o = el.closest('.row').querySelector('output'); if (o) o.textContent = FMTS[el.dataset.k](v); });
  document.querySelectorAll('#panel input[type=checkbox][data-k]').forEach(el => el.checked = !!getP(el.dataset.k));
  document.querySelectorAll('#panel select[data-k]').forEach(el => el.value = getP(el.dataset.k));
  document.querySelectorAll('.seg[data-k]').forEach(sg => { const v = String(getP(sg.dataset.k)); sg.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); }); });
  $('presets').querySelectorAll('button').forEach(b => { const on = b.dataset.preset === S.preset; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('looks').querySelectorAll('button').forEach(b => { const on = b.dataset.look === S.scr.look; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('samples').querySelectorAll('button').forEach(b => b.classList.toggle('on', !media() && b.dataset.smp === S.src.sample));
  $('pals').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.pal === S.crush.pal));
  $('tcol').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tc === S.txt.color)); $('tcolPick').value = S.txt.color;
  $('txt').value = S.txt.text;
  $('lcol').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.lc === S.logo.color)); $('lcolPick').value = S.logo.color;
  $('logoName').textContent = LOGO && S.logo.show ? LOGO.name : ''; $('lcolLine').hidden = S.logo.paint !== 'solid'; $('sweepBox').hidden = S.logo.anim !== 'sweep'; $('animName').textContent = S.logo.anim === 'sweep' && S.logo.show ? 'Sweep' : 'Still'; $('animHint').hidden = S.logo.anim === 'sweep';
  const pn = (PRESET[S.preset] || { name: 'Custom' }).name; $('preName').textContent = pn; $('preSmall').textContent = pn;
  $('srcName').textContent = media() ? srcName : (SAMPLES.find(s => s.id === S.src.sample) || SAMPLES[0]).name;
  $('rorName').textContent = S.ror.mode === 'off' ? '' : S.ror.mode === 'replace' ? 'Generator' : S.ror.mode === 'blend' ? 'Screened in' : 'Mask';
  $('sigName').textContent = `${S.sig.std.toUpperCase()} · ${S.sig.lines} lines`;
  $('lookName').textContent = LOOKS[S.scr.look] ? LOOKS[S.scr.look].name : 'Custom';
  $('decLine').hidden = S.sig.std !== 'pal';
  syncPlay(); fillSizes(); render();
}
const panel = $('panel');
panel.addEventListener('input', e => {
  const el = e.target;
  if (el.matches('input[type=range][data-k]')) { const k = el.dataset.k; setP(k, +el.value); el.closest('.row').querySelector('output').textContent = FMTS[k](+el.value); if (k.startsWith('scr.') && k !== 'scr.look') { $('lookName').textContent = (LOOKS[S.scr.look] || { name: 'Custom' }).name; } if (SRC_KEYS.test(k)) render(); else redraw(); return; }
  if (el.id === 'txt') { S.txt.text = el.value; render(); return; }
  if (el.id === 'tcolPick') { S.txt.color = el.value; syncUI(); return; }
  if (el.id === 'lcolPick') { S.logo.color = el.value; syncUI(); return; }
});
panel.addEventListener('change', e => {
  const el = e.target;
  if (el.matches('input[type=checkbox][data-k]')) { setP(el.dataset.k, el.checked); syncUI(); }
  else if (el.matches('select[data-k]')) { setP(el.dataset.k, el.value); syncUI(); if (el.dataset.k === 'txt.font') document.fonts.load(fontCSS(S.txt.font, 40)).then(render); }
  else if (el.id === 'snd' || el.id === 'logoFile') return;
  commit();
});
$('txt').addEventListener('blur', commit);
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const sg = b.closest('.seg[data-k]');
  if (sg) { const k = sg.dataset.k, v = k === 'sig.lines' ? +b.dataset.v : b.dataset.v; setP(k, v);
    if (k === 'logo.anim' && v === 'sweep') { S.logo.bg = 'black'; if (S.logo.x < .6) S.logo.x = .64; S.logo.size = Math.min(S.logo.size, .4); S.logo.rot = 0; S.txt.show = false; if (!LOGO) loadLogo(SAMPLE_LOGO, 'Sample bolt', true); S.logo.show = true; sigT = 0; } if (k === 'scr.mask') S.scr.look = 'custom'; syncUI(); commit(); return; }
  if (b.dataset.preset) { applyPreset(b.dataset.preset); return; }
  if (b.dataset.look) { Object.assign(S.scr, lookSet(b.dataset.look)); syncUI(); commit(); status(LOOKS[b.dataset.look].name + ' screen.'); return; }
  if (b.dataset.smp) { IMG = null; if (VID) { VID.pause(); URL.revokeObjectURL(VID.src); VID = null; } S.src.sample = b.dataset.smp; syncUI(); commit(); return; }
  if (b.dataset.pal) { S.crush.pal = b.dataset.pal; if (!S.crush.amt) S.crush.amt = 1; syncUI(); commit(); return; }
  if (b.dataset.tc) { S.txt.color = b.dataset.tc; syncUI(); commit(); return; }
  if (b.dataset.lc) { S.logo.color = b.dataset.lc; syncUI(); commit(); return; }
});
function applyPreset(id) {
  const p = PRESET[id]; if (!p) return;
  const keep = { fmt: S.fmt, src: S.src, txt: S.txt }, keepTxt = JSON.parse(JSON.stringify(S.txt)), keepLogo = JSON.parse(JSON.stringify(S.logo));
  S = merge(merge(DEF(), JSON.parse(JSON.stringify(p.set))), { fmt: keep.fmt, src: keep.src, txt: keepTxt, logo: keepLogo, preset: id });
  syncUI(); commit(); status(p.name + '.');
}
function stepPreset(d) { const i = PRESETS.findIndex(p => p.id === S.preset); applyPreset(PRESETS[(i + d + PRESETS.length) % PRESETS.length].id); }
$('prevP').onclick = () => stepPreset(-1); $('nextP').onclick = () => stepPreset(1);
$('play').onclick = () => { playing = !playing; syncPlay(); };
$('open2').onclick = () => $('file').click();
$('openLogo').onclick = () => $('logoFile').click();
$('logoFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadLogo(await f.text(), f.name || 'Logo'); };
$('sampleLogo').onclick = () => loadLogo(SAMPLE_LOGO, 'Sample bolt');
$('file').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
$('hide').onclick = () => { document.body.classList.add('nopanel'); setTimeout(() => needDraw = true, 300); };
$('show').onclick = () => { document.body.classList.remove('nopanel'); setTimeout(() => needDraw = true, 300); };
document.addEventListener('keydown', e => {
  if (e.target.matches('input[type=text],textarea,select,input[type=number]')) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); $('redo').click(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'h' || e.key === 'H') (document.body.classList.contains('nopanel') ? $('show') : $('hide')).click();
  if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); $('play').click(); }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.matches('input[type=range]')) { e.preventDefault(); stepPreset(e.key === 'ArrowLeft' ? -1 : 1); }
});
// drag on the screen moves the title, or the picture when the title is hidden or scrolling
let drag = null;
cv.addEventListener('pointerdown', e => {
  const r = cv.getBoundingClientRect(), useTxt = S.txt.show && S.txt.text.trim() && S.txt.scroll === 'none', useLogo = !useTxt && S.logo.show && !!LOGO;
  drag = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, useTxt, useLogo, a: useTxt ? [S.txt.x, S.txt.y] : useLogo ? [S.logo.x, S.logo.y] : [S.src.x, S.src.y] }; cv.setPointerCapture(e.pointerId); cv.classList.add('drag');
});
cv.addEventListener('pointermove', e => {
  if (!drag) return; const dx = (e.clientX - drag.x) / drag.w, dy = (e.clientY - drag.y) / drag.h;
  if (drag.useTxt) { S.txt.x = clamp(drag.a[0] + dx, 0, 1); S.txt.y = clamp(drag.a[1] + dy, 0, 1); } else if (drag.useLogo) { S.logo.x = clamp(drag.a[0] + dx, 0, 1); S.logo.y = clamp(drag.a[1] + dy, 0, 1); } else { S.src.x = clamp(drag.a[0] + dx, -.6, .6); S.src.y = clamp(drag.a[1] + dy, -.6, .6); }
  render();
});
const endDrag = () => { if (!drag) return; drag = null; cv.classList.remove('drag'); syncUI(); commit(); };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
let dragDepth = 0;
const hasFile = e => [...(e.dataTransfer?.items || [])].some(i => i.kind === 'file');
const okFile = f => /^(image|video)\//.test(f.type) || /\.(mp4|mov|webm|m4v)$/i.test(f.name);
document.addEventListener('dragenter', e => { if (hasFile(e)) { dragDepth++; $('drop').classList.add('on'); } });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').classList.remove('on'); } });
document.addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
document.addEventListener('drop', e => { dragDepth = 0; $('drop').classList.remove('on'); const f = [...(e.dataTransfer?.files || [])].find(okFile); if (f) { e.preventDefault(); loadFile(f); } });
document.addEventListener('paste', e => { if (e.target.matches('textarea,input')) return; const it = [...(e.clipboardData?.items || [])].find(i => /^(image|video)\//.test(i.type)); if (it) { e.preventDefault(); loadFile(it.getAsFile()); } });


/* =================== start =================== */
syncUI(); updHist();
try { const sl = JSON.parse(localStorage.getItem('tube-logo') || 'null'); if (sl && sl.text) loadLogo(sl.text, sl.name, true); } catch (e) { }
document.fonts.load(fontCSS(S.txt.font, 40)).then(render).catch(() => { });
document.fonts.ready.then(render);
requestAnimationFrame(frame);
