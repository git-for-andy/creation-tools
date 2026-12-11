import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { TransformControls } from './lib/TransformControls.js';
import { MarchingCubes } from './lib/objects/MarchingCubes.js';
import { Reflector } from './lib/objects/Reflector.js';
import PIN_MESH from './lib/safetypin-mesh.js?v=1';
import { UnrealBloomPass } from './lib/postprocessing/UnrealBloomPass.js';

const $ = id => document.getElementById(id);
const V3 = THREE.Vector3, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function rng(seed) { let s = (Math.floor(seed * 1e6) % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647, (s - 1) / 2147483646); }

/* =================== geometry helpers =================== */
function merge(list) {
  const gs = list.map(g => { const n = g.index ? g.toNonIndexed() : g; if (!n.attributes.normal) n.computeVertexNormals(); return n; });
  let len = 0; gs.forEach(g => len += g.attributes.position.count);
  const pos = new Float32Array(len * 3), nor = new Float32Array(len * 3); let o = 0;
  for (const g of gs) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return m;
}
function weld(g) { // average normals of vertices that share a position (hides seams, rounds bevels)
  const p = g.attributes.position, n = g.attributes.normal, m = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 1e4) + ',' + Math.round(p.getY(i) * 1e4) + ',' + Math.round(p.getZ(i) * 1e4);
    let a = m.get(k); if (!a) { a = [0, 0, 0, []]; m.set(k, a); }
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); a[3].push(i);
  }
  for (const a of m.values()) { const l = Math.hypot(a[0], a[1], a[2]) || 1; for (const i of a[3]) n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  return g;
}
class FnCurve extends THREE.Curve { constructor(f) { super(); this.f = f; } getPoint(t, o = new V3()) { return o.copy(this.f(t)); } }
function tube(f, r, closed = false, seg = 300, rs = 24) {
  const g = new THREE.TubeGeometry(new FnCurve(f), seg, r, rs, closed);
  if (closed) return g;
  const a = f(0), b = f(1), s1 = new THREE.SphereGeometry(r, rs, rs / 2), s2 = new THREE.SphereGeometry(r, rs, rs / 2);
  s1.translate(a.x, a.y, a.z); s2.translate(b.x, b.y, b.z); return merge([g, s1, s2]);
}
function dsphere(fn, ws = 160, hs = 110) {
  const g = new THREE.SphereGeometry(1, ws, hs), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const r = fn(v); p.setXYZ(i, v.x * r, v.y * r, v.z * r); }
  g.computeVertexNormals(); return weld(g);
}
function rbox(w, h, d, r, seg = 22) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg), p = g.attributes.position, n = g.attributes.normal;
  r = Math.min(r, w / 2, h / 2, d / 2) * .999; const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r, v = new V3(), c = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(clamp(v.x, -hw, hw), clamp(v.y, -hh, hh), clamp(v.z, -hd, hd));
    const dir = v.clone().sub(c); if (dir.lengthSq() < 1e-12) continue; dir.normalize();
    p.setXYZ(i, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r); n.setXYZ(i, dir.x, dir.y, dir.z);
  }
  return g;
}
function extrude(shape, depth, bev) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * .9, bevelSegments: 10, curveSegments: 64, steps: 1 });
  g.center(); return weld(g);
}
function lathe(pts, seg = 128) { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); g.computeVertexNormals(); return weld(g); }
function fib(n, seed) {
  const R = rng(seed), out = [], off = R() * TAU;
  for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996 + off; out.push(new V3(Math.cos(a) * r, y, Math.sin(a) * r)); }
  return out;
}
function finalize(g) {
  g.computeBoundingBox(); const c = new V3(); g.boundingBox.getCenter(c); g.translate(-c.x, -c.y, -c.z);
  g.computeBoundingSphere(); const r = g.boundingSphere.radius || 1; g.scale(1 / r, 1 / r, 1 / r); g.computeBoundingSphere(); return g;
}

