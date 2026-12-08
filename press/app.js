'use strict';
/* Press: halftone, risograph and dither prints of an image layer with a text layer on top, on simulated paper.
   Everything is measured in design pixels (the long side of the sheet is 1500), and every pixel of the output is
   computed from those measurements, so a 8000 px export is the same print as the preview, only sharper. */

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const DESIGN = 1500;

/* =================== the renderer (runs in workers, and on the page as a fallback) =================== */
function CORE(G) {
  let SC = null;
  G.setScene = s => { SC = s; };
  const S33 = 33;
  // separation table lookup: coverage of ink i for an rgb colour (0..1), trilinear
  function sep(L, n, i, r, g, b) {
    const fr = r * 32, fg = g * 32, fb = b * 32;
    let ir = fr | 0, ig = fg | 0, ib = fb | 0; if (ir > 31) ir = 31; if (ig > 31) ig = 31; if (ib > 31) ib = 31;
    const tr = fr - ir, tg = fg - ig, tb = fb - ib;
    const o = ((ib * S33 + ig) * S33 + ir) * n + i, dr = n, dg = S33 * n, db = S33 * S33 * n;
    const c00 = L[o] + (L[o + dr] - L[o]) * tr, c10 = L[o + dg] + (L[o + dg + dr] - L[o + dg]) * tr;
    const c01 = L[o + db] + (L[o + db + dr] - L[o + db]) * tr, c11 = L[o + db + dg] + (L[o + db + dg + dr] - L[o + db + dg]) * tr;
    const c0 = c00 + (c10 - c00) * tg, c1 = c01 + (c11 - c01) * tg;
    return c0 + (c1 - c0) * tb;
  }
  G.sepLUT = sep;
  function cmyk(r, g, b, i, gcr) {
    const k0 = 1 - Math.max(r, g, b), K = k0 * gcr; if (i === 3) return K;
    const den = 1 - K || 1, v = i === 0 ? r : i === 1 ? g : b, c = (1 - v - K) / den;
    return c < 0 ? 0 : c > 1 ? 1 : c;
  }
  G.cmykSep = cmyk;
  // bilinear sample of a byte field at field coordinates
  function bil(F, fw, fh, x, y) {
    x -= .5; y -= .5; let ix = Math.floor(x), iy = Math.floor(y); const tx = x - ix, ty = y - iy;
    let x1 = ix + 1, y1 = iy + 1;
    if (ix < 0) ix = 0; else if (ix >= fw) ix = fw - 1; if (x1 < 0) x1 = 0; else if (x1 >= fw) x1 = fw - 1;
    if (iy < 0) iy = 0; else if (iy >= fh) iy = fh - 1; if (y1 < 0) y1 = 0; else if (y1 >= fh) y1 = fh - 1;
    const a = F[iy * fw + ix], b = F[iy * fw + x1], c = F[y1 * fw + ix], d = F[y1 * fw + x1];
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
  }
  // bilinear sample of the wrapping blue-noise tile
  function bn(B, N, x, y) {
    x -= .5; y -= .5; const ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy, m = N - 1;
    const x0 = ix & m, x1 = (ix + 1) & m, y0 = (iy & m) * N, y1 = ((iy + 1) & m) * N;
    const a = B[y0 + x0], b = B[y0 + x1], c = B[y1 + x0], d = B[y1 + x1];
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
  }
  // render one rectangle of the print. J: { x0, y0, w, h, k, src: [rgba per ink] | null, mask: [alpha per ink] | null }
  G.renderBand = function (J) {
    const sc = SC, k = J.k, w = J.w, h = J.h, inks = sc.inks, n = inks.length, out = new Uint8ClampedArray(w * h * 4);
    const W0 = sc.W0, H0 = sc.H0, cx = W0 / 2, cy = H0 / 2, PF = sc.pf, TF = sc.tooth, MT = sc.micro;
    const pr = sc.paper[0], pg = sc.paper[1], pb = sc.paper[2], tl = sc.tlut, sat = sc.sat, mode = sc.screen;
    const tcol = sc.tcol, tprint = sc.tprint, tcov = sc.tcov, L = sc.lut, isCMYK = sc.cmyk, gcr = sc.gcr;
    const sl = sc.sl, shape = sc.shape, gs = sc.gs, cellInv = 1 / sc.cell, aaK = sc.cell * k / gs, rough = sc.rough, gain = sc.gain;
    const BN = sc.bn, gInv = 1 / sc.grain, gK = Math.max(1.2, k * sc.grain * .9), grid = sc.grid, gw = sc.gw, gh = sc.gh, pxInv = 1 / sc.px;
    const thrS = .06 + sc.inkTex * .3, useTex = sc.inkTex > 0, mottAmt = sc.mottAmt, streakAmt = sc.streakAmt, mw = sc.mw, mh = sc.mh;
    const microAmt = sc.microAmt, cov = new Float32Array(n);
    for (let row = 0; row < h; row++) {
      const Y = J.y0 + row, v = (Y + .5) / k;
      for (let col = 0; col < w; col++) {
        const X = J.x0 + col, u = (X + .5) / k, pi = row * w + col, o = pi * 4;
        // the sheet: fibres, formation, crumple and folds (a design-resolution field), plus fine grain at output size
        let shade = bil(PF, W0, H0, u, v) * (1.25 / 255);
        const t = bil(TF, W0, H0, u, v) * (1 / 255);
        if (microAmt) shade *= 1 + microAmt * ((MT[(Y & 255) * 256 + (X & 255)] + MT[(((Y >> 1) + 97) & 255) * 256 + (((X >> 1) + 41) & 255)]) * (1 / 510) - .5);
        let R = pr * shade, Gc = pg * shade, B = pb * shade;
        for (let i = 0; i < n; i++) {
          const ink = inks[i];
          const ux = u - cx - ink.dx, vy = v - cy - ink.dy, pu = ink.cr * ux + ink.sr * vy + cx, pv = -ink.sr * ux + ink.cr * vy + cy;
          const m = J.mask ? J.mask[i][pi] * (1 / 255) : 0;
          let a = 0;
          if (mode === 2) {
            const gx = Math.floor(pu * pxInv), gy = Math.floor(pv * pxInv);
            a = gx >= 0 && gy >= 0 && gx < gw && gy < gh && grid[gy * gw + gx] === i + 1 ? 1 : 0;
          } else {
            const s = J.src[i];
            let r = tl[s[o]], g = tl[s[o + 1]], b = tl[s[o + 2]];
            if (sat !== 1) { const l = .299 * r + .587 * g + .114 * b; r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; r = r < 0 ? 0 : r > 1 ? 1 : r; g = g < 0 ? 0 : g > 1 ? 1 : g; b = b < 0 ? 0 : b > 1 ? 1 : b; }
            if (m > 0 && tprint === 0) { r += (tcol[0] - r) * m; g += (tcol[1] - g) * m; b += (tcol[2] - b) * m; }
            let c = isCMYK ? cmyk(r, g, b, i, gcr) : sep(L, n, i, r, g, b);
            if (gain) { c += gain * c * (1 - c) * 1.6; if (c > 1) c = 1; }
            if (c <= .002) a = 0;
            else if (mode === 0) {
              if (c >= .998) a = 1;
              else {
                const sx = (pu * ink.ca + pv * ink.sa) * cellInv, sy = (-pu * ink.sa + pv * ink.ca) * cellInv;
                const fx = sx - Math.floor(sx) - .5, fy = sy - Math.floor(sy) - .5, ax = fx < 0 ? -fx : fx, ay = fy < 0 ? -fy : fy;
                let sp;
                switch (shape) {
                  case 0: if (ax + ay <= .5) sp = (ax * ax + ay * ay) * 2; else { const bx = .5 - ax, by = .5 - ay; sp = 1 - (bx * bx + by * by) * 2; } break;
                  case 1: { const ey = ay * 1.55; if (ax + ey * .65 <= .5) sp = (ax * ax + ey * ey) * 1.4; else { const bx = .5 - ax, by = .5 - ay; sp = 1.4 - (bx * bx + by * by * 2.4) * 1.6; } break; }
                  case 2: sp = ax > ay ? ax : ay; break;
                  case 3: sp = ax + ay; break;
                  case 4: sp = ay; break;
                  default: sp = ax < ay ? ax : ay;
                }
                if (rough) sp += rough * (bil(TF, W0, H0, pu * 1.7, pv * 1.7) * (1 / 255) - .5) * .22;
                a = (sl[(c * 1024) | 0] - sp) * aaK + .5;
              }
            } else {
              const th = bn(BN, 64, pu * gInv + ink.gox, pv * gInv + ink.goy);
              a = (c - th) * gK + .5;
            }
            a = a < 0 ? 0 : a > 1 ? 1 : a;
          }
          if (m > 0) { if (tprint === 1) a += (tcov[i] - a) * m; else if (tprint === 2) a *= 1 - m; }
          if (a <= 0) continue;
          // ink that skips the low spots of the paper, and density that varies across the sheet
          if (useTex) { const sk = (thrS - t - (bn(BN, 64, u * 2.6 + 17, v * 2.6 + 29) - .5) * .32) * 10; if (sk > 0) a *= sk >= 1 ? 0 : 1 - sk; }
          let dens = 1;
          if (mottAmt) dens -= mottAmt * bil(ink.mott, mw, mh, pu * .5, pv * .5) * (1 / 255);
          if (streakAmt) { const sx = pu | 0; dens -= streakAmt * ink.streak[sx < 0 ? 0 : sx >= W0 ? W0 - 1 : sx]; }
          if (dens < 0) dens = 0;
          const f = a * dens, d = ink.d;
          R *= 1 - f * d[0]; Gc *= 1 - f * d[1]; B *= 1 - f * d[2];
        }
        out[o] = R * 255; out[o + 1] = Gc * 255; out[o + 2] = B * 255; out[o + 3] = 255;
      }
    }
    return out;
  };
}
CORE(window);

