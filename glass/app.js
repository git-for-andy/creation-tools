'use strict';
/* Glass: textured and fluted glass laid over a picture and text.
   Every glass style is a height field. The shader takes its gradient for the surface normal, bends the view ray
   through it with Snell's law (three times, at three indices, for dispersion), carries the bent ray to the
   picture plane a set depth behind the pane, and adds Fresnel sheen, a specular glint, edge shading, frost and
   tint. Sizes are in design units against a 1200 px long edge, so a 8000 px export looks like the preview. */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2, BASE = 1200;

/* =================== data =================== */
// style: pattern id in the shader and the settings that suit it
const STYLES = [
  { id: 'fluted', name: 'Fluted', pat: 0, cell: 30, relief: 1.1, depth: 90 },
  { id: 'reeded', name: 'Reeded', pat: 1, cell: 22, relief: .9, depth: 70 },
  { id: 'prism', name: 'Prism ridges', pat: 2, cell: 34, relief: .8, depth: 110 },
  { id: 'waffle', name: 'Waffle', pat: 3, cell: 40, relief: 1, depth: 90 },
  { id: 'block', name: 'Glass block', pat: 4, cell: 150, relief: .9, depth: 160, gap: .05 },
  { id: 'hex', name: 'Honeycomb', pat: 5, cell: 46, relief: 1, depth: 100 },
  { id: 'bubbles', name: 'Bubbles', pat: 6, cell: 64, relief: 1.2, depth: 110 },
  { id: 'pyramid', name: 'Pyramids', pat: 7, cell: 48, relief: .7, depth: 100 },
  { id: 'ripple', name: 'Ripple', pat: 8, cell: 40, relief: 1, depth: 90 },
  { id: 'wave', name: 'Wave', pat: 9, cell: 32, relief: 1, depth: 90 },
  { id: 'rain', name: 'Rain', pat: 10, cell: 70, relief: .55, depth: 120 },
  { id: 'hammered', name: 'Hammered', pat: 11, cell: 38, relief: .9, depth: 100 },
  { id: 'flemish', name: 'Flemish', pat: 12, cell: 110, relief: .5, depth: 150 },
  { id: 'frosted', name: 'Frosted', pat: 13, cell: 24, relief: .35, depth: 40, frost: .55 },
  { id: 'twist', name: 'Twisted reeds', pat: 14, cell: 30, relief: 1, depth: 90 },
];
const STYLE = Object.fromEntries(STYLES.map(s => [s.id, s]));
// patterns that repeat cell by cell can slide in a straight line; the rest slide round a small circle
const PERIODIC = new Set(['fluted', 'reeded', 'prism', 'waffle', 'block', 'hex', 'pyramid', 'ripple', 'wave', 'twist']);
const FONTS = [['Archivo Black', '400'], ['Bebas Neue', '400'], ['Instrument Serif', '400'], ['Playfair Display', '900'], ['Space Grotesk', '700'], ['Inter Tight', '800'], ['JetBrains Mono', '800']];
const FORMATS = [['4:5', '4:5 portrait', 4, 5], ['1:1', 'Square', 1, 1], ['3:4', '3:4 portrait', 3, 4], ['2:3', '2:3 portrait', 2, 3], ['9:16', '9:16 story', 9, 16], ['5:4', '5:4 landscape', 5, 4], ['3:2', '3:2 landscape', 3, 2], ['16:9', '16:9 landscape', 16, 9], ['img', 'Match the image', 0, 0]];
// sample pictures, drawn in code at any size: soft colour fields that show the refraction off well
const SAMPLES = [
  { id: 'sunset', name: 'Sunset', bg: '#1a0f3d', blobs: [['#ff5a1f', .3, .3, .45], ['#ff2d8a', .72, .42, .4], ['#ffd23a', .45, .78, .35], ['#6a2bff', .85, .85, .4]] },
  { id: 'neon', name: 'Neon', bg: '#05060d', blobs: [['#29ff9a', .25, .35, .35], ['#1fd1ff', .7, .3, .35], ['#b14dff', .55, .75, .45]] },
  { id: 'candy', name: 'Candy', bg: '#ffe9f2', blobs: [['#ff7ac8', .3, .3, .4], ['#7ad7ff', .75, .45, .4], ['#ffe066', .4, .8, .38]] },
  { id: 'ember', name: 'Ember', bg: '#120403', blobs: [['#ff3b12', .5, .55, .45], ['#ffb21a', .45, .75, .25], ['#7a0a1f', .2, .2, .4]] },
  { id: 'ocean', name: 'Ocean', bg: '#031a2b', blobs: [['#1e8bff', .3, .4, .45], ['#00e0c6', .7, .6, .4], ['#e8f6ff', .55, .2, .2]] },
  { id: 'stripes', name: 'Stripes', stripes: ['#ff4a1c', '#ffd23a', '#1c6bff', '#f4efe6', '#111111'] },
];
const TINTS = [['Clear', '#ffffff'], ['Smoke', '#7d838a'], ['Bronze', '#c08a55'], ['Green', '#7fd1a5'], ['Blue', '#7fb2ff'], ['Rose', '#ff9ab8']];
const TCOLS = [['White', '#ffffff'], ['Black', '#111111'], ['Orange', '#ff5a1f'], ['Yellow', '#ffd23a'], ['Blue', '#1c6bff']];