function hash2(x, y, s) { const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); }
function vnoise2(x, y, s = 0) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
const fbm2 = (x, y, s = 0) => vnoise2(x, y, s) * .6 + vnoise2(x * 2.1, y * 2.1, s + 3) * .28 + vnoise2(x * 4.3, y * 4.3, s + 7) * .12;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// tapered tube: radius follows rfn(t), so spikes can end in a sharp point
function ttube(f, rfn, seg = 32, rs = 12) {
  const curve = new FnCurve(f), g = new THREE.TubeGeometry(curve, seg, 1, rs, false), p = g.attributes.position, c = new V3(), v = new V3();
  for (let i = 0; i <= seg; i++) { curve.getPointAt(i / seg, c); const r = rfn(i / seg); for (let j = 0; j <= rs; j++) { const k = i * (rs + 1) + j; v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c); p.setXYZ(k, v.x, v.y, v.z); } }
  g.computeVertexNormals(); return g;
}
// melt round-cone primitives [ax,ay,az,bx,by,bz,ra,rb] into one smooth surface (smooth-min SDF + marching cubes)
let MC = null; const MCN = 84;
function sdfMesh(prims, k = .08) {
  let mx = .2; for (const q of prims) mx = Math.max(mx, Math.abs(q[0]) + q[6], Math.abs(q[1]) + q[6], Math.abs(q[2]) + q[6], Math.abs(q[3]) + q[7], Math.abs(q[4]) + q[7], Math.abs(q[5]) + q[7]);
  const B = (mx + k) * 1.1, N = MCN, h = N / 2, N2 = N * N;
  if (!MC) MC = new MarchingCubes(N, new THREE.MeshBasicMaterial(), false, false, 300000);
  const D = MC.field; D.fill(1e3);
  const ix = w => w / B * h + h, wd = i => (i - h) / h * B;
  for (const q of prims) {
    const [ax, ay, az, bx, by, bz, r1, r2] = q, pad = Math.max(r1, r2) + k;
    const lo = a => Math.max(1, Math.floor(ix(a - pad))), hi = a => Math.min(N - 2, Math.ceil(ix(a + pad)));
    const x0 = lo(Math.min(ax, bx)), x1 = hi(Math.max(ax, bx)), y0 = lo(Math.min(ay, by)), y1 = hi(Math.max(ay, by)), z0 = lo(Math.min(az, bz)), z1 = hi(Math.max(az, bz));
    const bax = bx - ax, bay = by - ay, baz = bz - az, l2 = bax * bax + bay * bay + baz * baz, sph = l2 < 1e-8, rr = r1 - r2, a2 = l2 - rr * rr, il2 = sph ? 0 : 1 / l2, srr = Math.sign(rr);
    for (let z = z0; z <= z1; z++) { const wz = wd(z), paz = wz - az;
      for (let y = y0; y <= y1; y++) { const wy = wd(y), pay = wy - ay, row = y * N + z * N2;
        for (let x = x0; x <= x1; x++) { const pax = wd(x) - ax; let d;
          if (sph) d = Math.sqrt(pax * pax + pay * pay + paz * paz) - r1;
          else { const yv = pax * bax + pay * bay + paz * baz, zv = yv - l2, xx = pax * l2 - bax * yv, xy = pay * l2 - bay * yv, xz = paz * l2 - baz * yv, x2 = xx * xx + xy * xy + xz * xz, y2 = yv * yv * l2, z2 = zv * zv * l2, kk = srr * rr * rr * x2;
            if (Math.sign(zv) * a2 * z2 > kk) d = Math.sqrt(x2 + z2) * il2 - r2; else if (Math.sign(yv) * a2 * y2 < kk) d = Math.sqrt(x2 + y2) * il2 - r1; else d = (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - r1; }
          const i = x + row, o = D[i], hh = Math.max(k - Math.abs(o - d), 0) / k; D[i] = Math.min(o, d) - hh * hh * k * .25; } } }
  }
  for (let i = 0; i < D.length; i++) D[i] = -D[i];
  MC.isolation = 0; MC.normal_cache.fill(0); MC.update();
  const n = MC.count, pos = MC.positionArray.slice(0, n * 3), nor = MC.normalArray.slice(0, n * 3);
  for (let i = 0; i < n * 3; i += 3) { pos[i] *= B; pos[i + 1] *= B; pos[i + 2] *= B; const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return g;
}
// carved slab: outline radius rfn(angle), relief height hfn(x,y,v) on the front, flat back, rounded sides
function slab(rfn, hfn, depth, nA = 360, nR = 70, side = 6) {
  const P = [], I = [], cols = nR + 1;
  for (const front of [1, 0]) for (let i = 0; i < nA; i++) { const a = i / nA * TAU, R = rfn(a), c = Math.cos(a), sn = Math.sin(a); for (let j = 0; j <= nR; j++) { const v = j / nR, x = c * v * R, y = sn * v * R; P.push(x, y, front ? depth / 2 + hfn(x, y, v) : -depth / 2); } }
  const back = nA * cols, F = (i, j) => (i % nA) * cols + j, Bk = (i, j) => back + (i % nA) * cols + j;
  for (let i = 0; i < nA; i++) for (let j = 0; j < nR; j++) { const a = F(i, j), b = F(i + 1, j), c = F(i + 1, j + 1), d = F(i, j + 1); I.push(a, c, b, a, d, c); const a2 = Bk(i, j), b2 = Bk(i + 1, j), c2 = Bk(i + 1, j + 1), d2 = Bk(i, j + 1); I.push(a2, b2, c2, a2, c2, d2); }
  const st = P.length / 3;
  for (let k = 1; k < side; k++) { const t = k / side; for (let i = 0; i < nA; i++) { const f = F(i, nR) * 3, b = Bk(i, nR) * 3, bul = 1 + .05 * Math.sin(t * Math.PI); P.push((P[f] * (1 - t) + P[b] * t) * bul, (P[f + 1] * (1 - t) + P[b + 1] * t) * bul, P[f + 2] * (1 - t) + P[b + 2] * t); } }
  const SI = (k, i) => k === 0 ? F(i, nR) : k === side ? Bk(i, nR) : st + (k - 1) * nA + (i % nA);
  for (let k = 0; k < side; k++) for (let i = 0; i < nA; i++) { const a = SI(k, i), b = SI(k, i + 1), c = SI(k + 1, i + 1), d = SI(k + 1, i); I.push(a, d, b, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const rectR = (W, H) => a => { const c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a)); return Math.min(W / 2 / Math.max(c, 1e-4), H / 2 / Math.max(sn, 1e-4)); };

/* =================== shape library =================== */
const SH = {}, SHAPE_IDS = [];
function def(id, name, a, t, make) { SH[id] = { id, name, a, t, make }; SHAPE_IDS.push(id); }
def('sphere', 'Sphere', null, null, o => new THREE.SphereGeometry(1, 96 * o.q | 0, 64 * o.q | 0));
def('blob', 'Blob', 'Wobble', 'Lumps', o => {
  const R = rng(o.seed), k = [...Array(6)].map(() => R() * TAU), A = .1 + .38 * o.amount, f = 1.1 + o.thick * 2.6;
  return dsphere(v => 1 + A * (Math.sin(v.x * f * 1.3 + k[0]) * Math.sin(v.y * f + k[1]) * Math.sin(v.z * f * 1.1 + k[2]) * 1.4 + .5 * Math.sin(v.x * f * 2.1 + v.z * 1.7 + k[3]) * Math.sin(v.y * f * 1.8 + k[4])), 160 * o.q | 0, 110 * o.q | 0);
});
def('ribbed', 'Ribbed sphere', 'Twist', 'Ribs', o => { const N = 8 + Math.round(o.thick * 28), tw = o.amount * 4; return dsphere(v => 1 + .045 * Math.sin(Math.atan2(v.z, v.x) * N + v.y * tw * 3), 200 * o.q | 0, 120 * o.q | 0); });
def('spiky', 'Spiky ball', 'Spike length', 'Spike count', o => {
  const n = 14 + Math.round(o.thick * 56), L = .25 + o.amount * 1.1, dirs = fib(n, o.seed), e = 18 + o.thick * 70;
  return dsphere(v => { let m = 0; for (const d of dirs) { const c = v.dot(d); if (c > m) m = c; } return 1 + L * Math.pow(m, e); }, 200 * o.q | 0, 140 * o.q | 0);
});
def('cube', 'Rounded cube', 'Roundness', null, o => rbox(1.4, 1.4, 1.4, .04 + o.amount * .62, 24));
def('ring', 'Ring', null, 'Thickness', o => new THREE.TorusGeometry(1, .05 + o.thick * .25, 40 * o.q | 0, 200 * o.q | 0));
def('donut', 'Donut', null, 'Thickness', o => new THREE.TorusGeometry(1, .32 + o.thick * .4, 64 * o.q | 0, 160 * o.q | 0));
def('knot', 'Knot', 'Loops', 'Thickness', o => { const p = 2 + Math.round(o.amount * 4); return new THREE.TorusKnotGeometry(1, .1 + o.thick * .3, 500 * o.q | 0, 40 * o.q | 0, p, p + 1); });
def('coil', 'Coil spring', 'Turns', 'Thickness', o => { const T = 3 + Math.round(o.amount * 8); return tube(t => new V3(Math.cos(t * T * TAU) * .7, (t - .5) * 2.2, Math.sin(t * T * TAU) * .7), .05 + o.thick * .2, false, T * 80 * o.q | 0, 24); });
def('squiggle', 'Squiggle', 'Waves', 'Thickness', o => { const k = 1.5 + o.amount * 3; return tube(t => new V3((t - .5) * 3.2, Math.sin(t * k * TAU) * .55, Math.cos(t * k * TAU * .5) * .25), .08 + o.thick * .22, false, 320 * o.q | 0, 28); });
def('spiral', 'Flat spiral', 'Turns', 'Thickness', o => { const T = 2 + o.amount * 5; return tube(t => { const a = t * T * TAU, r = .12 + t * 1.2; return new V3(Math.cos(a) * r, Math.sin(t * TAU) * .08, Math.sin(a) * r); }, .03 + o.thick * .1, false, 500 * o.q | 0, 20); });
def('scribble', 'Scribble loop', 'Complexity', 'Thickness', o => {
  const R = rng(o.seed), K = 2 + Math.round(o.amount * 4), c = [...Array(K * 6)].map(() => R() * 2 - 1);
  return tube(t => { const a = t * TAU; let x = 0, y = 0, z = 0; for (let k = 1; k <= K; k++) { const i = (k - 1) * 6, s = 1 / k; x += s * (c[i] * Math.cos(k * a) + c[i + 1] * Math.sin(k * a)); y += s * (c[i + 2] * Math.cos(k * a) + c[i + 3] * Math.sin(k * a)); z += s * (c[i + 4] * Math.cos(k * a) + c[i + 5] * Math.sin(k * a)); } return new V3(x, y, z); }, .04 + o.thick * .14, true, 600 * o.q | 0, 24);
});
def('arc', 'Macaroni arc', 'Bend', 'Thickness', o => {
  const r = .22 + o.thick * .35, ang = Math.PI * (.6 + o.amount * .9), g = new THREE.TorusGeometry(1, r, 48, 120 * o.q | 0, ang);
  const c1 = new THREE.CircleGeometry(r, 48); c1.rotateX(Math.PI / 2); c1.translate(1, 0, 0);
  const c2 = new THREE.CircleGeometry(r, 48); c2.rotateX(-Math.PI / 2); c2.rotateZ(ang); c2.translate(Math.cos(ang), Math.sin(ang), 0);
  return merge([g, c1, c2]);
});
def('cone', 'Cone', 'Height', null, o => new THREE.ConeGeometry(1, 1.2 + o.amount * 2, 96, 1));
function rrect(x0, x1, y0, y1, b) { const pts = [], c = [[x1 - b, y0 + b, -Math.PI / 2], [x1 - b, y1 - b, 0], [x0 + b, y1 - b, Math.PI / 2], [x0 + b, y0 + b, Math.PI]]; for (const [cx, cy, a0] of c) for (let i = 0; i <= 8; i++) { const a = a0 + i / 8 * Math.PI / 2; pts.push([cx + Math.cos(a) * b, cy + Math.sin(a) * b]); } pts.push(pts[0]); return pts; }
def('pipe', 'Pipe', 'Length', 'Wall', o => { const h = .6 + o.amount * 2.4, ri = 1 - (.12 + o.thick * .6); return lathe(rrect(ri, 1, -h / 2, h / 2, Math.min(.08, (1 - ri) / 2.2))); });
def('capsule', 'Capsule', 'Length', null, o => new THREE.CapsuleGeometry(.5, .5 + o.amount * 2, 24, 64));
def('gem', 'Gem', null, null, () => new THREE.IcosahedronGeometry(1, 0));
def('diamond', 'Diamond', 'Height', null, o => { const g = new THREE.OctahedronGeometry(1, 0); g.scale(1, 1 + o.amount, 1); return g; });
def('star', 'Star', 'Points', 'Puffiness', o => { const n = 5 + Math.round(o.amount * 5), s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU + Math.PI / 2, r = i % 2 ? .48 : 1; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return extrude(s, .18, .08 + o.thick * .25); });
def('cross', 'Cross', 'Arm length', 'Puffiness', o => { const w = .3, L = .7 + o.amount * .5, s = new THREE.Shape(); const P = [[-w, L], [w, L], [w, w], [L, w], [L, -w], [w, -w], [w, -L], [-w, -L], [-w, -w], [-L, -w], [-L, w], [-w, w]]; s.moveTo(...P[0]); P.slice(1).forEach(p => s.lineTo(...p)); s.closePath(); return extrude(s, .2, .08 + o.thick * .2); });
def('heart', 'Heart', null, 'Puffiness', o => { const s = new THREE.Shape(); s.moveTo(0, -.9); s.bezierCurveTo(-.2, -.6, -1.1, -.2, -1, .35); s.bezierCurveTo(-.95, .9, -.25, 1, 0, .55); s.bezierCurveTo(.25, 1, .95, .9, 1, .35); s.bezierCurveTo(1.1, -.2, .2, -.6, 0, -.9); return extrude(s, .2, .12 + o.thick * .25); });
def('bubbles', 'Bubble cluster', 'Bubbles', null, o => { const R = rng(o.seed), n = 4 + Math.round(o.amount * 9), l = []; for (let i = 0; i < n; i++) { const r = .35 + R() * .45, g = new THREE.SphereGeometry(r, 48, 32), d = new V3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize().multiplyScalar(i ? .5 + R() * .5 : 0); g.translate(d.x, d.y, d.z); l.push(g); } return merge(l); });
def('dumbbell', 'Dumbbell', 'Length', 'Neck', o => { const h = .8 + o.amount * 1.2, a = new THREE.SphereGeometry(.55, 64, 40), b = new THREE.SphereGeometry(.55, 64, 40), c = new THREE.CylinderGeometry(.14 + o.thick * .2, .14 + o.thick * .2, h * 2, 48, 1, true); a.translate(0, h, 0); b.translate(0, -h, 0); return merge([a, b, c]); });
def('vase', 'Vase', 'Neck', 'Wall', o => { const N = 40, out = [], inn = [], w = .04 + o.thick * .1; for (let i = 0; i <= N; i++) { const y = i / N * 2.4 - 1.2, t = i / N, r = .25 + .75 * Math.sin(Math.min(1, t * 1.25) * Math.PI) ** 1.3 * (1 - .55 * o.amount * t ** 2) + (t > .85 ? (t - .85) * 1.6 : 0); out.push([Math.max(.12, r), y]); } for (let i = N; i >= 4; i--) inn.push([Math.max(.08, out[i][0] - w), out[i][1]]); return lathe([[0, -1.2], ...out, ...inn, [0, out[4][1]]]); });
def('bowl', 'Dome', 'Depth', 'Wall', o => { const pts = [], w = .05 + o.thick * .15, A = Math.PI / 2 * (.5 + o.amount * .5); for (let i = 0; i <= 40; i++) { const a = i / 40 * A; pts.push([Math.sin(a), -Math.cos(a)]); } for (let i = 40; i >= 0; i--) { const a = i / 40 * A; pts.push([Math.sin(a) * (1 - w), -Math.cos(a) * (1 - w)]); } return lathe(pts); });
def('lattice', 'Wire sphere', 'Lines', 'Wire', o => { const n = 4 + Math.round(o.amount * 10), r = .015 + o.thick * .05, l = []; for (let i = 1; i < n; i++) { const phi = i / n * Math.PI, y = Math.cos(phi), rr = Math.sin(phi); l.push(tube(t => new V3(Math.cos(t * TAU) * rr, y, Math.sin(t * TAU) * rr), r, true, 96, 10)); } for (let i = 0; i < n; i++) { const a = i / n * Math.PI; l.push(tube(t => { const p = t * TAU; return new V3(Math.cos(a) * Math.sin(p), Math.cos(p), Math.sin(a) * Math.sin(p)); }, r, true, 128, 10)); } return merge(l); });
def('cage', 'Cage', 'Form', 'Bar width', o => { const P = [new THREE.TetrahedronGeometry(1), new THREE.OctahedronGeometry(1), new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.DodecahedronGeometry(1), new THREE.IcosahedronGeometry(1)][Math.round(o.amount * 4)]; const e = new THREE.EdgesGeometry(P).attributes.position, r = .03 + o.thick * .09, l = []; for (let i = 0; i < e.count; i += 2) { const a = new V3().fromBufferAttribute(e, i), b = new V3().fromBufferAttribute(e, i + 1); l.push(tube(t => a.clone().lerp(b, t), r, false, 8, 16)); } return merge(l); });
def('infinity', 'Infinity loop', 'Depth', 'Thickness', o => tube(t => { const a = t * TAU, d = 1 + Math.sin(a) ** 2; return new V3(Math.cos(a) / d * 1.6, Math.sin(a) * Math.cos(a) / d * 1.6, Math.sin(a) * .5 * o.amount); }, .1 + o.thick * .2, true, 300, 28));
def('flower', 'Flower blob', 'Petal depth', 'Petals', o => { const P = 4 + Math.round(o.thick * 8), A = .12 + o.amount * .3; const g = dsphere(v => 1 + A * Math.cos(Math.atan2(v.z, v.x) * P) * Math.sqrt(1 - v.y * v.y), 180 * o.q | 0, 100 * o.q | 0); g.scale(1, .55, 1); g.computeVertexNormals(); return weld(g); });
def('twistbar', 'Twisted bar', 'Twist', 'Width', o => { const w = .5 + o.thick * .5, g = rbox(w, 2.4, w, .12, 26), p = g.attributes.position, n = g.attributes.normal, k = o.amount * Math.PI * 1.2; for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = y * k, c = Math.cos(a), s = Math.sin(a), x = p.getX(i), z = p.getZ(i), nx = n.getX(i), nz = n.getZ(i); p.setX(i, x * c - z * s); p.setZ(i, x * s + z * c); n.setX(i, nx * c - nz * s); n.setZ(i, nx * s + nz * c); } return g; });
def('bars', 'Bar steps', 'Rise', null, o => { const l = []; for (let i = 0; i < 5; i++) { const h = .6 + i * (.25 + o.amount * .3), b = rbox(.34, h, .34, .06, 10); b.translate(i * .5 - 1, h / 2, 0); l.push(b); } return merge(l); });
def('drop', 'Teardrop', 'Point', null, o => { const pts = [], m = 1 + o.amount * 3; for (let i = 0; i <= 80; i++) { const th = i / 80 * Math.PI; pts.push([Math.sin(th) * Math.sin(th / 2) ** m, -Math.cos(th)]); } return lathe(pts); });
def('jack', '3D cross', 'Arm length', 'Arm width', o => { const L = .9 + o.amount * .8, r = .18 + o.thick * .25, l = []; for (const ax of ['x', 'y', 'z']) { const c = new THREE.CapsuleGeometry(r, L * 2, 16, 40); if (ax === 'x') c.rotateZ(Math.PI / 2); if (ax === 'z') c.rotateX(Math.PI / 2); l.push(c); } l.push(new THREE.SphereGeometry(r * 1.6, 48, 32)); return merge(l); });
def('wavering', 'Wavy ring', 'Waves', 'Thickness', o => { const k = 3 + Math.round(o.amount * 6); return tube(t => { const a = t * TAU; return new V3(Math.cos(a), Math.sin(a * k) * .18, Math.sin(a)); }, .06 + o.thick * .18, true, 300, 24); });
// carved stone pieces
def('tablet', 'Carved tablet', 'Spiral turns', 'Relief depth', o => {
  const W = 1.25, Hh = 1.9, sd = o.seed * 50, T = 2 + o.amount * 3, rel = .04 + o.thick * .1, base = rectR(W, Hh);
  const sp = (x, y, cx, cy, R) => { const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy); if (r > R * 1.12) return 0; const u = r / R * T - Math.atan2(dy, dx) / TAU, ridge = 1 - sstep(.16, .32, Math.abs(u - Math.floor(u) - .5)); return Math.max(ridge * sstep(1, .88, r / R), 1 - sstep(.03, .06, Math.abs(r - R))); };
  return slab(a => base(a) * (1 + (vnoise2(a * 7, 0, sd) - .5) * .06), (x, y) => { const e = Math.min(W / 2 - Math.abs(x), Hh / 2 - Math.abs(y)); return rel * Math.max(sstep(.15, .1, e) * .8, sp(x, y, 0, .43, .38), sp(x, y, 0, -.43, .38)) + (fbm2(x * 3, y * 3, sd) - .5) * .04; }, .42, 360, 84);
});
def('medallion', 'Carved medallion', 'Pattern', 'Relief depth', o => {
  const sd = o.seed * 50, rel = .04 + o.thick * .09, f = 2.6 + o.amount * 2.4;
  return slab(a => 1 + (vnoise2(a * 5, 1, sd) - .5) * .03, (x, y) => { const r = Math.hypot(x, y), a = Math.atan2(y, x); let h = 0;
    if (r > .88) h = sstep(.88, .92, r) * 1.1; else if (r > .64) h = (.55 * sstep(.35, .75, .5 + .5 * Math.sin(a * 72) * Math.sin((r - .64) * 70)) + .25) * sstep(.64, .67, r) * sstep(.88, .85, r);
    else if (r < .6) { const nn = fbm2(x * f * .8 + 7, y * f * .8, sd) * 3.2; h = (1 - sstep(.12, .24, Math.abs(nn - Math.floor(nn) - .5))) * .9 * sstep(.6, .56, r); }
    return rel * h + (fbm2(x * 4, y * 4, sd + 9) - .5) * .03; }, .3, 360, 96);
});
def('sunburst', 'Sunburst', 'Rays', 'Ray length', o => {
  const N = 2 * Math.round(6 + o.amount * 8), Lr = .55 + o.thick * .45, core = .36, sd = o.seed * 50;
  return slab(a => { const ray = Math.pow(Math.abs(Math.cos(a * N / 2)), 30), k = Math.round(a / TAU * N) % 2 ? .78 : 1; return core + Lr * k * ray + (vnoise2(a * 9, 2, sd) - .5) * .03; },
    (x, y, v) => { const r = Math.hypot(x, y); return r < core ? .1 * Math.sqrt(Math.max(0, 1 - (r / core) ** 2)) + (r > .2 ? .015 * Math.sin(r * 70) : 0) : .025 * (1 - v); }, .16, 720, 56);
});
def('crescent', 'Crescent moon', 'Moon size', 'Thickness', o => {
  const r2 = .9, hh = .5, y0 = (1 - r2 * r2 + hh * hh) / (2 * hh), x0 = Math.sqrt(1 - y0 * y0), a0 = Math.atan2(y0, x0), b0 = Math.atan2(y0 - hh, x0), s = new THREE.Shape();
  s.moveTo(-x0, y0); for (let i = 1; i <= 60; i++) { const a = Math.PI - a0 + i / 60 * (Math.PI + 2 * a0); s.lineTo(Math.cos(a), Math.sin(a)); }
  for (let i = 0; i < 60; i++) { const a = b0 - i / 60 * (Math.PI + 2 * b0); s.lineTo(Math.cos(a) * r2, hh + Math.sin(a) * r2); }
  const d = .2 + o.thick * .25, g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: .08, bevelSize: .06, bevelSegments: 6, curveSegments: 12, steps: 1 }); g.translate(0, 0, -d / 2);
  const m = new THREE.SphereGeometry(.18 + o.amount * .2, 64, 40); m.translate(0, .82 + o.amount * .18, 0); return merge([weld(g), m]);
});
def('runes', 'Rune stone', 'Glyphs', 'Relief depth', o => {
  const sd = o.seed * 50, W = 1.3, Hh = 1.6, rel = .05 + o.thick * .1, f = 1.6 + o.amount * 2, base = rectR(W, Hh);
  return slab(a => base(a) * (1 + (fbm2(Math.cos(a) * 2 + 3, Math.sin(a) * 2, sd) - .5) * .18), (x, y) => rel * sstep(.5, .56, fbm2(x * f * 1.7, y * f * .75, sd + 2)) + (fbm2(x * 5, y * 5, sd) - .5) * .035, .4, 360, 84);
});
// stamped stone pill: chamfered disc, three-diamond stamp on the front, score line on the back, worn and pitted all over
function pillGeo(o) {
  const sd = o.seed * 50, R = rng(o.seed + .17), W = .25 + o.amount * 1.1, H = .42 + o.thick * .5, Rf = .87, c = .055, q = o.q;
  // signed distance to a rhombus with a 60° tip at the origin, its long axis along angle th, side s
  const s = .5, hx = s * Math.sqrt(3) / 2, hy = s / 2;
  const rhomb = (x, y, th) => { const ct = Math.cos(th), st = Math.sin(th); let u = x * ct + y * st - hx, v = Math.abs(-x * st + y * ct); u = Math.abs(u);
    return (u / hx + v / hy - 1) * hx * hy / Math.hypot(hx, hy); };
  const stamp = (x, y) => { const d = Math.min(rhomb(x, y, Math.PI / 2), rhomb(x, y, Math.PI * 7 / 6), rhomb(x, y, -Math.PI / 6)); return -.05 * sstep(0, -.028, d); };
  const score = (x, y) => { const d = Math.abs(y + (vnoise2(x * 6, 3, sd) - .5) * .006) ; return -.04 * Math.max(0, 1 - (d / .034) ** 1.6) * sstep(.99, .9, Math.abs(x)); };
  // pits: random bowls on a 3D grid, two sizes
  const pitLayer = (px, py, pz, g, prob, rmin, rmax, salt) => {
    const ix = Math.floor(px / g), iy = Math.floor(py / g), iz = Math.floor(pz / g); let h = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let k = -1; k <= 1; k++) {
      const X = ix + a, Y = iy + b, Z = iz + k, h0 = hash2(X * 1.3 + Z * 7.1, Y + Z * 3.7, sd + salt); if (h0 > prob) continue;
      const cx = (X + hash2(X, Y + Z * 5.3, sd + salt + 1)) * g, cy = (Y + hash2(X + Z * 2.9, Y, sd + salt + 2)) * g, cz = (Z + hash2(X + Y * 1.7, Z, sd + salt + 3)) * g;
      const r = rmin + (rmax - rmin) * hash2(X, Y, sd + salt + 4) ** 2, d = Math.hypot(px - cx, py - cy, pz - cz) / r; if (d < 1) h = Math.min(h, -r * .55 * (1 - d * d));
    } return h; };
  // fibrous scratches: short thin grooves on a 2D grid
  const scratches = (x, y, salt) => { const g = .16, ix = Math.floor(x / g), iy = Math.floor(y / g); let h = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const X = ix + a, Y = iy + b; if (hash2(X, Y, sd + salt) > .5) continue;
      const cx = (X + hash2(X, Y, sd + salt + 1)) * g, cy = (Y + hash2(X, Y, sd + salt + 2)) * g, an = hash2(X, Y, sd + salt + 3) * Math.PI, L = .03 + .09 * hash2(X, Y, sd + salt + 4), w = .0035 + .004 * hash2(X, Y, sd + salt + 5);
      const dx = x - cx, dy = y - cy, t = clamp(dx * Math.cos(an) + dy * Math.sin(an), -L, L), ex = dx - t * Math.cos(an), ey = dy - t * Math.sin(an), d = Math.hypot(ex, ey) / w;
      if (d < 1) h = Math.min(h, -.006 * (1 - d * d) * (1 - (t / L) ** 2)); }
    return h; };
  const wear = (x, y, z, f2x, f2y, salt) => W * (pitLayer(x, y, z, .07, .45, .004, .014, 11) + pitLayer(x, y, z, .22, .3, .012, .03, 23) + scratches(f2x, f2y, salt) + (fbm2(f2x * 22, f2y * 22, sd + salt) - .5) * .004) + (fbm2(f2x * 2.5, f2y * 2.5, sd + salt + 40) - .5) * .008;
  // chips knocked out of the two rims
  const chip = (a, side) => { const n = vnoise2(a * 9 + side * 40, side * 7, sd + 60) * .65 + vnoise2(a * 31, side * 5 + 2, sd + 61) * .35; return W * Math.max(0, n - .6) * .22; };
  const vtx = (reg, t, a, x0, y0) => { // one surface point: faces take x, y; the rim takes its angle a and t across its part
    if (reg === 'f' || reg === 'k') { const fr = reg === 'f' ? 1 : -1; return [x0, y0, fr * (H / 2 + (fr > 0 ? stamp(x0, y0) : score(x0, y0)) + wear(x0, y0, fr * H / 2, x0 + (fr < 0 ? 5 : 0), y0, fr < 0 ? 7 : 0))]; }
    const ca = Math.cos(a), sa = Math.sin(a); let r, z, nr, nz, d;
    if (reg === 'cf' || reg === 'cb') { const fr = reg === 'cf' ? 1 : -1; r = Rf + (1 - Rf) * t; z = fr * (H / 2 - c * t); nr = Math.sin(sl); nz = fr * Math.cos(sl);
      d = wear(ca * r, sa * r, z, ca * r + (fr < 0 ? 5 : 0), sa * r, fr < 0 ? 7 : 0) - chip(a, fr > 0 ? 0 : 1) * sstep(.4, 1, t); }
    else { z = zc - 2 * zc * t; r = 1 + (vnoise2(a * 4, 9, sd) - .5) * .008; nr = 1; nz = 0; d = wear(ca, sa, z, a, z, 13) * .8 - chip(a, 0) * sstep(.25 * H, 0, zc - z) - chip(a, 1) * sstep(.25 * H, 0, z + zc); }
    r += nr * d; z += nz * d; return [ca * r, sa * r, z]; };
  const sl = Math.atan2(c, 1 - Rf), zc = H / 2 - c, N = 2 * Math.round(80 * q), nA = 4 * N, P = [], I = [], add = v => (P.push(v[0], v[1], v[2]), P.length / 3 - 1);
  // faces: a square grid mapped onto the disc (concentric map), so there is no pinched centre; its edge has nA evenly spaced points
  const face = reg => { const ids = [], edge = new Array(nA);
    for (let gj = 0; gj <= N; gj++) for (let gi = 0; gi <= N; gi++) { const A = 2 * gi / N - 1, B = 2 * gj / N - 1; let r, ph;
      if (A === 0 && B === 0) { r = 0; ph = 0; } else if (Math.abs(A) >= Math.abs(B)) { r = A; ph = Math.PI / 4 * B / A; } else { r = B; ph = Math.PI / 2 - Math.PI / 4 * A / B; }
      const x = r * Math.cos(ph) * Rf, y = r * Math.sin(ph) * Rf, id = add(vtx(reg, 0, 0, x, y)); ids.push(id);
      if (gi === 0 || gj === 0 || gi === N || gj === N) edge[((Math.round(Math.atan2(y, x) / TAU * nA) % nA) + nA) % nA] = id; }
    const tri = []; for (let gj = 0; gj < N; gj++) for (let gi = 0; gi < N; gi++) { const a = ids[gj * (N + 1) + gi], b = ids[gj * (N + 1) + gi + 1], cc = ids[(gj + 1) * (N + 1) + gi + 1], d = ids[(gj + 1) * (N + 1) + gi];
      (gi < N / 2) === (gj < N / 2) ? tri.push(a, b, cc, a, cc, d) : tri.push(a, b, d, b, cc, d); }
    return { tri, edge }; };
  const F = face('f'), K = face('k'), rows = [F.edge], nC = Math.round(14 * q), nB = Math.round(34 * q);
  const ring = (reg, t) => { const r = []; for (let i = 0; i < nA; i++) r.push(add(vtx(reg, t, i / nA * TAU))); rows.push(r); };
  for (let k = 1; k <= nC; k++) ring('cf', k / nC);
  for (let k = 1; k < nB; k++) ring('b', k / nB);
  for (let k = 0; k < nC; k++) ring('cb', 1 - k / nC);
  rows.push(K.edge);
  const side = []; for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < nA; i++) { const i2 = (i + 1) % nA, a = rows[k][i], b = rows[k][i2], cc = rows[k + 1][i2], d = rows[k + 1][i]; side.push(a, b, cc, a, cc, d); }
  // orient each part outwards: test its triangles against the direction away from the centre
  const V = k => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]], outward = (tri, hint) => { let sum = 0; for (let n = 0; n < tri.length; n += 3) { const p0 = V(tri[n]), p1 = V(tri[n + 1]), p2 = V(tri[n + 2]), e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]], h = hint(p0);
      sum += (e1[1] * e2[2] - e1[2] * e2[1]) * h[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * h[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * h[2]; }
    if (sum < 0) for (let n = 0; n < tri.length; n += 3) { const t = tri[n + 1]; tri[n + 1] = tri[n + 2]; tri[n + 2] = t; } for (const v of tri) I.push(v); };
  outward(F.tri, () => [0, 0, 1]); outward(K.tri, () => [0, 0, -1]); outward(side, p => [p[0], p[1], p[2] * .2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
def('pill', 'Stamped pill', 'Wear', 'Thickness', pillGeo);
// bread-bag clip: outline traced from a flat drawing (width 2), extruded into a thin plate with a hairline bevel
const CLIP_PTS = [-.802,.806,-.867,.741,-.868,.734,-.868,.682,-.864,.665,-.868,.652,-.862,.645,-.744,.577,-.729,.567,-.716,.554,-.705,.538,-.696,.513,-.695,.471,-.697,.464,-.705,.442,-.716,.426,-.731,.412,-.757,.399,-.778,.393,-.803,.393,-.812,.389,-.846,.389,-.860,.385,-.889,.384,-.903,.380,-.924,.380,-.949,.370,-.971,.353,-.987,.331,-.997,.306,-1.000,.282,-.998,.276,-.997,.260,-.992,.243,-.988,.235,-.971,.213,-.949,.196,-.934,.189,-.905,.170,-.882,.158,-.870,.149,-.869,.146,-.868,-.328,-.867,-.340,-.849,-.353,-.826,-.364,-.819,-.370,-.796,-.382,-.789,-.387,-.744,-.412,-.729,-.422,-.716,-.435,-.705,-.451,-.696,-.475,-.696,-.522,-.705,-.547,-.716,-.562,-.731,-.577,-.757,-.590,-.778,-.596,-.798,-.596,-.808,-.600,-.846,-.600,-.860,-.604,-.889,-.605,-.903,-.609,-.924,-.609,-.953,-.623,-.968,-.634,-.973,-.642,-.983,-.653,-.996,-.679,-.998,-.687,-.998,-.725,-.992,-.746,-.988,-.754,-.977,-.766,-.973,-.774,-.964,-.783,-.927,-.806,-.913,-.813,-.905,-.819,-.882,-.831,-.875,-.836,-.867,-.841,-.859,-.842,.855,-.842,.863,-.842,.875,-.836,.882,-.831,.936,-.802,.973,-.774,.977,-.766,.987,-.754,.996,-.733,1.000,-.705,.998,-.699,.997,-.683,.987,-.658,.975,-.644,.968,-.634,.949,-.619,.924,-.609,.907,-.609,.894,-.605,.860,-.604,.846,-.600,.808,-.600,.798,-.596,.778,-.596,.757,-.590,.731,-.577,.716,-.562,.705,-.547,.696,-.522,.696,-.475,.705,-.451,.716,-.435,.729,-.422,.744,-.412,.789,-.387,.796,-.382,.819,-.370,.826,-.364,.849,-.353,.867,-.340,.868,-.328,.869,.146,.870,.149,.882,.158,.905,.170,.913,.176,.949,.196,.971,.213,.988,.235,.992,.243,.997,.260,.998,.276,1.000,.282,.997,.306,.987,.331,.971,.353,.949,.370,.924,.380,.907,.380,.898,.384,.864,.384,.850,.388,.812,.389,.803,.393,.778,.393,.760,.398,.733,.409,.716,.426,.705,.442,.696,.467,.696,.513,.705,.538,.716,.554,.729,.567,.744,.577,.862,.645,.868,.652,.868,.730,.867,.741,.770,.839,.764,.842,.756,.842,.234,.842,.228,.839,.219,.826,.021,.627,.017,.618,.017,.488,.019,.481,.023,.476,.030,.475,.090,.475,.096,.478,.103,.489,.116,.502,.131,.512,.148,.521,.165,.526,.207,.526,.245,.512,.275,.483,.284,.469,.292,.448,.294,.436,.294,.363,.292,.356,.286,.344,.219,.277,.216,.268,.216,.190,.219,.180,.229,.177,.289,.177,.293,.172,.294,.147,.290,.133,.289,.113,.271,.058,.261,.042,.249,.019,.226,-.014,.189,-.050,.170,-.062,.158,-.072,.115,-.094,.090,-.103,.030,-.117,-.034,-.116,-.061,-.108,-.073,-.107,-.090,-.103,-.115,-.094,-.158,-.072,-.170,-.062,-.191,-.049,-.226,-.014,-.249,.019,-.261,.042,-.266,.049,-.271,.058,-.289,.113,-.290,.133,-.294,.147,-.294,.168,-.292,.175,-.285,.177,-.225,.177,-.217,.183,-.216,.190,-.216,.268,-.217,.275,-.288,.347,-.293,.354,-.293,.444,-.279,.478,-.245,.512,-.207,.526,-.177,.527,-.169,.526,-.148,.521,-.131,.512,-.116,.502,-.103,.489,-.096,.478,-.090,.475,-.030,.475,-.023,.476,-.019,.481,-.017,.488,-.017,.618,-.021,.627,-.230,.837,-.238,.842,-.760,.842,-.770,.839];
def('clip', 'Bread clip', 'Thickness', null, o => {
  // built by hand rather than with ExtrudeGeometry, so the wall is smooth-shaded along curves, crisp at real corners,
  // and rolls over a small rounded lip onto each face
  const h = .025 + o.amount * .07, b = Math.min(.008, h * .3), K = 4;
  let Q = []; for (let i = 0; i < CLIP_PTS.length; i += 2) Q.push([CLIP_PTS[i], CLIP_PTS[i + 1]]);
  let A2 = 0; for (let i = 0; i < Q.length; i++) { const p = Q[i], q = Q[(i + 1) % Q.length]; A2 += p[0] * q[1] - q[0] * p[1]; } if (A2 < 0) Q.reverse();   // counter-clockwise
  const R = []; for (let i = 0; i < Q.length; i++) { const p = Q[i], q = Q[(i + 1) % Q.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(L / .008)); for (let k = 0; k < n; k++) R.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); }
  // iron out the trace's pixel wobble: relax each point toward its neighbours, but leave real corners where they are
  for (let pass = 0; pass < 6; pass++) { const n = R.length, nx = R.map(p => p.slice());
    for (let i = 0; i < n; i++) { const a = R[(i - 1 + n) % n], p = R[i], c = R[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [c[0] - p[0], c[1] - p[1]], cs = (u[0] * v[0] + u[1] * v[1]) / ((Math.hypot(...u) * Math.hypot(...v)) || 1);
      if (cs > .8) { nx[i][0] = p[0] * .5 + (a[0] + c[0]) * .25; nx[i][1] = p[1] * .5 + (a[1] + c[1]) * .25; } }
    for (let i = 0; i < n; i++) R[i] = nx[i]; }
  const N = R.length, en = i => { const p = R[i], q = R[(i + 1) % N], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };   // outward edge normal
  const V = [];   // wall columns: position, miter (inward offset per unit) and shading normal
  for (let i = 0; i < N; i++) { const n1 = en((i - 1 + N) % N), n2 = en(i), c = n1[0] * n2[0] + n1[1] * n2[1], mi = [(n1[0] + n2[0]) / (1 + c), (n1[1] + n2[1]) / (1 + c)];
    if (c > .82) { const l = Math.hypot(n1[0] + n2[0], n1[1] + n2[1]); V.push({ p: R[i], m: mi, n: [(n1[0] + n2[0]) / l, (n1[1] + n2[1]) / l], i }); }
    else { V.push({ p: R[i], m: mi, n: n1, i }); V.push({ p: R[i], m: mi, n: n2, i }); } }
  const prof = []; for (let k = 0; k <= K; k++) { const t = -Math.PI / 2 + k / K * Math.PI / 2; prof.push([b * (1 - Math.cos(t)), -(h / 2 - b) + b * Math.sin(t), Math.cos(t), Math.sin(t)]); }
  for (let k = 0; k <= K; k++) { const t = k / K * Math.PI / 2; prof.push([b * (1 - Math.cos(t)), (h / 2 - b) + b * Math.sin(t), Math.cos(t), Math.sin(t)]); }
  const P = [], Nm = [], I = [], M = V.length, cols = prof.length;
  for (const v of V) for (const [off, z, cr, sz] of prof) { P.push(v.p[0] - v.m[0] * off, v.p[1] - v.m[1] * off, z); Nm.push(v.n[0] * cr, v.n[1] * cr, sz); }
  for (let a = 0; a < M; a++) { const c = (a + 1) % M; if (V[a].i === V[c].i) continue; for (let k = 0; k < cols - 1; k++) { const A = a * cols + k, B = c * cols + k, C = c * cols + k + 1, D = a * cols + k + 1; I.push(A, B, C, A, C, D); } }
  // the two faces: the outline pulled in by the lip, triangulated, flat up and flat down
  const inset = R.map((p, i) => { const n1 = en((i - 1 + N) % N), n2 = en(i), c = n1[0] * n2[0] + n1[1] * n2[1]; return new THREE.Vector2(p[0] - (n1[0] + n2[0]) / (1 + c) * b, p[1] - (n1[1] + n2[1]) / (1 + c) * b); });
  const tris = THREE.ShapeUtils.triangulateShape(inset, []);
  for (const sg of [1, -1]) { const base = P.length / 3; for (const q of inset) { P.push(q.x, q.y, sg * h / 2); Nm.push(0, 0, sg); } for (const t of tris) sg > 0 ? I.push(base + t[0], base + t[1], base + t[2]) : I.push(base + t[0], base + t[2], base + t[1]); }
  // wind every triangle to agree with its shading normals
  for (let t = 0; t < I.length; t += 3) { const [a, c2, d] = [I[t], I[t + 1], I[t + 2]], e1 = [P[c2 * 3] - P[a * 3], P[c2 * 3 + 1] - P[a * 3 + 1], P[c2 * 3 + 2] - P[a * 3 + 2]], e2 = [P[d * 3] - P[a * 3], P[d * 3 + 1] - P[a * 3 + 1], P[d * 3 + 2] - P[a * 3 + 2]];
    const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], vn = [Nm[a * 3] + Nm[c2 * 3] + Nm[d * 3], Nm[a * 3 + 1] + Nm[c2 * 3 + 1] + Nm[d * 3 + 1], Nm[a * 3 + 2] + Nm[c2 * 3 + 2] + Nm[d * 3 + 2]];
    if (fn[0] * vn[0] + fn[1] * vn[1] + fn[2] * vn[2] < 0) { I[t + 1] = d; I[t + 2] = c2; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nm, 3)); g.setIndex(I); return g;
});
// Hoffman H logo, from the owner's OBJ: two parts kept apart so the H stays still while the ring moves around it.
// hlogo.js holds (as base64) each part as Int16 positions and normals (scaled to a unit sphere) and Uint16 triangle indices, H first.
const HLOGO = await import('./hlogo.js').then(m => Uint8Array.from(atob(m.default), c => c.charCodeAt(0)).buffer).catch(() => null);
if (HLOGO) {
  const parts = [], dv = new DataView(HLOGO); let off = 4;
  for (let k = 0; k < 2; k++) { const nv = dv.getUint32(off, true), ni = dv.getUint32(off + 4, true); off += 8;
    const pq = new Int16Array(HLOGO, off, nv * 3); off += nv * 6; const nq = new Int16Array(HLOGO, off, nv * 3); off += nv * 6; const ix = new Uint16Array(HLOGO, off, ni); off += ni * 2;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(pq, v => v / 32767), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from(nq, v => v / 32767), 3)); g.setIndex(Array.from(ix)); parts.push(g); }
  def('hlogo', 'Hoffman H', null, null, () => { const [h, ring] = parts.map(g => g.clone()), all = merge([h, ring]); all.computeBoundingSphere(); all.userData.pin = [h, ring]; return all; });
  Object.assign(SH.hlogo, { pin: true, anim: 'spin', rot: [0, 0, 0] });
}
// glass & resin objects
// grid surface from a function (i, j) -> [x, y, z, nx, ny, nz]; winding follows the given normals
function gridGeo(nu, nv, f) {
  const P = [], N = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = f(i / nu, j / nv); P.push(v[0], v[1], v[2]); N.push(v[3], v[4], v[5]); }
  const idx = [], at = (i, j) => j * (nu + 1) + i, V = k => new V3(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
  const a0 = at(nu >> 1, nv >> 1), e1 = V(at((nu >> 1) + 1, nv >> 1)).sub(V(a0)), e2 = V(at(nu >> 1, (nv >> 1) + 1)).sub(V(a0));
  const flip = e1.cross(e2).dot(new V3(N[a0 * 3], N[a0 * 3 + 1], N[a0 * 3 + 2])) < 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const A = at(i, j), B = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1); flip ? idx.push(A, C, B, A, D, C) : idx.push(A, B, C, A, C, D); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(idx); return g;
}
def('nut', 'Hex nut', 'Hole size', 'Height', o => {
  // ISO-style hex nut, axis along z: hex prism trimmed by a 30-40° cone top and bottom (the arcs on each flat),
  // flat round bearing faces, countersunk hole mouths and a real 60° helical thread
  const a = .5, h = .4 + o.thick * .32, rc = a * .955, k = .8, rMaj = .27 + o.amount * .14, P = h / 5.2, rMin = rMaj - P * .54, rCs = rMaj + P * .45, cs = Math.tan(Math.PI / 3), H = h / 2;
  const parts = [], cn = Math.hypot(k, 1);
  for (let f = 0; f < 6; f++) {
    const c0 = f * TAU / 6, t0 = c0 - TAU / 12, nx = Math.cos(c0), ny = Math.sin(c0);
    const rh = t => a / Math.cos(t - c0), zc = t => Math.max(0, H - (rh(t) - rc) * k), th = u => t0 + u * TAU / 6;
    // flat face between the two chamfer creases
    parts.push(gridGeo(24, 1, (u, v) => { const t = th(u), r = rh(t), z = (v * 2 - 1) * zc(t); return [Math.cos(t) * r, Math.sin(t) * r, z, nx, ny, 0]; }));
    // cone chamfers, top and bottom
    for (const sg of [1, -1]) parts.push(gridGeo(24, 6, (u, v) => { const t = th(u), z0 = zc(t), z = sg * (z0 + v * (H - z0)), r = rc + (H - Math.abs(z)) / k; return [Math.cos(t) * r, Math.sin(t) * r, z, Math.cos(t) * k / cn, Math.sin(t) * k / cn, sg / cn]; }));
  }
  // bearing faces
  for (const sg of [1, -1]) parts.push(gridGeo(144, 1, (u, v) => { const t = u * TAU, r = rCs + v * (rc - rCs); return [Math.cos(t) * r, Math.sin(t) * r, sg * H, 0, 0, sg]; }));
  // threaded bore with countersunk mouths
  // thread profile: root, flank, crest, flank, with every corner rounded (ease u - sin(2πu)/2π keeps the flanks steep)
  const ease = u => u - Math.sin(TAU * u) / TAU, prof = x => { x -= Math.floor(x); return x < .25 ? 0 : x < .5625 ? ease((x - .25) / .3125) : x < .6875 ? 1 : 1 - ease((x - .6875) / .3125); };
  // where the thread meets the countersunk mouth, blend the two (soft max) so the join is a smooth curve, not a sawtooth
  const smax = (x, y, kk) => (x + y + Math.sqrt((x - y) ** 2 + kk * kk)) / 2;
  const R = (t, z) => smax(rMin + (rMaj - rMin) * prof(z / P - t / TAU), rCs - (H - Math.abs(z)) * cs, P * .12);
  // the grid follows the helix (z rises one pitch per turn along u), so crests run along grid lines instead of stepping across them
  const s0 = -H / P - 1, s1 = H / P, NS = Math.round((s1 - s0) * 64);
  parts.push(gridGeo(288, NS, (u, v) => {
    const t = u * TAU, z = clamp(P * (s0 + v * (s1 - s0) + u), -H, H), r = R(t, z), e = 1e-4;
    const dt = new V3(-Math.sin(t) * r + Math.cos(t) * (R(t + e, z) - R(t - e, z)) / (2 * e), Math.cos(t) * r + Math.sin(t) * (R(t + e, z) - R(t - e, z)) / (2 * e), 0);
    const dr = (R(t, z + e) - R(t, z - e)) / (2 * e), dz = new V3(Math.cos(t) * dr, Math.sin(t) * dr, 1), n = dt.cross(dz).normalize();
    if (n.x * Math.cos(t) + n.y * Math.sin(t) > 0) n.negate();
    return [Math.cos(t) * r, Math.sin(t) * r, z, n.x, n.y, n.z];
  }));
  return merge(parts);
});
def('screw', 'Wood screw', 'Length', 'Head size', o => screwGeo(o));
// the screw builder takes optional proportions (k) so the screw-and-bit rig can use a slimmer, finer-threaded screw
function screwGeo(o, k = {}) {
  // Phillips wood screw, axis along y, head up: a flat disc head with a short straight rim and a cone underneath,
  // a cross recess with sloping floors, a plain neck, then a sharp-crested coarse thread that keeps going right
  // down the tapering point. Proportions taken from the reference screenshots (head = 1 unit across).
  const q = o.q || 1, Rh = k.Rh ?? .42 + o.thick * .16, rim = k.rim ?? .12, coneB = k.coneB ?? -.42, rc = k.rc ?? .137, rT = k.rT ?? .205, P = k.P ?? .125;
  const Lt = k.Lt ?? 1.6 + o.amount * 1.6, yS = k.yS ?? -.4, yT0 = k.yT0 ?? -.64, yEnd = yT0 - Lt, tipL = k.tipL ?? .5;
  // --- head: cross recess sizes
  const Larm = Rh * .6, w = Rh * .14, D0 = .22;
  const box2 = (a, b, ha, hb) => { const dx = Math.abs(a) - ha, dy = Math.abs(b) - hb; return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0); };
  const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * .25; };
  // --- head outside: one turned (lathe) profile, so the underside cone, rim and top edge are perfectly smooth.
  // Neck -> cone (meets the neck tangentially) -> rounded lower edge -> straight rim -> rounded top edge -> flat top.
  const er = Math.min(.025, rim * .36), r0 = Larm + .045, rN = rc + .002, pts = [];
  for (let i = 0; i <= 160; i++) { const f = i / 160; pts.push([rN + (Rh - er - rN) * Math.pow(f, 1.35), coneB + (-rim - coneB) * f]); }
  for (let i = 1; i <= 24; i++) { const a = -Math.PI / 2 + i / 24 * Math.PI / 2; pts.push([Rh - er + er * Math.cos(a), -rim + er + er * Math.sin(a)]); }
  for (let i = 1; i <= 8; i++) pts.push([Rh, -rim + er + (rim - 2 * er) * i / 8]);
  for (let i = 1; i <= 24; i++) { const a = i / 24 * Math.PI / 2; pts.push([Rh - er + er * Math.cos(a), -er + er * Math.sin(a)]); }
  for (let i = 1; i <= 12; i++) pts.push([Rh - er + (r0 - Rh + er) * i / 12, 0]);
  // round off the one crease (cone into the lower edge) with a few passes of corner cutting, keeping the ends
  let pl = pts; for (let it = 0; it < 3; it++) { const q2 = [pl[0]]; for (let i = 0; i < pl.length - 1; i++) { const [x0, y0] = pl[i], [x1, y1] = pl[i + 1]; q2.push([x0 * .75 + x1 * .25, y0 * .75 + y1 * .25], [x0 * .25 + x1 * .75, y0 * .25 + y1 * .75]); } q2.push(pl[pl.length - 1]); pl = q2; }
  const pn = pl.map((p, i) => { const A = pl[Math.max(0, i - 1)], B = pl[Math.min(pl.length - 1, i + 1)], dr = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
  const turned = gridGeo(Math.round(160 * q), pl.length - 1, (u, v) => {
    const k = Math.round(v * (pl.length - 1)), [r, y] = pl[k], [nr, ny] = pn[k], t = u * TAU, c = Math.cos(t), sn = Math.sin(t);
    return [c * r, y, sn * r, c * nr, ny, sn * nr];
  });
  // --- the cross recess: a small distance-field puck that fills the hole in the flat top (its walls sit inside the head)
  const shell = (x, y, z) => { const r = Math.hypot(x, z), disc = Math.max(r - Rh, Math.abs(y + rim / 2) - rim / 2), f = clamp((y - coneB) / (-rim - coneB), 0, 1), rr = rc + (Rh - .02 - rc) * Math.pow(f, 1.35); return Math.min(disc, Math.max((r - rr) * .7, coneB - y, y + rim * .5)); };
  const puckD = (x, y, z) => {
    const r = Math.hypot(x, z);
    let d = Math.max(y + .0006, r - (r0 + .012), shell(x, y, z) + .004);
    const cross = Math.min(box2(x, z, Larm, w), box2(z, x, Larm, w), (Math.abs(x) + Math.abs(z) - w * 2.5) * .7071) - .004;
    const dep = Math.min(D0, Math.max((Larm - Math.abs(x)) * 1.1, (Larm - Math.abs(z)) * 1.1, (w * 2.4 - r) * 1.4));
    return smax(d, -Math.max(cross, -dep - y), .012);
  };
  const NB = Math.round(128 * q), BB = r0 + .04, oy = -.12;
  const head = fieldMesh(NB, BB, (D, N, wd) => { for (let zi = 0; zi < N; zi++) for (let yi = 0; yi < N; yi++) for (let xi = 0; xi < N; xi++) D[xi + yi * N + zi * N * N] = -puckD(wd(xi), wd(yi) + oy, wd(zi)); });
  head.translate(0, oy, 0);
  // --- shank: radius R(angle, y). The mesh runs along the helix itself (each grid row is one turn of the thread at
  // a fixed point of its profile), so the thread flanks, crest and root come out perfectly smooth with no stair-steps.
  const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const prof = x => { x -= Math.floor(x); const a = Math.abs(x - .5) / .36; return a >= 1 ? 0 : Math.pow(sm(1 - a), .6); };
  const R = (t, y) => {
    const fromTip = Math.max(0, y - yEnd), core = rc * sm(clamp(fromTip / tipL, 0, 1)) * (.92 + .08 * clamp(fromTip / tipL, 0, 1)) + .002;
    const hIn = sm(clamp((yT0 - y) / (P * 1.2), 0, 1)), hTip = .35 + .65 * sm(clamp(fromTip / (tipL * 1.3), 0, 1));
    const h = (rT - rc) * hIn * hTip * Math.min(1, fromTip / .04);
    return core + h * prof(y / P + t / TAU);
  };
  const yTop = yS + P, KP = Math.round((k.KP ?? 48) * q), NU = Math.round(128 * q), NV = Math.ceil((yTop - yEnd) / P) * KP;
  const shank = gridGeo(NU, NV, (u, v) => {
    const t = u * TAU, y = Math.max(yEnd, yTop - v * NV / KP * P - u * P), r = R(t, y), e = 1e-4, c = Math.cos(t), sn = Math.sin(t);
    const drt = (R(t + e, y) - R(t - e, y)) / (2 * e), dry = (R(t, y + e) - R(t, y - e)) / (2 * e);
    const dt = new V3(-sn * r + c * drt, 0, c * r + sn * drt), dy = new V3(c * dry, 1, sn * dry), n = dt.cross(dy).normalize();
    if (n.x * c + n.z * sn < 0) n.negate();
    if (y <= yEnd + 1e-6) n.set(0, -1, 0);
    return [c * r, y, sn * r, n.x, n.y, n.z];
  });
  return merge([turned, head, shank]);
}
// ---- Screw and bit: a two-part rig. A black countersunk Phillips screw hangs head down; a chrome Phillips driver bit
// rises into its cross recess and drives it. Parts are built in "head units" (head 1 across, recess face at y = 0) and
// scaled by RIG_K; the frame is centred on the gap below the head, so the shank and the bit run out of the picture.
const RIG_K = .87, RIG_Y0 = -.9;
const BIT = { Rb: .4, tA: Math.tan(22 * Math.PI / 180), Larm: .3 };
BIT.tE = BIT.Larm * .96 / BIT.tA; // how far the tip sits above the recess face once it is seated
function bitGeo(q, yBot = -8) {
  // the tip (wings, flutes, point) is a distance field meshed by marching cubes, with normals taken from the field's
  // gradient; the plain body below the flutes is turned, so it is perfectly round
  const { Rb, tA } = BIT, cA = Math.cos(Math.atan(tA)), LF = 1.4, tF = Rb / LF, Hj = LF + .14;
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
  const smax = (a, b, k) => -smin(-a, -b, k);
  const sdf = (x, y, z) => { // tip at the origin pointing up (+y), body below
    const h = -y, r = Math.hypot(x, z), ax = Math.abs(x), az = Math.abs(z);
    const outer = smax(smax((r - h * tA) * cA, r - Rb, .04), y + .2, .025); // blunt, flat-topped point as on the reference bit
    const wing = Math.min(ax, az) - (.03 + Math.max(0, h) * .04);
    // flute floor: diagonal distance with a hollow so the floor is concave, ground like a real bit
    const sd = (ax + az) * .7071 - 1.1 * (ax - az) * (ax - az), core = (sd - (.005 + Math.max(0, h) * tF)) * .8;
    return smax(outer, smin(wing, core, .035), .022);
  };
  const N = Math.round(160 * q), B = .83, oy = -.78;
  const g = fieldMesh(N, B, (D, N, wd) => { for (let zi = 0; zi < N; zi++) for (let yi = 0; yi < N; yi++) { const y = wd(yi) + oy; for (let xi = 0; xi < N; xi++) D[xi + yi * N + zi * N * N] = -Math.max(sdf(wd(xi), y, wd(zi)), -Hj - y); } });
  g.translate(0, oy, 0);
  const P = g.attributes.position, Nn = g.attributes.normal, e = 1e-3;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (y < -Hj + .004) { Nn.setXYZ(i, 0, -1, 0); continue; }
    const rr = Math.hypot(x, z);
    if (-y > LF + .06 && Math.abs(rr - Rb) < .015) { P.setXYZ(i, x / rr * Rb, y, z / rr * Rb); Nn.setXYZ(i, x / rr, 0, z / rr); continue; } // plain body: exact cylinder, so it meets the turned part with no seam
    const nx = sdf(x + e, y, z) - sdf(x - e, y, z), ny = sdf(x, y + e, z) - sdf(x, y - e, z), nz = sdf(x, y, z + e) - sdf(x, y, z - e), l = Math.hypot(nx, ny, nz) || 1;
    Nn.setXYZ(i, nx / l, ny / l, nz / l);
  }
  // body: one plain, perfectly straight round shaft running out of the bottom of the picture
  const pr = [[0, yBot], [Rb + .0006, yBot], [Rb + .0006, -Hj + .03]]; // overlaps the field mesh slightly, hiding its capped edge
  const body = lathe(pr, Math.round(160 * q)); body.computeVertexNormals(); { const n = body.attributes.normal, P = body.attributes.position; for (let i = 0; i < n.count; i++) { if (P.getY(i) > yBot + 1e-4) { const x = P.getX(i), z = P.getZ(i), l = Math.hypot(x, z) || 1; n.setXYZ(i, x / l, 0, z / l); } } }
  return merge([g, body]);
}
function screwBitGeo(o) {
  const q = o.q || 1, Rh = .5;
  // screw: countersunk head with a thin rim, a long plain shank and a fine thread running out of the top of the frame
  const sc = screwGeo(o, { Rh, rim: .05, coneB: -.32, rc: .225, rT: .25, P: .05, yS: -.3, yT0: -.3 - .55 - o.amount * .5, Lt: 1.6, tipL: .3, KP: 22 });
  sc.rotateZ(Math.PI); // head down
  const bit = bitGeo(q);
  for (const g of [sc, bit]) g.scale(RIG_K, RIG_K, RIG_K);
  // the combined mesh is only used for picking and sparkles; the visual is built from the two parts
  const all = merge([sc.clone().translate(0, -RIG_Y0 * RIG_K, 0), bit.clone().translate(0, (BIT.tE - RIG_Y0) * RIG_K, 0)]);
  all.computeBoundingSphere(); all.userData.parts = [sc, bit];
  // library thumbnail: a short screw seated on a short bit, so the pair reads at a small size
  if (q < 1) { const ts = screwGeo(o, { Rh, rim: .05, coneB: -.32, rc: .225, rT: .25, P: .07, yS: -.3, yT0: -.55, Lt: .5, tipL: .25, KP: 10 }); ts.rotateZ(Math.PI); const tb = bitGeo(q, -1.9); tb.translate(0, BIT.tE, 0); all.userData.thumb = finalize(merge([ts, tb])); }
  return all;
}
def('screwbit', 'Screw and bit', 'Shank length', null, screwBitGeo);
SH.screwbit.rig = true; SH.screwbit.anim = 'drive'; SH.screwbit.rot = [-15, 0, 0];
// pose of the rig at loop phase u (0..1): bit height (tip, head units relative to the seated position), bit and screw
// turn, and how far the whole assembly has risen. 'drive' runs approach -> seat -> one full turn -> withdraw.
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, easeOut = t => 1 - Math.pow(1 - t, 3), easeIn = t => t * t * t;
function rigPose(u, drive) {
  if (!drive) return { bitY: 0, bitA: 0, scA: 0, rise: 0 };
  const seg = (a, b) => clamp((u - a) / (b - a), 0, 1), DROP = -1.4, RISE = .34;
  const ap = seg(0, .16), dr = seg(.2, .8), wd = seg(.83, 1);
  let bitY = DROP * (1 - easeOut(ap)), bitA = -Math.PI / 4 * (1 - easeOut(ap)), scA = 0, rise = 0;
  const turn = ease(dr) * TAU; bitA += turn; scA = turn; rise = RISE * ease(dr);
  if (wd > 0) { bitY = DROP * easeIn(wd); rise = RISE * (1 - ease(wd)); bitA -= Math.PI / 4 * ease(wd); } // ends where the approach starts, so the loop is seamless
  return { bitY, bitA, scA, rise };
}
// path through points, evaluated by arc length (for wires built from straight runs and arcs)
function pathFn(pts) {
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + pts[i].distanceTo(pts[i - 1])); const T = L[L.length - 1];
  return t => { const d = t * T; let i = 1; while (i < L.length - 1 && L[i] < d) i++; const k = (d - L[i - 1]) / ((L[i] - L[i - 1]) || 1); return pts[i - 1].clone().lerp(pts[i], k); };
}
// the closed safety pin is the user's own model (lib/safetypin-mesh.js), decoded once. Length stretches only the
// straight bars between the cap and the coil; Depth fattens or flattens it front to back.
let PIN_BASE = null;
function pinBase() {
  if (PIN_BASE) return PIN_BASE;
  const [lo, hi, nv, b64] = PIN_MESH, bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), q = new Uint16Array(bin.buffer, 0, nv * 3);
  const pos = new Float32Array(nv * 3);
  // the model lies cap at -x; turn it half round about y so the cap sits at +x like the other wire shapes
  for (let i = 0; i < nv * 3; i++) { const k = i % 3, v = lo[k] + q[i] / 65535 * (hi[k] - lo[k]); pos[i] = k === 1 ? v : -v; }
  return PIN_BASE = { pos, idx: new Uint16Array(bin.buffer.slice(nv * 6)) };
}
def('safetypin', 'Safety pin', 'Length', 'Depth', o => {
  const { pos, idx } = pinBase(), P = pos.slice(), s = .6 + o.amount * .8, d = .6 + o.thick * .8, x0 = -1, x1 = 1;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i]; P[i] = x < x0 ? x0 * s + (x - x0) : x > x1 ? x1 * s + (x - x1) : x * s; P[i + 2] *= d;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals(); return g;
});
def('asterisk', 'Puffy asterisk', 'Arms', 'Puffiness', o => {
  const n = 5 + Math.round(o.amount * 5), r = .16 + o.thick * .12, P = [];
  for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.PI / 2, c = Math.cos(a), sn = Math.sin(a); P.push([c * .32, sn * .32, 0, c * .95, sn * .95, 0, r, r * .95]); }
  for (let i = 0; i < 20; i++) { const a0 = i / 20 * TAU, a1 = (i + 1) / 20 * TAU; P.push([Math.cos(a0) * .3, Math.sin(a0) * .3, 0, Math.cos(a1) * .3, Math.sin(a1) * .3, 0, r * .95, r * .95]); }
  const g = sdfMesh(P, .1); g.scale(1, 1, .8); return g;
});
// liquid chrome forms
def('thorns', 'Thorn web', 'Spike length', 'Web thickness', o => {
  const R = rng(o.seed), P = [], nodes = [], tw = .022 + o.thick * .036, L = .3 + o.amount * .8, cnt = 3 + (R() * 2 | 0), rv = () => new V3(R() - .5, R() - .5, (R() - .5) * .6);
  const spikeFrom = [];
  for (let i = 0; i < cnt; i++) { const a = i / cnt * TAU + R() * .7, r = .5 + R() * .25; nodes.push(new V3(Math.cos(a) * r, Math.sin(a) * r * 1.1, (R() - .5) * .3)); }
  // blobby nodes: a few overlapping lumps each
  for (const n of nodes) for (let k = 0; k < 3; k++) { const c = n.clone().addScaledVector(rv(), .1), r = .045 + tw * .8 + R() * .03; P.push([c.x, c.y, c.z, c.x, c.y, c.z, r, r]); }
  // wavy strand along a cubic curve with a sideways wobble; thick at the joins, thin in the middle
  const strand = (a, b, bow) => {
    const dd = b.clone().sub(a), len = dd.length(), side = new V3(-dd.y, dd.x, (R() - .5) * .5).normalize(), up = new V3().crossVectors(dd, side).normalize();
    const c1 = a.clone().lerp(b, .33).addScaledVector(side, bow * (.7 + R() * .6)).addScaledVector(up, (R() - .5) * .25 * len), c2 = a.clone().lerp(b, .66).addScaledVector(side, bow * (.7 + R() * .6)).addScaledVector(up, (R() - .5) * .25 * len);
    const wf = 2 + R() * 2, wa = .03 + R() * .04, ph = R() * TAU, S = 16;
    const pt = t => { const u = 1 - t, p = a.clone().multiplyScalar(u * u * u).addScaledVector(c1, 3 * u * u * t).addScaledVector(c2, 3 * u * t * t).addScaledVector(b, t * t * t); return p.addScaledVector(up, Math.sin(t * wf * Math.PI + ph) * wa * Math.sin(t * Math.PI)); };
    const rad = t => tw * (1 + 1.1 * Math.pow(Math.abs(.5 - t) * 2, 3)) * (.85 + .3 * Math.sin(t * 7 + ph));
    let prev = pt(0), pr = rad(0); for (let k = 1; k <= S; k++) { const t = k / S, q = pt(t), r = rad(t); P.push([prev.x, prev.y, prev.z, q.x, q.y, q.z, pr, r]); prev = q; pr = r; }
    for (let k = 0; k < 2; k++) if (R() < .55) spikeFrom.push([pt(.25 + R() * .5), .6]);
  };
  for (let i = 0; i < cnt; i++) for (let j = i + 1; j < cnt; j++) if (nodes[i].distanceTo(nodes[j]) < 1.35) { strand(nodes[i], nodes[j], .16 + R() * .16); if (R() < .75) strand(nodes[i], nodes[j], -(.1 + R() * .16)); }
  // little membrane loops hanging off the nodes
  for (const n of nodes) if (R() < .7) { const d = rv().normalize(), tip = n.clone().addScaledVector(d, .4 + R() * .2); strand(n, tip, .16); strand(tip, n, .16); }
  for (const n of nodes) spikeFrom.push([n, 1]);
  // curved thorns that flare out of the body
  const geo = [];
  for (const [n, scale] of spikeFrom) { const k = scale === 1 ? 6 + (R() * 5 | 0) : 1 + (R() * 2 | 0);
    for (let i = 0; i < k; i++) {
      const dir = new V3(R() * 2 - 1, R() * 2 - 1, (R() * 2 - 1) * .55).normalize(), len = L * scale * (.45 + R() * .9), perp = new V3().crossVectors(dir, rv()).normalize(), curv = (.12 + R() * .22) * len, sw = (R() - .5) * .12 * len, r0 = (.045 + tw * .6) * (scale === 1 ? 1 : .8);
      const f = t => n.clone().addScaledVector(dir, .02 + t * len).addScaledVector(perp, curv * t * t + sw * Math.sin(t * Math.PI));
      const b = f(.22); P.push([n.x, n.y, n.z, b.x, b.y, b.z, r0 * 1.5, r0 * 1.02]);
      geo.push(ttube(f, t => r0 * Math.pow(1 - t, 1.35) + .0015, 32, 10));
    } }
  geo.unshift(sdfMesh(P, .09));
  return merge(geo);
});
// slime membrane: a stretched liquid sheet. Strands run along the edges of a Voronoi pattern (one hole per cell),
// hole corners are filleted so the holes come out round, and a few small eyelets are punched through the strands.
const MCS = {};
function fieldMesh(N, B, fill) {
  let mc = MCS[N]; if (!mc) mc = MCS[N] = new MarchingCubes(N, new THREE.MeshBasicMaterial(), false, false, 400000);
  const D = mc.field, h = N / 2; D.fill(-1e3); fill(D, N, i => (i - h) / h * B);
  mc.isolation = 0; mc.normal_cache.fill(0); mc.update();
  const n = mc.count, pos = mc.positionArray.slice(0, n * 3), nor = mc.normalArray.slice(0, n * 3);
  for (let i = 0; i < n * 3; i += 3) { pos[i] *= B; pos[i + 1] *= B; pos[i + 2] *= B; const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return g;
}
def('pretzel', 'Pretzel blob', 'Hole size', 'Thickness', o => {
  // a warped five-lobed slab, fully rounded at the rim, pierced by three big rounded-triangle holes and one small one,
  // with a raised fold running across it (a smooth implicit surface, meshed by marching cubes)
  const N = Math.round(84 * (o.q || 1)), B = 1.45, T = .13 + o.thick * .14, hs = .7 + o.amount * .6, ph = o.seed * TAU;
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
  const smax = (a, b, k) => -smin(-a, -b, k);
  const holes = [[.4, 1.75, .26], [.42, 3.85, .25], [.4, 5.95, .27], [.72, 2.85, .075]].map(([r, a, s]) => [Math.cos(a) * r, Math.sin(a) * r, s * (s > .1 ? hs : 1), a]);
  return fieldMesh(N, B, (D, N, wd) => {
    for (let zi = 0; zi < N; zi++) for (let yi = 0; yi < N; yi++) for (let xi = 0; xi < N; xi++) {
      const x = wd(xi), y = wd(yi), z = wd(zi), r = Math.hypot(x, y), th = Math.atan2(y, x);
      const w = .22 * Math.sin(2 * th + ph) * Math.min(1, r) ** 1.4 + .05 * Math.sin(5 * th) * r * r;   // saddle warp
      const Rr = 1 + .15 * Math.cos(5 * th + .4);
      const d2 = r - Rr + T, dz = Math.abs(z - w) - .02;
      let d = Math.hypot(Math.max(d2, 0), Math.max(dz, 0)) + Math.min(Math.max(d2, dz), 0) - T;
      // raised fold across the body
      const ax = -.5, ay = -.72, bx = .66, by = .48, vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
      const fx = x - (ax + vx * t), fy = y - (ay + vy * t), fw = w + T * .55 + .08 * Math.sin(t * Math.PI);
      d = smin(d, Math.hypot(fx, fy, (z - fw) * 1.3) - T * .62, .2);
      // holes: rounded triangles straight through, with soft lips
      for (const [hx, hy, hr, ha] of holes) { const qx = x - hx, qy = y - hy, qa = Math.atan2(qy, qx) - ha, qd = Math.hypot(qx, qy) - hr * (1 + (hr > .1 ? .14 : 0) * Math.cos(3 * qa)); d = smax(d, -qd, hr > .1 ? .16 : .05); }
      D[xi + yi * N + zi * N * N] = -d;
    }
  });
});
def('membrane', 'Slime web', 'Holes', 'Strand thickness', o => {
  // a stretched liquid web. Strands follow the edges of a warped Voronoi pattern (one hole per cell); hole corners
  // are filleted so holes come out round, every edge carries a rounded bead (crisp rim line), and wide junctions dome up.
  const R = rng(o.seed), E = 1.45, seeds = [], ph = R() * 9;
  const sp = 1.55 - o.amount * .55; let tries = 0;
  while (tries++ < 4000 && seeds.length < 90) { const x = (R() * 2 - 1) * E, y = (R() * 2 - 1) * E, r = sp * (.3 + R() * 1.25); if (seeds.every(q => Math.hypot(q[0] - x, q[1] - y) > Math.min(r, q[2]))) seeds.push([x, y, r]); }
  const W = .008 + o.thick * .03, ns = (x, y) => Math.sin(x * 3.1 + ph) * Math.sin(y * 2.7 - ph * .7) * .5 + Math.sin(x * 7.3 - y * 5.1 + ph * 2) * .25;
  const eyes = []; for (let i = 0; i < 4; i++) eyes.push([(R() * 2 - 1) * .8, (R() * 2 - 1) * .8, .028 + R() * .02]);
  const Hm = .03 + o.thick * .03, B = 1.1, N = 160;
  return fieldMesh(N, B, (D, N, wd) => {
    for (let yi = 1; yi < N - 1; yi++) for (let xi = 1; xi < N - 1; xi++) {
      const x0 = wd(xi), y0 = wd(yi), x = x0 + .15 * Math.sin(y0 * 3.6 + ph) + .06 * Math.sin(y0 * 7 - x0 * 4 + ph * 3) + .012 * Math.sin(x0 * 13 + y0 * 5), y = y0 + .15 * Math.sin(x0 * 3.2 - ph) + .06 * Math.sin(x0 * 6.3 + y0 * 3 + ph * 2) + .012 * Math.sin(y0 * 12 - x0 * 6);
      let i1 = 0, d1 = 1e9; for (let i = 0; i < seeds.length; i++) { const d = (seeds[i][0] - x) ** 2 + (seeds[i][1] - y) ** 2; if (d < d1) { d1 = d; i1 = i; } }
      let e1 = 1e9, e2 = 1e9; const sx = seeds[i1][0], sy = seeds[i1][1];
      for (let i = 0; i < seeds.length; i++) { if (i === i1) continue; const qx = seeds[i][0], qy = seeds[i][1], L = Math.hypot(qx - sx, qy - sy), d = ((qx - x) ** 2 + (qy - y) ** 2 - d1) / (2 * L); if (d < e1) { e2 = e1; e1 = d; } else if (d < e2) e2 = d; }
      const kf = .11, e0 = -kf * Math.log(Math.exp(-e1 / kf) + Math.exp(-e2 / kf)), e = Math.sqrt(e0 * e0 + .0009) - .03;   // round the crest so strands have no ridge line
      const fade = Math.min(1, Math.max(0, (Math.max(Math.abs(x0), Math.abs(y0)) - 1.0) / .07));
      const wl = W * Math.max(.6, 1 + .6 * ns(x, y)) * (1 - fade);
      let m = wl - e;   // distance to the nearest hole edge, positive inside the web
      // eyelets: a small hole with a raised ring around it
      let ring = 0; for (const [ex, ey, er] of eyes) { const de = Math.hypot(x - ex, y - ey); m = Math.max(m, Math.min(er * 2.6 - de, .05)); m = Math.min(m, de - er); const t = (de - er * 1.9) / (er * .9); ring += Math.exp(-t * t); }
      // round tube profile: the edge curve has the strand's own half-width as radius, so strands are round all the way to the rim;
      // wider junctions keep rising gently into a dome
      const Rr = Math.max(wl, Hm * .6) * (1 + .4 * ring), t = Math.min(1, Math.max(0, (m - Rr) / (Hm * 5))), dome = Hm * 1.2 * t * t * (3 - 2 * t);
      const sl = t > 0 && t < 1 ? Hm * 1.2 * 6 * t * (1 - t) / (Hm * 5) : 0, gn = 1 / Math.sqrt(1 + sl * sl);
      const bend = .1 * Math.sin(x0 * 1.7 + ph) * Math.cos(y0 * 1.3 - ph) + .05 * Math.sin(x0 * 4 - y0 * 3 + ph);
      for (let zi = 1; zi < N - 1; zi++) {
        const z = wd(zi) - bend; if (Math.abs(z) > .25) continue;
        const d = m < Rr ? Math.hypot(Rr - m, z / .85) - Rr : (Math.abs(z) / .85 - Rr - dome) * gn;
        D[xi + yi * N + zi * N * N] = -d;
      }
    }
  });
});
def('flames', 'Flames', 'Height', 'Thickness', o => {
  const R = rng(o.seed), P = [], n = 5 + (R() * 3 | 0), Hf = 1.3 + o.amount * 1.3, th = .08 + o.thick * .09;
  const chain = (f, S, rf) => { for (let k = 0; k < S; k++) { const a = f(k / S), b = f((k + 1) / S); P.push([...a, ...b, rf(k / S), rf((k + 1) / S)]); } };
  chain(t => [(t - .5) * 2.1, -.78 + Math.sin(t * TAU * .8 + 1) * .08, 0], 12, t => th * (1.15 - Math.abs(t - .5)));
  for (let i = 0; i < n; i++) {
    const x0 = (i / (n - 1) - .5) * 1.9 + (R() - .5) * .15, h = Hf * (.55 + R() * .45) * (1 - Math.abs(x0) * .25), sw = (R() - .5) * .6, ph = R() * TAU, curl = (R() - .5) * .7;
    const f = t => [x0 + Math.sin(t * Math.PI * 1.6 + ph) * .12 * (1 - t) + sw * t * t + curl * t * t * t, -.78 + t * h, Math.sin(t * 5 + ph) * .04];
    chain(f, 16, t => th * (1 + .35 * Math.sin(t * Math.PI * .9)) * Math.pow(1 - t, 1.1) + .01);
    if (R() < .65) { const ts = .25 + R() * .3, [bx, by, bz] = f(ts), dir = R() < .5 ? -1 : 1, lh = h * (.3 + R() * .2); chain(t => [bx + dir * t * .38 + dir * Math.sin(t * 3) * .05, by + t * lh, bz], 8, t => th * .7 * (1 - t) + .01); }
  }
  const g = sdfMesh(P, .1); g.scale(1, 1, .7); return g;
});

const geoCache = new Map();
function getGeo(o, lo) {
  const key = [o.shape, o.amount.toFixed(3), o.thick.toFixed(3), o.seed.toFixed(4), lo ? 1 : 0].join('|');
  if (geoCache.has(key)) return geoCache.get(key);
  const sh = SH[o.shape] || SH.sphere, raw = sh.make({ ...o, q: lo ? .55 : 1 }), g = sh.rig || sh.pin ? raw : finalize(raw);
  if (geoCache.size > 60) { const k = geoCache.keys().next().value, old = geoCache.get(k); old.dispose(); (old.userData.parts || old.userData.pin || []).forEach(p => p.dispose()); geoCache.delete(k); }
  geoCache.set(key, g); return g;
}

/* =================== finishes =================== */
const FIN = {
  glass: { name: 'Dispersion glass', color: '#ffffff', fxLabel: 'Dispersion' },
  irid: { name: 'Iridescent', color: '#ffffff', fxLabel: 'Colour bands' },
  lavender: { name: 'Lavender chrome', color: '#ffffff', fxLabel: 'Colour bands' },
  satin: { name: 'Satin chrome', color: '#c6cde4', fxLabel: 'Roughness' },
  pearl: { name: 'Blue gradient pearl', color: '#ffffff', fxLabel: 'Colour bands' },
  gold: { name: 'Liquid gold', color: '#f0c060', fxLabel: 'Roughness' },
  speckle: { name: 'Speckled stone', color: '#efe6e4', fxLabel: 'Speckles' },
  fur: { name: 'Fluffy fur', color: '#ff6a1f', fxLabel: 'Fur length' },
  stone: { name: 'Weathered stone', color: '#c4c1ba', fxLabel: 'Roughness' },
  limestone: { name: 'Limestone', color: '#ddd4c2', fxLabel: 'Specks' },
  chrome: { name: 'Liquid chrome', color: '#ffffff', fxLabel: 'Blur' },
  steel: { name: 'Polished steel', color: '#e4e6ea', fxLabel: 'Roughness' },
  black: { name: 'Black chrome', color: '#101114', fxLabel: 'Roughness', fx: .1 },
  neon: { name: 'Neon-rim chrome', color: '#3dff6e', fxLabel: 'Rim glow' },
  prism: { name: 'Prism acrylic', color: '#ffffff', fxLabel: 'Rainbow split' },
  holo: { name: 'Holo frosted glass', color: '#ffffff', fxLabel: 'Holo colour' },
  resin: { name: 'Frosted resin', color: '#ff4a2a', fxLabel: 'Fade to clear', fx: 0 },
};
const FUR_COLS = ['#ff6a1f', '#2f5bff', '#ff6ad5', '#7ee03a', '#ffc21a', '#3fd8d0', '#a23bff', '#ff3d3d'];
// gradient stops (cyclic) sampled from the reference packs
const PAL = {
  irid: ['#3a4bff', '#a23bff', '#ff2bd6', '#ff7a2a', '#ffe14a', '#3dffa0', '#22d6ff', '#3a4bff'],
  lavender: ['#3236b8', '#5a86ff', '#a8c4ff', '#ffb8dc', '#f6b070', '#c07ae8', '#5a4ce0', '#3236b8'],
  pearl: ['#2448ff', '#3f63ff', '#5aa8ff', '#8cf0b4', '#f2e889', '#ff9fd6', '#5a6cff', '#2448ff'],
};
const PALCFG = {
  irid: { metalness: .7, roughness: .17, iridescence: .45, scale: 1.15, coat: .8, warp: .5, y: .3, emi: .32, r: 1.1 },
  lavender: { metalness: 1, roughness: .12, iridescence: .1, scale: 1.1, coat: 1, warp: .35, y: -.6, emi: .2, r: .9 },
  pearl: { metalness: .75, roughness: .16, iridescence: .2, scale: .9, coat: .9, warp: .25, y: .45, emi: .14, r: .7 },
};
const GLSL_NOISE = `float hh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
// tiny hairs and dust caught in the acrylic: a few short, thin, slightly curved fibres at random angles,
// drawn as anti-aliased lines in the surface plane, plus small soft specks
const GLSL_FIBRES = `vec3 hh3(vec3 p){return vec3(hh(p),hh(p+19.19),hh(p+47.73));}
float fibres(vec3 p,vec3 n){
  float o=0.;
  {vec3 g=p/.26,ci=floor(g);vec3 r=hh3(ci);
   if(r.x<.3){vec3 c=(ci+.3+.4*hh3(ci+7.1))*.26;vec3 d=normalize(hh3(ci+3.3)*2.-1.);d=normalize(d-n*dot(d,n)*.85);
     vec3 b=normalize(cross(n,d));vec3 v=p-c;float a=dot(v,d),hl=.05+.06*r.y;float t=clamp(a,-hl,hl);
     vec3 q=v-d*t-b*(r.z-.5)*.9*(t*t/hl);q-=n*dot(q,n);float dist=length(q),w0=.0022+.0016*r.z,px=length(fwidth(p))*.45+1e-5,w=max(w0,px);
     float fade=1.-smoothstep(.6,1.,abs(a)/hl);o+=(1.-smoothstep(w*.4,w+px,dist))*fade*(.45+.55*r.y)*(w0/w);}}
  {vec3 g=p/.07,ci=floor(g);vec3 r=hh3(ci+11.);
   if(r.x<.025){vec3 c=(ci+.25+.5*hh3(ci+5.7))*.07;vec3 q=p-c;q-=n*dot(q,n);float dist=length(q),r0=.0025+.003*r.y,px=length(fwidth(p))*.5+1e-5,rad=max(r0,px);
     o+=(1.-smoothstep(rad*.3,rad+px,dist))*(.5+.5*r.z)*(r0/rad)*(r0/rad);}}
  return clamp(o,0.,1.);}`;
function palMat(kind, color, fx) {
  const P = PAL[kind], c = PALCFG[kind];
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: c.metalness, roughness: c.roughness, iridescence: c.iridescence, iridescenceIOR: 1.5, iridescenceThicknessRange: [200, 700], clearcoat: c.coat, clearcoatRoughness: .06 });
  const u = { uG: { value: P.map(h => new THREE.Color(h)) }, uShift: { value: 0 }, uScale: { value: c.scale * (.4 + fx * 1.2) }, uWarp: { value: c.warp * (.5 + fx) }, uY: { value: c.y }, uEmi: { value: c.emi }, uR: { value: c.r || 0 }, uTint: { value: new THREE.Color(color) } };
  m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;uniform vec3 uG[8];uniform vec3 uTint;uniform float uShift,uScale,uWarp,uY,uEmi,uR;\n' + GLSL_NOISE + '\nvec3 grad(float t){t=fract(t)*7.;int i=int(t);float f=smoothstep(0.,1.,fract(t));return mix(uG[i],uG[i+1],f);}')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{vec3 nn=normalize(vNormal);vec3 vv=normalize(vViewPosition);float f=1.-max(dot(nn,vv),0.);float w=vn(vObj*1.6+3.)+.5*vn(vObj*3.7+9.);vec3 rr=reflect(-vv,nn);float t=f*uScale+nn.y*uY+nn.x*.12+w*uWarp+uShift+dot(rr,vec3(.35,.8,.25))*uR;diffuseColor.rgb=grad(t)*uTint;}').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*uEmi;');
  };
  m.customProgramCacheKey = () => 'palmetal4'; return m;
}
function speckleMat(color, fx) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .9, metalness: 0 }), u = { uDen: { value: 10 + fx * 24 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;uniform float uDen;\n' + GLSL_NOISE + '\nfloat dots(vec3 p,float th){vec3 i=floor(p),f=fract(p);float s=hh(i+5.7);if(s>th)return 0.;vec3 o=vec3(hh(i),hh(i+11.3),hh(i+27.1))*.6+.2;float r=.08+.3*s/th;return 1.-smoothstep(r*.75,r,length(f-o));}')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{vec3 p=vObj*uDen;float big=dots(p*.55,.3);float fine=max(max(dots(p*1.7,.75),dots(p*3.1+4.,.8)),dots(p*5.3+9.,.85));float wh=dots(p*1.25+7.,.22);float mott=.86+.28*vn(vObj*2.4+1.);vec3 c=diffuseColor.rgb*mott;c=mix(c,vec3(.03,.03,.08),big*.92);c=mix(c,c*.25+vec3(.02,.02,.06),fine*.8);c=mix(c,vec3(1.),wh*.7);diffuseColor.rgb=c;}');
  };
  m.customProgramCacheKey = () => 'speckle2'; return m;
}
function furMat(color, fx) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new V3() }, uRim: { value: new V3() }, uLen: { value: .06 + fx * .16 }, uN: { value: FUR_N }, uDen: { value: 115 } },
    vertexShader: `attribute float aLayer;uniform float uLen,uN;varying vec3 vBase,vN,vNo;varying float vH;
      void main(){float h=aLayer/uN;vec3 nrm=normalize(normal);vec3 d=vec3(sin(position.y*6.1+position.z*2.3),sin(position.z*5.3+position.x*3.1),sin(position.x*6.7+position.y*1.7));d-=dot(d,nrm)*nrm;
        vec3 p=position+nrm*uLen*h+d*uLen*.55*h*h;p.y-=uLen*.35*h*h;vBase=position;vNo=nrm;vH=h;vN=normalize(normalMatrix*nrm);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform vec3 uCol,uRim;uniform float uDen;varying vec3 vBase,vN,vNo;varying float vH;
      float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){vec3 q=vBase*uDen;vec3 c=floor(q);vec3 jt=vec3(h3(c+3.1),h3(c+7.7),h3(c+1.3))-.5;vec3 f=fract(q)-.5-jt*.5;vec3 no=normalize(vNo);f-=dot(f,no)*no;float r=h3(c);
        float len=r*.35+.65;if(vH>.001){float thick=1.-vH/len;if(thick<=0.||length(f)>thick*.55+.06)discard;}
        vec3 n=normalize(vN);vec3 L=normalize(vec3(.4,.8,.55));float dif=dot(n,L)*.45+.62;float ao=mix(.32,1.08,pow(vH,.55));
        float rim=pow(1.-abs(n.z),2.5);vec3 base=mix(uCol*uCol*1.15,uCol,smoothstep(0.,.5,vH));base=mix(base,uRim,smoothstep(.45,1.,vH)*.6);
        vec3 col=base*dif*ao*(.88+.24*r)+uRim*rim*vH*.55;gl_FragColor=vec4(min(col,vec3(1.)),1.);}`,
  });
}
const FUR_N = 36;
function setFurColor(m, color) { const c = new THREE.Color(color), hsl = {}; c.getHSL(hsl); const s = c.clone().convertLinearToSRGB(); m.uniforms.uCol.value.set(s.r, s.g, s.b); const rim = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * .6), Math.min(.95, hsl.l + .35)).convertLinearToSRGB(); m.uniforms.uRim.value.set(rim.r, rim.g, rim.b); }
function glassMat(color, fx, o = {}) {
  const c = new THREE.Color(color), tinted = c.getHex() !== 0xffffff, opt = { disp: .015 + fx * .09, rough: .02, matRough: .02, bend: 3.2, keep: .55, gain: 1.15, specks: 0, holo: 0, milk: 0, dispersion: 2 + fx * 10, ...o };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: opt.matRough, transmission: 1, thickness: 1.2, ior: 1.5, dispersion: opt.dispersion, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: .03, specularIntensity: 1, attenuationColor: c, attenuationDistance: tinted ? 1.4 : Infinity });
  const u = { uDisp: { value: opt.disp }, uTintG: { value: c }, uSR: { value: opt.rough }, uBend: { value: opt.bend }, uKeep: { value: opt.keep }, uGain: { value: opt.gain }, uSpk: { value: opt.specks }, uHolo: { value: opt.holo }, uMilk: { value: opt.milk } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj,vObjN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;vObjN=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj,vObjN;uniform float uDisp,uSR,uBend,uKeep,uGain,uSpk,uHolo,uMilk;uniform vec3 uTintG;\n' + GLSL_NOISE + '\nvec3 spec(float t){return clamp(abs(fract(t+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);}\n' + GLSL_FIBRES)
      .replace('#include <opaque_fragment>', `#ifdef ENVMAP_TYPE_CUBE_UV
{vec3 vd=normalize(vViewPosition);vec3 I=-vd;float ndv=max(dot(normal,vd),0.);vec3 acc=vec3(0.);
 for(int k=0;k<3;k++){float ior=1.45+float(k)*uDisp;vec3 r1=refract(I,normal,1./ior);vec3 r=normalize(mix(I,r1,uBend));
   vec3 nb=normalize(reflect(-normal,vd)*.6+normal*.4);vec3 r2=refract(r,-nb,ior);if(dot(r2,r2)<.01)r2=reflect(r,-nb);
   vec3 w=inverseTransformDirection(normalize(r2),viewMatrix);acc[k]=textureCubeUV(envMap,w,uSR)[k];}
 float edge=smoothstep(.0,.35,ndv);outgoingLight=outgoingLight*uKeep+acc*uTintG*(.35+.65*edge)*uGain;
 if(uHolo>0.){float h=dot(vObj,vec3(.55,.75,.3))*.55+normal.x*.25+normal.y*.15;float pch=smoothstep(.2,.7,vn(vObj*1.6+2.));outgoingLight+=vec3(uMilk)*(.45+.55*(1.-ndv));outgoingLight+=spec(h)*uHolo*pch*(.4+.6*(1.-ndv));}
 if(uSpk>0.){outgoingLight+=vec3(.85)*uSpk*fibres(vObj,normalize(vObjN))*(.55+.45*(1.-ndv));}}
#endif
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'glassd4'; return m;
}
function resinMat(color, fx) {
  const c = new THREE.Color(color), m = new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: .38, transmission: 1, thickness: 1.1, ior: 1.42, clearcoat: .3, clearcoatRoughness: .45, specularIntensity: .6, envMapIntensity: 1.1 }), u = { uFade: { value: fx } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;uniform float uFade;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{float k=mix(1.,smoothstep(-.55,.35,vObj.y),uFade);diffuseColor.rgb=mix(vec3(.96),diffuseColor.rgb,k);}')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{float e=1.-max(dot(normalize(vNormal),normalize(vViewPosition)),0.);float k=mix(1.,smoothstep(-.55,.35,vObj.y),uFade);totalEmissiveRadiance+=diffuseColor.rgb*k*(.04+.14*pow(e,2.))+mix(diffuseColor.rgb,vec3(1.),.6)*.1*pow(e,1.4);}');
  };
  m.customProgramCacheKey = () => 'resin2'; return m;
}
const GLSL_FBM = `float fbm(vec3 p){return vn(p)*.5+vn(p*2.03+7.)*.27+vn(p*4.1+3.)*.15+vn(p*8.3+1.)*.08;}`;
function limestoneMat(color, fx) {
  // pale limestone: soft mottling, sparse brown specks, fibrous streaks and a fine sandy grain
  const m = new THREE.MeshStandardMaterial({ color, roughness: .93, metalness: 0 }), u = { uSp: { value: .15 + fx * .6 }, uBump: { value: .004 + fx * .008 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;uniform float uSp,uBump;\n' + GLSL_NOISE + GLSL_FBM + '\nfloat spk(vec3 p,float th){vec3 i=floor(p),f=fract(p);float s=hh(i+3.1);if(s>th)return 0.;vec3 o=vec3(hh(i),hh(i+11.3),hh(i+27.1))*.6+.2;float r=.1+.2*s/th;return 1.-smoothstep(r*.6,r,length(f-o));}\nfloat fib(vec3 p,mat3 R){vec3 q=R*p;return smoothstep(.8,.9,vn(q*vec3(4.,70.,70.)))*smoothstep(.45,.75,vn(p*3.+9.));}')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{vec3 c=diffuseColor.rgb*(.94+.1*fbm(vObj*1.8+2.));c*=1.-.05*smoothstep(.5,.8,vn(vObj*7.));float sp=max(spk(vObj*14.,uSp*.35),spk(vObj*31.+5.,uSp*.6));c=mix(c,vec3(.33,.27,.2),sp*.85);mat3 R1=mat3(.8,.6,0.,-.6,.8,0.,0.,0.,1.),R2=mat3(.5,0.,-.87,0.,1.,0.,.87,0.,.5);float fb=max(fib(vObj,R1),fib(vObj+4.,R2));c=mix(c,c*.72,fb*uSp*1.2);c=mix(c,vec3(1.),spk(vObj*22.+7.,.25)*.25);diffuseColor.rgb=c;}')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{float hb=vn(vObj*160.)*.5+vn(vObj*70.)*.35+vn(vObj*24.)*.15;vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition);float dhx=dFdx(hb)*uBump,dhy=dFdy(hb)*uBump;vec3 r1=cross(dpy,normal),r2=cross(normal,dpx);float det=dot(dpx,r1);vec3 gv=sign(det)*(dhx*r1+dhy*r2);normal=normalize(abs(det)*normal-gv);}');
  };
  m.customProgramCacheKey = () => 'limestone'; return m;
}
function stoneMat(color, fx) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .96, metalness: 0 }), u = { uF: { value: 2.6 }, uDisp: { value: .02 + fx * .06 }, uBump: { value: .035 + fx * .08 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;uniform float uF,uDisp;\n' + GLSL_NOISE + GLSL_FBM).replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;transformed+=normalize(position+vec3(1e-5))*(fbm(position*uF)-.5)*uDisp*2.;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;uniform float uF,uBump;\n' + GLSL_NOISE + GLSL_FBM)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{float c=fbm(vObj*uF*.8+5.);float cav=fbm(vObj*uF*2.2)*.7+vn(vObj*uF*9.)*.3;diffuseColor.rgb*=(.9+.18*c)*mix(.4,1.08,smoothstep(.28,.6,cav));}')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{float hb=fbm(vObj*uF*2.2)*.6+vn(vObj*uF*9.)*.25+vn(vObj*uF*26.)*.06+vn(vObj*uF*60.)*.03;hb=hb-.35*smoothstep(.62,.45,hb);vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition);float dhx=dFdx(hb)*uBump,dhy=dFdy(hb)*uBump;vec3 r1=cross(dpy,normal),r2=cross(normal,dpx);float det=dot(dpx,r1);vec3 gv=sign(det)*(dhx*r1+dhy*r2);normal=normalize(abs(det)*normal-gv);}');
  };
  m.customProgramCacheKey = () => 'stone'; return m;
}
function neonMat(color, fx) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#b8a4b8', metalness: 1, roughness: .1, clearcoat: 1, clearcoatRoughness: .06 }), u = { uRim: { value: new THREE.Color(color) }, uK: { value: 1 + fx * 3.5 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;uniform float uK;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{vec3 nn=normalize(vNormal);float e=1.-abs(dot(nn,normalize(vViewPosition)));float ln=smoothstep(.7,.84,e)*(1.-smoothstep(.95,1.,e));totalEmissiveRadiance+=uRim*uK*(ln*4.+smoothstep(.5,.9,e)*.08);}');
  };
  m.customProgramCacheKey = () => 'neon2'; return m;
}
const bitMat = () => new THREE.MeshPhysicalMaterial({ color: '#dfe2e7', metalness: 1, roughness: .1, clearcoat: .4, clearcoatRoughness: .08, envMapIntensity: 1.25 });
function makeMaterial(fin, color, fx) {
  switch (fin) {
    case 'glass': return glassMat(color, fx, { disp: .004 + fx * .03, dispersion: 1 + fx * 4, gain: 1.3 });
    case 'irid': case 'lavender': case 'pearl': return palMat(fin, color, fx);
    case 'satin': return new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: .1 + fx * .3, clearcoat: .5, clearcoatRoughness: .2 });
    case 'gold': return new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: .05 + fx * .35, clearcoat: .5, clearcoatRoughness: .1 });
    case 'speckle': return speckleMat(color, fx);
    case 'fur': { const m = furMat(color, fx); setFurColor(m, color); return m; }
    case 'stone': return stoneMat(color, fx);
    case 'limestone': return limestoneMat(color, fx);
    case 'chrome': return new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: .01 + fx * .16, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.2 });
    case 'steel': return new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: .13 + fx * .3, clearcoat: .25, clearcoatRoughness: .25, envMapIntensity: 1.1 });
    case 'black': return new THREE.MeshPhysicalMaterial({ color, metalness: .55, roughness: .05 + fx * .3, clearcoat: 1, clearcoatRoughness: .02 + fx * .1, envMapIntensity: 1.3 });
    case 'neon': return neonMat(color, fx);
    case 'prism': return glassMat(color, fx, { disp: .05 + fx * .22, bend: 2.4, keep: .3, gain: 1.6, specks: .8, dispersion: 6 + fx * 14 });
    case 'holo': return glassMat(color, fx, { disp: .03 + fx * .1, rough: .2, matRough: .3, bend: 1.6, keep: .55, gain: 1.15, specks: .35, holo: .3 + fx * .4, milk: .1, rough: .32, dispersion: 4 + fx * 8, keep: .7, gain: 1.4 });
    case 'resin': return resinMat(color, fx);
  }
  return new THREE.MeshStandardMaterial({ color });
}