/* =================== data =================== */
const INKS = [
  ['Black', '#000000'], ['Federal Blue', '#3d5588'], ['Blue', '#0078bf'], ['Medium Blue', '#3255a4'], ['Cornflower', '#62a8e5'], ['Aqua', '#5ec8e5'],
  ['Teal', '#00838a'], ['Green', '#00a95c'], ['Kelly Green', '#67b346'], ['Hunter Green', '#407060'], ['Mint', '#82d8d5'], ['Yellow', '#ffe800'],
  ['Sunflower', '#ffb511'], ['Orange', '#ff6c2f'], ['Fluorescent Orange', '#ff7477'], ['Bright Red', '#f15060'], ['Scarlet', '#f65058'], ['Crimson', '#e45d50'],
  ['Fluorescent Pink', '#ff48b0'], ['Bubble Gum', '#f984ca'], ['Burgundy', '#914e72'], ['Purple', '#765ba7'], ['Violet', '#9d7ad2'], ['Flat Gold', '#bb8b41'],
  ['Brown', '#925f52'], ['Light Gray', '#88898a'], ['Process Cyan', '#00aeef'], ['Process Magenta', '#ec008c'], ['Process Yellow', '#fff200'], ['Process Black', '#231f20'],
];
const INKHEX = Object.fromEntries(INKS);
const CMYK = [['Process Cyan', .95, 15], ['Process Magenta', .95, 75], ['Process Yellow', .95, 0], ['Process Black', .97, 45]];
const PAPERS = [['Bright white', '#f8f7f3'], ['Natural', '#f2ede2'], ['Cream', '#eee2c6'], ['Newsprint', '#e2ddd0'], ['Recycled grey', '#d6d4cc'], ['Kraft', '#c4a378'], ['Blush', '#f5d2d2'], ['Sky', '#cfe0ec'], ['Signal red', '#e2463b']];
const FONTS = [['Archivo Black', '400'], ['Bebas Neue', '400'], ['Instrument Serif', '400'], ['Playfair Display', '900'], ['Space Grotesk', '700'], ['Inter Tight', '800'], ['JetBrains Mono', '800']];
const FORMATS = [['4:5', '4:5 portrait', 4, 5], ['1:1', 'Square', 1, 1], ['3:4', '3:4 portrait', 3, 4], ['2:3', '2:3 portrait', 2, 3], ['9:16', '9:16 story', 9, 16], ['A-p', 'A-series portrait (A4, A3, A2)', 1, Math.SQRT2], ['5:4', '5:4 landscape', 5, 4], ['3:2', '3:2 landscape', 3, 2], ['16:9', '16:9 landscape', 16, 9], ['A-l', 'A-series landscape', Math.SQRT2, 1], ['img', 'Match the image', 0, 0]];
const SHAPES = ['round', 'ellipse', 'square', 'diamond', 'line', 'cross'], SHAPE_G = [1.4, 1.6, 1, 1.4, 1, 1];
const ink = (name, d = .92) => ({ name, c: INKHEX[name], d });

const DEF = () => ({
  mode: 'riso', fmt: '4:5', seed: 7, nInk: 2,
  inks: [ink('Fluorescent Pink', .9), ink('Medium Blue', .92), ink('Yellow', .9)],
  img: { show: true, fit: 'fill', zoom: 1, x: 0, y: 0, bright: 0, contrast: 1.1, mid: 0, sat: 1.1, invert: false },
  txt: { show: true, text: 'PRESS', font: 'Archivo Black', size: .16, track: .02, lead: .92, align: 'center', x: .5, y: .87, rot: 0, color: '#000000', ink: 1, print: 'solid' },
  ht: { set: 'mono', shape: 'round', cell: 9, angle: 45, gain: .15, rough: .35, gcr: .7 },
  riso: { screen: 'grain', grain: 1.5, cell: 8, angle: 15, streaks: .25 },
  dith: { algo: 'atkinson', px: 2, bias: 0, amount: 1, serp: true, color: false },
  misreg: 3, inkTex: .35, mottle: .3,
  paper: { color: '#f2ede2', tex: .55, fibres: .5, flecks: .25, crumple: 0, folds: 0 },
});
const LOOKS = {
  'Riso pink + blue': { mode: 'riso', nInk: 2, inks: [ink('Fluorescent Pink', .9), ink('Medium Blue', .92)], riso: { screen: 'grain', grain: 1.5 }, misreg: 3, inkTex: .35, mottle: .3, paper: { color: '#f2ede2' }, txt: { ink: 1, print: 'solid' } },
  'Newsprint': { mode: 'halftone', ht: { set: 'mono', shape: 'round', cell: 7, angle: 45, gain: .3, rough: .55 }, inks: [ink('Black', .88)], misreg: 0, inkTex: .25, mottle: .25, paper: { color: '#e2ddd0', tex: .7, fibres: .6, flecks: .45 }, txt: { color: '#000000', print: 'screen' } },
  'CMYK comic': { mode: 'halftone', ht: { set: 'cmyk', shape: 'round', cell: 11, angle: 45, gain: .12, rough: .25, gcr: .7 }, misreg: 2, inkTex: .2, mottle: .2, paper: { color: '#eee2c6', tex: .5 }, txt: { ink: 3, print: 'solid' } },
  'Signal red': { mode: 'riso', nInk: 1, inks: [ink('Black', .9)], riso: { screen: 'grain', grain: 1.8 }, misreg: 0, inkTex: .45, mottle: .35, paper: { color: '#e2463b', tex: .5 }, txt: { ink: 0, print: 'solid' } },
  'Sunset riso': { mode: 'riso', nInk: 3, inks: [ink('Yellow', .9), ink('Fluorescent Pink', .88), ink('Medium Blue', .9)], riso: { screen: 'grain', grain: 1.6 }, misreg: 4, inkTex: .35, mottle: .3, paper: { color: '#f8f7f3' }, txt: { ink: 2, print: 'solid' } },
  'Duotone dots': { mode: 'halftone', ht: { set: 'duo', shape: 'ellipse', cell: 10, angle: 45, gain: .15, rough: .3 }, inks: [ink('Teal', .92), ink('Orange', .92)], misreg: 2, inkTex: .3, mottle: .25, paper: { color: '#f8f7f3' }, txt: { ink: 0, print: 'solid' } },
  'Mac 1-bit': { mode: 'dither', nInk: 1, dith: { algo: 'atkinson', px: 2.5, bias: 0, amount: 1 }, inks: [ink('Black', 1)], misreg: 0, inkTex: 0, mottle: 0, paper: { color: '#f8f7f3', tex: .15, flecks: 0, crumple: 0, folds: 0 }, txt: { color: '#000000', print: 'screen' } },
  'Cobalt grid': { mode: 'dither', nInk: 1, dith: { algo: 'bayer4', px: 4, bias: -.12 }, inks: [ink('Medium Blue', .95)], misreg: 0, inkTex: .3, mottle: .3, paper: { color: '#eee2c6' }, txt: { color: '#000000', print: 'screen' } },
  'Kraft lines': { mode: 'halftone', ht: { set: 'mono', shape: 'line', cell: 8, angle: 30, gain: .2, rough: .5 }, inks: [ink('Black', .85)], misreg: 0, inkTex: .38, mottle: .35, paper: { color: '#c4a378', tex: .7, fibres: .7, flecks: .5, crumple: .45, folds: 1 }, txt: { ink: 0, print: 'solid' } },
};

/* =================== state, history =================== */
let S = DEF();
try { const saved = JSON.parse(localStorage.getItem('press-v1') || 'null'); if (saved && saved.inks) S = merge(DEF(), saved); } catch (e) { }
function merge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') merge(a[k], b[k]); else a[k] = b[k]; } return a; }
const getP = p => p.split('.').reduce((o, k) => o[k], S);
const setP = (p, v) => { const ks = p.split('.'), last = ks.pop(); ks.reduce((o, k) => o[k], S)[last] = v; };
const hist = [JSON.stringify(S)]; let hi = 0;
function commit() {
  const j = JSON.stringify(S); if (j === hist[hi]) return;
  hist.length = hi + 1; hist.push(j); hi++; updHist();
  try { localStorage.setItem('press-v1', j); } catch (e) { }
}
function restore(j) { S = merge(DEF(), JSON.parse(j)); syncUI(); render(); try { localStorage.setItem('press-v1', j); } catch (e) { } }
function updHist() { $('undo').disabled = hi <= 0; $('redo').disabled = hi >= hist.length - 1; }
$('undo').onclick = () => { if (hi > 0) { hi--; restore(hist[hi]); updHist(); } };
$('redo').onclick = () => { if (hi < hist.length - 1) { hi++; restore(hist[hi]); updHist(); } };

/* =================== images =================== */
const IMGS = {}; let imgName = 'Sample';
function makeSample() {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 2000; const g = c.getContext('2d');
  let gr = g.createLinearGradient(0, 0, 0, 2000); gr.addColorStop(0, '#1f5fa8'); gr.addColorStop(.5, '#8fc0e6'); gr.addColorStop(.78, '#f2cdb8'); gr.addColorStop(1, '#e9a27f');
  g.fillStyle = gr; g.fillRect(0, 0, 1600, 2000);
  const blob = (x, y, rx, ry, col, a) => { const r = g.createRadialGradient(x, y, 0, x, y, rx); r.addColorStop(0, col.replace('A', a)); r.addColorStop(1, col.replace('A', 0)); g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y); g.fillStyle = r; g.fillRect(x - rx, y - rx, rx * 2, rx * 2); g.restore(); };
  blob(380, 640, 420, 120, 'rgba(255,255,255,A)', .55); blob(1250, 860, 380, 90, 'rgba(255,255,255,A)', .45);
  blob(820, 1790, 560, 120, 'rgba(70,20,40,A)', .55);
  const sph = (x, y, r, stops) => { const q = g.createRadialGradient(x - r * .38, y - r * .42, r * .04, x, y, r); stops.forEach(([t, cc]) => q.addColorStop(t, cc)); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  sph(800, 1240, 470, [[0, '#fff6e8'], [.18, '#ffb38a'], [.5, '#ff5a6e'], [.82, '#a8204e'], [1, '#4a0f2c']]);
  sph(1260, 560, 150, [[0, '#fffbe0'], [.3, '#ffd43f'], [.85, '#e2771f'], [1, '#9a3d12']]);
  return c;
}
IMGS.sample = makeSample();
const curImg = () => IMGS[S.imgId] || IMGS.sample;
async function loadImage(file) {
  if (!file || !/^image\//.test(file.type)) { status('That file is not an image.'); return; }
  status('Opening ' + (file.name || 'image') + '…');
  try {
    let bmp; try { bmp = await createImageBitmap(file); } catch (e) { bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); }); }
    const id = 'u' + Date.now().toString(36); IMGS[id] = bmp; S.imgId = id; S.img.show = true; imgName = file.name || 'Pasted image';
    Object.assign(S.img, { zoom: 1, x: 0, y: 0 });
    syncUI(); commit(); render(); status('Opened ' + imgName + ' (' + (bmp.width || bmp.naturalWidth) + ' × ' + (bmp.height || bmp.naturalHeight) + ').');
  } catch (e) { status('Could not open that image.'); }
}