const DEF = () => ({
  style: 'fluted', fmt: '4:5', seed: 7,
  g: { cell: 30, relief: 1.1, depth: 90, angle: 0, disp: .12, sheen: .3, hi: .35, lightA: 35, shade: .3, frost: 0, gap: .05, tint: '#ffffff', tintAmt: 0 },
  anim: { motion: 'slide', amount: .5, cycles: 1, loop: 6 },
  img: { sample: 'sunset', fit: 'fill', zoom: 1, x: 0, y: 0, bright: 0, contrast: 1, sat: 1 },
  txt: { show: true, text: 'GLASS', font: 'Archivo Black', color: '#ffffff', layer: 'behind', size: .2, track: .02, lead: .92, align: 'center', x: .5, y: .5, rot: 0 },
  grain: .2,
});
const merge = (a, b) => { for (const k in b) a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? merge(a[k], b[k]) : b[k]; return a; };
let S = DEF();
try { const raw = JSON.parse(localStorage.getItem('glass-v1') || 'null'); if (raw && STYLE[raw.style]) S = merge(DEF(), raw); } catch (e) { }
const getP = k => k.split('.').reduce((o, p) => o[p], S);
const setP = (k, v) => { const ps = k.split('.'), last = ps.pop(); ps.reduce((o, p) => o[p], S)[last] = v; };

/* =================== history =================== */
const hist = [JSON.stringify(S)]; let hi = 0;
function commit() {
  const j = JSON.stringify(S); if (j === hist[hi]) return;
  hist.length = hi + 1; hist.push(j); hi++; if (hist.length > 80) { hist.shift(); hi--; } updHist();
  try { localStorage.setItem('glass-v1', j); } catch (e) { }
}
function restore(j) { S = merge(DEF(), JSON.parse(j)); srcDirty = true; syncUI(); try { localStorage.setItem('glass-v1', j); } catch (e) { } }
function updHist() { $('undo').disabled = hi <= 0; $('redo').disabled = hi >= hist.length - 1; }
$('undo').onclick = () => { if (hi > 0) { hi--; restore(hist[hi]); updHist(); } };
$('redo').onclick = () => { if (hi < hist.length - 1) { hi++; restore(hist[hi]); updHist(); } };

/* =================== picture: what sits behind the glass =================== */
let IMG = null, imgName = 'Sample';
async function loadImage(file) {
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file); IMG = bmp; imgName = file.name || 'Pasted image';
    S.img.sample = null; S.img.zoom = 1; S.img.x = 0; S.img.y = 0; srcDirty = true; syncUI(); commit(); status('Image loaded: ' + imgName + '.');
  } catch (e) { status('Could not open that image.'); }
}
function fmtRatio() {
  if (S.fmt === 'img') { if (IMG) return IMG.width / IMG.height; return 4 / 5; }
  const f = FORMATS.find(x => x[0] === S.fmt) || FORMATS[0]; return f[2] / f[3];
}
function docSize(long) { const r = fmtRatio(); return r >= 1 ? [long, Math.round(long / r)] : [Math.round(long * r), long]; }
const fontCSS = (f, px) => `${(FONTS.find(x => x[0] === f) || FONTS[0])[1]} ${px}px "${f}"`;
function drawSample(ctx, W, H, smp) {
  if (smp.stripes) { const n = 10; for (let i = 0; i < n; i++) { ctx.fillStyle = smp.stripes[i % smp.stripes.length]; ctx.fillRect(i * W / n, 0, W / n + 1, H); } return; }
  ctx.fillStyle = smp.bg; ctx.fillRect(0, 0, W, H); const m = Math.max(W, H);
  for (const [c, x, y, r] of smp.blobs) { const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * m); g.addColorStop(0, c); g.addColorStop(.55, c + 'aa'); g.addColorStop(1, c + '00'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
}
function drawPicture(ctx, W, H) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const smp = !IMG && (SAMPLES.find(s => s.id === S.img.sample) || SAMPLES[0]);
  if (smp) { drawSample(ctx, W, H, smp); return; }
  ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H);
  const iw = IMG.width, ih = IMG.height, k = (S.img.fit === 'fit' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih)) * S.img.zoom, w = iw * k, h = ih * k;
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(IMG, (W - w) / 2 + S.img.x * W, (H - h) / 2 + S.img.y * H, w, h);
}
function drawText(ctx, W, H) {
  const T = S.txt; if (!T.show || !T.text.trim()) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const size = T.size * H, track = T.track * size, lines = T.text.split('\n'), lh = size * T.lead;
  ctx.font = fontCSS(T.font, size); ctx.textBaseline = 'middle'; ctx.fillStyle = T.color;
  const hasLS = 'letterSpacing' in ctx; if (hasLS) ctx.letterSpacing = track + 'px';
  const widths = lines.map(l => hasLS || !track ? ctx.measureText(l).width : [...l].reduce((s, ch) => s + ctx.measureText(ch).width + track, -track)), bw = Math.max(...widths);
  ctx.translate(T.x * W, T.y * H); ctx.rotate(T.rot * Math.PI / 180);
  lines.forEach((l, i) => {
    const y = (i - (lines.length - 1) / 2) * lh, lw = widths[i]; let x = T.align === 'left' ? -bw / 2 : T.align === 'right' ? bw / 2 - lw : -lw / 2;
    if (hasLS || !track) ctx.fillText(l, x, y); else for (const ch of l) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + track; }
  });
  if (hasLS) ctx.letterSpacing = '0px'; ctx.setTransform(1, 0, 0, 1, 0, 0);
}
// back: picture (+ text behind the glass); front: text on top of the glass, transparent elsewhere
function composeLayers(W, H) {
  const back = document.createElement('canvas'), front = document.createElement('canvas'); back.width = front.width = W; back.height = front.height = H;
  const b = back.getContext('2d'); drawPicture(b, W, H); if (S.txt.layer !== 'front') drawText(b, W, H);
  if (S.txt.layer === 'front') drawText(front.getContext('2d'), W, H);
  return { back, front, hasFront: S.txt.layer === 'front' && S.txt.show && !!S.txt.text.trim() };
}