/* =================== styles =================== */
const LT = o => ({ envI: 1, envRot: 0, key: 0, keyEl: 45, shadows: false, glow: 0, glowThr: .85, glowR: .4, gsize: 1, gcol: false, floor: 'none', floorOp: .45, floorY: -1.9, ...o });
const STYLES = {
  glass: LT({ name: 'Dispersion Glass', fin: 'glass', bg: ['radial', '#262628', '#141415'], grain: .34, gsize: 1.3, vig: .5, sparkles: false, exposure: 1.05, sw: 'radial-gradient(circle at 50% 40%,#3a3a3e,#111 70%)' }),
  irid: LT({ name: 'Iridescent', fin: 'irid', bg: ['irid'], grain: .22, vig: .45, sparkles: false, exposure: 1.1, sw: 'radial-gradient(circle at 20% 80%,#ff4fd8 0,#3a1a8a 35%,#0d0920 70%),#0d0920' }),
  lavender: LT({ name: 'Meta Lavender', fin: 'lavender', bg: ['linear', '#5f63d2', '#8c80ea', '#dcbcf2'], grain: .42, vig: .18, sparkles: true, exposure: 1.15, sw: 'linear-gradient(#5f63d2,#8c80ea 50%,#dcbcf2)' }),
  chrome: LT({ name: 'Chrome Spirals', fin: 'satin', bg: ['radial', '#15161b', '#040405'], grain: .14, vig: .4, sparkles: false, exposure: 1.0, sw: 'radial-gradient(circle at 60% 40%,#8ea2d8 0,#2a3350 25%,#050506 60%)' }),
  fluffy: LT({ name: 'Fluffy', fin: 'fur', bg: ['radial', '#e9edfb', '#d9dff5'], grain: .06, vig: .06, sparkles: false, exposure: 1.05, sw: 'radial-gradient(circle at 40% 40%,#ff9ad8 0,#ff9ad8 18%,#e3e8fb 19%,#d2daf5)' }),

  prism: LT({ name: 'Prism Acrylic', fin: 'prism', bg: ['solid', '#000000'], grain: .08, vig: .15, sparkles: false, exposure: 1.05, envI: 1.2, glow: .25, glowThr: 1.1, glowR: .3, sw: 'radial-gradient(circle at 50% 50%,#000 0 26%,transparent 27% 40%,#000 41%),conic-gradient(from 200deg,#ff2030,#ffe820,#30ff60,#20d0ff,#b030ff,#ff2030)' }),
  holo: LT({ name: 'Holo Frosted Glass', fin: 'holo', bg: ['radial', '#141416', '#000000'], grain: .1, vig: .3, sparkles: false, exposure: 1.05, envI: 1.1, glow: .2, glowThr: 1.1, glowR: .4, floor: 'mirror', floorOp: .35, sw: 'radial-gradient(circle at 50% 45%,#0a0a0c 0 20%,transparent 21% 44%,#050506 45%),linear-gradient(120deg,#ff6b8a,#ffd27a,#7dffb0,#7ab8ff,#c79aff)' }),
  resin: LT({ name: 'Frosted Resin', fin: 'resin', bg: ['radial', '#aeb0af', '#7a7d7c'], grain: .03, vig: .12, sparkles: false, exposure: 1.05, envI: 1, key: 1.3, keyEl: 62, shadows: true, floor: 'both', floorOp: .5, sw: 'radial-gradient(circle at 35% 40%,#ff5a3a 0 18%,transparent 19%),radial-gradient(circle at 68% 62%,#9a4cff 0 16%,transparent 17%),radial-gradient(#aeb0af,#7a7d7c)' }),
  rock: LT({ name: 'Carved Stone', fin: 'stone', bg: ['solid', '#d9c83a'], grain: .05, vig: 0, sparkles: false, exposure: 1, envI: .45, key: 3.2, keyEl: 48, shadows: true, sw: 'radial-gradient(circle at 50% 50%,#9d9a93 0,#d2cfc8 30%,#d9c83a 31%)' }),
  limestone: LT({ name: 'Limestone', fin: 'limestone', bg: ['radial', '#f3f1ed', '#d6d3cd'], grain: .04, vig: .1, sparkles: false, exposure: 1, envI: .7, key: 2.4, keyEl: 40, shadows: true, sw: 'radial-gradient(circle at 50% 50%,#c9bfaa 0,#e2dac9 30%,#f3f1ed 31%,#d6d3cd)' }),
  thorns: LT({ name: 'Chrome Thorns', fin: 'chrome', bg: ['linear', '#1b2470', '#3f6ed8', '#8fd0f5'], grain: .42, gsize: 1.6, vig: .1, sparkles: true, exposure: 1.0, envI: .85, glow: .35, glowThr: 1.1, glowR: .3, sw: 'radial-gradient(circle at 45% 45%,#fff 0,#c9d4ff 8%,#ff8fd8 12%,transparent 14%),linear-gradient(#1b2470,#3f6ed8 55%,#8fd0f5)' }),
  flames: LT({ name: 'Chrome Flames', fin: 'chrome', bg: ['glow', '#f2121c', '#ffd21a'], grain: .22, gsize: 1.3, vig: 0, sparkles: true, exposure: 1.0, envI: .8, glow: .55, glowThr: 1.15, glowR: .6, sw: 'radial-gradient(ellipse at 50% 55%,#e8f6ff 0,#7cc8ff 12%,#c0581a 20%,transparent 24%),linear-gradient(#f2121c 65%,#ff7a1a 88%,#ffd21a)' }),
  candy: LT({ name: 'Candy Chrome', fin: 'chrome', bg: ['solid', '#000000'], grain: 0, vig: 0, sparkles: false, exposure: 1.0, envI: 1, sw: 'radial-gradient(circle at 50% 50%,#000 0 22%,transparent 23%),conic-gradient(from 200deg,#ff2a8c,#25e05a,#1f6cff,#ff2a8c)' }),
  workshop: LT({ name: 'Workshop', fin: 'black', bg: ['diag', '#5d626d', '#30333a', '#16171b'], grain: .1, gsize: 1.1, vig: .3, sparkles: false, exposure: 1.0, envI: 1, sw: 'radial-gradient(circle at 50% 40%,#c9ccd2 0 9%,#101114 10% 24%,transparent 25%),linear-gradient(45deg,#5d626d,#30333a 50%,#16171b)' }),
  steel: LT({ name: 'Studio Steel', fin: 'steel', bg: ['radial', '#4c4c4c', '#232323'], grain: .16, gsize: 1.2, vig: .4, sparkles: false, exposure: 1.0, envI: 1, glow: .12, glowThr: 1.2, glowR: .35, sw: 'radial-gradient(circle at 50% 35%,#f4f4f4 0,#9a9a9a 9%,#3a3a3a 11%,#4a4a4a 40%,#232323 75%)' }),
  slime: LT({ name: 'Neon Slime', fin: 'neon', bg: ['linear', '#0d051c', '#051c52', '#187b78'], grain: .1, vig: .12, sparkles: false, exposure: 1.0, envI: .62, glow: .3, glowThr: .9, glowR: .3, sw: 'radial-gradient(circle at 50% 50%,#05040f 0 16%,#3dff6e 17% 19%,#e8e4f4 21%,#3b3550 27%,#3dff6e 29%,transparent 31%),linear-gradient(#05040f,#10285e 50%,#1c7a90)' }),
};
function bgTexture(b) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d'), mix = (x, y, t) => '#' + new THREE.Color(x).lerp(new THREE.Color(y), t).getHexString();
  if (b[0] === 'solid') { g.fillStyle = b[1]; g.fillRect(0, 0, 1024, 1024); }
  else if (b[0] === 'linear') { const gr = g.createLinearGradient(0, 0, 0, 1024), st = b.slice(1).filter(Boolean); st.forEach((col, i) => gr.addColorStop(i / Math.max(1, st.length - 1), col)); g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024); }
  else if (b[0] === 'diag') { const gr = g.createLinearGradient(0, 1024, 1024, 0), st = b.slice(1).filter(Boolean); st.forEach((col, i) => gr.addColorStop(i / Math.max(1, st.length - 1), col)); g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024); }
  else if (b[0] === 'radial') { const gr = g.createRadialGradient(512, 440, 40, 512, 512, 760); gr.addColorStop(0, b[1]); gr.addColorStop(1, b[2]); g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024); }
  else if (b[0] === 'glow') { let gr = g.createLinearGradient(0, 0, 0, 1024); gr.addColorStop(0, b[1]); gr.addColorStop(.7, b[1]); gr.addColorStop(.9, mix(b[1], b[2], .55)); gr.addColorStop(1, b[2]); g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
    g.save(); g.translate(512, 1060); g.scale(2.2, 1); gr = g.createRadialGradient(0, 0, 0, 0, 0, 300); gr.addColorStop(0, b[2]); gr.addColorStop(1, b[2] + '00'); g.fillStyle = gr; g.fillRect(-512, -400, 1024, 400); g.restore(); }
  else { let gr = g.createLinearGradient(0, 0, 0, 1024); gr.addColorStop(0, '#0b0820'); gr.addColorStop(1, '#22103f'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
    for (const [x, y, r, cs] of [[60, 920, 520, ['#ff4fd8cc', '#7b3bffaa', '#1d8bff55', '#0000']], [1000, 40, 460, ['#ffd84a88', '#3be6ff66', '#7b3bff33', '#0000']]]) { gr = g.createRadialGradient(x, y, 0, x, y, r); cs.forEach((col, i) => gr.addColorStop(i / (cs.length - 1), col)); g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const bgSpec = () => S.bgMode && S.bgMode !== 'style' ? [S.bgMode, S.bg1, S.bg2, S.bg3] : STYLES[S.style].bg;
const BG_PRESETS = [['Stone yellow', 'solid', '#d9c83a'], ['Cobalt', 'solid', '#0f7fe6'], ['Signal red', 'solid', '#d8251c'], ['Violet', 'solid', '#5b48c8'], ['Grass green', 'solid', '#3db83a'], ['Sky fade', 'linear', '#1b2470', '#3f6ed8', '#8fd0f5'], ['Red heat', 'glow', '#f2121c', '#ffd21a'], ['Deep teal', 'linear', '#05040f', '#10285e', '#1c7a90'], ['Lavender', 'linear', '#5f63d2', '#8c80ea', '#dcbcf2'], ['Studio black', 'radial', '#2a2a2d', '#0c0c0d'], ['Pale blue', 'radial', '#eef1fb', '#d7ddf4'], ['Night purple', 'linear', '#0b0820', '#22103f', '#3a1670']];
const bgCss = p => p[1] === 'solid' ? p[2] : p[1] === 'linear' ? `linear-gradient(${p.slice(2).join(',')})` : p[1] === 'radial' ? `radial-gradient(${p[2]},${p[3]})` : `linear-gradient(${p[2]} 60%,${p[3]})`;
function envScene(key) {
  const s = new THREE.Scene();
  const add = (w, h, pos, col, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); };
  const rainbow = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 8; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 512, 0); ['#ff2030', '#ff8a10', '#ffe820', '#30ff60', '#20d0ff', '#3040ff', '#b030ff'].forEach((col, i, a) => gr.addColorStop(i / (a.length - 1), col)); g.fillStyle = gr; g.fillRect(0, 0, 512, 8); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const addR = (w, h, pos, k, rz = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: rainbow, color: new THREE.Color(1, 1, 1).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); m.rotateZ(rz); s.add(m); };
  const dot = (pos, col, k, r = .25) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) })); m.position.set(...pos); s.add(m); };
  if (key === 'glass') { s.background = new THREE.Color('#2e2e32'); add(.35, 10, [-5, 0, 3], '#fff', 10); add(.35, 10, [5, 1, -1], '#fff', 8); add(10, .3, [0, 6, 1], '#fff', 8); add(.3, 9, [-2, 0, -6], '#fff', 9); add(.3, 9, [2.5, 0, -6], '#fff', 6); add(9, .3, [0, -2, -6], '#fff', 6); add(.4, 8, [0, 0, 6], '#fff', 5); add(8, .3, [0, -6, 2], '#fff', 5); add(6, 6, [0, -6, -1], '#55565c', 1); add(.6, 5, [3, -1, 5], '#ff3355', .25); add(.6, 5, [-3, 2, -5], '#33aaff', .25); add(.6, 4, [-4, -3, 2], '#ffdd33', .2); add(.6, 4, [4, 3, -3], '#55ff88', .2); add(14, 6, [0, 2, -8], '#6a6a70', 1.6); add(6, 10, [-8, 0, 0], '#7a7a80', 1.4); add(6, 10, [8, 0, 0], '#4c4c52', 1.3); add(10, 4, [0, -5, -6], '#9a9aa0', 1.2); }
  else if (key === 'irid') { s.background = new THREE.Color('#140b2c'); add(6, 6, [-6, 0, 1], '#ff2bd6', 3); add(6, 6, [6, 0, 1], '#18e0ff', 3); add(8, 4, [0, 6, 0], '#ffe01a', 2.5); add(8, 4, [0, -6, 0], '#3a4bff', 2.5); add(1, 8, [2, 0, 6], '#ffffff', 7); add(6, 6, [0, 0, -7], '#7b3bff', 2); }
  else if (key === 'lavender') { s.background = new THREE.Color('#5a50b8'); add(14, 6, [0, -7, 0], '#14104a', 1); add(4, 10, [-7, -1, -3], '#1c1660', 1); add(6, 4, [2, 4, 6], '#ffffff', 2.2); add(6, 6, [-6, 1, 2], '#ffc3a0', 3); add(9, 1, [0, 6, 2], '#ffffff', 9); add(6, 6, [6, 0, 0], '#c7b6ff', 2.2); add(8, 5, [0, -6, 0], '#4a4cff', 2.2); add(5, 5, [0, 0, -7], '#ff9ad8', 1.6); dot([2, 3, 5], '#fff', 40, .2); dot([-3, 2, 5], '#fff', 30, .15); dot([4, -1, 4], '#fff', 30, .15); }
  else if (key === 'chrome') { s.background = new THREE.Color('#1c2236'); add(12, 5, [0, 6, 2], '#ffffff', 3); add(5, 9, [-6, 0, 2], '#8aa2e8', 1.8); add(5, 9, [6, 0, 2], '#e4eaff', 2.2); add(12, 12, [0, -6, 0], '#1a2040', 1); add(2, 7, [1, 1, 6], '#ffffff', 3.5); add(10, 8, [0, 0, -7], '#4a5a9a', 1.2); add(8, 5, [-2, 3, 6], '#c8d4ff', 1.4); }
  else if (key === 'rock') { s.background = new THREE.Color('#1e1e1e'); add(12, 12, [0, 7, 1], '#ffffff', 1.4); add(8, 8, [-6, 2, 5], '#ffffff', 1); add(8, 8, [6, -2, 3], '#ffffff', .35); }
  else if (key === 'limestone') { s.background = new THREE.Color('#8f8c86'); add(14, 14, [0, 7, 2], '#ffffff', 1.5); add(10, 10, [-7, 1, 5], '#fff8ee', 1.1); add(10, 10, [7, -1, 4], '#eef2ff', .6); add(14, 14, [0, -7, 0], '#d8d3ca', .5); }
  else if (key === 'thorns') { s.background = new THREE.Color('#1d3a8a'); add(4, 6, [-4, 3, 5], '#e6e2ff', 1.5); add(5, 8, [6, 2, 2], '#cfe0ff', 1.3); add(4, 5, [-6, -2, 1], '#b8c8ff', 1.1); add(1.6, 1.6, [2, -3, 6], '#ff6ad0', 2.2); add(6, 4, [0, 5, -5], '#dcd8ff', 1.1); add(16, 8, [0, 7, 0], '#1b2470', 1.5); add(16, 8, [0, -7, 0], '#9fdcff', 2.2); add(.5, 7, [-5, 2, 4], '#fff', 6); add(6, .4, [3, 5, 3], '#fff', 5); add(3, 3, [4, -2, 4], '#ff4fc0', 4); add(3, 3, [-5, -3, -2], '#ff4fc0', 3.5); add(8, 6, [0, 0, -7], '#3f6ed8', 2); add(2, 6, [6, 0, -1], '#bfe6ff', 4); dot([2, 3, 6], '#fff', 60, .2); }
  else if (key === 'flames') { s.background = new THREE.Color('#6fbcf2'); for (const [x, z] of [[0, -8], [0, 8], [-8, 0], [8, 0]]) { add(16, 7, [x, 5, z], '#2f9cf2', 1.5); add(16, .3, [x, 1.5, z], '#ffffff', 7); add(16, .9, [x, .95, z], '#2a0d03', .6); add(16, 9, [x, -4, z], '#d0601c', 1.2); add(16, 1.4, [x, -7, z], '#3a1405', .8); } add(16, 16, [0, 8, 0], '#bfe4ff', 1.6); add(16, 16, [0, -8, 0], '#3a1606', 1); dot([3, 4, 5], '#fff', 80, .25); }
  else if (key === 'slime') {
    // painted sky: near-black violet in front, soft lilac-white light up high, teal pooled below the horizon
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
    const v = g.createLinearGradient(0, 0, 0, 512); v.addColorStop(0, '#2a1e34'); v.addColorStop(.2, '#140c1c'); v.addColorStop(.42, '#0c0712'); v.addColorStop(.6, '#080510'); v.addColorStop(.72, '#072a34'); v.addColorStop(.86, '#0a4e5a'); v.addColorStop(1, '#052c34'); g.fillStyle = v; g.fillRect(0, 0, 1024, 512);
    const blob = (x, y, rx, ry, col, a) => { g.save(); g.translate(x, y); g.scale(rx / ry, 1); const r = g.createRadialGradient(0, 0, 0, 0, 0, ry); r.addColorStop(0, col.replace('A', a)); r.addColorStop(.55, col.replace('A', a * .55)); r.addColorStop(1, col.replace('A', 0)); g.fillStyle = r; g.beginPath(); g.arc(0, 0, ry, 0, TAU); g.fill(); g.restore(); };
    blob(250, 215, 90, 55, 'rgba(255,222,240,A)', .5); for (const [bx, by, bw, bh] of [[240, 200, 34, 22], [300, 250, 26, 12], [175, 168, 30, 10], [210, 280, 18, 10], [330, 185, 20, 14], [140, 230, 16, 9]]) blob(bx, by, bw, bh, 'rgba(255,226,242,A)', 1); blob(330, 110, 300, 80, 'rgba(255,236,250,A)', 1); blob(780, 120, 240, 70, 'rgba(236,226,255,A)', 1); blob(520, 30, 520, 60, 'rgba(255,244,252,A)', 1); blob(130, 120, 150, 70, 'rgba(255,236,250,A)', .9); blob(40, 200, 120, 60, 'rgba(230,220,255,A)', .5);
    g.fillStyle = 'rgba(30,170,190,.5)'; g.fillRect(470, 236, 554, 44); g.fillRect(0, 236, 60, 44); blob(768, 262, 320, 60, 'rgba(50,200,215,A)', .6); blob(560, 262, 120, 40, 'rgba(50,200,215,A)', .5); blob(980, 262, 120, 40, 'rgba(50,200,215,A)', .5); blob(512, 410, 500, 40, 'rgba(40,200,210,A)', .25); blob(150, 390, 160, 30, 'rgba(70,230,210,A)', .2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(9, 64, 32), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, color: new THREE.Color(1, 1, 1).multiplyScalar(11) })); s.add(sky); s.background = new THREE.Color('#05040a');
  }
  else if (key === 'prism') { s.background = new THREE.Color('#000000'); addR(12, 5, [-6, 1, 3], 3); addR(10, 6, [5, -1, -4], 2.6, 1.2); addR(10, 4, [0, 5, -3], 2.2, .4); addR(8, 4, [2, -5, 3], 2, 2); add(.3, 8, [3, 0, 6], '#fff', 7); add(8, .3, [0, 6, 1], '#fff', 5); add(.4, 6, [-3, -2, -6], '#fff', 5); }
  else if (key === 'holo') { s.background = new THREE.Color('#020203'); addR(12, 6, [-6, 2, 2], 1.6, .3); addR(10, 6, [5, -2, -3], 1.4, 1.6); add(6, 3, [0, 6, 2], '#ffffff', 2.5); add(.5, 7, [5, 1, 4], '#fff', 4); add(10, 10, [0, -6, 0], '#151518', 1); }
  else if (key === 'candy') {
    // a room painted by direction: hot pink overhead, electric blue behind the camera (so faces turned to you read
    // blue), acid green to the sides, deep magenta underfoot and black behind the object. Mirror metal picks up
    // smooth pink, green and blue bands as surfaces turn.
    s.background = new THREE.Color('#000000');
    const g = new THREE.SphereGeometry(40, 160, 80), P = g.attributes.position, C = new Float32Array(P.count * 3), d = new V3();
    const pink = new THREE.Color('#ff1a78'), blue = new THREE.Color('#1262ff'), green = new THREE.Color('#18d846'), mag = new THREE.Color('#c80a52'), c = new THREE.Color();
    const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    for (let i = 0; i < P.count; i++) {
      d.fromBufferAttribute(P, i).normalize(); c.setRGB(0, 0, 0);
      const side = 1 - ss(.5, .95, Math.abs(d.y)), wb = ss(-.25, .55, d.z) * side, wg = ss(.72, .99, Math.abs(d.x)) * side * (1 - ss(-.1, .35, d.z)), wp = ss(.1, .8, d.y), wm = ss(.3, .95, -d.y);
      c.add(blue.clone().multiplyScalar(wb * .95)).add(green.clone().multiplyScalar(wg * .9)).add(pink.clone().multiplyScalar(wp * 1.05)).add(mag.clone().multiplyScalar(wm * .8));
      C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  }
  else if (key === 'workshop') {
    // tall soft strips either side and a narrow one in front draw the long highlights down the shank and the bit;
    // a pale grey floor lifts the underside, everything else is the dark blue-grey of the backdrop
    s.background = new THREE.Color('#25272c');
    add(16, 16, [0, 0, 8], '#2a2c31', 1); add(16, 16, [0, -7, 0], '#7a7e87', 1.3); add(16, 16, [0, 7, 0], '#44474f', 1); add(16, 16, [0, 0, -8], '#3a3d44', 1);
    add(6, 16, [7, 0, 1.5], '#a4a8b0', 1.9); add(5, 16, [-7, 0, -.5], '#767a83', 1.4);
    add(1.1, 16, [-4.2, 0, 5.4], '#ffffff', 5); add(.5, 16, [4.6, 0, 4.8], '#ffffff', 2.4); add(8, 2, [0, 6.5, 3], '#ffffff', 1);
  }
  else if (key === 'steel') { s.background = new THREE.Color('#3a3a3a'); add(9, 6, [0, 7, 1], '#ffffff', 2.6); add(1.1, 11, [-6, 0, 2], '#ffffff', 5); add(1.1, 11, [6, 0, -1], '#ffffff', 3.2); add(.6, 9, [2, 0, 6.5], '#ffffff', 3); add(12, 12, [0, -7, 0], '#141414', 1); add(6, 6, [0, 1, -7], '#6a6a6a', 1); add(3, 3, [-4, -3, 5], '#9a9a9a', 1); }
  else if (key === 'resin') { s.background = new THREE.Color('#8a8c8b'); add(10, 10, [0, 7, 1], '#ffffff', 2.4); add(6, 6, [-6, 2, 4], '#ffffff', 1.6); add(6, 6, [6, 0, 3], '#ffffff', .8); add(14, 14, [0, -6, 0], '#8a8c8b', 1); add(10, 10, [0, 0, -7], '#9a9c9b', 1); }
  else { s.background = new THREE.Color('#eef1fb'); add(10, 10, [0, 7, 0], '#ffffff', 2.5); add(10, 10, [0, 0, 7], '#ffffff', 1.5); }
  return s;
}