/* =================== document geometry =================== */
function docSize() {
  let f = FORMATS.find(x => x[0] === S.fmt) || FORMATS[0], w = f[2], h = f[3];
  if (S.fmt === 'img') { const im = curImg(); w = im.width || im.naturalWidth; h = im.height || im.naturalHeight; }
  return w >= h ? [DESIGN, Math.round(DESIGN * h / w)] : [Math.round(DESIGN * w / h), DESIGN];
}

/* =================== drawing the layers into a region =================== */
const fontCSS = (f, px) => { const e = FONTS.find(x => x[0] === f) || FONTS[0]; return `${e[1]} ${px}px "${e[0]}"`; };
function plate(ctx, k, x0, y0, W0, H0, p) {
  ctx.setTransform(k, 0, 0, k, -x0, -y0);
  if (p) { ctx.translate(W0 / 2 + p.dx, H0 / 2 + p.dy); ctx.rotate(p.rot); ctx.translate(-W0 / 2, -H0 / 2); }
}
function drawImageLayer(ctx, k, x0, y0, w, h, W0, H0, p) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  if (!S.img.show) return;
  plate(ctx, k, x0, y0, W0, H0, p);
  const im = curImg(), iw = im.width || im.naturalWidth, ih = im.height || im.naturalHeight;
  const s0 = S.img.fit === 'fit' ? Math.min(W0 / iw, H0 / ih) : Math.max(W0 / iw, H0 / ih), s = s0 * S.img.zoom, dw = iw * s, dh = ih * s;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(im, (W0 - dw) / 2 + S.img.x * W0, (H0 - dh) / 2 + S.img.y * H0, dw, dh);
}
function drawTextLayer(ctx, k, x0, y0, w, h, W0, H0, p) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
  const T = S.txt; if (!T.show || !T.text.trim()) return false;
  plate(ctx, k, x0, y0, W0, H0, p);
  const size = T.size * H0, track = T.track * size, lines = T.text.split('\n'), lh = size * T.lead;
  ctx.font = fontCSS(T.font, size); ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  const hasLS = 'letterSpacing' in ctx; if (hasLS) ctx.letterSpacing = track + 'px';
  const widths = lines.map(l => hasLS || !track ? ctx.measureText(l).width : [...l].reduce((s, ch) => s + ctx.measureText(ch).width + track, -track));
  const bw = Math.max(...widths);
  ctx.translate(T.x * W0, T.y * H0); ctx.rotate(T.rot * Math.PI / 180);
  lines.forEach((l, i) => {
    const y = (i - (lines.length - 1) / 2) * lh, lw = widths[i];
    let x = T.align === 'left' ? -bw / 2 : T.align === 'right' ? bw / 2 - lw : -lw / 2;
    if (hasLS || !track) ctx.fillText(l, x, y);
    else for (const ch of l) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + track; }
  });
  if (hasLS) ctx.letterSpacing = '0px';
  return true;
}

/* =================== scene: everything the renderer needs, cached by what it depends on =================== */
function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hex2 = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

// blue noise by void and cluster (64 × 64, wraps)
const BN = (() => {
  const N = 64, n = N * N, sig = 1.9, K = new Float32Array(n), E = new Float32Array(n), on = new Uint8Array(n), rank = new Float32Array(n), R = rng(11);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = Math.min(x, N - x), dy = Math.min(y, N - y); K[y * N + x] = Math.exp(-(dx * dx + dy * dy) / (2 * sig * sig)); }
  const add = (p, s) => { const px = p % N, py = (p / N) | 0; for (let y = 0; y < N; y++) { const ky = ((y - py + N) % N) * N, ro = y * N; for (let x = 0; x < N; x++) E[ro + x] += s * K[ky + ((x - px + N) % N)]; } };
  const pick = (want, big) => { let b = -1, bv = big ? -1e9 : 1e9; for (let i = 0; i < n; i++) if (on[i] === want && (big ? E[i] > bv : E[i] < bv)) { bv = E[i]; b = i; } return b; };
  let ones = 0; while (ones < n / 10) { const p = (R() * n) | 0; if (!on[p]) { on[p] = 1; add(p, 1); ones++; } }
  for (let it = 0; it < n; it++) { const c = pick(1, true); on[c] = 0; add(c, -1); const v = pick(0, false); if (v === c) { on[c] = 1; add(c, 1); break; } on[v] = 1; add(v, 1); }
  const on0 = on.slice(), E0 = E.slice();
  for (let r = ones - 1; r >= 0; r--) { const c = pick(1, true); on[c] = 0; add(c, -1); rank[c] = r; }
  on.set(on0); E.set(E0);
  for (let r = ones; r < n; r++) { const v = pick(0, false); on[v] = 1; add(v, 1); rank[v] = r; }
  for (let i = 0; i < n; i++) rank[i] = (rank[i] + .5) / n;
  return rank;
})();
function bayer(n) { let m = [[0]]; while (m.length < n) { const s = m.length, q = []; for (let y = 0; y < s * 2; y++) { q.push([]); for (let x = 0; x < s * 2; x++) q[y].push(4 * m[y % s][x % s] + [0, 2, 3, 1][(y >= s) * 2 + (x >= s)]); } m = q; } return m.map(r => r.map(v => (v + .5) / (n * n))); }
const SLUT = {};
function shapeLUT(si) {
  if (SLUT[si]) return SLUT[si];
  const N = 160, v = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = (x + .5) / N - .5, fy = (y + .5) / N - .5, ax = Math.abs(fx), ay = Math.abs(fy); let sp;
    switch (si) {
      case 0: if (ax + ay <= .5) sp = (ax * ax + ay * ay) * 2; else { const bx = .5 - ax, by = .5 - ay; sp = 1 - (bx * bx + by * by) * 2; } break;
      case 1: { const ey = ay * 1.55; if (ax + ey * .65 <= .5) sp = (ax * ax + ey * ey) * 1.4; else { const bx = .5 - ax, by = .5 - ay; sp = 1.4 - (bx * bx + by * by * 2.4) * 1.6; } break; }
      case 2: sp = Math.max(ax, ay); break; case 3: sp = ax + ay; break; case 4: sp = ay; break; default: sp = Math.min(ax, ay);
    }
    v[y * N + x] = sp;
  }
  v.sort(); const L = new Float32Array(1025); for (let j = 0; j <= 1024; j++) L[j] = v[Math.min(N * N - 1, Math.round(j / 1024 * (N * N - 1)))] + 1e-6;
  return SLUT[si] = L;
}
// separation table: for each colour, the ink coverages whose printed overlap best matches it (multiplied inks on paper)
function buildLUT(ds) {
  const n = ds.length, S3 = 33, L = new Float32Array(S3 * S3 * S3 * n), a = new Float64Array(n).fill(.3);
  const A = new Float64Array(n * n), gv = new Float64Array(n), J = new Float64Array(3 * n), res = new Float64Array(3);
  for (let bi = 0; bi < S3; bi++) for (let gi = 0; gi < S3; gi++) for (let ri = 0; ri < S3; ri++) {
    const T = [ri / 32, gi / 32, bi / 32].map(x => Math.log(Math.max(.004, x)));
    for (let it = 0; it < 16; it++) {
      for (let c = 0; c < 3; c++) { let f = 0; for (let i = 0; i < n; i++) { const q = Math.max(.004, 1 - a[i] * ds[i][c]); f += Math.log(q); J[c * n + i] = -ds[i][c] / q; } res[c] = f - T[c]; }
      for (let i = 0; i < n; i++) { gv[i] = .0006 * a[i]; for (let j = 0; j < n; j++) { let s = i === j ? .0006 + 1e-4 : 0; for (let c = 0; c < 3; c++) s += J[c * n + i] * J[c * n + j]; A[i * n + j] = s; } for (let c = 0; c < 3; c++) gv[i] += J[c * n + i] * res[c]; }
      const d = solve(A, gv.map(x => -x), n); let mv = 0;
      for (let i = 0; i < n; i++) { const na = clamp(a[i] + d[i], 0, 1); mv = Math.max(mv, Math.abs(na - a[i])); a[i] = na; }
      if (mv < 1e-4) break;
    }
    const o = ((bi * S3 + gi) * S3 + ri) * n; for (let i = 0; i < n; i++) L[o + i] = a[i];
  }
  return L;
}
function solve(A, b, n) {
  const M = [], x = new Float64Array(n);
  for (let i = 0; i < n; i++) M.push([...Array.from({ length: n }, (_, j) => A[i * n + j]), b[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i] || 1e-9; for (let r = i + 1; r < n; r++) { const f = M[r][i] / d; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; } }
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / (M[i][i] || 1e-9); }
  return x;
}
// value noise built from random grids (fast), summed over octaves; returns 0..1
function noise(W, H, octs, R) {
  const out = new Float32Array(W * H); let tot = 0;
  for (const [cell, amp] of octs) {
    const gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2, g = new Float32Array(gw * gh); for (let i = 0; i < g.length; i++) g[i] = R();
    const ox = R() * cell, oy = R() * cell, inv = 1 / cell;
    for (let y = 0; y < H; y++) {
      const fy = (y + oy) * inv, iy = fy | 0; let ty = fy - iy; ty = ty * ty * (3 - 2 * ty); const r0 = iy * gw, r1 = r0 + gw, ro = y * W;
      for (let x = 0; x < W; x++) { const fx = (x + ox) * inv, ix = fx | 0; let tx = fx - ix; tx = tx * tx * (3 - 2 * tx); const a = g[r0 + ix], b = g[r0 + ix + 1], c = g[r1 + ix], d = g[r1 + ix + 1]; out[ro + x] += amp * ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty); }
    }
    tot += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function makePaper(W, H, P, seed) {
  const R = rng(seed * 7919 + 3), n = W * H;
  const cloud = noise(W, H, [[110, .5], [46, .3], [18, .2]], R), grain = noise(W, H, [[2.4, .55], [1.2, .45]], R);
  // fibres and flecks, drawn as strokes
  const fc = document.createElement('canvas'); fc.width = W; fc.height = H; const g = fc.getContext('2d');
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, W, H); g.lineCap = 'round';
  const nf = Math.round(W * H * .0045 * P.fibres);
  for (let i = 0; i < nf; i++) {
    const x = R() * W, y = R() * H, a = R() * Math.PI * 2, L = 5 + R() * R() * 45, bend = (R() - .5) * L * .5, light = R() < .55;
    g.strokeStyle = light ? `rgba(255,255,255,${.06 + R() * .12})` : `rgba(0,0,0,${.04 + R() * .09})`; g.lineWidth = .35 + R() * .9;
    const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L, mx = (x + ex) / 2 - Math.sin(a) * bend, my = (y + ey) / 2 + Math.cos(a) * bend;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
  }
  const nk = Math.round(W * H * .00022 * P.flecks);
  for (let i = 0; i < nk; i++) {
    const x = R() * W, y = R() * H; g.fillStyle = g.strokeStyle = `rgba(0,0,0,${.25 + R() * .5})`;
    if (R() < .6) { g.beginPath(); g.arc(x, y, .4 + R() * R() * 1.6, 0, Math.PI * 2); g.fill(); }
    else { const a = R() * 6.3, L = 2 + R() * 9; g.lineWidth = .4 + R() * .6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + .6) * L * .5, y + Math.sin(a + .6) * L * .5, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  }
  const fib = g.getImageData(0, 0, W, H).data;
  // crumple: lit relief of a ridged noise height field
  let lit = null;
  if (P.crumple > 0) {
    const hgt = noise(W, H, [[260, .45], [120, .3], [55, .17], [24, .08]], R); for (let i = 0; i < n; i++) hgt[i] = 1 - Math.abs(hgt[i] - .5) * 2;
    lit = new Float32Array(n); const lx = -.6, ly = -.8;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; lit[i] = ((hgt[i + 1] - hgt[i - 1]) * lx + (hgt[i + W] - hgt[i - W]) * ly) * 26; }
  }
  const folds = []; for (let f = 0; f < P.folds; f++) { const vert = f % 2 === 0, a = (vert ? Math.PI / 2 : 0) + (R() - .5) * .08, px = W * (.3 + R() * .4), py = H * (.3 + R() * .4); folds.push([Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2), px, py, R() < .5 ? 1 : -1]); }
  const pf = new Uint8Array(n), tooth = new Uint8Array(n), tex = P.tex;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, fd = (fib[i * 4] - 128) / 128;
    let s = 1 - tex * (.07 * (cloud[i] - .5) * 2 + .05 * (grain[i] - .5) * 2 - .1 * fd) - (fd < -.35 ? (-fd - .35) * .5 : 0);
    if (lit) s *= 1 + P.crumple * .32 * clamp(lit[i], -1.2, 1.2);
    for (const [nx, ny, px, py, sd] of folds) { const d = (x - px) * nx + (y - py) * ny, ad = Math.abs(d); s *= (1 + .045 * Math.tanh(d / 90) * sd) * (1 - .16 * Math.exp(-ad * ad / 2.2)) * (1 + .07 * Math.exp(-(ad - 3.2) * (ad - 3.2) / 3)); }
    pf[i] = clamp(Math.round(s / 1.25 * 255), 0, 255);
    tooth[i] = clamp(Math.round((.5 + (grain[i] - .5) * 1.7 + fd * .3 + (cloud[i] - .5) * .14) * 255), 0, 255);
  }
  return { pf, tooth };
}
function inkFields(W, H, n, seed) {
  const R = rng(seed * 104729 + 17), mw = Math.ceil(W / 2), mh = Math.ceil(H / 2), mott = [], streak = [];
  for (let i = 0; i < 4; i++) {
    const m = noise(mw, mh, [[34, .45], [13, .33], [5, .22]], R), mb = new Uint8Array(mw * mh); for (let j = 0; j < m.length; j++) mb[j] = clamp(Math.round((m[j] - .3) / .4 * 255), 0, 255); mott.push(mb);
    const s1 = noise(W, 1, [[2.5, .2], [8, .3], [30, .3], [110, .2]], R), st = new Float32Array(W); for (let x = 0; x < W; x++) st[x] = Math.max(0, (s1[x] - .5) * 2.2); streak.push(st);
  }
  return { mott, streak, mw, mh };
}
const MICRO = (() => { const R = rng(5), m = new Uint8Array(65536); for (let i = 0; i < m.length; i++) m[i] = (R() * 256) | 0; return m; })();