/* =================== WebGL =================== */
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS = `precision highp float;
uniform sampler2D uImg,uTop;
uniform vec2 uFull;uniform vec3 uTile;uniform float uK;
uniform int uPat;uniform float uCell,uRelief,uDepth,uAngle,uDisp,uSheen,uHi,uLightA,uShade,uFrost,uGap,uSeed,uTopOn,uGrain,uTime,uTintAmt;
uniform vec2 uShift,uDrift;uniform vec3 uTint,uAdj;
const float PI=3.14159265;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21)+uSeed*.1371);p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float tri(float t){return abs(fract(t)*2.-1.);}
float dome(float u){return sqrt(max(0.,1.-u*u));}
// glass surface height (0..1) at a design-space point measured from the centre, in the pattern's own frame
float height(vec2 p){
  vec2 q=p/uCell+uShift;
  if(uPat==0)return dome(fract(q.x)*2.-1.);
  if(uPat==1){float u=fract(q.x)*2.-1.;return 1.-dome(u)*.92;}
  if(uPat==2)return 1.-tri(q.x);
  if(uPat==3){vec2 u=fract(q)*2.-1.;return dome(u.x)*dome(u.y);}
  if(uPat==4){vec2 c=fract(q)*2.-1.;vec2 u=abs(c);float d=max(u.x,u.y);return smoothstep(1.,.7,d)*.7+.3*dome(length(c)*.8);}
  if(uPat==5){vec2 s=vec2(1.,1.7320508);vec2 a=mod(q,s)-s*.5,b=mod(q-s*.5,s)-s*.5;vec2 g=abs(dot(a,a)<dot(b,b)?a:b);return dome(max(dot(g,vec2(.8660254,.5)),g.y)*2.);}
  if(uPat==6){vec2 i=floor(q),f=fract(q);float h=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(float(x),float(y));vec2 c=o+.2+.6*vec2(hash(i+o),hash(i+o+7.1));float r=.3+.32*hash(i+o+3.3);float d=length(f-c)/r;if(d<1.)h=max(h,sqrt(1.-d*d)*r*1.6);}return h;}
  if(uPat==7){vec2 u=abs(fract(q)*2.-1.);return 1.-max(u.x,u.y);}
  if(uPat==8)return dome(fract(length(p)/uCell-uShift.x)*2.-1.);
  if(uPat==9){float z=sin(q.x*PI*.5)*.6;return dome(fract(q.y+z)*2.-1.);}
  if(uPat==10){float n=vnoise(q)*.65+vnoise(q*2.17+3.)*.35;return smoothstep(.3,.75,n);}
  if(uPat==11){vec2 i=floor(q),f=fract(q);float m=8.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(float(x),float(y));vec2 c=o+.15+.7*vec2(hash(i+o),hash(i+o+5.3));m=min(m,dot(f-c,f-c));}return min(1.,m*2.2);}
  if(uPat==12){vec2 w=vec2(vnoise(q*.7),vnoise(q*.7+5.2))-.5;return smoothstep(.2,.8,vnoise(q+w*2.4));}
  if(uPat==13)return vnoise(q*3.)*.5+vnoise(q*7.3+11.)*.32+vnoise(q*16.1+23.)*.18;
  float z=q.y*.12;return dome(fract(q.x+sin(z*PI)*.5)*2.-1.);
}
bool mortar(vec2 p){if(uPat!=4||uGap<.001)return false;vec2 u=abs(fract(p/uCell+uShift)*2.-1.);return max(u.x,u.y)>1.-uGap;}
vec3 picture(vec2 d){vec2 sz=uFull*uK;vec2 uv=(d+sz*.5+uDrift)/sz;uv=1.-abs(mod(uv,2.)-1.);return texture2D(uImg,uv).rgb;}
vec2 bend(vec3 n,float ior){vec3 b=refract(vec3(0.,0.,-1.),n,1./ior);if(dot(b,b)<1e-4)b=vec3(0.,0.,-1.);return b.xy/max(.05,abs(b.z))*uDepth;}
void main(){
  vec2 pix=vec2(uTile.x+gl_FragCoord.x,uTile.y+uTile.z-gl_FragCoord.y);
  vec2 d=(pix-uFull*.5)*uK; // design units from the centre, y down
  float a=radians(uAngle);mat2 R=mat2(cos(a),-sin(a),sin(a),cos(a)),Rb=mat2(cos(a),sin(a),-sin(a),cos(a));
  vec2 p=R*d;
  vec3 c;
  if(mortar(p)){c=picture(d)*.22+vec3(.05);}
  else{
    float e=max(.08,uCell*.012);
    float hx=(height(p+vec2(e,0.))-height(p-vec2(e,0.)))/(2.*e)*uCell,hy=(height(p+vec2(0.,e))-height(p-vec2(0.,e)))/(2.*e)*uCell;
    vec2 g=vec2(-hx,-hy)*uRelief;
    if(uFrost>0.){g+=(vec2(vnoise(p*.8),vnoise(p*.8+9.1))-.5)*uFrost*1.6+(vec2(vnoise(p*2.7+3.),vnoise(p*2.7+17.))-.5)*uFrost*.9;}
    g=Rb*g;
    vec3 n=normalize(vec3(g.x,-g.y,1.));
    // frost also scatters: average a few taps round the bent point
    vec3 acc=vec3(0.);float wsum=0.;
    for(int k=0;k<7;k++){
      if(k>0&&uFrost<=0.)break;
      float fk=float(k),ang=fk*2.39996+hash(pix)*6.283,rad=uFrost*7.*sqrt(fk/7.);
      vec2 j=vec2(cos(ang),sin(ang))*rad;
      vec3 s;
      if(uDisp>.0001){s.r=picture(d+bend(n,1.5-uDisp)*vec2(1.,-1.)+j).r;s.g=picture(d+bend(n,1.5)*vec2(1.,-1.)+j).g;s.b=picture(d+bend(n,1.5+uDisp)*vec2(1.,-1.)+j).b;}
      else s=picture(d+bend(n,1.5)*vec2(1.,-1.)+j);
      acc+=s;wsum+=1.;
    }
    c=acc/wsum;
    // light on the surface: Fresnel sheen at grazing slopes, a glint from one side, shade in the grooves
    float slope=1.-n.z;
    c*=1.-uShade*smoothstep(0.,.55,slope);
    c=mix(c,vec3(1.),pow(clamp(slope*1.6,0.,1.),2.)*uSheen*.6);
    vec3 L=normalize(vec3(cos(radians(uLightA)),-sin(radians(uLightA)),1.3)),H=normalize(L+vec3(0.,0.,1.));
    c+=pow(max(dot(n,H),0.),70.)*uHi*1.4;
  }
  c=(c-.5)*uAdj.y+.5+uAdj.x;float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,uAdj.z);
  c=mix(c,c*uTint,uTintAmt);
  if(uTopOn>.5){vec4 t=texture2D(uTop,pix/uFull);c=mix(c,t.rgb,t.a);}
  c+=(hash(pix*.731+uTime)-.5)*uGrain*.09;
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`;
const cv = $('cv');
const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, alpha: false, premultipliedAlpha: false });
const status = m => $('st').textContent = m;
let prog, U = {}, texBack, texFront, MAXTEX = 4096, MAXRB = 4096;
if (!gl) status('This browser has WebGL turned off, so the glass cannot be drawn here.');
else {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const al = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
  for (const n of ['uImg', 'uTop', 'uFull', 'uTile', 'uK', 'uPat', 'uCell', 'uRelief', 'uDepth', 'uAngle', 'uDisp', 'uSheen', 'uHi', 'uLightA', 'uShade', 'uFrost', 'uGap', 'uSeed', 'uTopOn', 'uGrain', 'uTime', 'uTintAmt', 'uShift', 'uDrift', 'uTint', 'uAdj']) U[n] = gl.getUniformLocation(prog, n);
  MAXTEX = gl.getParameter(gl.MAX_TEXTURE_SIZE); MAXRB = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_VIEWPORT_DIMS)[0]);
  const mk = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  texBack = mk(); texFront = mk();
  gl.uniform1i(U.uImg, 0); gl.uniform1i(U.uTop, 1);
}
function upload(layers) {
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texBack); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, layers.back);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texFront); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layers.hasFront ? layers.front : new ImageData(1, 1));
  gl.activeTexture(gl.TEXTURE0); return layers.hasFront;
}