/* =================== state =================== */
const ANIMS = { turn: 'Turntable', step: 'Step turn', spin: 'Spin', flip: 'Flip', sway: 'Sway', rock: 'Rock', float: 'Float', spinfloat: 'Spin + float', bounce: 'Bounce', jelly: 'Jelly', pulse: 'Pulse', wobble: 'Wobble', tumble: 'Tumble', orbit: 'Orbit', pendulum: 'Pendulum', none: 'Still', drive: 'Screw drive' };
const DIR_ANIMS = new Set(['turn', 'step', 'spin', 'flip', 'spinfloat', 'tumble', 'orbit']), AXIS_ANIMS = new Set(['spin', 'spinfloat', 'flip']);
const ANIM_NOTES = { turn: 'A steady turn about the upright axis, leaning back by the tilt.', step: 'Turns a quarter at a time, pausing between steps.', spin: 'A steady spin about the chosen axis.', flip: 'Pauses, then flips over a full turn with a small hop.', sway: 'Turns gently left and right.', rock: 'Rocks from side to side like a rocking chair.', float: 'Drifts up and down as if floating.', spinfloat: 'Spins while drifting up and down.', bounce: 'Bounces with a squash on each landing.', jelly: 'Squashes and stretches like jelly.', pulse: 'Swells and shrinks.', wobble: 'Wobbles on the spot.', tumble: 'Tumbles over and over.', orbit: 'Circles round the middle of the frame.', pendulum: 'Swings from a point above, like a pendulum.', none: 'Holds still. Camera orbit still works.', drive: 'The bit rises into the recess, drives the screw one full turn, then pulls away.' };
function newObj(p = {}) {
  const fin = p.finish || STYLES[S.style].fin;
  return { id: uid(), shape: 'sphere', finish: fin, color: FIN[fin].color, amount: .5, thick: .5, seed: Math.random(), fx: FIN[fin].fx ?? .5, size: 1, pos: [0, 0, 0], rot: [0, 0, 0], anim: 'turn', speed: 1, axis: 'y', phase: Math.random(), ...p, ...(fin === 'fur' && !p.color ? { color: FUR_COLS[Math.random() * FUR_COLS.length | 0] } : {}) };
}
const T = (shape, finish, size, pos, extra = {}) => ({ shape, finish, size, pos, ...extra });
const TEMPLATES = {
  'Glass scribble': { style: 'glass', objs: [T('scribble', 'glass', 1.35, [-2.6, 0, 0], { amount: .9, thick: .25, seed: .31, anim: 'spin', rot: [10, 0, 0] }), T('sphere', 'glass', 1.15, [0, 0, 0], { anim: 'none' }), T('blob', 'glass', .55, [0, 0, 0], { amount: .7, anim: 'tumble', fx: .8 }), T('ring', 'glass', 1.25, [2.6, 0, 0], { thick: .35, rot: [70, 0, 20], anim: 'spin', axis: 'x' }), T('ring', 'glass', .85, [2.6, 0, 0], { thick: .35, rot: [20, 60, 0], anim: 'spin', axis: 'z' }), T('ring', 'glass', .5, [2.6, 0, 0], { thick: .4, rot: [0, 30, 60], anim: 'spin' })] },
  'Iridescent spikes': { style: 'irid', objs: [T('spiky', 'irid', 1.25, [-1.6, 1.25, -.5], { amount: .55, thick: .3, anim: 'spin' }), T('cube', 'irid', 1.0, [2.3, 1.25, 0], { amount: .55, rot: [25, 40, 10], anim: 'tumble' }), T('blob', 'irid', 1.25, [-2.4, -1.35, 0], { amount: .7, anim: 'float' }), T('cone', 'irid', .8, [.3, -1.5, .3], { amount: .2, rot: [30, 0, -40], anim: 'wobble' }), T('blob', 'irid', 1.1, [2.4, -1.4, -.3], { amount: .15, anim: 'float' }), T('ring', 'irid', .38, [.5, -.1, .8], { thick: .5, rot: [60, 0, 0], anim: 'spin', axis: 'x', speed: 2 }), T('squiggle', 'irid', .6, [2.8, .1, .5], { thick: .4, anim: 'wobble' }), T('sphere', 'irid', .22, [-.5, .3, .6], { anim: 'orbit' })] },
  'Lavender squiggle': { style: 'lavender', objs: [T('squiggle', 'lavender', 1.5, [.9, .7, -.4], { thick: .7, amount: .4, rot: [0, 10, -20], anim: 'float' }), T('donut', 'lavender', 1.1, [-.7, .35, .1], { color: '#a9b8ff', rot: [-20, 30, 0], anim: 'float' }), T('sphere', 'lavender', .62, [1.0, .1, .6], { color: '#b9a2ff', anim: 'float' }), T('arc', 'lavender', .9, [2.1, -1.0, 0], { color: '#ffe2c4', thick: .6, rot: [0, 20, 0], anim: 'wobble' }), T('knot', 'gold', 1.0, [-.6, -1.0, .3], { amount: 0, thick: .55, anim: 'spin' }), T('vase', 'pearl', .95, [-2.2, .7, -.3], { anim: 'float' }), T('blob', 'speckle', .6, [.2, 1.7, -.6], { amount: .3, anim: 'tumble' }), T('gem', 'speckle', .5, [-1.8, -1.5, .4], { color: '#8d86ff', anim: 'tumble' }), T('coil', 'lavender', .85, [2.3, 1.3, -.3], { color: '#ffb3e6', thick: .5, amount: .3, rot: [0, 0, 70], anim: 'spin' })] },
  'Chrome spirals': { style: 'chrome', objs: [T('coil', 'satin', 1.45, [-1.8, .6, 0], { amount: .5, thick: .45, rot: [60, 0, 20], anim: 'spin' }), T('spiral', 'satin', 1.3, [1.7, 1.1, -.4], { color: '#d6d8de', amount: .6, thick: .3, rot: [70, 0, 0], anim: 'wobble' }), T('scribble', 'satin', 1.4, [.8, -1.1, 0], { thick: .4, amount: .5, seed: .77, anim: 'tumble' }), T('squiggle', 'pearl', 1.5, [0, .1, .4], { thick: .55, rot: [0, 0, 35], anim: 'float' }), T('infinity', 'satin', .85, [-2.0, -1.4, 0], { color: '#d6d8de', thick: .25, anim: 'spin', axis: 'z' }), T('ring', 'satin', .9, [2.4, -1.3, 0], { color: '#d6d8de', thick: .12, rot: [60, 20, 0], anim: 'spin', axis: 'x' })] },
  'Stone tablet': { style: 'rock', objs: [T('tablet', 'stone', 1.25, [0, -.55, 0], { amount: .4, anim: 'sway', phase: 0, rot: [0, -8, 0] }), T('sunburst', 'stone', .95, [0, 1.15, -.35], { amount: .45, anim: 'sway', phase: 0, rot: [0, -8, 0] }), T('tablet', 'stone', .95, [-1.75, -.6, -.5], { amount: .2, thick: .6, seed: .2, anim: 'sway', phase: 0, rot: [0, 18, 0] }), T('sunburst', 'stone', .75, [-1.75, .8, -.75], { amount: .2, thick: .7, anim: 'sway', phase: 0, rot: [0, 18, 0] }), T('tablet', 'stone', .95, [1.75, -.6, -.5], { amount: .7, seed: .8, anim: 'sway', phase: 0, rot: [0, -28, 0] }), T('sunburst', 'stone', .75, [1.75, .8, -.75], { amount: .7, thick: .4, anim: 'sway', phase: 0, rot: [0, -28, 0] })] },
  'Stone medallion': { style: 'rock', bg: ['solid', '#3db83a'], objs: [T('medallion', 'stone', 1.75, [0, 0, 0], { seed: .31, anim: 'sway', phase: 0 })] },
  'Stone pill': { style: 'limestone', objs: [T('pill', 'limestone', 1.8, [0, 0, 0], { seed: .42, rot: [-6, -24, 0], anim: 'spin' })] },
  'Bread clip': { style: 'resin', objs: [T('clip', 'resin', 1.9, [0, 0, 0], { color: '#2ab8ff', rot: [-55, 0, 15], anim: 'float' })] },
  'Stone crescent': { style: 'rock', bg: ['solid', '#5b48c8'], objs: [T('crescent', 'stone', 1.25, [0, .45, 0], { amount: .5, anim: 'sway', phase: 0 }), T('sunburst', 'stone', 1.0, [0, -1.3, -.3], { amount: .15, thick: .45, anim: 'sway', phase: 0 })] },
  'Chrome thorns': { style: 'thorns', objs: [T('thorns', 'chrome', 2.0, [-1.5, 1.2, 0], { seed: .21, amount: .7, anim: 'float' }), T('thorns', 'chrome', 1.9, [1.7, 1.0, -.3], { seed: .63, amount: .7, anim: 'float' }), T('thorns', 'chrome', 1.95, [-1.3, -1.6, .2], { seed: .37, amount: .7, anim: 'float' }), T('thorns', 'chrome', 1.8, [1.8, -1.6, 0], { seed: .88, amount: .7, anim: 'float' })] },
  'Chrome flames': { style: 'flames', objs: [T('flames', 'chrome', 2.5, [-.3, -.3, 0], { seed: .3, amount: .8, anim: 'sway' }), T('flames', 'chrome', 1.5, [1.7, 1.3, -.6], { seed: .71, amount: .6, rot: [0, 0, -25], anim: 'sway' })] },
  'Neon slime': { style: 'slime', objs: [T('capsule', 'neon', 2.3, [0, 0, 0], { amount: .45, rot: [0, 0, -35], anim: 'sway' })] },
  'Prism band': { style: 'prism', objs: [T('pipe', 'prism', 1.9, [0, 0, 0], { amount: .2, thick: .58, rot: [62, -28, 18], anim: 'wobble', fx: .7 })] },
  'Candy heart': { style: 'candy', objs: [T('heart', 'chrome', 2.1, [0, 0, 0], { thick: .5, fx: 0, rot: [-12, 0, 0], anim: 'turn' })] },
  'Steel screw': { style: 'steel', objs: [T('screw', 'steel', 2.3, [0, 0, 0], { amount: .5, thick: .5, rot: [-18, 0, 12], anim: 'turn' })] },
  'Screw drive': { style: 'workshop', fmt: '1080x1920', loop: 5, objs: [T('screwbit', 'black', 1, [0, 0, 0], { color: '#101114', fx: .1, amount: .5, rot: [-15, 0, 0], anim: 'drive', speed: 1, phase: 0 })] },
  'Holo nut': { style: 'holo', objs: [T('nut', 'holo', 1.7, [0, .1, 0], { amount: .45, thick: .45, rot: [-22, 50, 6], anim: 'sway' })] },
  'Frosted asterisk': { style: 'resin', objs: [T('asterisk', 'resin', 1.55, [-1.2, .55, -.6], { color: '#ff3a1e', amount: .6, rot: [-10, 25, 0], anim: 'sway', fx: .25 }), T('capsule', 'resin', 1.4, [1.35, .6, -1.2], { color: '#ffd41a', amount: .35, anim: 'float', fx: .95 }), T('pipe', 'resin', .95, [.35, -.95, .6], { color: '#8a2bff', amount: .55, thick: .45, rot: [8, -35, 0], anim: 'float', fx: .1 })] },
  'Fluffy blob': { style: 'fluffy', objs: [T('blob', 'fur', 1.0, [-1.8, 1.1, 0], { color: '#ffb21a', amount: .6, anim: 'float' }), T('donut', 'fur', .9, [2.0, -1.2, 0], { color: '#7ee03a', rot: [50, 0, 0], anim: 'spin', axis: 'z' }), T('flower', 'fur', .95, [2.1, 1.1, 0], { color: '#ff9a1a', rot: [70, 0, 0], anim: 'spin', axis: 'z' }), T('cross', 'fur', .6, [-.3, 1.8, 0], { color: '#ff3d3d', thick: .8, rot: [10, 20, 30], anim: 'wobble' }), T('sphere', 'fur', .6, [.1, -.1, .4], { color: '#5a2bff', anim: 'pulse' }), T('cage', 'fur', .95, [-2.1, -1.2, 0], { color: '#a23bff', amount: .25, thick: .6, anim: 'tumble' }), T('ring', 'fur', .75, [.6, 1.4, -.5], { color: '#ff6ad5', thick: .5, rot: [-30, 40, 0], anim: 'float' }), T('jack', 'fur', .55, [-.4, -1.6, .3], { color: '#3fd8d0', anim: 'tumble' })] },
};