function activeInks() {
  if (S.mode === 'halftone' && S.ht.set === 'cmyk') return CMYK.map(([nm, d, ang]) => ({ name: nm, c: INKHEX[nm], d, ang: ang + S.ht.angle - 45 }));
  const n = S.mode === 'halftone' ? (S.ht.set === 'duo' ? 2 : 1) : S.nInk;
  const base = S.mode === 'halftone' ? S.ht.angle : S.riso.angle;
  return S.inks.slice(0, n).map((k, i) => ({ ...k, ang: base + (S.mode === 'halftone' ? [0, 30, 60][i] : [0, 30, 60][i]) }));
}
// ink offsets for misregistration: the first ink is the key, the others wander by up to the slider value
function plates(n) {
  const R = rng(S.seed * 31 + 5); const out = [];
  for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, r = .45 + R() * .55, rt = (R() - .5) * 2; out.push(i === 0 || !S.misreg ? { dx: 0, dy: 0, rot: 0 } : { dx: Math.cos(a) * r * S.misreg, dy: Math.sin(a) * r * S.misreg, rot: rt * S.misreg * .0007 }); }
  return out;
}
const cache = {}; let sceneVer = 0, scene = null, sceneKey = '';
function toneLUT() {
  const t = new Float32Array(256), I = S.img, gam = Math.pow(2, -I.mid);
  for (let i = 0; i < 256; i++) { let v = i / 255; v = (v - .5) * I.contrast + .5 + I.bright; v = clamp(v, 0, 1); v = Math.pow(v, gam); if (I.invert) v = 1 - v; t[i] = v; }
  return t;
}
function buildScene() {
  const [W0, H0] = docSize(), list = activeInks(), n = list.length, pl = plates(n);
  const paperKey = JSON.stringify([W0, H0, S.seed, S.paper.tex, S.paper.fibres, S.paper.flecks, S.paper.crumple, S.paper.folds]);
  if (cache.paperKey !== paperKey) { Object.assign(cache, makePaper(W0, H0, S.paper, S.seed)); cache.paperKey = paperKey; }
  const inkKey = JSON.stringify([W0, H0, S.seed]);
  if (cache.inkKey !== inkKey) { cache.ink = inkFields(W0, H0, 4, S.seed); cache.inkKey = inkKey; }
  const ds = list.map(k => hex2(k.c).map(c => (1 - c) * k.d));
  const isCMYK = S.mode === 'halftone' && S.ht.set === 'cmyk';
  const lutKey = JSON.stringify(ds);
  if (!isCMYK && cache.lutKey !== lutKey) { cache.lut = buildLUT(ds); cache.lutKey = lutKey; }
  const tcol = hex2(S.txt.color), shapeI = SHAPES.indexOf(S.ht.shape);
  const screen = S.mode === 'dither' ? 2 : S.mode === 'riso' && S.riso.screen === 'grain' ? 1 : 0;
  const R = rng(S.seed * 13 + 1);
  const sc = {
    W0, H0, screen, cmyk: isCMYK, gcr: S.ht.gcr, lut: isCMYK ? null : cache.lut,
    shape: S.mode === 'riso' ? (S.riso.screen === 'lines' ? 4 : 0) : shapeI, cell: S.mode === 'riso' ? S.riso.cell : S.ht.cell,
    gain: S.mode === 'halftone' ? S.ht.gain * .5 : S.mode === 'riso' ? .04 : 0, rough: S.mode === 'halftone' ? S.ht.rough : S.mode === 'riso' ? .3 : 0,
    grain: S.riso.grain, bn: BN, tlut: toneLUT(), sat: S.img.sat, tcol, tprint: ['screen', 'solid', 'knock'].indexOf(S.txt.print),
    paper: hex2(S.paper.color), pf: cache.pf, tooth: cache.tooth, micro: MICRO, microAmt: .05 * S.paper.tex,
    inkTex: S.inkTex, mottAmt: S.mottle * .5, streakAmt: S.mode === 'riso' ? S.riso.streaks * .35 : 0, mw: cache.ink.mw, mh: cache.ink.mh,
    grid: null, gw: 0, gh: 0, px: S.dith.px,
    inks: list.map((k, i) => { const ang = k.ang * Math.PI / 180, p = pl[i]; return { d: ds[i], ca: Math.cos(ang), sa: Math.sin(ang), dx: p.dx, dy: p.dy, cr: Math.cos(p.rot), sr: Math.sin(p.rot), gox: R() * 64, goy: R() * 64, mott: cache.ink.mott[i], streak: cache.ink.streak[i] }; }),
  };
  sc.sl = shapeLUT(sc.shape); sc.gs = SHAPE_G[sc.shape];
  const ti = S.txt.ink === 'all' ? -1 : Math.min(+S.txt.ink || 0, n - 1);
  sc.tcov = S.txt.print === 'solid' ? Float32Array.from(list.map((_, i) => ti < 0 || i === ti ? 1 : 0)) : Float32Array.from(list.map((_, i) => isCMYK ? cmykSep(tcol[0], tcol[1], tcol[2], i, S.ht.gcr) : sepLUT(cache.lut, n, i, tcol[0], tcol[1], tcol[2])));
  if (screen === 2) Object.assign(sc, ditherGrid(sc, W0, H0, ds));
  return sc;
}
// dither: one decision per cell of the grid, the same at any output size
function ditherGrid(sc, W0, H0, ds) {
  const px = S.dith.px, gw = Math.ceil(W0 / px), gh = Math.ceil(H0 / px), k = 1 / px;
  const c1 = canv(gw, gh), c2 = canv(gw, gh);
  drawImageLayer(c1.x, k, 0, 0, gw, gh, W0, H0, null); const hasT = S.txt.print === 'screen' && drawTextLayer(c2.x, k, 0, 0, gw, gh, W0, H0, null);
  const src = c1.x.getImageData(0, 0, gw, gh).data, msk = hasT ? c2.x.getImageData(0, 0, gw, gh).data : null, tl = sc.tlut, sat = sc.sat, tc = sc.tcol;
  const N = gw * gh, rgb = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    let r = tl[src[i * 4]], g = tl[src[i * 4 + 1]], b = tl[src[i * 4 + 2]];
    if (sat !== 1) { const l = .299 * r + .587 * g + .114 * b; r = clamp(l + (r - l) * sat, 0, 1); g = clamp(l + (g - l) * sat, 0, 1); b = clamp(l + (b - l) * sat, 0, 1); }
    if (msk) { const m = msk[i * 4 + 3] / 255; r += (tc[0] - r) * m; g += (tc[1] - g) * m; b += (tc[2] - b) * m; }
    rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b;
  }
  // palette, relative to the paper: paper itself, then each ink printed on it
  const pal = [[1, 1, 1], ...ds.map(d => d.map(x => 1 - x))], lum = c => .299 * c[0] + .587 * c[1] + .114 * c[2];
  const order = pal.map((c, i) => [lum(c), i]).sort((a, b) => a[0] - b[0]), lo = order[0][0], hi = order[order.length - 1][0] || 1;
  const lv = order.map(([l]) => (l - lo) / ((hi - lo) || 1)), idxOf = order.map(o => o[1]), nl = lv.length;
  const grid = new Uint8Array(N), A = S.dith.algo, bias = S.dith.bias, amt = S.dith.amount, useCol = S.dith.color && pal.length > 2;
  const K = { fs: [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1], 16], atkinson: [[1, 0, 1], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1], [0, 2, 1], 8], jjn: [[1, 0, 7], [2, 0, 5], [-2, 1, 3], [-1, 1, 5], [0, 1, 7], [1, 1, 5], [2, 1, 3], [-2, 2, 1], [-1, 2, 3], [0, 2, 5], [1, 2, 3], [2, 2, 1], 48], stucki: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1], 42], burkes: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], 32], sierra: [[1, 0, 5], [2, 0, 3], [-2, 1, 2], [-1, 1, 4], [0, 1, 5], [1, 1, 4], [2, 1, 2], [-1, 2, 2], [0, 2, 3], [1, 2, 2], 32], sierralite: [[1, 0, 2], [-1, 1, 1], [0, 1, 1], 4] }[A];
  if (K) {
    const div = K[K.length - 1], taps = K.slice(0, -1);
    if (useCol) {
      const e = rgb.slice(); for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) e[i * 3 + c] += bias;
      for (let y = 0; y < gh; y++) { const rev = S.dith.serp && y & 1; for (let xi = 0; xi < gw; xi++) { const x = rev ? gw - 1 - xi : xi, i = y * gw + x; let best = 0, bd = 1e9; for (let p = 0; p < pal.length; p++) { const dr = e[i * 3] - pal[p][0], dg = e[i * 3 + 1] - pal[p][1], db = e[i * 3 + 2] - pal[p][2], dd = dr * dr * .3 + dg * dg * .59 + db * db * .11; if (dd < bd) { bd = dd; best = p; } } grid[i] = best; for (let c = 0; c < 3; c++) { const er = (e[i * 3 + c] - pal[best][c]) * amt / div; for (const [dx, dy, wt] of taps) { const xx = x + (rev ? -dx : dx), yy = y + dy; if (xx >= 0 && xx < gw && yy < gh) e[(yy * gw + xx) * 3 + c] += er * wt; } } } }
    } else {
      const e = new Float32Array(N); for (let i = 0; i < N; i++) e[i] = .299 * rgb[i * 3] + .587 * rgb[i * 3 + 1] + .114 * rgb[i * 3 + 2] + bias;
      for (let y = 0; y < gh; y++) { const rev = S.dith.serp && y & 1; for (let xi = 0; xi < gw; xi++) { const x = rev ? gw - 1 - xi : xi, i = y * gw + x, v = e[i]; let best = 0, bd = 1e9; for (let l = 0; l < nl; l++) { const dd = Math.abs(v - lv[l]); if (dd < bd) { bd = dd; best = l; } } grid[i] = idxOf[best]; const er = (v - lv[best]) * amt / div; for (const [dx, dy, wt] of taps) { const xx = x + (rev ? -dx : dx), yy = y + dy; if (xx >= 0 && xx < gw && yy < gh) e[yy * gw + xx] += er * wt; } } }
    }
  } else {
    const bm = /^bayer/.test(A) ? bayer(+A.slice(5)) : null, bs = bm ? bm.length : 0, R = rng(S.seed + 99);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x, th = bm ? bm[y % bs][x % bs] : A === 'blue' ? BN[(y & 63) * 64 + (x & 63)] : A === 'random' ? R() : .5;
      if (useCol) { let best = 0, bd = 1e9; const sp = 1 / (nl - 1); for (let p = 0; p < pal.length; p++) { let dd = 0; for (let c = 0; c < 3; c++) { const q = rgb[i * 3 + c] + bias + (th - .5) * sp - pal[p][c]; dd += q * q; } if (dd < bd) { bd = dd; best = p; } } grid[i] = best; }
      else { const v = clamp(.299 * rgb[i * 3] + .587 * rgb[i * 3 + 1] + .114 * rgb[i * 3 + 2] + bias, 0, 1); let l = 0; while (l < nl - 1 && v > lv[l + 1]) l++; if (l < nl - 1) { const f = (v - lv[l]) / ((lv[l + 1] - lv[l]) || 1); if (f > th) l++; } grid[i] = idxOf[l]; }
    }
  }
  return { grid, gw, gh, px };
}
function canv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, x: c.getContext('2d', { willReadFrequently: true }) }; }