/* =================== animation: every motion is periodic in the loop, so loops repeat with no jump =================== */
function animState(t) {
  const A = S.anim, g = S.g, u = A.motion === 'still' ? 0 : (t / A.loop) % 1, n = A.cycles, ph = TAU * n * u, amt = A.amount;
  const o = { shift: [0, 0], drift: [0, 0], angle: g.angle, relief: g.relief, cell: g.cell };
  switch (A.motion) {
    case 'slide': if (PERIODIC.has(S.style)) { const k = Math.max(1, Math.round(amt * 6)) * n; o.shift = S.style === 'wave' ? [0, k * u] : [k * u, 0]; } else { const r = .4 + amt * 2.5; o.shift = [r * Math.cos(ph), r * Math.sin(ph)]; } break;
    case 'drift': { const r = 20 + amt * 140; o.drift = [r * Math.cos(ph), r * Math.sin(ph) * .7]; break; }
    case 'sweep': o.angle = g.angle + (6 + amt * 40) * Math.sin(ph); break;
    case 'breathe': o.relief = g.relief * (1 - amt * .5 + amt * .5 * Math.cos(ph)); break;
    case 'spin': o.angle = g.angle + 360 * n * u * (amt < .5 ? -1 : 1); break;
    case 'scale': o.cell = g.cell * Math.exp((.15 + amt * .6) * Math.sin(ph)); break;
  }
  return o;
}
// draw one tile of a W x H picture into the current framebuffer
function setUniforms(W, H, t) {
  const g = S.g, st = STYLE[S.style], a = animState(t), k = BASE / Math.max(W, H);
  gl.uniform2f(U.uFull, W, H); gl.uniform1f(U.uK, k); gl.uniform1i(U.uPat, st.pat);
  gl.uniform1f(U.uCell, a.cell); gl.uniform1f(U.uRelief, a.relief); gl.uniform1f(U.uDepth, g.depth); gl.uniform1f(U.uAngle, a.angle);
  gl.uniform1f(U.uDisp, g.disp); gl.uniform1f(U.uSheen, g.sheen); gl.uniform1f(U.uHi, g.hi); gl.uniform1f(U.uLightA, g.lightA); gl.uniform1f(U.uShade, g.shade);
  gl.uniform1f(U.uFrost, g.frost); gl.uniform1f(U.uGap, g.gap); gl.uniform1f(U.uSeed, S.seed % 97); gl.uniform1f(U.uGrain, S.grain); gl.uniform1f(U.uTime, (t * 7.13) % 50);
  const tc = hex3(g.tint); gl.uniform3f(U.uTint, ...tc); gl.uniform1f(U.uTintAmt, g.tintAmt);
  gl.uniform2f(U.uShift, ...a.shift); gl.uniform2f(U.uDrift, ...a.drift); gl.uniform3f(U.uAdj, S.img.bright, S.img.contrast, S.img.sat);
}
const hex3 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/* =================== preview =================== */
let srcDirty = true, topOn = false, prevW = 0, prevH = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, T = 0, lastNow = performance.now(), needDraw = true, recording = null;
function previewSize() {
  const fr = $('frame').getBoundingClientRect(), r = fmtRatio(), dpr = Math.min(2, devicePixelRatio || 1);
  let w = fr.width, h = w / r; if (h > fr.height) { h = fr.height; w = h * r; }
  cv.style.width = Math.round(w) + 'px'; cv.style.height = Math.round(h) + 'px';
  const long = Math.min(1800, Math.round(Math.max(w, h) * dpr)); return docSize(long);
}
function drawPreview() {
  if (!gl) return;
  const [W, H] = recording ? recording.size : previewSize();
  if (W !== prevW || H !== prevH) { cv.width = W; cv.height = H; prevW = W; prevH = H; srcDirty = true; }
  if (srcDirty) { topOn = upload(composeLayers(W, H)); srcDirty = false; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  setUniforms(W, H, T); gl.uniform3f(U.uTile, 0, 0, H); gl.uniform1f(U.uTopOn, topOn ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function frame(now) {
  const dt = Math.min(.1, (now - lastNow) / 1000); lastNow = now;
  const moving = S.anim.motion !== 'still';
  if (recording) { T = (now - recording.t0) / 1000; needDraw = true; }
  else if (playing && moving) { T += dt; needDraw = true; }
  if (needDraw || srcDirty) { drawPreview(); needDraw = false; }
  if (recording && recording.tick) recording.tick(T);
  requestAnimationFrame(frame);
}
new ResizeObserver(() => { needDraw = true; }).observe($('frame'));
const render = () => { srcDirty = true; needDraw = true; };
const redraw = () => { needDraw = true; };

/* =================== export: PNG, rendered tile by tile at full size =================== */
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAXPIX = isIOS ? 16.7e6 : 268e6;
function exportSizes() {
  const list = [[1500, 'Small'], [2400, 'Medium'], [3600, 'Large'], [5000, 'Print'], [6000, 'Poster'], [8000, 'Huge']], r = fmtRatio();
  return list.map(([L, n]) => { let [w, h] = docSize(L); const big = w * h > MAXPIX; if (big) { const k = Math.sqrt(MAXPIX / (w * h)); w = Math.floor(w * k); h = Math.floor(h * k); } return { w, h, label: `${n} · ${w} × ${h}${big ? ' (device limit)' : ''}` }; }).filter((s, i, a) => a.findIndex(o => o.w === s.w) === i);
}
function fillSizes() {
  const keep = $('size').value; $('size').innerHTML = exportSizes().map((s, i) => `<option value="${s.w}x${s.h}">${s.label}</option>`).join(''); if ([...$('size').options].some(o => o.value === keep)) $('size').value = keep; else $('size').selectedIndex = 2;
  const vk = $('vsize').value, vs = [720, 1080, 2160].map(sh => { const r = fmtRatio(); let w, h; if (r >= 1) { h = sh; w = Math.round(sh * r / 2) * 2; } else { w = sh; h = Math.round(sh / r / 2) * 2; } return { w, h, label: `${sh === 2160 ? '4K' : sh + 'p'} · ${w} × ${h}` }; });
  $('vsize').innerHTML = vs.map(s => `<option value="${s.w}x${s.h}">${s.label}</option>`).join(''); if ([...$('vsize').options].some(o => o.value === vk)) $('vsize').value = vk; else $('vsize').selectedIndex = 1;
}
function busy(b, on, label) { if (on) { b.dataset.label ??= b.textContent; b.textContent = label; b.classList.add('busy'); b.disabled = true; } else { b.textContent = b.dataset.label; b.classList.remove('busy'); b.disabled = false; b.style.removeProperty('--p'); } }
let exporting = false;
async function doExport() {
  if (exporting || !gl) return; exporting = true; const btn = $('dl');
  const [W, H] = $('size').value.split('x').map(Number);
  busy(btn, true, 'Rendering…'); status(`Rendering ${W} × ${H}…`);
  await new Promise(r => setTimeout(r, 30));
  try {
    // the picture is drawn at the export size (up to what the GPU takes as one texture), then the glass tile by tile
    const sl = Math.min(Math.max(W, H), MAXTEX, 8192), [sw, sh] = Math.max(W, H) === sl ? [W, H] : docSize(sl);
    const on = upload(composeLayers(sw, sh));
    const out = document.createElement('canvas'); out.width = W; out.height = H; const octx = out.getContext('2d');
    const TS = Math.min(1024, MAXRB), fb = gl.createFramebuffer(), tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TS, TS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texBack);
    setUniforms(W, H, T); gl.uniform1f(U.uTopOn, on ? 1 : 0);
    const px = new Uint8Array(TS * TS * 4), nx = Math.ceil(W / TS), ny = Math.ceil(H / TS); let done = 0;
    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
      const x0 = tx * TS, y0 = ty * TS, w = Math.min(TS, W - x0), h = Math.min(TS, H - y0);
      gl.viewport(0, 0, w, h); gl.uniform3f(U.uTile, x0, y0, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const img = new ImageData(w, h); for (let r = 0; r < h; r++) img.data.set(px.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4);
      octx.putImageData(img, x0, y0);
      if (++done % 4 === 0) { btn.style.setProperty('--p', Math.round(done / (nx * ny) * 100) + '%'); btn.textContent = `Rendering ${Math.round(done / (nx * ny) * 100)}%`; await new Promise(r => setTimeout(r, 0)); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
    srcDirty = true; needDraw = true;
    btn.textContent = 'Saving…'; status('Encoding the PNG…');
    const blob = await new Promise(r => out.toBlob(r, 'image/png')); if (!blob) throw new Error('The browser could not encode an image this large. Try a smaller size.');
    out.width = out.height = 1;
    await offer(await withDpi(blob, 300), `glass-${S.style}-${W}x${H}.png`);
  } catch (e) { status(e.message || 'Could not export.'); srcDirty = true; }
  busy(btn, false); exporting = false;
}
$('dl').onclick = doExport;

/* =================== export: video, recorded in real time at the chosen size =================== */
$('vid').onclick = () => {
  if (recording || !gl) return;
  if (!window.MediaRecorder || !cv.captureStream) { status('Video recording is not supported in this browser.'); return; }
  if (S.anim.motion === 'still') { S.anim.motion = 'slide'; syncUI(); commit(); }
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'], mime = types.find(x => MediaRecorder.isTypeSupported(x)) || '';
  const ext = mime.includes('mp4') ? 'mp4' : 'webm', L = S.anim.loop, v = $('vlen').value, dur = v === 'loop' ? L : v === '2' ? L * 2 : Math.max(L, Math.round(+v / L) * L);
  const [W, H] = $('vsize').value.split('x').map(Number);
  const chunks = [], rec = new MediaRecorder(cv.captureStream(30), { mimeType: mime || undefined, videoBitsPerSecond: W * H > 4e6 ? 45e6 : 20e6 });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const btn = $('vid'); busy(btn, true, 'Recording…'); $('dl').disabled = true;
  rec.onstop = () => { const b = new Blob(chunks, { type: mime || 'video/webm' }); recording = null; T = 0; needDraw = true; busy(btn, false); $('dl').disabled = false; offer(b, `glass-${S.style}-${W}x${H}.${ext}`); };
  recording = { size: [W, H], t0: performance.now(), tick: t => { btn.style.setProperty('--p', Math.min(100, t / dur * 100).toFixed(1) + '%'); btn.textContent = `Recording ${Math.min(t, dur).toFixed(0)} / ${dur.toFixed(0)} s`; if (t >= dur && rec.state === 'recording') { recording.tick = null; rec.stop(); } } };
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
  const mb = (blob.size / 1048576).toFixed(1), c = document.createElement('div'); c.id = 'shareCard'; c.className = 'glass'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Save your file');
  c.innerHTML = `<div class="sc-t">${isVid ? 'Video' : 'Image'} ready <span>${mb} MB</span></div><div class="sc-b"><button class="pri" id="scPhotos">Save to Photos</button><button id="scFile">Save as file</button><button id="scX" aria-label="Close">✕</button></div><p class="sc-h">${canFiles ? `In the share sheet, tap <b>Save ${isVid ? 'Video' : 'Image'}</b>.` : 'Opens it: press and hold, then tap <b>Save to Photos</b>.'}</p>`;
  document.body.appendChild(c);
  const viewer = () => { const url = URL.createObjectURL(blob), v = document.createElement('div'); v.id = 'photoView'; v.innerHTML = `<p>Press and hold, then tap <b>Save to Photos</b>.</p>${isVid ? `<video src="${url}" controls playsinline loop style="max-width:100%;max-height:70vh"></video>` : `<img alt="Your image" src="${url}">`}<button id="pvX">Done</button>`; document.body.appendChild(v); v.querySelector('#pvX').onclick = () => { v.remove(); URL.revokeObjectURL(url); }; };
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
  glassRows: [['g.cell', 'Cell size', 6, 240, 1, fmtN(0)], ['g.relief', 'Relief', 0, 2.5, .01, fmtN(2)], ['g.depth', 'Depth', 0, 300, 1, fmtN(0)], ['g.angle', 'Angle', -90, 90, 1, fmtN(0, '°')], ['g.disp', 'Dispersion', 0, .5, .005, fmtN(2)], ['g.sheen', 'Sheen', 0, 1, .01, pct], ['g.hi', 'Highlight', 0, 1, .01, pct], ['g.lightA', 'Light angle', 0, 360, 1, fmtN(0, '°')], ['g.shade', 'Edge shade', 0, 1, .01, pct], ['g.frost', 'Frost', 0, 1, .01, pct], ['g.gap', 'Mortar', 0, .25, .005, pct, 'block'], ['grain', 'Grain', 0, 1, .01, pct]],
  tintRows: [['g.tintAmt', 'Tint strength', 0, 1, .01, pct]],
  animRows: [['anim.amount', 'Amount', 0, 1, .01, pct], ['anim.loop', 'Loop length', 2, 20, .5, fmtN(1, ' s')]],
  imgRows: [['img.zoom', 'Zoom', .5, 3, .01, pct], ['img.x', 'Move across', -.6, .6, .005, pct], ['img.y', 'Move down', -.6, .6, .005, pct], ['img.bright', 'Brightness', -.5, .5, .01, pct], ['img.contrast', 'Contrast', .3, 2.5, .01, pct], ['img.sat', 'Saturation', 0, 2, .01, pct]],
  txtRows: [['txt.size', 'Size', .03, .6, .002, pct], ['txt.track', 'Letter spacing', -.1, .5, .005, fmtN(2)], ['txt.lead', 'Line height', .7, 1.6, .01, fmtN(2)], ['txt.x', 'Across', 0, 1, .002, pct], ['txt.y', 'Down', 0, 1, .002, pct], ['txt.rot', 'Rotate', -90, 90, 1, fmtN(0, '°')]],
};
const SRC_KEYS = /^(img\.(zoom|x|y|fit)|txt\.|fmt)/;
const FMTS = {};
for (const [box, rows] of Object.entries(ROWS)) $(box).innerHTML = rows.map(([k, l, mn, mx, st, f, tag]) => { FMTS[k] = f; const id = 'r-' + k.replace('.', '-'); return `<div class="row"${tag ? ` data-tag="${tag}"` : ''}><label for="${id}">${l}</label><input type="range" id="${id}" data-k="${k}" min="${mn}" max="${mx}" step="${st}"><output></output></div>`; }).join('');
$('font').innerHTML = FONTS.map(([f]) => `<option value="${f}">${f}</option>`).join('');
$('fmt').innerHTML = FORMATS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
$('styles').innerHTML = STYLES.map(s => `<button data-style="${s.id}" aria-label="${s.name} glass"><i id="th-${s.id}"></i><span>${s.name}</span></button>`).join('');
$('samples').innerHTML = SAMPLES.map(s => { const bg = s.stripes ? `linear-gradient(90deg,${s.stripes.join(',')})` : `radial-gradient(circle at 30% 30%,${s.blobs[0][0]},transparent 60%),radial-gradient(circle at 70% 70%,${s.blobs[1][0]},${s.bg} 70%)`; return `<button class="grad" data-smp="${s.id}" title="${s.name}" aria-label="${s.name} sample" style="background:${bg};--c:${bg}"></button>`; }).join('');
$('tints').innerHTML = TINTS.map(([n, c]) => `<button data-tint="${c}" title="${n}" aria-label="${n} tint" style="background:${c};--c:${c}"></button>`).join('');
$('tcol').innerHTML = TCOLS.map(([n, c]) => `<button data-tc="${c}" title="${n}" aria-label="${n} text" style="background:${c};--c:${c}"></button>`).join('');
const ANIM_NOTES = { still: 'The glass holds still.', slide: 'The glass slides across the picture.', drift: 'The picture drifts in a slow circle behind the glass.', sweep: 'The glass swings back and forth.', breathe: 'The relief swells and flattens.', spin: 'The glass turns a full circle each cycle. Amount below half turns it the other way.', scale: 'The pattern grows and shrinks.' };
function syncUI() {
  document.querySelectorAll('#panel input[type=range][data-k]').forEach(el => { const v = getP(el.dataset.k); if (+el.value !== v) el.value = v; const o = el.closest('.row').querySelector('output'); if (o) o.textContent = FMTS[el.dataset.k](v); });
  document.querySelectorAll('#panel input[type=checkbox][data-k]').forEach(el => el.checked = !!getP(el.dataset.k));
  document.querySelectorAll('#panel select[data-k]').forEach(el => el.value = getP(el.dataset.k));
  document.querySelectorAll('.seg[data-k]').forEach(sg => { const v = String(getP(sg.dataset.k)); sg.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); }); });
  document.querySelectorAll('[data-tag="block"]').forEach(e => e.hidden = S.style !== 'block');
  $('styles').querySelectorAll('button').forEach(b => { const on = b.dataset.style === S.style; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('samples').querySelectorAll('button').forEach(b => b.classList.toggle('on', !IMG && b.dataset.smp === S.img.sample));
  $('tints').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tint === S.g.tint)); $('tintPick').value = S.g.tint;
  $('tcol').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tc === S.txt.color)); $('tcolPick').value = S.txt.color;
  $('txt').value = S.txt.text; $('styleName').textContent = STYLE[S.style].name; $('imgName').textContent = IMG ? imgName : (SAMPLES.find(s => s.id === S.img.sample) || SAMPLES[0]).name;
  $('animName').textContent = S.anim.motion === 'still' ? 'Still' : S.anim.motion[0].toUpperCase() + S.anim.motion.slice(1);
  $('animNote').textContent = ANIM_NOTES[S.anim.motion];
  $('play').textContent = playing ? 'Pause' : 'Play'; $('play').setAttribute('aria-pressed', !playing);
  fillSizes(); render();
}
const panel = $('panel');
panel.addEventListener('input', e => {
  const el = e.target;
  if (el.matches('input[type=range][data-k]')) { const k = el.dataset.k; setP(k, +el.value); el.closest('.row').querySelector('output').textContent = FMTS[k](+el.value); if (SRC_KEYS.test(k)) render(); else redraw(); return; }
  if (el.id === 'txt') { S.txt.text = el.value; render(); return; }
  if (el.id === 'tintPick') { S.g.tint = el.value; if (!S.g.tintAmt) S.g.tintAmt = .5; syncUI(); return; }
  if (el.id === 'tcolPick') { S.txt.color = el.value; syncUI(); return; }
});
panel.addEventListener('change', e => {
  const el = e.target;
  if (el.matches('input[type=checkbox][data-k]')) { setP(el.dataset.k, el.checked); syncUI(); }
  else if (el.matches('select[data-k]')) { setP(el.dataset.k, el.value); syncUI(); if (el.dataset.k === 'txt.font') document.fonts.load(fontCSS(S.txt.font, 40)).then(render); }
  commit();
});
$('txt').addEventListener('blur', commit);
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const sg = b.closest('.seg[data-k]');
  if (sg) { const k = sg.dataset.k, v = k === 'anim.cycles' ? +b.dataset.v : b.dataset.v; setP(k, v); if (k === 'anim.motion' && v !== 'still' && !playing) playing = true; syncUI(); commit(); return; }
  if (b.dataset.style) { applyStyle(b.dataset.style); return; }
  if (b.dataset.smp) { IMG = null; S.img.sample = b.dataset.smp; syncUI(); commit(); return; }
  if (b.dataset.tint) { S.g.tint = b.dataset.tint; S.g.tintAmt = b.dataset.tint === '#ffffff' ? 0 : Math.max(S.g.tintAmt, .55); syncUI(); commit(); return; }
  if (b.dataset.tc) { S.txt.color = b.dataset.tc; syncUI(); commit(); return; }
});
function applyStyle(id, reset) {
  const st = STYLE[id], d = DEF().g, prevFrost = STYLE[S.style].frost; S.style = id;
  // styles that bring their own frost (Frosted) hand it back when you leave them
  Object.assign(S.g, { cell: st.cell, relief: st.relief, depth: st.depth, frost: st.frost ?? (reset || prevFrost !== undefined ? 0 : S.g.frost), gap: st.gap ?? S.g.gap });
  if (reset) Object.assign(S.g, { angle: d.angle, disp: d.disp, sheen: d.sheen, hi: d.hi, shade: d.shade, lightA: d.lightA });
  syncUI(); commit(); status(st.name + ' glass.');
}
$('play').onclick = () => { playing = !playing; if (playing && S.anim.motion === 'still') S.anim.motion = 'slide'; syncUI(); commit(); };
$('reseed').onclick = () => { S.seed = (S.seed * 48271 + 11) % 2147483647 % 997; redraw(); commit(); status('A new variation of the pattern.'); };
$('resetGlass').onclick = () => applyStyle(S.style, true);
$('open2').onclick = () => $('file').click();
$('file').onchange = e => { loadImage(e.target.files[0]); e.target.value = ''; };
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
// drag on the picture moves the text, or the image when the text is hidden
let drag = null;
cv.addEventListener('pointerdown', e => {
  const r = cv.getBoundingClientRect(), useTxt = S.txt.show && S.txt.text.trim();
  drag = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, useTxt, a: useTxt ? [S.txt.x, S.txt.y] : [S.img.x, S.img.y] }; cv.setPointerCapture(e.pointerId); cv.classList.add('drag');
});
cv.addEventListener('pointermove', e => {
  if (!drag) return; const dx = (e.clientX - drag.x) / drag.w, dy = (e.clientY - drag.y) / drag.h;
  if (drag.useTxt) { S.txt.x = clamp(drag.a[0] + dx, 0, 1); S.txt.y = clamp(drag.a[1] + dy, 0, 1); } else { S.img.x = clamp(drag.a[0] + dx, -.6, .6); S.img.y = clamp(drag.a[1] + dy, -.6, .6); }
  render();
});
const endDrag = () => { if (!drag) return; drag = null; cv.classList.remove('drag'); syncUI(); commit(); };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
// drop and paste
let dragDepth = 0;
const hasFile = e => [...(e.dataTransfer?.items || [])].some(i => i.kind === 'file');
document.addEventListener('dragenter', e => { if (hasFile(e)) { dragDepth++; $('drop').classList.add('on'); } });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').classList.remove('on'); } });
document.addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
document.addEventListener('drop', e => { dragDepth = 0; $('drop').classList.remove('on'); const f = [...(e.dataTransfer?.files || [])].find(f => /^image\//.test(f.type)); if (f) { e.preventDefault(); loadImage(f); } });
document.addEventListener('paste', e => { if (e.target.matches('textarea,input')) return; const it = [...(e.clipboardData?.items || [])].find(i => /^image\//.test(i.type)); if (it) { e.preventDefault(); loadImage(it.getAsFile()); } });

/* =================== style thumbnails, drawn by the same shader =================== */
function makeThumbs() {
  if (!gl) return; const W = 120, H = 150, save = S, ids = STYLES.map(s => s.id); let i = 0;
  const thumbSrc = { back: document.createElement('canvas'), front: null, hasFront: false }; thumbSrc.back.width = W; thumbSrc.back.height = H;
  const c2 = thumbSrc.back.getContext('2d'); drawSample(c2, W, H, SAMPLES[5]);
  const step = () => {
    if (i >= ids.length || recording || exporting) { srcDirty = true; needDraw = true; return; }
    const id = ids[i++], st = STYLE[id];
    S = merge(DEF(), { style: id, g: { cell: st.cell, relief: st.relief, depth: st.depth, frost: st.frost || 0, gap: st.gap ?? .05 }, grain: 0, img: { bright: 0, contrast: 1, sat: 1 } });
    upload(thumbSrc); gl.bindFramebuffer(gl.FRAMEBUFFER, null); const [pw, ph] = [cv.width, cv.height]; cv.width = W; cv.height = H; gl.viewport(0, 0, W, H);
    setUniforms(W, H, 0); gl.uniform3f(U.uTile, 0, 0, H); gl.uniform1f(U.uTopOn, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const url = cv.toDataURL('image/jpeg', .85); S = save; cv.width = pw; cv.height = ph; prevW = 0;
    const el = $('th-' + id); if (el) el.style.backgroundImage = `url(${url})`;
    srcDirty = true; drawPreview(); setTimeout(step, 16);
  };
  step();
}

/* =================== bar sliders (as in Forme and Press) =================== */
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
syncUI(); updHist();
document.fonts.load(fontCSS(S.txt.font, 40)).then(render).catch(() => { });
document.fonts.ready.then(render);
requestAnimationFrame(frame);
setTimeout(makeThumbs, 300);