const DEF_SCENE = () => ({ style: 'irid', fmt: '1080x1080', loop: 16, rate: 1, fill: .9, autofit: true, look: 'sharp', dot: 1.6, spinDir: 1, turns: 1, tilt: 13, orbit: 0, exposure: STYLES.irid.exposure, grain: STYLES.irid.grain, vig: STYLES.irid.vig, sparkles: false, envI: 1, envRot: 0, key: 0, keyEl: 45, shadows: false, glow: 0, glowThr: .85, glowR: .4, gsize: 1, gcol: false, floor: 'none', floorOp: .45, floorY: -1.9, bgMode: 'style', bg1: '#d9c83a', bg2: '#3f6ed8', bg3: '#8fd0f5', objects: [] });
const STYLE_KEYS = ['grain', 'vig', 'sparkles', 'exposure', 'envI', 'envRot', 'key', 'keyEl', 'shadows', 'glow', 'glowThr', 'glowR', 'gsize', 'gcol', 'floor', 'floorOp', 'floorY'];
let S = DEF_SCENE(), sel = null;
const MAX_OBJ = 1; // one shape at a time: picking a shape swaps it, keeping its finish, colour, size and motion
function fitThree(objs) {
  // keep the three biggest, in their original order, and centre them in the frame
  const keep = objs.map((o, i) => [o, i]).sort((a, b) => b[0].size - a[0].size).slice(0, MAX_OBJ).sort((a, b) => a[1] - b[1]).map(a => ({ ...a[0], pos: [...a[0].pos] }));
  if (keep.length === 1) { keep[0].pos = [0, 0, 0]; return keep; }
  if (objs.length > MAX_OBJ) { const cap = keep.length === 2 ? 1.35 : 1.05, big = Math.max(...keep.map(o => o.size)); keep.forEach((o, i) => { o.pos = [...LAYOUT[keep.length][i]]; o.size = +(o.size * cap / big).toFixed(2); }); return keep; }
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const o of keep) { x0 = Math.min(x0, o.pos[0] - o.size); x1 = Math.max(x1, o.pos[0] + o.size); y0 = Math.min(y0, o.pos[1] - o.size); y1 = Math.max(y1, o.pos[1] + o.size); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (const o of keep) o.pos = [+(o.pos[0] - cx).toFixed(2), +(o.pos[1] - cy).toFixed(2), o.pos[2]];
  return keep;
}
const LAYOUT = { 1: [[0, 0, 0]], 2: [[-1.55, 0, 0], [1.55, 0, 0]], 3: [[-1.7, -.85, 0], [1.7, -.85, 0], [0, 1.05, -.3]] };
function loadTemplate(name, keepStyle) {
  const t = TEMPLATES[name]; if (!keepStyle) applyStyleSettings(t.style);
  if (t.bg) { S.bgMode = t.bg[0]; [S.bg1, S.bg2, S.bg3] = [t.bg[1], t.bg[2] || t.bg[1], t.bg[3] || t.bg[2] || t.bg[1]]; applyEnv(); syncScene(); }
  if (t.fmt) S.fmt = t.fmt; if (t.loop) S.loop = t.loop; if (t.fmt || t.loop) syncScene();
  S.objects = fitThree(t.objs).map(o => newObj({ ...o, anim: SH[o.shape].rig || SH[o.shape].pin ? o.anim || SH[o.shape].anim : 'turn', phase: o.phase ?? Math.random(), seed: o.seed ?? Math.random(), color: o.color || FIN[o.finish].color }));
  sel = null; rebuildAll(); commit();
}