/* =================== worker pool =================== */
const WSRC = `(${CORE.toString()})(self);self.onmessage=e=>{const d=e.data;if(d.type==='scene'){self.setScene(d.scene);return}const out=self.renderBand(d.job);self.postMessage({id:d.id,out},[out.buffer]);};`;
const pool = []; let jobId = 0; const waiting = new Map(), queue = [];
(() => {
  let url = null; try { url = URL.createObjectURL(new Blob([WSRC], { type: 'text/javascript' })); } catch (e) { }
  const nw = clamp((navigator.hardwareConcurrency || 4) - 1, 1, 6);
  for (let i = 0; i < nw && url; i++) {
    try { const w = new Worker(url); const W = { w, ver: -1, busy: false }; w.onmessage = e => { const cb = waiting.get(e.data.id); waiting.delete(e.data.id); W.busy = false; cb && cb(e.data.out); pump(); }; w.onerror = () => { W.dead = true; W.busy = false; pump(); }; pool.push(W); } catch (e) { break; }
  }
})();
function pump() {
  for (const W of pool) {
    if (W.busy || W.dead) continue;
    let t = null; while (queue.length) { const q = queue.shift(); if (q.ver === sceneVer) { t = q; break; } q.res(null); }
    if (!t) return;
    if (W.ver !== sceneVer) { W.w.postMessage({ type: 'scene', scene }); W.ver = sceneVer; }
    W.busy = true; const id = ++jobId; waiting.set(id, t.res);
    const bufs = []; for (const arr of [...(t.job.src || []), ...(t.job.mask || [])]) if (arr && !bufs.includes(arr.buffer)) bufs.push(arr.buffer);
    W.w.postMessage({ id, job: t.job }, bufs);
  }
}
const live = () => pool.some(W => !W.dead);
function runJob(job) {
  if (!live()) return new Promise(res => setTimeout(() => { setScene(scene); res(renderBand(job)); }, 0));
  return new Promise(res => { queue.push({ job, res, ver: sceneVer }); pump(); });
}
// draw the layers for one region (each ink on its own plate) and hand it to the renderer
const bandC = canv(16, 16), maskC = canv(16, 16);
function regionJob(x0, y0, w, h, k) {
  const sc = scene, n = sc.inks.length, [W0, H0] = [sc.W0, sc.H0];
  if (bandC.c.width !== w || bandC.c.height !== h) { bandC.c.width = maskC.c.width = w; bandC.c.height = maskC.c.height = h; }
  const pl = sc.inks.map(i => ({ dx: i.dx, dy: i.dy, rot: Math.atan2(i.sr, i.cr) })), same = pl.every(p => !p.dx && !p.dy && !p.rot);
  const needSrc = sc.screen !== 2, needMask = S.txt.show && (sc.tprint !== 0 || sc.screen !== 2);
  const src = needSrc ? [] : null, mask = needMask ? [] : null;
  for (let i = 0; i < n; i++) {
    if (same && i > 0) { if (src) src.push(src[0]); if (mask) mask.push(mask[0]); continue; }
    if (src) { drawImageLayer(bandC.x, k, x0, y0, w, h, W0, H0, pl[i]); src.push(bandC.x.getImageData(0, 0, w, h).data); }
    if (mask) { drawTextLayer(maskC.x, k, x0, y0, w, h, W0, H0, pl[i]); const d = maskC.x.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h); for (let j = 0; j < m.length; j++) m[j] = d[j * 4 + 3]; mask.push(m); }
  }
  return { x0, y0, w, h, k, src, mask };
}
async function ensureScene() {
  const key = JSON.stringify([S, S.imgId || '', imgName]);
  if (key === sceneKey && scene) return scene;
  await fontsReady(); scene = buildScene(); sceneKey = key; sceneVer++; setScene(scene); queue.splice(0).forEach(t => t.res(null));
  return scene;
}
let fontP = null;
function fontsReady() {
  const f = FONTS.find(x => x[0] === S.txt.font) || FONTS[0];
  return document.fonts ? Promise.race([document.fonts.load(`${f[1]} 64px "${f[0]}"`), new Promise(r => setTimeout(r, 1500))]) : Promise.resolve();
}

/* =================== preview =================== */
const cv = $('cv'), cx = cv.getContext('2d'); let gen = 0, kPrev = 1, rendering = false;
function previewScale() { const fr = $('frame').getBoundingClientRect(), [W0, H0] = docSize(), dpr = Math.min(2, devicePixelRatio || 1); return clamp(Math.min(fr.width / W0, fr.height / H0) * dpr, .35, 1); }
let renderTimer = 0;
function render(draft) {
  clearTimeout(renderTimer);
  if (draft) { renderTimer = setTimeout(() => doRender(true), 0); clearTimeout(render.fullT); render.fullT = setTimeout(() => doRender(false), 260); }
  else renderTimer = setTimeout(() => doRender(false), 0);
}
async function doRender(draft) {
  const my = ++gen; const t0 = performance.now();
  await ensureScene(); if (my !== gen) return;
  kPrev = previewScale(); const k = draft ? kPrev * .5 : kPrev, W = Math.round(scene.W0 * k), H = Math.round(scene.H0 * k);
  const FW = Math.round(scene.W0 * kPrev), FH = Math.round(scene.H0 * kPrev);
  if (cv.width !== FW || cv.height !== FH) { cv.width = FW; cv.height = FH; }
  const buf = canv(W, H), bh = draft ? 64 : 48, jobs = [];
  for (let y = 0; y < H; y += bh) {
    const h = Math.min(bh, H - y), job = regionJob(0, y, W, h, k);
    jobs.push(runJob(job).then(out => { if (!out || my !== gen) return; buf.x.putImageData(new ImageData(out, W, h), 0, y); cx.imageSmoothingEnabled = true; cx.drawImage(buf.c, 0, y, W, h, 0, y * FH / H, FW, h * FH / H); }));
  }
  await Promise.all(jobs);
  if (my === gen && !draft) lastMs = performance.now() - t0;
}
let lastMs = 0;
new ResizeObserver(() => { if (scene && Math.abs(previewScale() - kPrev) > .02) render(); }).observe($('frame'));

/* =================== inspect (loupe at export size) =================== */
const lp = $('loupe'), lpx = lp.getContext('2d'); let inspecting = false, lpBusy = false, lpNext = null;
function setInspect(on) { inspecting = on; document.body.classList.toggle('inspect', on); $('inspect').classList.toggle('on', on); $('inspect').setAttribute('aria-pressed', on); if (!on) { lp.classList.remove('on'); $('lpNote').classList.remove('on'); } status(on ? 'Inspect: move over the print to see it at 100% of the export size. Press I or click Inspect to stop.' : ''); }
$('inspect').onclick = () => setInspect(!inspecting);
async function loupeAt(e) {
  const r = cv.getBoundingClientRect(), u = (e.clientX - r.left) / r.width * scene.W0, v = (e.clientY - r.top) / r.height * scene.H0;
  lp.style.left = (e.clientX - 120) + 'px'; lp.style.top = (e.clientY - 120) + 'px'; lp.classList.add('on');
  const [ew, eh] = exportSize(), k = ew / scene.W0, dpr = Math.min(2, devicePixelRatio || 1), sz = Math.round(240 * dpr);
  const note = $('lpNote'); note.textContent = `100% · ${ew} × ${eh}`; note.style.left = (e.clientX - 60) + 'px'; note.style.top = (e.clientY + 128) + 'px'; note.classList.add('on');
  if (lpBusy) { lpNext = e; return; } lpBusy = true;
  const job = regionJob(Math.round(u * k - sz / 2), Math.round(v * k - sz / 2), sz, sz, k), out = await runJob(job);
  if (out) { if (lp.width !== sz) { lp.width = lp.height = sz; } lpx.putImageData(new ImageData(out, sz, sz), 0, 0); }
  lpBusy = false; if (lpNext && inspecting) { const n = lpNext; lpNext = null; loupeAt(n); }
}

/* =================== moving the text (or the image) by dragging =================== */
let drag = null;
cv.addEventListener('pointerdown', e => {
  if (inspecting || !scene) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); cv.classList.add('drag');
  const t = S.txt.show && S.txt.text.trim() ? 'txt' : 'img'; drag = { t, x: e.clientX, y: e.clientY, a: t === 'txt' ? [S.txt.x, S.txt.y] : [S.img.x, S.img.y] };
});
cv.addEventListener('pointermove', e => {
  if (inspecting) { if (scene) loupeAt(e); return; }
  if (!drag) return; const r = cv.getBoundingClientRect(), dx = (e.clientX - drag.x) / r.width, dy = (e.clientY - drag.y) / r.height;
  if (drag.t === 'txt') { S.txt.x = clamp(drag.a[0] + dx, -.2, 1.2); S.txt.y = clamp(drag.a[1] + dy, -.2, 1.2); } else { S.img.x = clamp(drag.a[0] + dx, -1, 1); S.img.y = clamp(drag.a[1] + dy, -1, 1); }
  syncOutputs(); render(true);
});
const endDrag = () => { if (!drag) return; drag = null; cv.classList.remove('drag'); commit(); render(); };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('pointerleave', () => { if (inspecting) { lp.classList.remove('on'); $('lpNote').classList.remove('on'); } });

/* =================== export =================== */
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAXPX = IOS ? 16.7e6 : 1.2e8;
function sizeOptions() {
  const [W0, H0] = docSize(), a = S.fmt[0] === 'A', o = [];
  const add = (label, long, key) => { const k = long / DESIGN, w = Math.round(W0 * k), h = Math.round(H0 * k); if (w * h <= MAXPX) o.push([key, `${label} · ${w} × ${h}`]); };
  if (a) { add('A4 at 300 dpi', 3508, 'a4'); add('A3 at 300 dpi', 4961, 'a3'); add('A2 at 300 dpi', 7016, 'a2'); }
  for (const L of [1500, 2000, 3000, 4000, 6000, 8000]) add(L === 8000 ? '8K' : L + ' px', L, String(L));
  return o;
}
const SIZE_LONG = { a4: 3508, a3: 4961, a2: 7016 };
function exportSize() { const [W0, H0] = docSize(), v = $('size').value || '4000', L = SIZE_LONG[v] || +v, k = L / DESIGN; return [Math.round(W0 * k), Math.round(H0 * k)]; }
function fillSizes() { const s = $('size'), cur = s.value || localStorage.getItem('press-size') || '4000', o = sizeOptions(); s.innerHTML = o.map(([k, l]) => `<option value="${k}">${l}</option>`).join(''); s.value = o.some(x => x[0] === cur) ? cur : (o.find(x => x[0] === '4000') || o[o.length - 1])[0]; }
$('size').onchange = () => localStorage.setItem('press-size', $('size').value);
function busy(b, on, label) { if (on) { b.dataset.label ??= b.textContent; b.textContent = label; b.classList.add('busy'); b.setAttribute('aria-busy', 'true'); } else { b.textContent = b.dataset.label; b.classList.remove('busy'); b.removeAttribute('aria-busy'); b.style.removeProperty('--p'); } }
let exporting = false;
async function doExport() {
  if (exporting) return; exporting = true; const btn = $('dl'); busy(btn, true, 'Printing… 0%'); $('dlTop').disabled = true;
  try {
    await ensureScene(); const [W, H] = exportSize(), k = W / scene.W0, out = canv(W, H), bh = Math.max(16, Math.min(160, Math.floor(4e6 / W)));
    status(`Printing ${W} × ${H}…`); let done = 0; const jobs = [], total = Math.ceil(H / bh), myVer = sceneVer;
    for (let y = 0; y < H; y += bh) {
      const h = Math.min(bh, H - y);
      // hand bands out a few at a time so the page stays responsive and memory stays small
      while (queue.length > pool.length * 2) await new Promise(r => setTimeout(r, 15));
      if (sceneVer !== myVer) throw new Error('The print changed while exporting. Try again.');
      const pr = runJob(regionJob(0, y, W, h, k)).then(px => { if (!px) throw new Error('The print changed while exporting. Try again.'); out.x.putImageData(new ImageData(px, W, h), 0, y); done++; const p = Math.round(done / total * 100); btn.textContent = `Printing… ${p}%`; btn.style.setProperty('--p', p + '%'); });
      jobs.push(pr); if (!live()) await pr;
    }
    await Promise.all(jobs);
    btn.textContent = 'Saving…'; status('Encoding the PNG…');
    const blob = await new Promise(r => out.c.toBlob(r, 'image/png')); if (!blob) throw new Error('The browser could not encode an image this large. Try a smaller size.');
    out.c.width = out.c.height = 1;
    await offer(await withDpi(blob, 300), `press-${S.mode}-${W}x${H}.png`);
  } catch (e) { status(e.message || 'Could not export.'); }
  busy(btn, false); $('dlTop').disabled = false; exporting = false;
}
$('dl').onclick = doExport; $('dlTop').onclick = doExport;
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
async function withDpi(blob, dpi) {
  const b = new Uint8Array(await blob.arrayBuffer()), ppm = Math.round(dpi / .0254), ch = new Uint8Array(21), dv = new DataView(ch.buffer);
  dv.setUint32(0, 9); ch.set([112, 72, 89, 115], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); ch[16] = 1;
  let c = 0xffffffff; for (let i = 4; i < 17; i++) c = CRC[(c ^ ch[i]) & 255] ^ (c >>> 8); dv.setUint32(17, (c ^ 0xffffffff) >>> 0);
  return new Blob([b.subarray(0, 33), ch, b.subarray(33)], { type: 'image/png' });
}
let dl = null; const status = m => $('st').textContent = m;
(async () => { if (window.claude && claude.use) { try { dl = await claude.use('downloads'); } catch (e) { dl = null; } } })();
function shareCard(blob, name, fallback) {
  const file = new File([blob], name, { type: 'image/png' });
  const canFiles = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
  document.getElementById('shareCard')?.remove();
  const mb = (blob.size / 1048576).toFixed(1), c = document.createElement('div'); c.id = 'shareCard'; c.className = 'glass'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Save your print');
  c.innerHTML = `<div class="sc-t">Print ready <span>${mb} MB</span></div><div class="sc-b"><button class="pri" id="scPhotos">Save to Photos</button><button id="scFile">Save as file</button><button id="scX" aria-label="Close">✕</button></div><p class="sc-h">${canFiles ? 'In the share sheet, tap <b>Save Image</b>.' : 'Opens the image: press and hold it, then tap <b>Save to Photos</b>.'}</p>`;
  document.body.appendChild(c);
  const viewer = () => { const url = URL.createObjectURL(blob), v = document.createElement('div'); v.id = 'photoView'; v.innerHTML = `<p>Press and hold the image, then tap <b>Save to Photos</b>.</p><img alt="Your print" src="${url}"><button id="pvX">Done</button>`; document.body.appendChild(v); v.querySelector('#pvX').onclick = () => { v.remove(); URL.revokeObjectURL(url); }; };
  c.querySelector('#scPhotos').onclick = async () => { if (canFiles) { try { await navigator.share({ files: [file] }); status('Shared ' + name); c.remove(); return; } catch (e) { if (e && e.name === 'AbortError') return; } } c.remove(); viewer(); };
  c.querySelector('#scFile').onclick = () => { c.remove(); fallback(); };
  c.querySelector('#scX').onclick = () => c.remove();
  status('Print ready.'); return true;
}
async function offer(blob, name) { if (matchMedia('(pointer: coarse)').matches && shareCard(blob, name, () => offerFile(blob, name))) return; return offerFile(blob, name); }
async function offerFile(blob, name) {
  if (dl) { try { await dl.save({ filename: name, data: blob }); status('Saved ' + name); } catch (e) { status(e && e.code === 'declined' ? 'Save cancelled.' : 'Could not save: ' + (e && e.message || e)); } return; }
  if (!window.claude) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); status('Downloaded ' + name); return; }
  status('Saving files is not available in this view. Open the artifact on claude.ai to save.');
}