/* =================== three setup =================== */
const canvas = $('c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); }
catch (e) { $('loading').textContent = 'This browser has WebGL turned off, so the 3D stage cannot run here.'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setPixelRatio(1);
const scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
const camera = new THREE.PerspectiveCamera(30, 1, .1, 100); camera.position.set(0, 0, 11);
const rcam = camera.clone();
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.minDistance = .6; controls.maxDistance = 40;
const gizmo = new TransformControls(camera, canvas); gizmo.setSize(.55); scene.add(gizmo.getHelper());
gizmo.addEventListener('dragging-changed', e => { controls.enabled = !e.value; if (!e.value) commit(); });
gizmo.addEventListener('objectChange', () => {
  const o = S.objects.find(x => x.id === sel); const v = vis.get(sel); if (!o || !v) return;
  const r = v.root; o.pos = r.position.toArray().map(n => +n.toFixed(3)); o.rot = [r.rotation.x, r.rotation.y, r.rotation.z].map(a => +(a * 180 / Math.PI).toFixed(1));
  if (gizmo.mode === 'scale') { const s = (r.scale.x + r.scale.y + r.scale.z) / 3; o.size = +clamp(s, .1, 4).toFixed(3); r.scale.setScalar(o.size); }
  renderEditor(true);
});
const world = new THREE.Group(); scene.add(world);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const keyL = new THREE.DirectionalLight('#ffffff', 0); keyL.shadow.mapSize.set(2048, 2048); Object.assign(keyL.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: .5, far: 40 }); keyL.shadow.camera.updateProjectionMatrix(); keyL.shadow.bias = -.0005; keyL.shadow.radius = 7; keyL.shadow.blurSamples = 16; keyL.shadow.normalBias = .03; scene.add(keyL, keyL.target);
const floorShadow = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: .3 })); floorShadow.rotation.x = -Math.PI / 2; floorShadow.receiveShadow = true; floorShadow.visible = false; scene.add(floorShadow);
const FloorShader = { name: 'FloorShader', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uOp: { value: .4 } },
  vertexShader: 'uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 vP;void main(){vUv=textureMatrix*vec4(position,1.);vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uOp;varying vec4 vUv;varying vec3 vP;
    void main(){vec2 uv=vUv.xy/vUv.w;vec4 b=vec4(0.);float w=0.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){vec2 o=vec2(float(i),float(j))*.0035;b+=texture2D(tDiffuse,uv+o);w+=1.;}b/=w;
      float f=uOp*(1.-smoothstep(1.,7.,length(vP.xy)));gl_FragColor=vec4(b.rgb,b.a*f);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` };
const floorMirror = new Reflector(new THREE.PlaneGeometry(40, 40), { shader: FloorShader, textureWidth: 1024, textureHeight: 1024, clipBias: .003 }); floorMirror.rotation.x = -Math.PI / 2; floorMirror.visible = false; floorMirror.material.transparent = true; floorMirror.material.depthWrite = false; scene.add(floorMirror);
{ const ob = floorMirror.onBeforeRender; floorMirror.onBeforeRender = function (r, sc, cam, ...a) { const bg = sc.background, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), hv = gizmo.getHelper().visible; sc.background = null; r.setClearColor(0, 0); gizmo.getHelper().visible = false; floorShadow.visible = false; ob.call(this, r, sc, cam, ...a); sc.background = bg; r.setClearColor(cc, ca); gizmo.getHelper().visible = hv; floorShadow.visible = S.floor === 'shadow' || S.floor === 'both'; }; }
function applyLighting() {
  const fm = S.floor === 'mirror' || S.floor === 'both', fs = S.floor === 'shadow' || S.floor === 'both';
  floorMirror.visible = fm; floorShadow.visible = fs; floorMirror.position.y = floorShadow.position.y = S.floorY; floorMirror.material.uniforms.uOp.value = S.floorOp; floorShadow.material.opacity = S.floorOp * .5;
  scene.environmentIntensity = S.envI; scene.environmentRotation.set(0, S.envRot * Math.PI / 180, 0);
  const az = (S.envRot - 40) * Math.PI / 180, el = S.keyEl * Math.PI / 180; keyL.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(14);
  keyL.intensity = S.key; const cs = (!!S.shadows || (S.floor === 'shadow' || S.floor === 'both')) && S.key > 0; if (keyL.castShadow !== cs) keyL.castShadow = cs;
}
// glow: objects only (no background) rendered to a half-size target, blurred by the bloom pass, then added over the frame
const glowRT = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType }), bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 1, .4, .85);
const glowScene = new THREE.Scene(), glowMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: null } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t;varying vec2 vUv;void main(){vec3 c=texture2D(t,vUv).rgb;gl_FragColor=vec4(1.-exp(-c*1.3),1.);}' });
glowScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glowMat));
const sparkGroup = new THREE.Group(); scene.add(sparkGroup);
let envTex = null, bgTex = null;

// grain + vignette overlay
const ovScene = new THREE.Scene(), ovCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const lofiRT = new THREE.WebGLRenderTarget(300, 150, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: 4 });
const stipRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthTexture: new THREE.DepthTexture(512, 512) });
const flatRT = new THREE.WebGLRenderTarget(512, 512, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const LIT_HUE = new Set(['irid', 'lavender', 'pearl', 'prism', 'holo', 'glass', 'neon']), TEX_TONE = new Set(['stone', 'speckle', 'limestone']);
// flat pass material: rgb = the object's own colour; alpha packs how to shade it
//   mode 0: own colour, tone from a key light   -> alpha .5 + tone * .49
//   mode 1: keep the lit hue, tone from key light -> alpha tone * .32
//   mode 2: own colour, tone from the lit render  -> alpha .4
function flatMat(color, mode) {
  return new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(color) }, uM: { value: mode } }, transparent: true, blending: THREE.NoBlending, depthWrite: true, toneMapped: false,
    vertexShader: `varying vec3 vN,vV;
#include <common>
void main(){vec3 tr=position,on=normal;
#ifdef USE_INSTANCING
tr=(instanceMatrix*vec4(tr,1.)).xyz;on=mat3(instanceMatrix)*on;
#endif
vec4 mv=modelViewMatrix*vec4(tr,1.);vV=-mv.xyz;vN=normalize(normalMatrix*on);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform vec3 uC;uniform int uM;varying vec3 vN,vV;
void main(){vec3 n=normalize(vN),v=normalize(vV);if(dot(n,v)<0.)n=-n;vec3 L=normalize(vec3(-.55,.7,.55));
float lam=max(dot(n,L),0.),sp=pow(max(dot(normalize(L+v),n),0.),70.),rim=pow(1.-max(dot(n,v),0.),3.);
float t=clamp(.1+lam*.82-rim*.25+sp*.7,0.,1.);
float a=uM==0?.5+t*.49:uM==1?t*.32:.4;gl_FragColor=vec4(uC,a);}` });
}
const flatMats = new Map();
function renderFlat() {
  // every object in its own solid colour; alpha 1 = use this colour, alpha .5 = keep the lit hue (multicoloured finishes)
  const keep = [], bg = scene.background, fv = [floorMirror.visible, floorShadow.visible, sparkGroup.visible, gizmo.getHelper().visible];
  scene.background = null; floorMirror.visible = floorShadow.visible = sparkGroup.visible = gizmo.getHelper().visible = false;
  for (const o of S.objects) { const v = vis.get(o.id); if (!v || !v.mesh) continue; const lit = LIT_HUE.has(o.finish), k = lit ? 'lit' : o.color;
    const mode = lit ? 1 : TEX_TONE.has(o.finish) ? 2 : 0, kk = mode + '|' + o.color;
    let m = flatMats.get(kk); if (!m) { m = flatMat(o.color, mode); flatMats.set(kk, m); }
    for (const mesh of v.rig ? [v.rig.sc, v.rig.bit] : v.pin ? [v.pin.h, v.pin.ring] : [v.mesh]) { keep.push([mesh, mesh.material]); mesh.material = m; } }
  const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0);
  if (flatRT.width !== W || flatRT.height !== H) flatRT.setSize(W, H);
  renderer.setRenderTarget(flatRT); renderer.clear(); renderer.render(scene, rcam); renderer.setRenderTarget(null);
  renderer.setClearColor(cc, ca); for (const [mesh, mat] of keep) mesh.material = mat;
  scene.background = bg; [floorMirror.visible, floorShadow.visible, sparkGroup.visible, gizmo.getHelper().visible] = fv;
}
const stipMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, toneMapped: true,
  uniforms: { tFlat: { value: flatRT.texture }, tCol: { value: stipRT.texture }, tDep: { value: stipRT.depthTexture }, uRes: { value: new THREE.Vector2(512, 512) }, uCell: { value: 2 }, uLine: { value: 2 }, uNear: { value: .1 }, uFar: { value: 100 }, uSh: { value: .8 }, uHi: { value: 1.15 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `#include <packing>
uniform sampler2D tCol,tDep,tFlat;uniform vec2 uRes;uniform float uCell,uLine,uNear,uFar,uSh,uHi;varying vec2 vUv;
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
vec3 tm(vec3 c){
#ifdef TONE_MAPPING
return clamp(toneMapping(c),0.,1.);
#else
return clamp(c,0.,1.);
#endif
}
float vz(vec2 uv){return -perspectiveDepthToViewZ(texture2D(tDep,uv).x,uNear,uFar);}
float lum(vec3 c){return pow(dot(c,vec3(.299,.587,.114)),1./2.2);}
// coverage of stipple dots: each cell holds one jittered round dot that is inked when the tone asks for it
float stip(vec2 px,float amt){float o=0.;vec2 g=px/uCell,ci=floor(g);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=ci+vec2(i,j);float r=h2(c+.37);if(r>=amt)continue;
    vec2 ct=(c+.5+(vec2(h2(c+1.7),h2(c+9.1))-.5)*.8)*uCell;float d=length(px-ct),rad=uCell*.36;o=max(o,1.-smoothstep(rad-.6,rad+.6,d));}
  return o;}