/* =================== panel =================== */
const fmtN = (d = 0, s = '') => v => (+v).toFixed(d) + s;
const pct = v => Math.round(v * 100) + '%';
const ROWS = {
  imgRows: [['img.zoom', 'Zoom', .5, 3, .01, pct], ['img.x', 'Move across', -.6, .6, .005, pct], ['img.y', 'Move down', -.6, .6, .005, pct], ['img.bright', 'Brightness', -.5, .5, .01, pct], ['img.contrast', 'Contrast', .3, 2.5, .01, pct], ['img.mid', 'Midtones', -1, 1, .01, fmtN(2)], ['img.sat', 'Saturation', 0, 2, .01, pct]],
  txtRows: [['txt.size', 'Size', .03, .6, .002, pct], ['txt.track', 'Letter spacing', -.1, .5, .005, fmtN(2)], ['txt.lead', 'Line height', .7, 1.6, .01, fmtN(2)], ['txt.x', 'Across', 0, 1, .002, pct], ['txt.y', 'Down', 0, 1, .002, pct], ['txt.rot', 'Rotate', -90, 90, 1, fmtN(0, '°')]],
  htRows: [['ht.cell', 'Cell size', 3, 32, .5, fmtN(1)], ['ht.angle', 'Angle', 0, 90, 1, fmtN(0, '°')], ['ht.gain', 'Dot gain', 0, 1, .01, pct], ['ht.rough', 'Rough edges', 0, 1, .01, pct], ['ht.gcr', 'Black generation', 0, 1, .01, pct, 'gcr']],
  risoRows: [['riso.grain', 'Grain size', .6, 5, .05, fmtN(2), 'grain'], ['riso.cell', 'Cell size', 3, 32, .5, fmtN(1), 'cell'], ['riso.angle', 'Angle', 0, 90, 1, fmtN(0, '°'), 'cell'], ['riso.streaks', 'Drum streaks', 0, 1, .01, pct]],
  dithRows: [['dith.px', 'Pixel size', 1, 12, .25, fmtN(2)], ['dith.bias', 'Threshold', -.4, .4, .01, fmtN(2)], ['dith.amount', 'Diffusion', 0, 1.2, .01, pct, 'diff']],
  inkRows: [['misreg', 'Misregistration', 0, 12, .1, fmtN(1), 'mis'], ['inkTex', 'Ink texture', 0, 1, .01, pct], ['mottle', 'Mottling', 0, 1, .01, pct]],
  paperRows: [['paper.tex', 'Texture', 0, 1, .01, pct], ['paper.fibres', 'Fibres', 0, 1, .01, pct], ['paper.flecks', 'Flecks', 0, 1, .01, pct], ['paper.crumple', 'Crumple', 0, 1, .01, pct]],
};
const FMTS = {};
for (const [box, rows] of Object.entries(ROWS)) $(box).innerHTML = rows.map(([k, l, mn, mx, st, f, tag]) => { FMTS[k] = f; const id = 'r-' + k.replace('.', '-'); return `<div class="row"${tag ? ` data-tag="${tag}"` : ''}><label for="${id}">${l}</label><input type="range" id="${id}" data-k="${k}" min="${mn}" max="${mx}" step="${st}"><output></output></div>`; }).join('');
$('font').innerHTML = FONTS.map(([f]) => `<option value="${f}">${f}</option>`).join('');
$('fmt').innerHTML = FORMATS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
$('papers').innerHTML = PAPERS.map(([n, c]) => `<button data-c="${c}" title="${n}" aria-label="${n} paper" style="background:${c};--c:${c}"></button>`).join('');
const inkOpts = INKS.map(([n]) => `<option value="${n}">${n}</option>`).join('') + '<option value="Custom">Custom colour</option>';
$('looks').innerHTML = Object.entries(LOOKS).map(([n, L]) => {
  const p = (L.paper && L.paper.color) || '#f2ede2', ks = L.ht && L.ht.set === 'cmyk' ? ['#00aeef', '#ec008c', '#fff200', '#231f20'] : (L.inks || []).slice(0, L.mode === 'halftone' ? (L.ht.set === 'duo' ? 2 : 1) : L.nInk).map(k => k.c);
  const pat = ks.map((c, i) => L.mode === 'dither' ? `linear-gradient(${45 + i * 40}deg,transparent 45%,${c} 45%,${c} 55%,transparent 55%) ${i * 3}px 0/6px 6px` : `radial-gradient(circle,${c} 42%,transparent 46%) ${i * 2.5}px ${i * 1.5}px/${L.mode === 'riso' ? 5 : 8}px ${L.mode === 'riso' ? 5 : 8}px`);
  return `<button data-look="${n}"><i style="background:${[...pat, p].join(',')}"></i><span>${n}</span></button>`;
}).join('');