void main(){
  vec4 src=texture2D(tCol,vUv);vec3 c=tm(src.rgb);float dz=texture2D(tDep,vUv).x;
  vec2 px=vUv*uRes;
  // outline: where depth jumps against the background or between objects
  float z0=dz<1.?vz(vUv):1e4,edge=0.;
  for(int k=0;k<8;k++){float a=float(k)*.785398;vec2 o=vec2(cos(a),sin(a))*uLine/uRes;float d1=texture2D(tDep,vUv+o).x;float z1=d1<1.?vz(vUv+o):1e4;
    edge=max(edge,step(.06*min(z0,z1),abs(z1-z0)));}
  vec3 ink=vec3(.11,.055,.03);
  if(dz>=1.){vec3 bg=c;if(edge>0.)bg=ink;gl_FragColor=vec4(bg,src.a);
  #include <colorspace_fragment>
  return;}
  float l=lum(c);vec4 fl=texture2D(tFlat,vUv);vec3 base;float t;
  if(fl.a>.495){base=fl.rgb;t=(fl.a-.5)/.49;}
  else if(fl.a>.36){base=fl.rgb;t=clamp(l/max(lum(base),.12)*.62,0.,1.);}
  else{float mx=max(max(c.r,c.g),c.b);vec3 hue=mx>.002?c/mx:vec3(1.);float mn=min(min(hue.r,hue.g),hue.b);
    hue=mix(vec3(1.),hue,clamp((1.-mn)*1.8,0.,1.));base=hue*.72;t=fl.a/.32;}
  // the lit render only decides where shadow and highlight dots fall, relative to the object's own colour
  vec3 shade=mix(ink,base*.3,.35),cream=vec3(.97,.89,.72);
  float sh=smoothstep(.56,.12,t),hi=smoothstep(.74,.93,t);
  vec3 col=base;
  col=mix(col,shade,stip(px,sh*1.05));
  col=mix(col,cream,stip(px+31.7,hi*1.05));
  col=mix(col,cream,smoothstep(.95,.97,t));
  col=mix(col,ink,edge);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}` });
// 1-bit dither: black square pixels on flat grey, density from the shading, nothing else
const ditMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, toneMapped: true, uniforms: stipMat.uniforms,
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D tCol,tDep,tFlat;uniform vec2 uRes;uniform float uCell;varying vec2 vUv;
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
vec3 tm(vec3 c){
#ifdef TONE_MAPPING
return clamp(toneMapping(c),0.,1.);
#else
return clamp(c,0.,1.);
#endif
}
void main(){
  vec3 paper=vec3(.69),inkc=vec3(.004);
  vec2 cell=floor(vUv*uRes/uCell),cuv=(cell+.5)*uCell/uRes;
  float dz=texture2D(tDep,cuv).x;
  if(dz>=1.){gl_FragColor=vec4(paper,texture2D(tCol,vUv).a);
  #include <colorspace_fragment>
  return;}
  vec4 fl=texture2D(tFlat,cuv);vec3 c=tm(texture2D(tCol,cuv).rgb);float l=pow(dot(c,vec3(.299,.587,.114)),1./2.2);
  float t=fl.a>.495?(fl.a-.5)/.49:fl.a>.36?l:fl.a/.32;
  t=clamp(mix(t,l,.25),0.,1.);
  float dark=smoothstep(.1,.92,1.-t);dark=.045+pow(dark,1.45)*1.08;
  // a mix of random and ordered thresholds gives the scattered dots and short dashes of print dithering
  vec2 b=mod(cell,4.);float bay=(mod(b.x+b.y*2.,4.)*4.+mod(b.x*2.+b.y,4.))/16.;
  float th=mix(h2(cell),bay,.18);
  vec2 f=fract(vUv*uRes/uCell);float sq=step(.05,f.x)*step(f.x,.95)*step(.05,f.y)*step(f.y,.95);
  gl_FragColor=vec4(mix(paper,inkc,step(th,dark)),1.);
  #include <colorspace_fragment>
}` });
const ditScene = new THREE.Scene(); ditScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ditMat)); ditScene.children[0].frustumCulled = false;
const stipScene = new THREE.Scene(); stipScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), stipMat)); stipScene.children[0].frustumCulled = false;
const lofiScene = new THREE.Scene(); lofiScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: lofiRT.texture, depthTest: false, depthWrite: false, transparent: true })));
const ovMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uGrain: { value: .2 }, uVig: { value: .4 }, uTime: { value: 0 }, uGS: { value: 1 }, uCG: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform float uGrain,uVig,uTime,uGS,uCG;uniform vec2 uRes;varying vec2 vUv;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){vec2 cl=floor(vUv*uRes/uGS);float tt=fract(uTime*13.)*97.;vec3 n=vec3(h(cl+tt));if(uCG>.5)n=vec3(h(cl+tt),h(cl+tt+17.3),h(cl+tt+41.7));float a=uGrain*.32;vec2 d=(vUv-.5)*vec2(uRes.x/uRes.y,1.);float v=smoothstep(.35,1.15,length(d)*1.25)*uVig;
      float at=a+v-a*v;vec3 col=n*a*(1.-v)/max(at,1e-3);gl_FragColor=vec4(col,at);}` });
ovScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ovMat));

// sparkle sprites
const sparkTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), C = 128;
  let gr = g.createRadialGradient(C, C, 0, C, C, 60); gr.addColorStop(0, '#ffffffff'); gr.addColorStop(.12, '#ffffffcc'); gr.addColorStop(.4, '#e8e0ff30'); gr.addColorStop(1, '#fff0'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const ray = (ang, len, w) => { g.save(); g.translate(C, C); g.rotate(ang); const lg = g.createLinearGradient(0, -len, 0, len); lg.addColorStop(0, '#fff0'); lg.addColorStop(.5, '#ffffffff'); lg.addColorStop(1, '#fff0'); g.fillStyle = lg; g.beginPath(); g.moveTo(0, -len); g.quadraticCurveTo(w * .15, -w, w, 0); g.quadraticCurveTo(w * .15, w, 0, len); g.quadraticCurveTo(-w * .15, w, -w, 0); g.quadraticCurveTo(-w * .15, -w, 0, -len); g.fill(); g.restore(); };
  ray(0, 126, 7); ray(Math.PI / 2, 126, 7); ray(Math.PI / 4, 46, 4); ray(-Math.PI / 4, 46, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();

/* =================== object visuals =================== */
const vis = new Map(); // id -> {root, anim, mesh, picker, gk, mk, spark:[]}
const pickers = [];
function buildVisual(o) {
  let v = vis.get(o.id);
  if (!v) { const root = new THREE.Group(), anim = new THREE.Group(); root.add(anim); world.add(root); v = { root, anim, mesh: null, picker: null, gk: '', mk: '', spark: [] }; vis.set(o.id, v); }
  const lo = o.finish === 'fur', gk = [o.shape, o.amount, o.thick, o.seed, lo].join('|'), mk = [o.finish, o.color, o.fx, gk].join('|');
  if (gk !== v.gk || mk !== v.mk) {
    if (v.mesh) { v.anim.remove(v.mesh); v.mesh.material.dispose(); if (v.mesh.isInstancedMesh) v.mesh.geometry.dispose(); }
    if (v.rig) { v.anim.remove(v.rig.sc); v.anim.remove(v.rig.bit); v.rig.sc.material.dispose(); v.rig.bit.material.dispose(); v.rig = null; }
    if (v.pin) { v.root.remove(v.pin.h); v.anim.remove(v.pin.ring); v.pin = null; }
    if (v.picker) { v.anim.remove(v.picker); pickers.splice(pickers.indexOf(v.picker), 1); }
    const geo = getGeo(o, lo), mat = makeMaterial(o.finish, o.color, o.fx);
    if (o.finish === 'fur') {
      const g = geo.clone(), layer = new Float32Array(FUR_N + 1); for (let i = 0; i <= FUR_N; i++) layer[i] = i;
      g.setAttribute('aLayer', new THREE.InstancedBufferAttribute(layer, 1));
      v.mesh = new THREE.InstancedMesh(g, mat, FUR_N + 1); const I = new THREE.Matrix4(); for (let i = 0; i <= FUR_N; i++) v.mesh.setMatrixAt(i, I);
      v.mesh.frustumCulled = false;
    } else if (geo.userData.parts) {
      // two-part rig: the object's finish dresses the screw, the bit is always polished chrome steel
      const [sg, bg] = geo.userData.parts, sc = new THREE.Mesh(sg, mat), bit = new THREE.Mesh(bg, bitMat());
      v.mesh = new THREE.Group(); v.mesh.material = { dispose() {}, userData: {} }; v.rig = { sc, bit }; v.anim.add(sc, bit);
      for (const m of [sc, bit]) m.castShadow = m.receiveShadow = true;
      v.rig.sc.position.y = -RIG_Y0 * RIG_K; v.rig.bit.position.y = (BIT.tE - RIG_Y0) * RIG_K;
    } else if (geo.userData.pin) {
      // pinned pair: the H hangs on the root (never animated), the ring rides the animation group, both share one material
      const [hg, rg] = geo.userData.pin, h = new THREE.Mesh(hg, mat), ring = new THREE.Mesh(rg, mat);
      for (const m of [h, ring]) m.castShadow = m.receiveShadow = true;
      v.mesh = new THREE.Group(); v.mesh.material = mat; v.pin = { h, ring }; v.root.add(h); v.anim.add(ring);
    } else { v.mesh = new THREE.Mesh(geo, mat); v.mesh.castShadow = v.mesh.receiveShadow = true; }
    v.anim.add(v.mesh);
    v.picker = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ visible: false })); v.picker.userData.id = o.id; v.anim.add(v.picker); pickers.push(v.picker);
    // sparkle candidate points on the surface
    v.cands = []; const p = geo.attributes.position, n = geo.attributes.normal, R = rng(o.seed + .5);
    for (let i = 0; i < 14; i++) { const k = R() * p.count | 0; v.cands.push([new V3().fromBufferAttribute(p, k), new V3().fromBufferAttribute(n, k), R()]); }
    v.gk = gk; v.mk = mk;
  }
  v.root.position.fromArray(o.pos); v.root.rotation.set(...o.rot.map(a => a * Math.PI / 180)); v.root.scale.setScalar(o.size);
  return v;
}
function removeVisual(id) { const v = vis.get(id); if (!v) return; world.remove(v.root); if (v.mesh) v.mesh.material.dispose(); if (v.picker) pickers.splice(pickers.indexOf(v.picker), 1); vis.delete(id); }
function rebuildAll() {
  for (const id of [...vis.keys()]) if (!S.objects.find(o => o.id === id)) removeVisual(id);
  S.objects.forEach(buildVisual); attachGizmo(); renderList(); renderEditor();
}
function attachGizmo() { const v = sel && vis.get(sel); if (v) gizmo.attach(v.root); else gizmo.detach(); }

/* =================== style application =================== */
function applyStyleSettings(key) { const st = STYLES[key]; S.style = key; for (const k of STYLE_KEYS) if (st[k] !== undefined) S[k] = st[k]; S.bgMode = 'style'; applyEnv(); syncScene(); renderStyles(); }
let envKey = '';
function applyEnv() {
  if (envKey !== S.style) { if (envTex) envTex.dispose(); const es = envScene(S.style); envTex = pmrem.fromScene(es, .03).texture; scene.environment = envTex; envKey = S.style; }
  if (bgTex) bgTex.dispose(); const sp = bgSpec(); bgTex = bgTexture(sp); scene.background = bgTex;
  document.body.style.background = sp[0] === 'solid' ? sp[1] : sp[0] === 'linear' ? `linear-gradient(${sp.slice(1).filter(Boolean).join(',')})` : sp[0] === 'diag' ? `linear-gradient(to top right,${sp.slice(1).filter(Boolean).join(',')})` : sp[0] === 'radial' ? `radial-gradient(circle at 50% 45%,${sp[1]},${sp[2]} 75%)` : sp[0] === 'glow' ? `linear-gradient(${sp[1]} 62%,${sp[2]})` : 'linear-gradient(#0b0820,#22103f)';
  // the FORME title sits on the page background: dark text when that background is light
  const hex = sp.slice(1).filter(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)), lum = c => { const n = parseInt(c.slice(1), 16); return (.2126 * (n >> 16) + .7152 * (n >> 8 & 255) + .0722 * (n & 255)) / 255; };
  document.body.classList.toggle('lightbg', hex.length > 0 && hex.reduce((s, c) => s + lum(c), 0) / hex.length > .6);
}

/* =================== animation =================== */
let playing = true, t = 0, last = performance.now(), rec = null, recT0 = 0, recRate = 1;
if (matchMedia('(prefers-reduced-motion: reduce)').matches) { playing = false; }
const _qb = new THREE.Quaternion(), _qs = new THREE.Quaternion(), _eu = new THREE.Euler();
function animate(tt) {
  const L = S.loop;
  for (const o of S.objects) {
    const v = vis.get(o.id); if (!v) continue; const a = v.anim, n = Math.max(1, o.speed | 0), ph = TAU * (n * tt / L + o.phase);
    a.position.set(0, 0, 0); a.rotation.set(0, 0, 0); a.scale.setScalar(1);
    const dir = S.spinDir === -1 ? -1 : 1, spinAng = dir * TAU * n * tt / L + o.phase * TAU;
    switch (o.anim) {
      case 'turn': case 'step': { // turn about the upright axis, slightly tilted, as on hoffmandesign; the object's own pose rides along
        let k = n * (S.turns || 1) * tt / L;
        if (o.anim === 'step') { k *= 4; const i = Math.floor(k); k = (i + ease(clamp((k - i) / .55, 0, 1))) / 4; }
        _qb.setFromEuler(v.root.rotation); _qs.setFromEuler(_eu.set((S.tilt ?? 13) * Math.PI / 180, -1 + dir * TAU * k, 0)); a.quaternion.copy(_qb).invert().multiply(_qs).multiply(_qb); break; }
      case 'spin': a.rotation[o.axis] = spinAng; break;
      case 'flip': { const f = n * tt / L + o.phase, e = ease(clamp((f - Math.floor(f) - .3) / .5, 0, 1)); a.rotation[o.axis] = dir * e * TAU; a.position.y = .18 * Math.sin(Math.PI * e); break; }
      case 'rock': a.rotation.z = .3 * Math.sin(ph); a.position.x = -.18 * Math.sin(ph); a.position.y = .04 * (1 - Math.cos(2 * ph)); break;
      case 'jelly': { const q = .11 * Math.sin(ph) + .035 * Math.sin(ph * 3); a.scale.set(1 - q * .55, 1 + q, 1 - q * .55); a.rotation.y = .12 * Math.sin(ph + .8); break; }
      case 'pendulum': { const th = .42 * Math.sin(ph), Rp = 1.7; a.rotation.z = th; a.position.set(Rp * Math.sin(th), Rp - Rp * Math.cos(th), 0); break; }
      case 'float': a.position.y = .22 * Math.sin(ph); a.rotation.y = .25 * Math.sin(ph + 1); a.rotation.z = .08 * Math.sin(ph * 2); break;
      case 'spinfloat': a.rotation[o.axis] = spinAng; a.position.y = .2 * Math.sin(ph); break;
      case 'tumble': a.rotation.x = spinAng; a.rotation.y = spinAng * 1; a.rotation.z = .3 * Math.sin(ph); break;
      case 'wobble': a.rotation.z = .35 * Math.sin(ph); a.rotation.x = .2 * Math.sin(ph * 2); break;
      case 'sway': a.rotation.y = .38 * Math.sin(ph); a.rotation.x = .06 * Math.sin(ph * 2); break;
      case 'pulse': a.scale.setScalar(1 + .12 * Math.sin(ph)); break;
      case 'orbit': a.position.set(Math.cos(dir * ph) * .7, .15 * Math.sin(ph * 2), Math.sin(dir * ph) * .7); break;
      case 'bounce': a.position.y = Math.abs(Math.sin(ph / 2)) * .6 - .3; a.scale.set(1, 1 - .08 * Math.cos(ph), 1); break;
    }
    if (v.pin) a.position.set(0, 0, 0);   // the ring may turn, flip or pulse, but stays centred on the H
    if (v.rig) { // the screw-and-bit's own moving parts
      const f = n * tt / L, p = rigPose(f - Math.floor(f), o.anim === 'drive');
      v.rig.sc.rotation.y = p.scA; v.rig.sc.position.y = (p.rise - RIG_Y0) * RIG_K;
      v.rig.bit.rotation.y = p.bitA; v.rig.bit.position.y = (BIT.tE + p.rise + p.bitY - RIG_Y0) * RIG_K;
    }
    const m = v.mesh && v.mesh.material; if (m && m.userData.u) m.userData.u.uShift.value = .12 * Math.sin(TAU * tt / L + o.phase * TAU);
  }
  // camera orbit
  rcam.copy(camera);
  if (S.orbit > 0) { const ang = TAU * S.orbit * tt / L, tg = controls.target, p = camera.position.clone().sub(tg); p.applyAxisAngle(new V3(0, 1, 0), ang); rcam.position.copy(tg).add(p); rcam.lookAt(tg); }
  // sparkles
  updateSparkles(tt);
}
const sprites = [];
function updateSparkles(tt) {
  let k = 0;
  if (S.sparkles) {
    const camDir = new V3(), wp = new V3(), wn = new V3(), nm = new THREE.Matrix3();
    rcam.getWorldDirection(camDir); scene.updateMatrixWorld();
    for (const o of S.objects) {
      const v = vis.get(o.id); if (!v || !v.cands) continue; nm.getNormalMatrix(v.anim.matrixWorld); let used = 0;
      for (const [p, n, r] of v.cands) {
        if (used >= 3) break; wn.copy(n).applyMatrix3(nm).normalize(); if (wn.dot(camDir) > -.45) continue;
        wp.copy(p).applyMatrix4(v.anim.matrixWorld);
        let sp = sprites[k]; if (!sp) { sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, blending: THREE.AdditiveBlending, depthTest: false, transparent: true })); sprites.push(sp); sparkGroup.add(sp); }
        const tw = Math.pow(Math.max(0, Math.sin(TAU * (tt / S.loop * 2 + r))), 3);
        sp.visible = tw > .02; sp.position.copy(wp).addScaledVector(camDir, -.2); sp.scale.setScalar(.8 * tw * o.size + .01); sp.material.rotation = (r - .5) * .5; k++; used++;
      }
    }
  }
  for (let i = k; i < sprites.length; i++) sprites[i].visible = false;
}

/* =================== framing: fit the camera to the objects' spin =================== */
// every shape is normalised to a unit bounding sphere, so a sphere of radius size encloses it at any rotation
const ANIM_REACH = { float: .24, spinfloat: .22, orbit: .75, bounce: .4, pulse: .13, jelly: .1, rock: .15, flip: .15, pendulum: .45 };
function sceneSphere() {
  const sp = S.objects.map(o => { const r = o.size * (1 + (ANIM_REACH[o.anim] || 0) + (o.finish === 'fur' ? .2 : 0)); return [new V3(...o.pos), r]; });
  if (!sp.length) return { c: new V3(), r: 1.5 };
  const lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9);
  for (const [p, r] of sp) { lo.min(p.clone().subScalar(r)); hi.max(p.clone().addScalar(r)); }
  const c = lo.add(hi).multiplyScalar(.5); let r = 0; for (const [p, q] of sp) r = Math.max(r, p.distanceTo(c) + q);
  return { c, r };
}
let fitKey = '', fitGoal = null;
function fitDistance(r) { const [fw, fh] = fmtSize(), vf = camera.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * fw / fh); return r / Math.sin(Math.min(vf, hf)) / (S.fill || .9); }
function refit(force, front) {
  const { c, r } = sceneSphere(), key = [c.toArray().map(v => v.toFixed(2)), r.toFixed(2), S.fill, S.fmt].join();
  if (!force && (key === fitKey || !S.autofit)) return; fitKey = key;
  fitGoal = { c, d: fitDistance(r), dir: front ? new V3(0, 0, 1) : null };
}
controls.addEventListener('start', () => { fitGoal = null; });
function stepFit(dt) {
  if (!gizmo.dragging) refit(false);
  if (!fitGoal) return;
  const k = 1 - Math.exp(-dt * 10), dir = camera.position.clone().sub(controls.target).normalize();
  if (fitGoal.dir) dir.lerp(fitGoal.dir, k).normalize();
  const d = camera.position.distanceTo(controls.target); controls.target.lerp(fitGoal.c, k);
  camera.position.copy(controls.target).addScaledVector(dir, d + (fitGoal.d - d) * k);
  if (Math.abs(d - fitGoal.d) < .005 && controls.target.distanceTo(fitGoal.c) < .005 && (!fitGoal.dir || dir.distanceTo(fitGoal.dir) < .002)) fitGoal = null;
}

/* =================== render loop + sizing =================== */
let W = 0, H = 0, quality = matchMedia('(pointer: coarse)').matches ? .75 : 1, override = null;
function fmtSize() { const [w, h] = S.fmt.split('x').map(Number); return [w, h]; }
function sizeRenderer() {
  const [fw, fh] = override || fmtSize(); let w = fw, h = fh;
  if (!override) { const r = $('frame').getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), k = Math.min(2, Math.min(r.width / fw, r.height / fh) * dpr * quality); w = Math.max(64, Math.round(fw * k)); h = Math.max(64, Math.round(fh * k)); }
  if (!override) { const r = $('frame').getBoundingClientRect(), k = Math.min(r.width / fw, r.height / fh), cw = Math.floor(fw * k) + 'px', ch = Math.floor(fh * k) + 'px'; if (canvas.style.width !== cw || canvas.style.height !== ch) { canvas.style.width = cw; canvas.style.height = ch; } }
  if (w !== W || h !== H) { W = w; H = h; renderer.setSize(W, H, false); glowRT.setSize(Math.max(32, W >> 1), Math.max(32, H >> 1)); bloom.setSize(W, H); }
  camera.aspect = fw / fh; camera.updateProjectionMatrix(); ovMat.uniforms.uRes.value.set(W, H); const u = Math.min(fw, fh) / 1080; ovMat.uniforms.uGS.value = Math.max(1, S.gsize * u * W / fw, S.look === 'lofi' ? W / (fw / u * .28) : 0);
  const rl = $('resNote'); if (rl && !override) { const txt = S.look === 'lofi' ? `Lo-fi: drawn at ${Math.round(fw / u * .28)} × ${Math.round(fh / u * .14)} px and stretched` : `${S.look === 'stipple' ? 'Stipple' : S.look === 'dither' ? 'Dither' : 'Sharp'}: drawn at ${W} × ${H} px`; if (rl.textContent !== txt) rl.textContent = txt; }
}
function draw(tt, { transparent = false } = {}) {
  animate(tt); rcam.aspect = camera.aspect; rcam.updateProjectionMatrix();
  renderer.toneMappingExposure = S.exposure;
  const helper = gizmo.getHelper(); const showG = helper.visible;
  if (transparent || rec) helper.visible = false;
  if (transparent) { scene.background = null; renderer.setClearColor(0x000000, 0); }
  applyLighting();
  renderer.autoClear = true;
  if (S.look === 'stipple' || S.look === 'dither') { // screen-print: ink shadow, flat colour, cream highlight, stippled between, inked outline
    if (stipRT.width !== W || stipRT.height !== H) stipRT.setSize(W, H);
    const dw = [floorMirror.material.depthWrite, floorShadow.material.depthWrite]; floorMirror.material.depthWrite = floorShadow.material.depthWrite = false;
    renderer.setRenderTarget(stipRT); renderer.clear(); renderer.render(scene, rcam); renderer.setRenderTarget(null);
    [floorMirror.material.depthWrite, floorShadow.material.depthWrite] = dw; renderFlat();
    const [fw, fh] = fmtSize(), u = Math.min(fw, fh) / 1080, su = stipMat.uniforms; su.uRes.value.set(W, H); su.uCell.value = Math.max(1.2, S.dot * (S.look === 'dither' ? 2.4 : 1) * u * W / fw); su.uLine.value = Math.max(1, 2.6 * u * W / fw); su.uNear.value = rcam.near; su.uFar.value = rcam.far;
    renderer.clear(); renderer.render(S.look === 'dither' ? ditScene : stipScene, ovCam);
  } else if (S.look === 'lofi') { // lo-fi: draw the scene small and stretch it back up, the soft smeared look
    const [fw, fh] = fmtSize(), u = 1080 / Math.min(fw, fh), lw = Math.max(16, Math.round(fw * u * .28)), lh = Math.max(16, Math.round(fh * u * .14));
    if (lofiRT.width !== lw || lofiRT.height !== lh) lofiRT.setSize(lw, lh);
    renderer.setRenderTarget(lofiRT); renderer.clear(); renderer.render(scene, rcam); renderer.setRenderTarget(null);
    renderer.clear(); renderer.render(lofiScene, ovCam);
  } else renderer.render(scene, rcam);
  if (!transparent && S.glow > 0) {
    helper.visible = false; scene.background = null; const fmv = floorMirror.visible, fsv = floorShadow.visible; floorMirror.visible = floorShadow.visible = false; const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(glowRT); renderer.clear(); renderer.render(scene, rcam); renderer.setRenderTarget(null); scene.background = bgTex; floorMirror.visible = fmv; floorShadow.visible = fsv; renderer.setClearColor(cc, ca);
    bloom.strength = S.glow; bloom.radius = S.glowR; bloom.threshold = S.glowThr; bloom.renderToScreen = false; bloom.render(renderer, null, glowRT, 0, false);
    glowMat.uniforms.t.value = bloom.renderTargetsHorizontal[0].texture; renderer.setRenderTarget(null); renderer.autoClear = false; renderer.render(glowScene, ovCam); renderer.autoClear = true;
    helper.visible = showG && !(transparent || rec);
  }
  if (!transparent && (S.grain > 0 || S.vig > 0)) { ovMat.uniforms.uGrain.value = S.grain; ovMat.uniforms.uVig.value = S.vig; ovMat.uniforms.uTime.value = tt; ovMat.uniforms.uCG.value = S.gcol ? 1 : 0; renderer.autoClear = false; renderer.render(ovScene, ovCam); renderer.autoClear = true; }
  if (transparent) scene.background = bgTex;
  helper.visible = showG;
}
function tick(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (rec) t = (now - recT0) / 1000 * recRate; else if (playing) t += dt * (S.rate || 1);
  stepFit(dt); controls.update(); sizeRenderer(); draw(t); requestAnimationFrame(tick);
}

/* =================== picking =================== */
let down = null;
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || gizmo.dragging) return; down = null;
  const r = canvas.getBoundingClientRect(), [fw, fh] = fmtSize(), s = Math.min(r.width / fw, r.height / fh), cw = fw * s, ch = fh * s, ox = (r.width - cw) / 2, oy = (r.height - ch) / 2;
  const x = ((e.clientX - r.left - ox) / cw) * 2 - 1, y = -((e.clientY - r.top - oy) / ch) * 2 + 1; if (Math.abs(x) > 1 || Math.abs(y) > 1) return;
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x, y), rcam); scene.updateMatrixWorld();
  const hit = ray.intersectObjects(pickers, false)[0]; select(hit ? hit.object.userData.id : null);
});

/* =================== UI: templates, uploaded models =================== */
function renderStyles() {
  if (!$('styles')) return;
  $('styles').innerHTML = Object.entries(STYLES).map(([k, s]) => `<button class="style${S.style === k ? ' on' : ''}" data-s="${k}" aria-pressed="${S.style === k}"><i style="background:${s.sw}"></i><span>${esc(s.name)}</span></button>`).join('');
}

const TPL_SW = { 'Bread clip': 'radial-gradient(circle at 50% 50%,#2ab8ff 0 40%,#aeb0af 41%)', 'Stone pill': 'radial-gradient(circle at 50% 50%,#d8d0bd 0 44%,#e9e6e0 45%)', 'Screw drive': 'linear-gradient(90deg,#101114 50%,#d9dce1 50%)', 'Candy heart': 'conic-gradient(#ff2a8c,#25e05a,#1f6cff,#ff2a8c)', 'Glass scribble': '#3a3a3e', 'Iridescent spikes': 'linear-gradient(135deg,#ff4fd8,#3be6ff,#ffd84a)', 'Lavender squiggle': 'linear-gradient(135deg,#c9b9ff,#6a66d6)', 'Chrome spirals': 'linear-gradient(135deg,#dfe6ff,#4b5a8a)', 'Fluffy blob': 'linear-gradient(135deg,#ff6a1f,#ff6ad5,#7ee03a)', 'Prism band': 'conic-gradient(#ff2030,#ffe820,#30ff60,#20d0ff,#b030ff,#ff2030)', 'Holo nut': 'linear-gradient(135deg,#ff6b8a,#ffd27a,#7dffb0,#7ab8ff)', 'Frosted asterisk': 'linear-gradient(135deg,#ff5a3a,#ffd41a 50%,#9a4cff)', 'Stone tablet': 'linear-gradient(135deg,#c4c1ba 50%,#d9c83a 50%)', 'Stone medallion': 'linear-gradient(135deg,#c4c1ba 50%,#3db83a 50%)', 'Stone crescent': 'linear-gradient(135deg,#c4c1ba 50%,#5b48c8 50%)', 'Chrome thorns': 'linear-gradient(135deg,#e8eeff,#ff9ad8 40%,#3f6ed8 60%)', 'Chrome flames': 'linear-gradient(135deg,#9fd8ff,#c0581a 50%,#f2121c 60%)', 'Neon slime': 'linear-gradient(135deg,#e8e4f4,#3dff6e 40%,#10285e 60%)' };
$('tpls').innerHTML = Object.keys(TEMPLATES).map(n => `<button class="btn btn-sm" data-t="${esc(n)}"><i style="background:${TPL_SW[n]}"></i>${esc(n)}</button>`).join('');
$('tpls').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { loadTemplate(b.dataset.t); status('Loaded the ' + b.dataset.t + ' template.'); } });
/* ---- uploaded 3D models: GLB / GLTF / OBJ / STL / PLY / FBX, kept in this browser's IndexedDB ---- */
const UP_IDS = [], MODEL_EXT = /\.(glb|gltf|obj|stl|ply|fbx)$/i, MAX_TRIS = 800000;
const allShapes = () => [...SHAPE_IDS, ...UP_IDS];
function idb() { return new Promise((ok, no) => { try { const r = indexedDB.open('threed-models', 1); r.onupgradeneeded = () => r.result.createObjectStore('m', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } }); }
async function idbDo(mode, fn) { const db = await idb(); return new Promise((ok, no) => { const tx = db.transaction('m', mode), st = tx.objectStore('m'), r = fn(st); tx.oncomplete = () => ok(r && r.result); tx.onerror = () => no(tx.error); }); }
function registerModel(rec) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(rec.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(rec.nor, 3));
  SH[rec.id] = { id: rec.id, name: rec.name, a: null, t: null, up: true, make: () => g.clone() }; if (!UP_IDS.includes(rec.id)) UP_IDS.push(rec.id);
}
async function loadUploads() { try { const all = await Promise.race([idbDo('readonly', st => st.getAll()), new Promise(r => setTimeout(() => r([]), 2500))]); (all || []).sort((a, b) => a.t - b.t).forEach(registerModel); } catch (e) { } }
async function parseModel(files) {
  const main = files.find(f => /\.(glb|gltf)$/i.test(f.name)) || files.find(f => MODEL_EXT.test(f.name)); if (!main) throw new Error('Choose a .glb, .gltf, .obj, .stl, .ply or .fbx file.');
  const ext = main.name.split('.').pop().toLowerCase(), urls = {}; for (const f of files) urls[f.name] = URL.createObjectURL(f);
  const mgr = new THREE.LoadingManager(); mgr.setURLModifier(u => { const n = decodeURIComponent(u.split(/[\\/]/).pop().split('?')[0]); return urls[n] || u; });
  let root;
  try {
    if (ext === 'glb' || ext === 'gltf') { const { GLTFLoader } = await import('./lib/loaders/GLTFLoader.js'); root = (await new GLTFLoader(mgr).loadAsync(urls[main.name])).scene; }
    else if (ext === 'obj') { const { OBJLoader } = await import('./lib/loaders/OBJLoader.js'); root = new OBJLoader(mgr).parse(await main.text()); }
    else if (ext === 'fbx') { const { FBXLoader } = await import('./lib/loaders/FBXLoader.js'); root = new FBXLoader(mgr).parse(await main.arrayBuffer(), ''); }
    else { const mod = ext === 'stl' ? await import('./lib/loaders/STLLoader.js') : await import('./lib/loaders/PLYLoader.js'); const L = ext === 'stl' ? mod.STLLoader : mod.PLYLoader; root = new THREE.Mesh(new L(mgr).parse(await main.arrayBuffer())); }
  } finally { setTimeout(() => Object.values(urls).forEach(u => URL.revokeObjectURL(u)), 4000); }
  root.updateMatrixWorld(true); const parts = []; let tris = 0;
  root.traverse(m => { if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return; let g = m.geometry.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.morphAttributes = {};
    if (g.index) g = g.toNonIndexed(); g.applyMatrix4(m.matrixWorld); if (!g.attributes.normal) g.computeVertexNormals(); tris += g.attributes.position.count / 3; parts.push(g); });
  if (!parts.length) throw new Error('That file has no solid surfaces in it.');
  if (tris > MAX_TRIS) throw new Error(`That model has ${Math.round(tris / 1000)}k triangles. Keep it under ${MAX_TRIS / 1000}k for smooth playback.`);
  const g = merge(parts); return { name: main.name.replace(/\.[^.]+$/, '').slice(0, 22) || 'Model', pos: g.attributes.position.array, nor: g.attributes.normal.array, tris };
}
async function addModelFiles(list) {
  const files = [...list]; if (!files.length) return; status('Reading ' + files[0].name + '…');
  try {
    const m = await parseModel(files), rec = { id: 'u' + Date.now().toString(36), t: Date.now(), ...m }; delete rec.tris;
    registerModel(rec); try { await idbDo('readwrite', st => st.put(rec)); } catch (e) { }
    setShape(rec.id); renderEditor();
    status(`Added ${rec.name} (${Math.round(m.tris).toLocaleString()} triangles). It is in the Shape list under Your models.`);
  } catch (e) { status('Could not load that model: ' + (e && e.message ? e.message : 'unknown error')); }
}
async function deleteModel(id) {
  try { await idbDo('readwrite', st => st.delete(id)); } catch (e) { }
  const i = UP_IDS.indexOf(id); if (i >= 0) UP_IDS.splice(i, 1);
  let hit = false; for (const o of S.objects) if (o.shape === id) { o.shape = 'sphere'; hit = true; } if (hit) { rebuildAll(); commit(); }
  delete SH[id]; renderEditor(); status('Removed the model.');
}
function setShape(id) {
  const o = S.objects.find(x => x.id === sel) || S.objects[0], sh = SH[id]; if (!sh) return; const up = sh.up ? { rot: [0, 0, 0] } : sh.rig || sh.pin ? { rot: [...sh.rot], anim: sh.anim } : o && o.anim === 'drive' ? { anim: 'turn' } : {};
  if (!o) { addObjects([{ shape: id, ...up }], true); return; }
  if (o.shape === id) return;
  Object.assign(o, { shape: id, amount: .5, thick: .5, ...up }); buildVisual(o); sel = o.id; attachGizmo(); renderList(); renderEditor(); commit();
  if (S.autofit) refit(true, true);
}
$('modelFile').addEventListener('change', e => { addModelFiles(e.target.files); e.target.value = ''; });
document.addEventListener('dragover', e => { if ([...(e.dataTransfer?.items || [])].some(i => i.kind === 'file')) e.preventDefault(); });
document.addEventListener('drop', e => { const fs = [...(e.dataTransfer?.files || [])]; if (fs.some(f => MODEL_EXT.test(f.name))) { e.preventDefault(); addModelFiles(fs); } });
const EXAMPLES = ['prism acrylic ring', 'holo frosted glass hex nut', 'red frosted resin gear', 'carved stone tablet', 'liquid chrome flames', 'chrome thorn web', 'neon slime web', 'fluffy pink donut', 'a spinning glass knot', 'iridescent spiky ball', 'big chrome coil, floating', 'lavender squiggle', 'speckled gem, tumbling'];
$('examples').innerHTML = EXAMPLES.map(x => `<button class="btn btn-sm" data-x="${esc(x)}">${esc(x)}</button>`).join('');
$('examples').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { $('prompt').value = b.dataset.x; $('prompt').focus(); } });


/* =================== UI: object list + editor =================== */
function swatchFor(o) { return o.finish === 'irid' ? 'linear-gradient(135deg,#ff4fd8,#3be6ff,#ffd84a)' : o.finish === 'lavender' ? 'linear-gradient(135deg,#c9b9ff,#ffc3a0)' : o.finish === 'pearl' ? 'linear-gradient(135deg,#7da2e8,#8ee0b0)' : o.finish === 'glass' ? 'linear-gradient(135deg,#fff,#666)' : esc(o.color); }
function renderList() { }
function select(id) { sel = id; attachGizmo(); renderList(); renderEditor(); }

const rowR = (k, label, min, max, step, val, fmt = v => (+v).toFixed(2)) => `<div class="row"><label for="e-${k}">${label}</label><input class="range range-primary range-xs" type="range" id="e-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}"><output>${fmt(val)}</output></div>`;
const opt = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(typeof v === 'string' ? v : v.name)}</option>`).join('');
const shapeRow = cur => `<div class="row full"><label for="e-shape">Shape</label><select class="select select-sm" id="e-shape" data-k="shape">${cur ? '' : '<option value="" selected disabled>Choose a shape…</option>'}<optgroup label="Shapes">${opt(Object.fromEntries(SHAPE_IDS.map(i => [i, SH[i].name])), cur)}</optgroup><optgroup label="Your models">${opt(Object.fromEntries(UP_IDS.map(i => [i, SH[i].name])), cur)}<option value="__upload">Upload a model…</option></optgroup></select></div><div class="row full"><label></label><button class="btn btn-sm" type="button" id="e-upload" title="Upload a 3D model: GLB, GLTF, OBJ, STL, PLY or FBX. Uploads stay in this browser.">Upload model</button></div>`;
function renderEditor(light) {
  const o = S.objects.find(x => x.id === sel) || S.objects[0];
  if (!o) { $('ed').innerHTML = shapeRow('') + '<p class="empty">Pick a shape to start.</p>'; return; }
  if (light) { for (const el of $('ed').querySelectorAll('[data-k]')) { const k = el.dataset.k; let v; if (k.startsWith('pos')) v = o.pos[+k[3]]; else if (k.startsWith('rot')) v = o.rot[+k[3]]; else v = o[k]; if (v === undefined || document.activeElement === el) continue; el.value = v; const out = (el.closest('.row') || el.parentElement).querySelector('output'); if (out) out.textContent = k.startsWith('rot') ? Math.round(v) + '°' : (+v).toFixed(2); } return; }
  const s = SH[o.shape];
  $('ed').innerHTML = `
    ${shapeRow(o.shape)}${SH[o.shape]?.up ? `<div class="row full"><label></label><button class="btn btn-sm" type="button" id="e-delmodel" title="Remove ${esc(SH[o.shape].name)} from this browser">Remove this model</button></div>` : ''}
    <div class="row full"><label for="e-finish">Finish</label><select class="select select-sm" id="e-finish" data-k="finish">${opt(FIN, o.finish)}</select></div>
    <div class="row full"><label for="e-color">${o.finish === 'glass' ? 'Glass tint' : o.finish === 'fur' || o.finish === 'satin' || o.finish === 'steel' || o.finish === 'gold' || o.finish === 'speckle' ? 'Colour' : 'Tint'}</label><input type="color" id="e-color" data-k="color" value="${esc(o.color)}"></div>
    ${rowR('fx', FIN[o.finish].fxLabel, 0, 1, .01, o.fx)}
    ${s.a ? rowR('amount', s.a, 0, 1, .01, o.amount) : ''}${s.t ? rowR('thick', s.t, 0, 1, .01, o.thick) : ''}
    ${['blob', 'spiky', 'scribble', 'bubbles'].includes(o.shape) ? '<div class="row full"><label></label><button class="btn btn-sm" type="button" id="e-reroll">New random variation</button></div>' : ''}
    ${rowR('size', 'Size', .1, 4, .01, o.size)}
    ${rowR('pos0', 'Left / right', -5, 5, .01, o.pos[0])}${rowR('pos1', 'Up / down', -4, 4, .01, o.pos[1])}${rowR('pos2', 'Near / far', -5, 5, .01, o.pos[2])}
    ${rowR('rot0', 'Tilt X', -180, 180, 1, o.rot[0], v => Math.round(v) + '°')}${rowR('rot1', 'Turn Y', -180, 180, 1, o.rot[1], v => Math.round(v) + '°')}${rowR('rot2', 'Roll Z', -180, 180, 1, o.rot[2], v => Math.round(v) + '°')}
    <p class="note">Motion is set under Animation.</p>`;
  animUI();
  const dm = $('e-delmodel'); if (dm) dm.onclick = () => deleteModel(o.shape);
  const rr = $('e-reroll'); if (rr) rr.onclick = () => { o.seed = Math.random(); buildVisual(o); commit(); };
}
$('ed').addEventListener('click', e => { if (e.target.closest('#e-upload')) $('modelFile').click(); });
$('ed').addEventListener('input', e => {
  const el = e.target, k = el.dataset.k; if (!k) return; const o = S.objects.find(x => x.id === sel) || S.objects[0];
  if (k === 'shape') { if (el.value === '__upload') { el.value = o ? o.shape : ''; $('modelFile').click(); } else setShape(el.value); return; }
  if (!o) return;
  let v = el.type === 'range' ? +el.value : el.value;
  if (k.startsWith('pos')) o.pos[+k[3]] = v; else if (k.startsWith('rot')) o.rot[+k[3]] = v; else o[k] = v;
  if (k === 'finish') { o.color = v === 'fur' ? FUR_COLS[Math.random() * FUR_COLS.length | 0] : FIN[v].color; }
  const out = (el.closest('.row') || el.parentElement).querySelector('output'); if (out) out.textContent = k.startsWith('rot') ? Math.round(v) + '°' : k === 'speed' ? v : (+v).toFixed(2);
  buildVisual(o); if (k === 'shape' || k === 'finish') { renderEditor(); renderList(); attachGizmo(); } else if (k === 'color') renderList();
  commitSoon();
});

/* =================== scene controls =================== */
const sceneKeys = ['loop', 'orbit', 'exposure', 'grain', 'gsize', 'gcol', 'vig', 'sparkles', 'envI', 'envRot', 'key', 'keyEl', 'shadows', 'glow', 'glowThr', 'glowR', 'floor', 'floorOp', 'floorY', 'bgMode', 'bg1', 'bg2', 'bg3', 'fmt', 'fill', 'autofit', 'tilt', 'dot'];
const BG_LABELS = { solid: ['Colour'], linear: ['Top', 'Middle', 'Bottom'], diag: ['Lower left', 'Middle', 'Upper right'], radial: ['Centre', 'Edge'], glow: ['Base', 'Glow'] };
function syncScene() {
  for (const k of sceneKeys) { const el = $(k); if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = S[k]; const out = k === 'fill' ? $('fillOut') : k === 'tilt' ? $('tiltOut') : k === 'dot' ? $('dotOut') : (el.closest('.row') || el.parentElement).querySelector('output'); if (out) out.textContent = k === 'loop' ? S[k] + ' s' : k === 'orbit' ? (S[k] ? S[k] + ' turn' + (S[k] > 1 ? 's' : '') : 'Off') : k === 'envRot' || k === 'keyEl' ? Math.round(S[k]) + '°' : k === 'gsize' ? (+S[k]).toFixed(1) + ' px' : k === 'fill' ? Math.round(S[k] * 100) + '%' : k === 'tilt' ? Math.round(S[k]) + '°' : k === 'dot' ? (+S[k]).toFixed(1) + ' px' : (+S[k]).toFixed(2); }
  const lab = BG_LABELS[S.bgMode] || []; ['bg1', 'bg2', 'bg3'].forEach((k, i) => { $(k + 'Row').hidden = !lab[i]; if (lab[i]) $(k + 'Row').querySelector('label').textContent = lab[i]; });
  $('bgPresets').querySelectorAll('button').forEach((b, i) => { const p = BG_PRESETS[i], on = S.bgMode === p[1] && S.bg1 === p[2] && (!p[3] || S.bg2 === p[3]) && (!p[4] || S.bg3 === p[4]); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
for (const k of sceneKeys) $(k).addEventListener('input', e => {
  const el = e.target; S[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
  if (k === 'bgMode' && S.bgMode !== 'style') { const sb = STYLES[S.style].bg; if (sb[0] !== 'irid') { S.bg1 = sb[1]; S.bg2 = sb[2] || sb[1]; S.bg3 = sb[3] || sb[2] || sb[1]; } }
  syncScene(); if (k.startsWith('bg')) applyEnv(); if (k === 'fill') { if (!S.autofit) { S.autofit = true; syncScene(); } refit(true); } else if (k === 'autofit' && S.autofit) refit(true); commitSoon();
});
$('bgPresets').innerHTML = BG_PRESETS.map((p, i) => `<button class="btn btn-sm" data-i="${i}" title="${esc(p[0])}" aria-label="${esc(p[0])} background"><i style="background:${bgCss(p)}"></i>${esc(p[0])}</button>`).join('');
$('bgPresets').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const p = BG_PRESETS[+b.dataset.i]; S.bgMode = p[1]; S.bg1 = p[2]; S.bg2 = p[3] || p[2]; S.bg3 = p[4] || p[3] || p[2]; applyEnv(); syncScene(); commit(); });
$('styleLight').onclick = () => { const st = STYLES[S.style]; for (const k of STYLE_KEYS) S[k] = st[k]; syncScene(); commit(); };
$('quality').value = quality; $('quality').addEventListener('input', e => { quality = +e.target.value; });
$('gizmo').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; gizmo.setMode(b.dataset.m); for (const x of $('gizmo').children) x.classList.toggle('on', x === b); });
function lookUI() { $('look').querySelectorAll('button').forEach(b => { const on = b.dataset.v === (S.look || 'sharp'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); $('dotRow').hidden = S.look !== 'stipple' && S.look !== 'dither'; $('dotRow').querySelector('label').textContent = S.look === 'dither' ? 'Pixel size' : 'Dot size'; }
$('look').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; S.look = b.dataset.v; lookUI(); commit(); });
function playUI() { spinUI(); lookUI(); $('play').textContent = playing ? 'Pause' : 'Play'; $('play').setAttribute('aria-pressed', !playing); $('rate').querySelectorAll('button').forEach(b => { const on = +b.dataset.r === (S.rate || 1); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
$('recentre').onclick = () => {
  // move the group of objects so its centre sits in the middle, face it front on and fit it to the frame
  const { c } = sceneSphere(); if (c.length() > .01) { for (const o of S.objects) o.pos = [+(o.pos[0] - c.x).toFixed(2), +(o.pos[1] - c.y).toFixed(2), +(o.pos[2] - c.z).toFixed(2)]; rebuildAll(); commit(); }
  if (!S.autofit) { S.autofit = true; syncScene(); }
  refit(true, true); status('Centred and fitted to the frame.');
};
$('play').onclick = () => { playing = !playing; playUI(); };
/* animation section: motion, direction, cycles, axis and tilt for the shape on stage */
const curObj = () => S.objects.find(x => x.id === sel) || S.objects[0];
function segOn(id, val) { $(id).querySelectorAll('button').forEach(b => { const on = b.dataset.v === String(val); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
function animUI() {
  const o = curObj(), rig = o && SH[o.shape] && SH[o.shape].rig, a = o ? o.anim : 'turn';
  $('motions').innerHTML = Object.entries(ANIMS).filter(([k]) => k !== 'drive' || rig).map(([k, nm]) => `<button type="button" data-v="${k}" class="btn btn-sm ${k === a ? 'on' : ''}" aria-pressed="${k === a}">${nm}</button>`).join('');
  segOn('spinDir', S.spinDir === -1 ? -1 : 1); segOn('cycles', o ? o.speed : 1); segOn('axis', o ? o.axis : 'y');
  $('dirRow').hidden = !DIR_ANIMS.has(a); $('cycRow').hidden = a === 'none'; $('axisRow').hidden = !AXIS_ANIMS.has(a); $('tiltRow').hidden = a !== 'turn' && a !== 'step';
  $('animNote').textContent = (o ? ANIM_NOTES[a] || '' : 'Pick a shape first.') + ' Every motion repeats exactly once per loop, so recordings never jump.';
}
const spinUI = animUI;
$('motions').addEventListener('click', e => { const b = e.target.closest('[data-v]'), o = curObj(); if (!b || !o) return; o.anim = b.dataset.v; if (!playing) { playing = true; playUI(); } animUI(); commit(); });
$('spinDir').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; S.spinDir = +b.dataset.v; animUI(); commit(); });
$('cycles').addEventListener('click', e => { const b = e.target.closest('[data-v]'), o = curObj(); if (!b || !o) return; o.speed = +b.dataset.v; animUI(); commit(); });
$('axis').addEventListener('click', e => { const b = e.target.closest('[data-v]'), o = curObj(); if (!b || !o) return; o.axis = b.dataset.v; animUI(); commit(); });
// older saves: spin 'Off' becomes the Still motion, and turns per loop fold into cycles
function migrateAnim(sc) {
  if (sc.spinDir === 0) { sc.objects.forEach(o => { if (o.anim === 'turn') o.anim = 'none'; }); sc.spinDir = 1; }
  if ((sc.turns || 1) > 1) { sc.objects.forEach(o => o.speed = Math.min(4, (o.speed || 1) * sc.turns)); sc.turns = 1; }
  sc.objects.forEach(o => { if (!ANIMS[o.anim] || (o.anim === 'drive' && !(SH[o.shape] && SH[o.shape].rig))) o.anim = 'turn'; o.speed = clamp(o.speed | 0 || 1, 1, 4); });
  return sc;
}
$('rate').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; S.rate = +b.dataset.r; if (!playing) playing = true; playUI(); commit(); });

/* =================== history + persistence =================== */
let hist = [], hi = -1, cto = null;
function commit() { clearTimeout(cto); const snap = JSON.stringify(S); if (hist[hi] === snap) return; hist = hist.slice(0, hi + 1); hist.push(snap); hi = hist.length - 1; try { localStorage.setItem('threed', snap); } catch (e) { } undoBtns(); }
function commitSoon() { clearTimeout(cto); cto = setTimeout(commit, 350); }
function restore(snap) { S = migrateAnim(JSON.parse(snap)); if (!S.objects.find(o => o.id === sel)) sel = null; applyEnv(); syncScene(); renderStyles(); rebuildAll(); playUI(); if (S.autofit) refit(true); try { localStorage.setItem('threed', snap); } catch (e) { } undoBtns(); }
function undoBtns() { $('undo').disabled = hi <= 0; $('redo').disabled = hi >= hist.length - 1; }
$('undo').onclick = () => { if (hi > 0) restore(hist[--hi]); };
$('redo').onclick = () => { if (hi < hist.length - 1) restore(hist[++hi]); };
addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select')) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); }
  else if (e.key === 'Escape') select(null);
  else if (e.key.toLowerCase() === 'h' && !e.metaKey && !e.ctrlKey && !e.altKey) togglePanel();
  else if (e.key === ' ') { e.preventDefault(); $('play').click(); }
});