function renderInks() {
  const cm = S.mode === 'halftone' && S.ht.set === 'cmyk', n = S.mode === 'halftone' ? (S.ht.set === 'duo' ? 2 : 1) : S.nInk;
  $('inks').hidden = cm; $('cmykNote').hidden = !cm; $('nInkLine').hidden = S.mode === 'halftone';
  $('inks').innerHTML = cm ? '' : S.inks.slice(0, n).map((k, i) => `<div class="ink"><b>${i + 1}</b><select data-ink="${i}" aria-label="Ink ${i + 1}">${inkOpts}</select><input type="color" data-inkc="${i}" value="${k.c}" aria-label="Ink ${i + 1} colour"><div class="dens"><label for="dn${i}">Density</label><input type="range" id="dn${i}" data-inkd="${i}" min=".3" max="1" step=".01" value="${k.d}"><output>${pct(k.d)}</output></div></div>`).join('');
  $('inks').querySelectorAll('select[data-ink]').forEach(s => { const k = S.inks[+s.dataset.ink]; s.value = INKHEX[k.name] === k.c ? k.name : 'Custom'; });
  $('inkName').textContent = cm ? 'CMYK' : S.inks.slice(0, n).map(k => k.name).join(' + ');
}
function renderTextColours() {
  const solid = S.txt.print === 'solid', act = activeInks();
  if (solid) {
    const ti = S.txt.ink === 'all' ? 'all' : String(Math.min(+S.txt.ink || 0, act.length - 1));
    $('tcol').innerHTML = act.map((k, i) => `<button data-ti="${i}" title="Ink ${i + 1}: ${k.name}" aria-label="Ink ${i + 1}, ${k.name}" style="background:${k.c};--c:${k.c}"></button>`).join('') + (act.length > 1 ? `<button data-ti="all" title="All inks, printed on top of each other" aria-label="All inks" style="background:conic-gradient(${act.map(k => k.c).join(',')},${act[0].c});--c:#555"></button>` : '');
    $('tcol').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.ti === ti));
  } else {
    const list = [...act.map(k => [k.name, k.c]), ['Black', '#000000'], ['White', '#ffffff']].filter((x, i, a) => a.findIndex(y => y[1] === x[1]) === i);
    $('tcol').innerHTML = list.map(([n, c]) => `<button data-c="${c}" title="${n}" aria-label="${n}" style="background:${c};--c:${c}"></button>`).join('');
    $('tcol').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === S.txt.color)); $('tcolPick').value = S.txt.color;
  }
  $('tcolPick').hidden = solid; $('tcolLine').querySelector('span').textContent = solid ? 'Ink' : 'Colour';
  $('tcolLine').hidden = S.txt.print === 'knock';
}
function syncOutputs() {
  document.querySelectorAll('#panel input[type=range][data-k]').forEach(el => { const v = getP(el.dataset.k); if (+el.value !== v) el.value = v; const o = el.closest('.row').querySelector('output'); if (o) o.textContent = FMTS[el.dataset.k](v); });
}
function syncUI() {
  syncOutputs();
  document.querySelectorAll('#panel input[type=checkbox][data-k]').forEach(el => el.checked = !!getP(el.dataset.k));
  document.querySelectorAll('#panel select[data-k]').forEach(el => el.value = getP(el.dataset.k));
  document.querySelectorAll('.seg[data-k]').forEach(sg => { const v = String(getP(sg.dataset.k)); sg.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); }); });
  $('mode').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === S.mode); b.setAttribute('aria-pressed', b.dataset.v === S.mode); });
  document.querySelectorAll('[data-modes]').forEach(el => el.hidden = !el.dataset.modes.split(' ').includes(S.mode));
  const tag = t => document.querySelectorAll(`[data-tag="${t}"]`);
  tag('gcr').forEach(e => e.hidden = S.ht.set !== 'cmyk'); tag('grain').forEach(e => e.hidden = S.riso.screen !== 'grain'); tag('cell').forEach(e => e.hidden = S.riso.screen === 'grain');
  const diff = !/^(bayer|blue|random|threshold)/.test(S.dith.algo); tag('diff').forEach(e => e.hidden = !diff); document.querySelectorAll('[data-diff]').forEach(e => e.hidden = !diff);
  $('matchChk').hidden = S.nInk < 2; tag('mis').forEach(e => e.hidden = activeInks().length < 2);
  $('txt').value = S.txt.text; $('paperPick').value = S.paper.color;
  $('papers').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === S.paper.color));
  $('scrName').textContent = S.mode === 'halftone' ? `${S.ht.shape} · ${S.ht.set}` : S.mode === 'riso' ? S.riso.screen : $('algo').selectedOptions[0]?.textContent || '';
  $('imgName').textContent = S.imgId && IMGS[S.imgId] ? imgName : 'Sample';
  $('looks').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.look === S.look));
  renderInks(); renderTextColours(); fillSizes();
}
// one handler for every control
const panel = $('panel');
let dragging = false;
panel.addEventListener('input', e => {
  const el = e.target;
  if (el.matches('input[type=range][data-k]')) { setP(el.dataset.k, +el.value); S.look = null; const o = el.closest('.row').querySelector('output'); o.textContent = FMTS[el.dataset.k](+el.value); render(true); return; }
  if (el.dataset.inkd) { S.inks[+el.dataset.inkd].d = +el.value; el.parentNode.querySelector('output').textContent = pct(+el.value); S.look = null; render(true); return; }
  if (el.dataset.inkc) { const k = S.inks[+el.dataset.inkc]; k.c = el.value; k.name = INKS.find(x => x[1] === el.value)?.[0] || 'Custom'; S.look = null; renderTextColours(); render(true); return; }
  if (el.id === 'txt') { S.txt.text = el.value; render(true); return; }
  if (el.id === 'tcolPick') { S.txt.color = el.value; renderTextColours(); render(true); return; }
  if (el.id === 'paperPick') { S.paper.color = el.value; S.look = null; syncUI(); render(true); return; }
});
panel.addEventListener('change', e => {
  const el = e.target;
  if (el.matches('input[type=checkbox][data-k]')) { setP(el.dataset.k, el.checked); syncUI(); render(); }
  else if (el.matches('select[data-k]')) { setP(el.dataset.k, el.value); if (el.dataset.k === 'fmt') fillSizes(); syncUI(); render(); }
  else if (el.dataset.ink) { const k = S.inks[+el.dataset.ink]; if (el.value !== 'Custom') { k.name = el.value; k.c = INKHEX[el.value]; } S.look = null; syncUI(); render(); }
  else if (el.matches('[data-inkc],[data-inkd],#tcolPick,#paperPick')) { syncUI(); render(); }
  commit();
});
$('txt').addEventListener('blur', commit);
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const sg = b.closest('.seg[data-k]');
  if (sg) { const raw = b.dataset.v, k = sg.dataset.k, v = /^(nInk|paper\.folds)$/.test(k) ? +raw : raw; setP(k, v); S.look = null; syncUI(); render(); commit(); return; }
  if (b.closest('#mode')) { S.mode = b.dataset.v; syncUI(); render(); commit(); return; }
  if (b.dataset.look) { applyLook(b.dataset.look); return; }
  if (b.closest('#papers')) { S.paper.color = b.dataset.c; S.look = null; syncUI(); render(); commit(); return; }
  if (b.closest('#tcol')) { if (b.dataset.ti) S.txt.ink = b.dataset.ti === 'all' ? 'all' : +b.dataset.ti; else S.txt.color = b.dataset.c; renderTextColours(); render(); commit(); return; }
});
function applyLook(name) {
  const L = JSON.parse(JSON.stringify(LOOKS[name]));
  const keep = { img: S.img, imgId: S.imgId, txt: { ...S.txt }, fmt: S.fmt, seed: S.seed };
  const inks = L.inks; delete L.inks;
  const d = DEF(); S = merge(merge(d, { img: keep.img, fmt: keep.fmt, seed: keep.seed, imgId: keep.imgId }), L);
  S.txt = { ...keep.txt, ...(L.txt || {}) };
  if (inks) inks.forEach((k, i) => S.inks[i] = k);
  S.look = name; syncUI(); render(); commit(); status('Look: ' + name + '.');
}
$('open').onclick = $('open2').onclick = () => $('file').click();
$('file').onchange = e => { loadImage(e.target.files[0]); e.target.value = ''; };
$('rmImg').onclick = () => { S.imgId = null; imgName = 'Sample'; S.img.show = true; syncUI(); render(); commit(); };
$('reseed').onclick = () => { S.seed = (S.seed * 48271 + 11) % 2147483647 % 100000; render(); commit(); status('A new sheet of paper.'); };
$('hide').onclick = () => { document.body.classList.add('nopanel'); setTimeout(() => render(), 300); };
$('show').onclick = () => { document.body.classList.remove('nopanel'); setTimeout(() => render(), 300); };
document.addEventListener('keydown', e => {
  if (e.target.matches('input[type=text],textarea,select,input[type=number]')) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); $('redo').click(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'h' || e.key === 'H') (document.body.classList.contains('nopanel') ? $('show') : $('hide')).click();
  if (e.key === 'i' || e.key === 'I') setInspect(!inspecting);
  if (e.key === 'Escape' && inspecting) setInspect(false);
});
// drop and paste
let dragDepth = 0;
const hasFile = e => [...(e.dataTransfer?.items || [])].some(i => i.kind === 'file');
document.addEventListener('dragenter', e => { if (hasFile(e)) { dragDepth++; $('drop').classList.add('on'); } });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').classList.remove('on'); } });
document.addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
document.addEventListener('drop', e => { dragDepth = 0; $('drop').classList.remove('on'); const f = [...(e.dataTransfer?.files || [])].find(f => /^image\//.test(f.type)); if (f) { e.preventDefault(); loadImage(f); } });
document.addEventListener('paste', e => { if (e.target.matches('textarea,input')) return; const it = [...(e.clipboardData?.items || [])].find(i => /^image\//.test(i.type)); if (it) { e.preventDefault(); loadImage(it.getAsFile()); } });

/* =================== bar sliders (as in Forme) =================== */
const WK_PITCH = 7, WK_MOTION = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const wkFrac = el => clamp((+el.value - +el.min) / ((+el.max - +el.min) || 1), 0, 1);
function wakeify(el) {
  if (el._wk) return el._wk;
  const wrap = document.createElement('span'), tr = document.createElement('span');
  wrap.className = 'wks'; tr.className = 'wks-track'; tr.setAttribute('aria-hidden', 'true');
  el.parentNode.insertBefore(wrap, el); wrap.append(tr, el);
  const st = el._wk = { wrap, tr, bars: [], energy: new Float32Array(0), at: wkFrac(el), lit: -2, down: false, lastX: 0, lastT: 0, speed: 0, raf: 0 };
  const layout = () => { const w = tr.clientWidth; if (!w) return; const n = Math.max(8, Math.floor((w + 4) / WK_PITCH)); if (n === st.bars.length) return; tr.textContent = ''; st.bars = []; st.energy = new Float32Array(n); st.lit = -2; for (let i = 0; i < n; i++) { const b = document.createElement('span'); b.className = 'wks-bar'; tr.append(b); st.bars.push(b); } wkPaint(el); };
  st.layout = layout; new ResizeObserver(layout).observe(tr); layout();
  const setFromX = x => { const r = tr.getBoundingClientRect(), f = clamp((x - r.left) / (r.width || 1), 0, 1), old = el.value; el.value = +el.min + f * (+el.max - +el.min); if (el.value !== old) el.dispatchEvent(new Event('input', { bubbles: true })); };
  wrap.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); try { wrap.setPointerCapture(e.pointerId); } catch (_) { } st.down = true; st.lastX = e.clientX; st.lastT = performance.now(); st.speed = 0; el.focus({ preventScroll: true, focusVisible: false }); setFromX(e.clientX); });
  wrap.addEventListener('pointermove', e => { if (!st.down) return; const now = performance.now(), dt = Math.max(.008, (now - st.lastT) / 1000); st.speed = st.speed * .5 + Math.abs(e.clientX - st.lastX) / dt * .5; st.lastX = e.clientX; st.lastT = now; setFromX(e.clientX); });
  const up = () => { if (!st.down) return; st.down = false; el.dispatchEvent(new Event('change', { bubbles: true })); };
  wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', () => { st.down = false; });
  return st;
}
function wkPaint(el) { const st = el._wk, n = st.bars.length; if (!n) return; const lit = Math.round(wkFrac(el) * (n - 1)), any = +el.value > +el.min || +el.min < 0, L = any ? lit : -1; if (L === st.lit) return; st.lit = L; for (let i = 0; i < n; i++) st.bars[i].toggleAttribute('data-on', i <= L); }
function wkLoop(st) {
  if (st.raf) return; let prev = performance.now();
  const run = now => { const dt = Math.min(.05, (now - prev) / 1000), fall = Math.exp(-dt * 6.5); prev = now; let alive = false; for (let i = 0; i < st.energy.length; i++) { const e0 = st.energy[i]; let e = e0 * fall; if (e < .002) e = 0; else alive = true; st.energy[i] = e; if (e0) { const b = st.bars[i]; b.style.transform = e ? `scaleY(${(1 + e * 1.6).toFixed(3)})` : ''; b.style.setProperty('--o', (.32 + .68 * Math.min(1, e * 1.6)).toFixed(3)); } } st.raf = alive || st.down ? requestAnimationFrame(run) : 0; };
  st.raf = requestAnimationFrame(run);
}
function wkMove(el) {
  const st = el._wk || wakeify(el), f = wkFrac(el), n = st.bars.length;
  if (n && WK_MOTION && f !== st.at) { const sp = st.down ? st.speed : 600, push = 1 - Math.exp(-sp / 900), a = Math.round(st.at * (n - 1)), b = Math.round(f * (n - 1)); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) st.energy[i] = Math.max(st.energy[i], push); wkLoop(st); }
  st.at = f; wkPaint(el);
}
document.addEventListener('input', e => { if (e.target.type === 'range' && e.target._wk) wkMove(e.target); });
new MutationObserver(() => document.querySelectorAll('#panel input[type=range]').forEach(el => el._wk || wakeify(el))).observe(panel, { childList: true, subtree: true });
(function sliderLoop() { document.querySelectorAll('#panel input[type=range]').forEach(el => { const st = el._wk || wakeify(el); if (!st.bars.length) st.layout(); const f = wkFrac(el); if (f !== st.at && !st.raf) st.at = f; wkPaint(el); }); setTimeout(sliderLoop, 120); })();

/* =================== start =================== */
syncUI(); updHist(); render();
if (!pool.length) status('Rendering on the main thread: this browser blocked background workers, so big exports will be slower.');