/* =================== prompt → objects =================== */
const SYN = [[/\bnuts?\b|\bhex(agon)?(al)?\b|\bbolts?\b|\bwashers?\b/, 'nut'], [/\basterisks?\b|\bgears?\b|\bcogs?\b|\bsprockets?\b/, 'asterisk'], [/\bthorn|\bneurons?\b|\bbarbed|\bspiky webs?\b/, 'thorns'], [/\bflames?\b|\bfire\b|\bblaze|\binferno|\bflaming/, 'flames'], [/\bslime|\bmembranes?\b|\bwebs?\b|\bcells?\b|\bnetwork/, 'membrane'], [/\bbread ?clips?\b|\bbag ?clips?\b|\bbread tags?\b/, 'clip'], [/\bpills?\b|\bstamped\b|\blozenges?\b/, 'pill'], [/\btablets?\b|\bsteles?\b|\bslabs?\b|\btotems?\b|\bmonoliths?\b/, 'tablet'], [/\bmedallions?\b|\bcoins?\b|\bseals?\b|\bdiscs?\b|\bdisks?\b|\bshields?\b/, 'medallion'], [/\bsun ?bursts?\b|\bsuns?\b|\bsunrays?\b/, 'sunburst'], [/\bcrescents?\b|\bmoons?\b/, 'crescent'], [/\brunes?\b|\bglyphs?\b|\bhieroglyph|\bcarvings?\b|\bpetroglyph/, 'runes'], [/\bwire ?(frame )?(sphere|ball|globe)s?\b|\blattice|\bglobes?\b/, 'lattice'], [/\bspik(y|es?)|\burchins?\b|\bstar ?bursts?\b|\bthorny/, 'spiky'], [/\bwavy rings?\b|\bwobbly rings?\b/, 'wavering'], [/\btwist(ed|y)? (bars?|box(es)?|cubes?|columns?|pillars?)|\bcolumns?\b|\bpillars?\b/, 'twistbar'],
  [/\bribbed|\bstriped|\bstripes?\b|\bgrooved/, 'ribbed'], [/\bblobs?\b|\bgoo|\bmelt|\bliquid blob|\bamoeba/, 'blob'], [/\bcubes?\b|\bbox(es)?\b|\bdice\b|\bblocks?\b/, 'cube'], [/\bdonuts?\b|\bdoughnuts?\b|\btor(us|i)\b|\bbagels?\b|\btyres?\b|\btires?\b/, 'donut'],
  [/\bknots?\b|\btangles?\b|\bpretzels?\b/, 'knot'], [/\bcoils?\b|\bsprings?\b|\bhelix|\bhelices|\bslinky/, 'coil'], [/\bsquiggl|\bwav(y|es?)\b|\bzig ?zags?\b|\bworms?\b|\bnoodles?\b|\bsnakes?\b|\bwiggl/, 'squiggle'], [/\bspirals?\b|\bswirls?\b|\bswirly\b/, 'spiral'],
  [/\bscribbl|\bdoodles?\b|\bwires?\b|\bloops? of\b|\bcurly lines?\b/, 'scribble'], [/\barcs?\b|\bmacaroni|\bhorseshoes?\b|\bu[- ]shapes?\b|\belbows?\b/, 'arc'], [/\bcones?\b|\bpyramids?\b|\bspikes?\b/, 'cone'], [/\bpipes?\b|\btubes?\b|\bcylinders?\b/, 'pipe'],
  [/\bcapsules?\b|\bpills?\b/, 'capsule'], [/\bdiamonds?\b|\boctahedr/, 'diamond'], [/\bgems?\b|\bcrystals?\b|\bicosahedr|\bjewels?\b/, 'gem'], [/\bstars?\b/, 'star'], [/\bcross(es)?\b|\bplus( signs?)?\b/, 'cross'], [/\bhearts?\b/, 'heart'],
  [/\bbubbles?\b|\bclusters?\b|\bgrapes?\b|\bfoam balls?\b/, 'bubbles'], [/\bdumbbells?\b|\bbones?\b|\bweights?\b/, 'dumbbell'], [/\bvases?\b|\bbottles?\b|\bjars?\b|\bpots?\b/, 'vase'], [/\bbowls?\b|\bdomes?\b|\bhemispheres?\b|\bhalf[- ]spheres?\b|\bcups?\b/, 'bowl'],
  [/\bpretzels?\b|\bblobs?\b/, 'pretzel'], [/\bscrews?\b|\bbolts?\b/, 'screw'], [/\bsafety ?pins?\b|\bpins?\b|\bbrooch/, 'safetypin'], [/\bcages?\b|\bframes?\b|\bwireframes?\b|\bpolyhedr/, 'cage'], [/\binfinity|\bfigure[- ]?(8|eight)s?\b|\blemniscate/, 'infinity'], [/\bflowers?\b|\bblooms?\b|\bpetals?\b|\bdaisy|\bdaisies/, 'flower'], [/\bbars?\b|\bstairs?\b|\bsteps?\b|\bcharts?\b/, 'bars'],
  [/\bdrops?\b|\bteardrops?\b|\bdroplets?\b|\braindrops?\b/, 'drop'], [/\bjacks?\b|\b3d cross|\batoms?\b|\bmolecules?\b/, 'jack'], [/\brings?\b|\bhoops?\b|\bhalos?\b|\bloops?\b/, 'ring'], [/\bspheres?\b|\bballs?\b|\borbs?\b|\bmarbles?\b|\bbeads?\b|\bplanets?\b|\bcircles?\b/, 'sphere']];
const FSYN = [[/\bprism|\bacrylic|\bperspex|\blucite/, 'prism'], [/\bholo(graphic)? glass|\bfrosted glass|\bholo frost/, 'holo'], [/\bresin|\bfrosted|\bgumm(y|ies)|\bjelly|\bsoft plastic|\bmatte glass|\bsilicone/, 'resin'], [/\bliquid (chrome|metal|mirror)|\bmirror\b|\bchrome\b|\bmercury|\bpolished/, 'chrome'], [/\bneon|\bslimy?\b|\bglowing\b/, 'neon'], [/\brock(y)?\b|\bcarved|\bconcrete|\bancient|\bweathered|\bstone\b|\bgranite|\bmarble\b(?! ball)/, 'stone'], [/\bglass|\bcrystal(line)?\b|\bclear\b|\btransparent|\bdispers|\bprism/, 'glass'], [/\biridescent|\bholo(graphic)?|\brainbow|\boil ?slick|\bopal|\bpetrol/, 'irid'], [/\blavender|\bpastel|\bmeta\b|\blilac|\blavendar/, 'lavender'], [/\bpearl|\bgradient|\baurora|\bnacre/, 'pearl'], [/\bgold(en)?\b|\bbrass|\bbronze/, 'gold'],
  [/\blimestone|\bsandstone|\bchalk|\btravertine/, 'limestone'], [/\bspeckl|\bterrazzo|\bfoam\b|\bsponge|\bmarbled\b/, 'speckle'], [/\bfluff|\bfur\b|\bfurry|\bfuzz|\bhairy|\bplush|\bvelvet|\bcuddly|\bpom ?poms?\b/, 'fur'], [/\bsteel|\bstainless|\bpolished metal/, 'steel'], [/\bmetal(lic)?\b|\bsilver|\bsatin|\bbrushed|\balumin/, 'satin']];
const CSYN = { red: '#ff3b30', orange: '#ff7a1a', yellow: '#ffd21a', lime: '#b4ff3a', green: '#2fd05a', mint: '#8ff0c8', teal: '#22b8b0', cyan: '#28d8ff', turquoise: '#33d6c4', blue: '#2f5bff', navy: '#1b2a8a', purple: '#8a3bff', violet: '#7a3bff', lilac: '#c4a6ff', pink: '#ff6ad5', magenta: '#ff2bb8', hotpink: '#ff3da5', peach: '#ffb48a', coral: '#ff6f61', white: '#ffffff', black: '#202024', grey: '#9a9aa2', gray: '#9a9aa2', brown: '#8a5a3a', silver: '#d6d8de', gold: '#f0c060', beige: '#e9d7b8', cream: '#f4ead2' };
const NUMS = { one: 1, a: 1, an: 1, single: 1, two: 2, pair: 2, couple: 2, three: 3, few: 3, four: 4, five: 5, several: 4, six: 6, some: 3, seven: 7, eight: 8, nine: 9, ten: 10, many: 6, lots: 6, bunch: 5, dozen: 12 };
function parsePrompt(text) {
  const out = []; let mods = null;
  for (const chunk of text.toLowerCase().split(/,|;|\n|\band\b|\bwith\b|\balongside\b|\bnext to\b|\+|&/)) {
    const c = chunk.trim(); if (!c) continue;
    const shape = (SYN.find(([r]) => r.test(c)) || [])[1], fin = (FSYN.find(([r]) => r.test(c)) || [])[1];
    let color = null; for (const [n, h] of Object.entries(CSYN)) if (new RegExp('\\b' + n + '\\b').test(c) && !(n === 'gold' && fin === 'gold') && !(n === 'silver' && fin === 'satin')) { color = h; break; }
    const hex = c.match(/#[0-9a-f]{6}\b/); if (hex) color = hex[0];
    let count = 1; const nm = c.match(/\b(\d{1,2})\b/); if (nm) count = +nm[1]; else for (const [w, n] of Object.entries(NUMS)) if (new RegExp('\\b' + w + '\\b').test(c) && w !== 'a' && w !== 'an') { count = n; break; }
    count = clamp(count, 1, 12);
    const m = {};
    if (fin) m.finish = fin; if (color) m.color = color;
    if (/\btiny|\bminiature|\bmini\b/.test(c)) m.size = .4; else if (/\bsmall|\blittle/.test(c)) m.size = .6; else if (/\bgiant|\bhuge|\benormous|\bmassive/.test(c)) m.size = 1.7; else if (/\bbig|\blarge/.test(c)) m.size = 1.3;
    if (/\bthick|\bchunky|\bfat\b|\bpuffy|\bchubby|\bbold/.test(c)) m.thick = .85; else if (/\bthin|\bskinny|\bslim|\bfine|\bdelicate/.test(c)) m.thick = .12;
    if (/\btwist|\bwild|\bcrazy|\bextreme|\bvery|\bintense|\blong spik|\bloopy/.test(c)) m.amount = .9; else if (/\bsubtle|\bslight|\bgentle|\bsimple|\bsmooth/.test(c)) m.amount = .15;
    const an = c.match(/\b(spin|rotat|turn|twirl)\w*|\b(float|hover|drift)\w*|\b(bounc|jump|hop)\w*|\b(wobbl|jiggl|wiggl|sway)\w*|\b(puls|breath|throb)\w*|\b(orbit|circl)\w*|\b(tumbl|flip|roll)\w*/);
    if (an) m.anim = an[1] ? 'spin' : an[2] ? 'float' : an[3] ? 'bounce' : an[4] ? 'wobble' : an[5] ? 'pulse' : an[6] ? 'orbit' : 'tumble';
    if (/\bstill\b|\bstatic\b|\bno motion|\bnot moving/.test(c)) m.anim = 'none';
    if (/\bfast\b|\bquick/.test(c)) m.speed = 2;
    if (shape) for (let i = 0; i < count; i++) out.push({ shape, ...m }); else mods = { ...(mods || {}), ...m };
  }
  if (out.length && mods) out.forEach(o => { for (const k in mods) if (!(k in o)) o[k] = mods[k]; });
  return { objs: out, mods: out.length ? null : mods };
}
function placeNew(n, existing) {
  const [fw, fh] = fmtSize(), ax = 2.8 * Math.min(1.6, fw / fh), ay = 1.75 * Math.min(1.6, fh / fw), pts = existing.map(o => o.pos), res = [];
  for (let i = 0; i < n; i++) { let best = null, bd = -1; for (let k = 0; k < 40; k++) { const p = [(Math.random() * 2 - 1) * ax, (Math.random() * 2 - 1) * ay, (Math.random() * 2 - 1) * .6]; let d = 9; for (const q of [...pts, ...res]) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])); d -= Math.hypot(p[0] / ax, p[1] / ay) * .15; if (d > bd) { bd = d; best = p; } } res.push(best.map(v => +v.toFixed(2))); }
  return res;
}
function addObjects(list, replace) {
  // one shape at a time: a new shape replaces the current one, keeping its finish unless the prompt names one
  if (S.objects.length && list.length) { const cur = S.objects[0]; list = [{ finish: cur.finish, color: cur.color, fx: cur.fx, ...list[0] }]; S.objects = []; sel = null; }
  const room = MAX_OBJ - S.objects.length;
  if (room <= 0) { status('Could not place that shape.'); return []; }
  if (list.length > room) status('Forme shows one shape at a time, so I used the first one.');
  list = list.slice(0, room);
  const n = list.length, sizeK = 1, pos = !S.objects.length ? LAYOUT[n] : placeNew(n, S.objects);
  const made = list.map((p, i) => newObj({ anim: 'turn', ...p, size: (p.size || 1) * (n === 1 && !S.objects.length ? 1.2 : sizeK), pos: pos[i], rot: p.rot || [Math.round(Math.random() * 40 - 20), Math.round(Math.random() * 60 - 30), 0] }));
  S.objects.push(...made); sel = made[made.length - 1].id; rebuildAll(); commit(); return made;
}
let sampleFn = null;
(async () => { if (window.claude && claude.use) { try { sampleFn = await claude.use('sample'); } catch (e) { sampleFn = null; } if (sampleFn) $('aiWrap').hidden = false; } })();
async function aiParse(text) {
  const shapes = SHAPE_IDS.map(i => `${i} (${SH[i].name}${SH[i].a ? ', amount = ' + SH[i].a.toLowerCase() : ''}${SH[i].t ? ', thick = ' + SH[i].t.toLowerCase() : ''})`).join('; ');
  const prompt = `You turn a request for abstract 3D objects into JSON for a renderer. Use only these shapes: ${shapes}. Finishes: ${Object.entries(FIN).map(([k, v]) => k + ' (' + v.name + ')').join(', ')}. Animations: ${Object.keys(ANIMS).join(', ')}.
Reply with only JSON: {"objects":[{"shape":"knot","finish":"glass","color":"#ffffff","size":1,"amount":0.5,"thick":0.5,"pos":[0,0,0],"rot":[0,0,0],"anim":"spin","speed":1}]}
Rules: exactly 1 object; place a single object at pos [0,0,0]; size 0.3-2; amount and thick 0-1; pos x within -3..3, y within -1.8..1.8, z within -1..1, spread objects so they do not overlap; rot in degrees; speed is an integer 1-4; color is a hex colour (use #ffffff for glass, iridescent, lavender and pearl unless a tint is asked for). Pick the closest shape when the exact one does not exist.
Request: ${text.slice(0, 600)}`;
  const r = await sampleFn.json(prompt, { modelTier: 'quick' });
  const arr = Array.isArray(r?.objects) ? r.objects.slice(0, MAX_OBJ) : [];
  return arr.filter(o => SH[o.shape]).map(o => {
    const v = { shape: o.shape };
    if (FIN[o.finish]) v.finish = o.finish; if (/^#[0-9a-f]{6}$/i.test(o.color || '')) v.color = o.color.toLowerCase();
    for (const [k, a, b] of [['size', .2, 3], ['amount', 0, 1], ['thick', 0, 1]]) if (Number.isFinite(+o[k])) v[k] = clamp(+o[k], a, b);
    if (Array.isArray(o.pos) && o.pos.length === 3 && o.pos.every(n => Number.isFinite(+n))) v.pos = [clamp(+o.pos[0], -4, 4), clamp(+o.pos[1], -3, 3), clamp(+o.pos[2], -2, 2)];
    if (Array.isArray(o.rot) && o.rot.length === 3 && o.rot.every(n => Number.isFinite(+n))) v.rot = o.rot.map(n => clamp(+n, -180, 180));
    if (ANIMS[o.anim]) v.anim = o.anim; if (Number.isFinite(+o.speed)) v.speed = clamp(Math.round(+o.speed), 1, 6);
    return v;
  });
}
async function runPrompt(replace) {
  const text = $('prompt').value.trim(); const msg = $('pmsg'); if (!text) { msg.textContent = 'Type what you want first, for example "a fluffy orange star".'; return; }
  if ($('useAI').checked && sampleFn) {
    msg.textContent = 'Asking Claude…'; $('create').disabled = $('createNew').disabled = true;
    try { const objs = await aiParse(text); if (objs.length) { const m = addObjects(objs, replace); msg.textContent = m.length ? 'Claude made your shape.' : 'Could not place that shape.'; return; } msg.textContent = 'Claude did not return any shapes I can draw, so I read the prompt myself.'; }
    catch (e) { msg.textContent = e && e.code === 'not_granted' ? 'Claude was not allowed for this page, so I read the prompt myself.' : 'Claude could not answer just now, so I read the prompt myself.'; if (e && (e.code === 'not_granted' || e.code === 'sampling_disabled')) { $('aiWrap').hidden = true; $('useAI').checked = false; } }
    finally { $('create').disabled = $('createNew').disabled = false; }
  }
  const { objs, mods } = parsePrompt(text);
  if (objs.length) { const m = addObjects(objs, replace); msg.textContent = m.length ? `Made a ${SH[m[0].shape].name.toLowerCase()}.` : 'Could not place that shape.'; return; }
  const o = S.objects.find(x => x.id === sel);
  if (mods && Object.keys(mods).length && o) { if (mods.finish && !mods.color) mods.color = mods.finish === 'fur' ? FUR_COLS[Math.random() * FUR_COLS.length | 0] : FIN[mods.finish].color; Object.assign(o, mods); buildVisual(o); renderEditor(); renderList(); commit(); msg.textContent = 'Updated the selected object.'; return; }
  msg.textContent = 'I could not find a shape in that. Try words like ring, knot, coil, blob, cube, star, spiral or donut' + (sampleFn ? ', or tick "Let Claude read the prompt".' : '.');
}
$('create').onclick = () => runPrompt(false);
$('createNew').onclick = () => runPrompt(true);
$('prompt').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) runPrompt(false); });

/* =================== export =================== */
let dl = null; const status = m => $('st').textContent = m;
(async () => { if (window.claude && claude.use) { try { dl = await claude.use('downloads'); } catch (e) { dl = null; } } })();
// phones: get the file into the photo library. Safari can hand files to the share sheet (Save Image / Save Video);
// Chrome on iPhone usually can't, so images open full screen to press-and-hold, and videos get Chrome's own route.
function shareCard(blob, name, fallback) {
  const file = new File([blob], name, { type: blob.type || (name.endsWith('.png') ? 'image/png' : 'video/mp4') });
  const canFiles = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
  document.getElementById('shareCard')?.remove();
  const isVid = file.type.startsWith('video'), mb = (blob.size / 1048576).toFixed(1);
  const c = document.createElement('div'); c.id = 'shareCard'; c.className = 'card card-border bg-base-200 shadow-xl'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Save your ' + (isVid ? 'video' : 'image'));
  c.innerHTML = `<div class="sc-t">${isVid ? 'Video' : 'Image'} ready <span>${mb} MB</span></div><div class="sc-b"><button class="btn btn-sm btn-primary pri" id="scPhotos">Save to Photos</button><button class="btn btn-sm" id="scFile">Save as file</button><button class="btn btn-sm" id="scX" aria-label="Close">✕</button></div><p class="sc-h">${canFiles ? `In the share sheet, tap <b>${isVid ? 'Save Video' : 'Save Image'}</b>.` : isVid ? 'Your browser can’t send videos to Photos directly. Tap <b>Save as file</b>, then in the download bar tap <b>Open in…</b> and choose <b>Save Video</b>.' : 'Opens the image: press and hold it, then tap <b>Save to Photos</b>.'}</p>`;
  document.body.appendChild(c);
  const viewer = () => {
    const url = URL.createObjectURL(blob), v = document.createElement('div'); v.id = 'photoView';
    v.innerHTML = `<p>Press and hold the image, then tap <b>Save to Photos</b>.</p><img alt="Your Forme image" src="${url}"><button class="btn btn-sm" id="pvX">Done</button>`;
    document.body.appendChild(v); v.querySelector('#pvX').onclick = () => { v.remove(); URL.revokeObjectURL(url); };
  };
  const btn = c.querySelector('#scPhotos');
  if (isVid && !canFiles) btn.style.display = 'none';
  btn.onclick = async () => {
    if (canFiles) { try { await navigator.share({ files: [file] }); status('Shared ' + name); c.remove(); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    if (!isVid) { c.remove(); viewer(); } else { c.remove(); fallback(); }
  };
  c.querySelector('#scFile').onclick = () => { c.remove(); fallback(); };
  c.querySelector('#scX').onclick = () => c.remove();
  status((isVid ? 'Video' : 'Image') + ' ready.'); return true;
}
async function offer(blob, name) {
  if (matchMedia('(pointer: coarse)').matches && shareCard(blob, name, () => offerFile(blob, name))) return;
  return offerFile(blob, name);
}
async function offerFile(blob, name) {
  if (dl) { try { await dl.save({ filename: name, data: blob }); status('Saved ' + name); } catch (e) { status(e && e.code === 'declined' ? 'Save cancelled.' : 'Could not save: ' + (e && e.message || e)); } return; }
  if (!window.claude) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); status('Downloaded ' + name); return; }
  status('Saving files is not available in this view. Open the artifact on claude.ai to save.');
}
function busy(b, on, label) { if (on) { b.dataset.label ??= b.textContent; b.textContent = label; b.classList.add('busy'); b.setAttribute('aria-busy', 'true'); } else { b.textContent = b.dataset.label; b.classList.remove('busy'); b.removeAttribute('aria-busy'); b.style.removeProperty('--p'); } }
$('png').onclick = () => {
  if ($('png').classList.contains('busy')) return; busy($('png'), true, 'Saving…'); $('png').disabled = true; status('Rendering the image…');
  requestAnimationFrame(() => setTimeout(() => {
  const [fw, fh] = fmtSize(), mx = Math.min(8192, renderer.capabilities.maxTextureSize || 8192), k = Math.min(+$('pngScale').value, mx / Math.max(fw, fh)); override = [Math.round(fw * k), Math.round(fh * k)]; sizeRenderer();
  draw(t, { transparent: !$('incBg').checked });
  canvas.toBlob(b => { override = null; busy($('png'), false); $('png').disabled = false; if (!b) { status('Could not render the image. Try a smaller size.'); return; } offer(b, `forme-${Math.round(fw * k)}x${Math.round(fh * k)}${!$('incBg').checked ? '-transparent' : ''}.png`); }, 'image/png');
  }, 30));
};
$('vid').onclick = () => {
  if (rec) return; if (!window.MediaRecorder || !canvas.captureStream) { status('Video recording is not supported in this browser.'); return; }
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'], mime = types.find(x => MediaRecorder.isTypeSupported(x)) || '';
  const ext = mime.includes('mp4') ? 'mp4' : 'webm', L = S.loop, sel_ = $('rlen').value; let dur, reps;
  const rt = S.rate || 1; if (sel_ === 'loop') { reps = Math.max(1, Math.ceil(4 * rt / L)); dur = L * reps / rt; recRate = rt; } else { dur = +sel_; reps = Math.max(1, Math.round(dur * rt / L)); recRate = reps * L / dur; }
  override = fmtSize(); sizeRenderer();
  const chunks = []; rec = new MediaRecorder(canvas.captureStream(30), { mimeType: mime || undefined, videoBitsPerSecond: 18e6 });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = () => { const b = new Blob(chunks, { type: mime || 'video/webm' }); rec = null; recRate = 1; override = null; $('vid').disabled = $('rlen').disabled = $('png').disabled = false; busy($('vid'), false); offer(b, `forme-${sel_ === 'loop' ? 'loop' : sel_ + 's'}.${ext}`); };
  $('vid').disabled = $('rlen').disabled = $('png').disabled = true; busy($('vid'), true, 'Recording…'); t = 0; recT0 = performance.now(); rec.start(250);
  const iv = setInterval(() => { const e = (performance.now() - recT0) / 1000; status(`Recording ${e.toFixed(1)} / ${dur.toFixed(1)} s`); $('vid').textContent = `Recording… ${Math.min(e, dur).toFixed(0)} / ${dur.toFixed(0)} s`; $('vid').style.setProperty('--p', Math.min(100, e / dur * 100).toFixed(1) + '%'); if (e >= dur) { clearInterval(iv); rec.stop(); } }, 100);
};

/* =================== boot =================== */
await loadUploads(); renderEditor();
let saved = null; try { saved = JSON.parse(localStorage.getItem('threed') || 'null'); } catch (e) { }
if (saved && Array.isArray(saved.objects) && STYLES[saved.style]) { if (saved.customBg && !saved.bgMode) { saved.bgMode = 'solid'; saved.bg1 = saved.bg; } if (saved.lofi && !saved.look) saved.look = 'lofi'; S = { ...DEF_SCENE(), ...saved, objects: saved.objects.filter(o => SH[o.shape] && FIN[o.finish]).slice(0, MAX_OBJ) }; migrateAnim(S); applyEnv(); syncScene(); renderStyles(); rebuildAll(); commit(); }
else { applyStyleSettings('irid'); S.objects = [newObj({ shape: 'blob', finish: 'irid', amount: .6, size: 1.7, pos: [0, 0, 0], rot: [0, 0, 0], phase: 0 })]; sel = null; rebuildAll(); commit(); }
playUI();
$('loading').remove();
requestAnimationFrame(tick);


/* =================== panel chrome =================== */
function togglePanel(show = document.body.classList.contains('nopanel')) { document.body.classList.toggle('nopanel', !show); $('hide').setAttribute('aria-expanded', show); }
$('hide').onclick = () => togglePanel(false); $('show').onclick = () => togglePanel(true);
// value boxes beside sliders are editable: click, type a number, press Enter
document.addEventListener('click', e => {
  const out = e.target.closest('.row output'); if (!out || !out.parentElement.querySelector('input[type=range]')) return;
  out.contentEditable = 'plaintext-only'; out.spellcheck = false; out.focus(); const r = document.createRange(); r.selectNodeContents(out); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r);
});
function commitOut(out) {
  const rg = out.parentElement.querySelector('input[type=range]'); out.contentEditable = 'false'; if (!rg) return;
  const v = parseFloat(out.textContent.replace(/[^0-9.\-]/g, '')); if (Number.isFinite(v)) { rg.value = clamp(v, +rg.min, +rg.max); }
  rg.dispatchEvent(new Event('input', { bubbles: true })); rg.dispatchEvent(new Event('change', { bubbles: true }));
}
document.addEventListener('keydown', e => { const out = e.target.closest && e.target.closest('.row output'); if (!out) return; if (e.key === 'Enter') { e.preventDefault(); out.blur(); } else if (e.key === 'Escape') { out.contentEditable = 'false'; out.blur(); } e.stopPropagation(); }, true);
document.addEventListener('focusout', e => { const out = e.target.closest && e.target.closest('.row output'); if (out && out.isContentEditable) commitOut(out); });

