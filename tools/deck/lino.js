// Linocut card generator. Two "blocks": spot colour (sky) and black key block.
// Knock-outs are real transparency (masks), so the paper of the page shows through.

const BLUE = '#2B43D3';
const INK = '#17130F';
const W = 400, H = 600;

function rng(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const f = (n) => (+n).toFixed(1);
const rad = (d) => d * Math.PI / 180;

// tapered gouge mark from A (thin) to B (blunt)
function wedge(x1, y1, x2, y2, w, fat) {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const k = fat === undefined ? 0.62 : fat;
  const mx = x1 + dx * k, my = y1 + dy * k;
  const hw = w / 2, he = hw * 0.6;
  return `M${f(x1)},${f(y1)} Q${f(mx + nx * hw)},${f(my + ny * hw)} ${f(x2 + nx * he)},${f(y2 + ny * he)} Q${f(x2 + ux * he * 1.3)},${f(y2 + uy * he * 1.3)} ${f(x2 - nx * he)},${f(y2 - ny * he)} Q${f(mx - nx * hw)},${f(my - ny * hw)} ${f(x1)},${f(y1)}Z`;
}

// lens-shaped mark, thin at both ends; w = half width in the middle
function lens(x1, y1, x2, y2, w) {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  return `M${f(x1)},${f(y1)} Q${f(mx + nx * w * 2)},${f(my + ny * w * 2)} ${f(x2)},${f(y2)} Q${f(mx - nx * w * 2)},${f(my - ny * w * 2)} ${f(x1)},${f(y1)}Z`;
}

function starPath(cx, cy, radii, r, rot, R) {
  const n = radii.length, pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + i * 2 * Math.PI / n;
    const jit = R ? (R() - 0.5) * 4 : 0;
    pts.push([cx + Math.cos(a) * (radii[i] + jit), cy + Math.sin(a) * (radii[i] + jit)]);
    const b = a + Math.PI / n;
    pts.push([cx + Math.cos(b) * r, cy + Math.sin(b) * r]);
  }
  return 'M' + pts.map(p => f(p[0]) + ',' + f(p[1])).join(' L') + 'Z';
}

function sparkle(cx, cy, R, rot) {
  const p = [], c = [];
  for (let i = 0; i < 4; i++) {
    const a = (rot || 0) + i * Math.PI / 2;
    p.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    const b = a + Math.PI / 4;
    c.push([cx + Math.cos(b) * R * 0.16, cy + Math.sin(b) * R * 0.16]);
  }
  let d = `M${f(p[0][0])},${f(p[0][1])}`;
  for (let i = 0; i < 4; i++) { const q = p[(i + 1) % 4]; d += ` Q${f(c[i][0])},${f(c[i][1])} ${f(q[0])},${f(q[1])}`; }
  return d + 'Z';
}

function drop(x, y, s) {
  // teardrop, point up
  return `M${f(x)},${f(y - s)} C${f(x + s * 0.2)},${f(y - s * 0.3)} ${f(x + s * 0.55)},${f(y)} ${f(x + s * 0.5)},${f(y + s * 0.35)} C${f(x + s * 0.45)},${f(y + s * 0.85)} ${f(x - s * 0.45)},${f(y + s * 0.85)} ${f(x - s * 0.5)},${f(y + s * 0.35)} C${f(x - s * 0.55)},${f(y)} ${f(x - s * 0.2)},${f(y - s * 0.3)} ${f(x)},${f(y - s)}Z`;
}

function filters(id, seed) {
  return `
<filter id="${id}-b" x="-6%" y="-6%" width="112%" height="112%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="${seed}" result="w1"/>
  <feDisplacementMap in="SourceGraphic" in2="w1" scale="7" xChannelSelector="R" yChannelSelector="G" result="d1"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.3" numOctaves="2" seed="${seed + 4}" result="w2"/>
  <feDisplacementMap in="d1" in2="w2" scale="2.6" xChannelSelector="G" yChannelSelector="R" result="d2"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed + 9}" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 15 -3.1" result="holes"/>
  <feComposite in="d2" in2="holes" operator="in" result="p"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.012 0.05" numOctaves="2" seed="${seed + 15}" result="m"/>
  <feColorMatrix in="m" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.9 0.6" result="dens"/>
  <feComposite in="p" in2="dens" operator="in"/>
</filter>
<filter id="${id}-k" x="-6%" y="-6%" width="112%" height="112%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="${seed + 21}" result="w1"/>
  <feDisplacementMap in="SourceGraphic" in2="w1" scale="6" xChannelSelector="R" yChannelSelector="G" result="d1"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.33" numOctaves="2" seed="${seed + 27}" result="w2"/>
  <feDisplacementMap in="d1" in2="w2" scale="2.2" xChannelSelector="G" yChannelSelector="R" result="d2"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed + 31}" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 16 -2.9" result="holes"/>
  <feComposite in="d2" in2="holes" operator="in"/>
</filter>`;
}

// ---------- shared pieces ----------
function roofTiles() {
  let kk = `<path d="${lens(26, 412, 374, 412, 0.8)}"/>`;
  for (let j = 0; j < 4; j++) {
    const y = 420 + j * 17;
    const off = j % 2 ? 14 : 0;
    for (let x = 20 - off; x < 380; x += 28) {
      kk += `<path d="M${x + 2},${y} a12,12 0 0 0 24,0" fill="none" stroke="#000" stroke-width="2.6" stroke-linecap="round"/>`;
    }
  }
  return kk;
}

function titleBand(title, size, spacing) {
  let kk = `<path d="${lens(34, 498, 366, 498, 0.9)}"/><path d="${lens(34, 504, 366, 504, 0.45)}"/>`;
  kk += `<text x="${200 + spacing / 2}" y="${556 - (44 - size) * 0.36}" text-anchor="middle" font-size="${size}" font-weight="700" letter-spacing="${spacing}" fill="#000">${title}</text>`;
  return kk;
}

function chimney(x, top, w) {
  // returns [blackShapes, blackKnockouts, blueKnockouts]
  const k = `<rect x="${x}" y="${top + 10}" width="${w}" height="${404 - top - 10}"/><rect x="${x - 6}" y="${top}" width="${w + 12}" height="13"/>`;
  let kk = '';
  const rows = Math.floor((400 - top - 18) / 16);
  for (let i = 0; i < rows; i++) {
    const y = top + 26 + i * 16;
    kk += `<path d="${lens(x + 4, y, x + w - 4, y, 0.6)}"/>`;
    const xs = i % 2 ? [x + w * 0.5] : [x + w * 0.28, x + w * 0.72];
    for (const xx of xs) kk += `<path d="${lens(xx, y - 13, xx, y - 2, 0.5)}"/>`;
  }
  const kb = `<rect x="${x - 10}" y="${top - 5}" width="${w + 20}" height="${410 - top}"/>`;
  return [k, kk, kb];
}

function numeralTab(num) {
  const w = 18 + num.length * 12;
  const k = `<rect x="${200 - w / 2}" y="14" width="${w}" height="30"/>`;
  const kk = `<text x="${200 + 1}" y="36" text-anchor="middle" font-size="17" font-weight="700" letter-spacing="2" fill="#000">${num}</text>`;
  const kb = `<rect x="${200 - w / 2 - 6}" y="10" width="${w + 12}" height="40"/>`;
  return [k, kk, kb];
}

function assemble(id, seed, kb, k, kk, opts) {
  opts = opts || {};
  return `<svg id="${id}" xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>${filters(id, seed)}${opts.defs || ''}
<mask id="${id}-mb" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><g fill="#000">${kb}</g></mask>
<mask id="${id}-mk" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><g fill="#000">${kk}</g></mask>
</defs>
<g filter="url(#${id}-b)" transform="translate(2,-2)"><g mask="url(#${id}-mb)"><rect x="20" y="20" width="360" height="${opts.blueH || 392}" fill="${BLUE}"/></g></g>
<g filter="url(#${id}-k)"><g mask="url(#${id}-mk)" fill="${INK}">${k}</g></g>
</svg>`;
}

// ---------- cats ----------
// back view, sitting. origin = bottom centre, y up is negative
const CAT_BACK = 'M-36,0 C-52,-4 -57,-28 -51,-46 C-46,-62 -36,-70 -31,-80 C-28,-86 -24,-88 -24,-91 C-34,-94 -40,-104 -38,-116 L-37,-152 L-14,-132 Q0,-137 14,-132 L37,-152 L38,-116 C40,-104 34,-94 24,-91 C24,-88 28,-86 31,-80 C36,-70 46,-62 51,-46 C57,-28 52,-4 36,0 Z';

function catBackDetails(R) {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const y = -76 + i * 11;
    const s = i % 2 ? 1 : -1;
    d += wedge(s * 1.5, y, s * (7 + R() * 3), y + 7 + R() * 2, 3.2);
  }
  d += lens(-21, -72, -30, -47, 1.3) + lens(21, -72, 30, -47, 1.3);
  d += lens(-43, -40, -29, -8, 1.5) + lens(43, -40, 29, -8, 1.5);
  d += wedge(-6, -123, -9, -113, 2.4) + wedge(6, -123, 9, -113, 2.4) + wedge(0, -125, 0, -114, 2.4);
  d += wedge(-31, -141, -27, -124, 3) + wedge(31, -141, 27, -124, 3);
  return d;
}

function whiskers() {
  let d = '';
  for (const s of [-1, 1]) {
    d += wedge(s * 63, -113, s * 41, -106, 2.2, 0.8);
    d += wedge(s * 67, -101, s * 42, -101, 2.2, 0.8);
    d += wedge(s * 62, -89, s * 41, -96, 2.2, 0.8);
  }
  return d;
}

// ---------- XVII The Star ----------
function cardStar(id) {
  const R = rng(17);
  const cx = 196, cy = 172;
  let kb = '', k = '', kk = '';
  kb += `<path d="${starPath(cx, cy, [98, 54, 92, 56, 98, 54, 92, 56], 21, -Math.PI / 2, R)}"/>`;
  const N = 40;
  for (let i = 0; i < N; i++) {
    const a = -Math.PI / 2 + (i + 0.5) * 2 * Math.PI / N + (R() - 0.5) * 0.05;
    const major = i % 5 === 2;
    const r0 = 114 + R() * 10 + (i % 2 ? 10 : 0);
    const r1 = major ? 196 + R() * 26 : 150 + R() * 34;
    const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
    const x0 = cx + Math.cos(a) * r0, y0 = cy + Math.sin(a) * r0;
    if (y1 > 392 || y0 > 392) continue;
    if (y1 < 58 && Math.abs(x1 - 200) < 52) continue;
    kb += `<path d="${wedge(x1, y1, x0, y0, major ? 7 : 5, 0.7)}"/>`;
  }
  const small = [[58, 66, 15], [340, 72, 18], [46, 214, 11], [352, 226, 13], [80, 300, 9], [356, 150, 8], [36, 134, 7]];
  for (const [x, y, r] of small) kb += `<path d="${sparkle(x, y, r, 0)}"/>`;
  for (let i = 0; i < 60; i++) {
    const x = 30 + R() * 340, y = 30 + R() * 350;
    const dd = Math.hypot(x - cx, y - cy);
    if (dd < 232) continue;
    const a = Math.atan2(y - cy, x - cx);
    const l = 3 + R() * 5;
    kb += `<path d="${lens(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.7)}"/>`;
  }
  // smoke
  kb += `<path d="M84,322 C70,300 100,290 92,268 C86,252 66,256 70,270" fill="none" stroke="#000" stroke-width="5.5" stroke-linecap="round"/>`;
  kb += `<path d="M100,302 C112,290 108,278 116,270" fill="none" stroke="#000" stroke-width="3.2" stroke-linecap="round"/>`;
  const catX = 268, catY = 403, S = 1.1;
  const TAIL = 'M38,-9 C64,-3 94,-4 99,-30 C102,-50 84,-58 78,-45';
  kb += `<g transform="translate(${catX},${catY}) scale(${S})"><path d="${CAT_BACK}" stroke="#000" stroke-width="7.5" stroke-linejoin="round"/><path d="${TAIL}" fill="none" stroke="#000" stroke-width="20" stroke-linecap="round"/><path d="${whiskers()}"/></g>`;
  const [ck, ckk, ckb] = chimney(62, 332, 44);
  kb += ckb; k += ck; kk += ckk;
  const [nk, nkk, nkb] = numeralTab('XVII');
  kb += nkb; k += nk; kk += nkk;

  k += `<rect x="20" y="400" width="360" height="180"/>`;
  k += `<g transform="translate(${catX},${catY}) scale(${S})"><path d="${CAT_BACK}"/><path d="${TAIL}" fill="none" stroke="${INK}" stroke-width="12.5" stroke-linecap="round"/></g>`;

  kk += roofTiles();
  kk += `<g transform="translate(${catX},${catY}) scale(${S})"><path d="${catBackDetails(R)}"/>`;
  kk += `<path d="${lens(62, -12, 64, 2, 0.8)}"/><path d="${lens(78, -11, 82, 2, 0.8)}"/><path d="${lens(90, -22, 104, -18, 0.8)}"/><path d="${lens(92, -38, 105, -42, 0.8)}"/></g>`;
  kk += titleBand('ЗВЕЗДА', 44, 7);
  return assemble(id, 5, kb, k, kk);
}

// ---------- XVIII The Moon ----------
// arched cat, side view, facing left. origin = bottom centre between paws
const CAT_ARCH = 'M-46,0 L-25,0 C-24,-18 -21,-34 -15,-46 C-3,-60 15,-60 23,-45 C25,-30 26,-14 26,0 L48,0 C52,-24 58,-44 56,-66 C52,-92 30,-112 4,-112 C-20,-112 -38,-100 -48,-86 L-50,-103 L-59,-87 L-69,-100 L-72,-80 C-82,-74 -86,-64 -80,-57 C-74,-51 -63,-50 -55,-54 C-49,-44 -47,-20 -46,0 Z';

function cardMoon(id) {
  const R = rng(18);
  const cx = 200, cy = 150;
  let kb = '', k = '', kk = '';
  // moon disc with craters left in blue
  kb += `<circle cx="${cx}" cy="${cy}" r="84"/>`;
  const craters = [[170, 120, 15, 13], [229, 132, 9, 8], [196, 180, 19, 15], [240, 186, 7, 6], [158, 170, 6, 7], [214, 98, 5, 4]];
  for (const [x, y, rx, ry] of craters) kb += `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff"/>`;
  // halo ring of dashes
  for (let i = 0; i < 30; i++) {
    const a = i * 2 * Math.PI / 30 + 0.1;
    const r = 104;
    const da = 0.07;
    const x1 = cx + Math.cos(a - da) * r, y1 = cy + Math.sin(a - da) * r;
    const x2 = cx + Math.cos(a + da) * r, y2 = cy + Math.sin(a + da) * r;
    if (y1 < 54 && Math.abs(x1 - 200) < 50) continue;
    kb += `<path d="${lens(x1, y1, x2, y2, 1.5)}"/>`;
  }
  // falling drops
  const drops = [[118, 262, 11], [158, 284, 9], [200, 266, 11], [242, 284, 9], [282, 262, 11], [92, 304, 8], [308, 304, 8], [200, 304, 8]];
  for (const [x, y, s] of drops) kb += `<path d="${drop(x, y, s)}"/>`;
  // stars
  for (const [x, y, r] of [[52, 70, 13], [348, 64, 12], [40, 190, 8], [362, 200, 10], [330, 130, 6], [70, 136, 6]]) kb += `<path d="${sparkle(x, y, r, 0)}"/>`;
  for (let i = 0; i < 40; i++) {
    const x = 30 + R() * 340, y = 30 + R() * 330;
    if (Math.hypot(x - cx, y - cy) < 122) continue;
    const l = 3 + R() * 4;
    kb += `<path d="${lens(x, y, x + l, y + (R() - 0.5) * 2, 0.7)}"/>`;
  }
  const [c1k, c1kk, c1kb] = chimney(40, 336, 40);
  const [c2k, c2kk, c2kb] = chimney(322, 322, 40);
  kb += c1kb + c2kb; k += c1k + c2k; kk += c1kk + c2kk;
  const [nk, nkk, nkb] = numeralTab('XVIII');
  kb += nkb; k += nk; kk += nkk;

  const catX = 204, catY = 403, S = 1.12;
  const TAIL = 'M50,-70 C58,-96 60,-120 70,-150';
  kb += `<g transform="translate(${catX},${catY}) scale(${S})"><path d="${CAT_ARCH}" stroke="#000" stroke-width="7.5" stroke-linejoin="round"/><path d="${TAIL}" fill="none" stroke="#000" stroke-width="27" stroke-linecap="round"/>`;
  // whiskers
  kb += `<path d="${wedge(-104, -70, -82, -66, 2.2, 0.8)}"/><path d="${wedge(-103, -58, -82, -61, 2.2, 0.8)}"/><path d="${wedge(-98, -47, -80, -56, 2.2, 0.8)}"/></g>`;

  k += `<rect x="20" y="400" width="360" height="180"/>`;
  k += `<g transform="translate(${catX},${catY}) scale(${S})"><path d="${CAT_ARCH}"/><path d="${TAIL}" fill="none" stroke="${INK}" stroke-width="15" stroke-linecap="round"/>`;
  // bristles on the tail
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const x = 51 + t * 18, y = -74 - t * 72;
    k += `<path d="${wedge(x + 17, y - 9, x + 3, y, 6, 0.8)}"/><path d="${wedge(x - 15, y - 13, x - 2, y, 6, 0.8)}"/>`;
  }
  k += `</g>`;

  kk += roofTiles();
  kk += `<g transform="translate(${catX},${catY}) scale(${S})">`;
  // fur along the arch
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const a = rad(200 + t * 140);
    const x = 6 + Math.cos(a) * 44, y = -66 + Math.sin(a) * 36;
    kk += `<path d="${wedge(x, y, x + Math.cos(a) * 9, y + Math.sin(a) * 9 , 3, 0.7)}"/>`;
  }
  // eye
  kk += `<path d="${lens(-76, -70, -66, -68, 1.6)}"/>`;
  // leg separations
  kk += `<path d="${lens(-36, -34, -35, -2, 0.7)}"/><path d="${lens(37, -36, 37, -2, 0.7)}"/>`;
  kk += `</g>`;
  kk += titleBand('ЛУНА', 44, 12);
  return assemble(id, 31, kb, k, kk);
}

// ---------- VI The Lovers ----------
function cardLovers(id) {
  const R = rng(6);
  const cx = 200, cy = 132;
  let kb = '', k = '', kk = '';
  // radiant disc
  kb += `<circle cx="${cx}" cy="${cy}" r="40"/>`;
  for (let i = 0; i < 28; i++) {
    const a = i * 2 * Math.PI / 28;
    const long = i % 2 === 0;
    const r0 = 52, r1 = long ? 112 + R() * 10 : 84 + R() * 8;
    const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
    if (y1 < 58 && Math.abs(x1 - 200) < 48) continue;
    kb += `<path d="${wedge(x1, y1, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, long ? 8 : 6, 0.72)}"/>`;
  }
  for (const [x, y, r] of [[54, 76, 13], [346, 76, 13], [44, 196, 9], [356, 196, 9], [84, 150, 6], [316, 150, 6]]) kb += `<path d="${sparkle(x, y, r, 0)}"/>`;
  for (let i = 0; i < 40; i++) {
    const x = 30 + R() * 340, y = 30 + R() * 250;
    if (Math.hypot(x - cx, y - cy) < 132) continue;
    const a = Math.atan2(y - cy, x - cx), l = 3 + R() * 4;
    kb += `<path d="${lens(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.7)}"/>`;
  }
  const [nk, nkk, nkb] = numeralTab('VI');
  kb += nkb; k += nk; kk += nkk;

  const y0 = 403, S = 1.0;
  const xl = 108, xr = 292;
  // tails forming a heart between the cats
  const TL = 'M140,398 C170,402 196,400 200,386 C172,372 156,340 170,322 C181,308 198,316 200,334';
  const TR = 'M260,398 C230,402 204,400 200,386 C228,372 244,340 230,322 C219,308 202,316 200,334';
  kb += `<g transform="translate(${xl},${y0}) rotate(4) scale(${S})"><path d="${CAT_BACK}" stroke="#000" stroke-width="7.5" stroke-linejoin="round"/><path d="${whiskers()}"/></g>`;
  kb += `<g transform="translate(${xr},${y0}) rotate(-4) scale(${S})"><path d="${CAT_BACK}" stroke="#000" stroke-width="7.5" stroke-linejoin="round"/><path d="${whiskers()}"/></g>`;
  kb += `<path d="${TL}" fill="none" stroke="#000" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/><path d="${TR}" fill="none" stroke="#000" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/>`;

  k += `<rect x="20" y="400" width="360" height="180"/>`;
  k += `<g transform="translate(${xl},${y0}) rotate(4) scale(${S})"><path d="${CAT_BACK}"/></g>`;
  k += `<g transform="translate(${xr},${y0}) rotate(-4) scale(${S})"><path d="${CAT_BACK}"/></g>`;
  k += `<path d="${TL}" fill="none" stroke="${INK}" stroke-width="11.5" stroke-linecap="round" stroke-linejoin="round"/><path d="${TR}" fill="none" stroke="${INK}" stroke-width="11.5" stroke-linecap="round" stroke-linejoin="round"/>`;

  kk += roofTiles();
  kk += `<g transform="translate(${xl},${y0}) rotate(4) scale(${S})"><path d="${catBackDetails(R)}"/></g>`;
  kk += `<g transform="translate(${xr},${y0}) rotate(-4) scale(${S})"><path d="${catBackDetails(R)}"/></g>`;
  // tail stripes
  for (const [x1, y1, x2, y2] of [[158, 352, 172, 346], [163, 334, 176, 334], [176, 314, 181, 327], [242, 352, 228, 346], [237, 334, 224, 334], [224, 314, 219, 327], [172, 372, 184, 362], [228, 372, 216, 362]]) kk += `<path d="${lens(x1, y1, x2, y2, 0.8)}"/>`;
  kk += titleBand('ВЛЮБЛЁННЫЕ', 30, 4);
  return assemble(id, 61, kb, k, kk);
}

// ---------- X Wheel of Fortune ----------
function cardWheel(id) {
  const R = rng(10);
  const cx = 200, cy = 212, r = 100;
  let kb = '', k = '', kk = '';
  const P = (deg, rr) => [cx + Math.cos(rad(deg)) * rr, cy + Math.sin(rad(deg)) * rr];
  // body ring: from neck (-88deg) back (counter-clockwise) to tail tip (-392deg)
  const t0 = -88, t1 = -384;
  const hw = (t) => {
    if (t > -250) return 25 + Math.sin((t0 - t) / 162 * Math.PI) * 4;
    if (t > -296) return 25 - (-250 - t) / 46 * 17;
    return 8 - (-296 - t) / 88 * 3.5;
  };
  const outer = [], inner = [];
  for (let t = t0; t >= t1; t -= 3) {
    outer.push(P(t, r + hw(t)));
    inner.push(P(t, r - hw(t)));
  }
  const tip = P(t1 - 3, r);
  const ring = 'M' + outer.map(p => f(p[0]) + ',' + f(p[1])).join(' L') + ` Q${f(tip[0])},${f(tip[1])} ` + inner.reverse().map(p => f(p[0]) + ',' + f(p[1])).join(' L') + 'Z';
  // head (seen from above): nose along the heading, ears swept back on both sides
  const th = -68;
  const [hx, hy] = P(th, r);
  const dir = th + 90; // heading
  const U = [Math.cos(rad(dir)), Math.sin(rad(dir))], V = [-U[1], U[0]];
  const L = (a, b) => [hx + U[0] * a + V[0] * b, hy + U[1] * a + V[1] * b];
  const head = `<ellipse cx="${f(hx)}" cy="${f(hy)}" rx="27" ry="32" transform="rotate(${dir} ${f(hx)} ${f(hy)})"/>`;
  const ear = (side) => {
    const b1 = L(-2, side * 30), b2 = L(-25, side * 12), tp = L(-30, side * 44);
    return `M${f(b1[0])},${f(b1[1])} L${f(tp[0])},${f(tp[1])} L${f(b2[0])},${f(b2[1])}Z`;
  };
  const paw = (deg, rr, len, w) => {
    const [x, y] = P(deg, rr);
    const a = rad(deg + 90);
    return `<path d="${lens(x - Math.cos(a) * len / 2, y - Math.sin(a) * len / 2, x + Math.cos(a) * len / 2, y + Math.sin(a) * len / 2, w)}"/>`;
  };
  const reach = `<path d="${lens(L(18, 14)[0], L(18, 14)[1], L(54, 20)[0], L(54, 20)[1], 4.5)}"/>`;
  const shapes = `<path d="${ring}"/>${head}<path d="${ear(-1)}"/><path d="${ear(1)}"/>${reach}${paw(-236, r + 31, 30, 5)}${paw(-240, r - 30, 28, 5)}`;

  kb += `<g stroke="#000" stroke-width="7.5" stroke-linejoin="round">${shapes}</g>`;
  // wheel in the centre
  kb += `<circle cx="${cx}" cy="${cy}" r="40" fill="none" stroke="#000" stroke-width="6"/>`;
  kb += `<circle cx="${cx}" cy="${cy}" r="9"/>`;
  for (let i = 0; i < 8; i++) {
    const a = i * 45 + 22.5;
    const [x1, y1] = P(a, 37), [x2, y2] = P(a, 12);
    kb += `<path d="${wedge(x1, y1, x2, y2, 6, 0.4)}"/>`;
  }
  // whiskers
  for (const sd of [-1, 1]) for (const o of [-10, 0, 10]) {
    const p1 = L(30 + o, sd * 50), p2 = L(16 + o * 0.3, sd * 22);
    kb += `<path d="${wedge(p1[0], p1[1], p2[0], p2[1], 2.2, 0.8)}"/>`;
  }
  // corner sparkles + speed marks
  for (const [x, y, rr] of [[52, 68, 14], [348, 68, 12], [48, 352, 11], [352, 356, 13]]) kb += `<path d="${sparkle(x, y, rr, 0)}"/>`;
  for (let i = 0; i < 18; i++) {
    const a = i * 20 + 6;
    const rr = 150 + R() * 6;
    const [x1, y1] = P(a, rr), [x2, y2] = P(a + 7, rr);
    if (y1 > 392 || y2 > 392 || x1 < 28 || x1 > 372 || x2 < 28 || x2 > 372 || (y1 < 56 && Math.abs(x1 - 200) < 46)) continue;
    kb += `<path d="${lens(x1, y1, x2, y2, 1.4)}"/>`;
  }
  const [nk, nkk, nkb] = numeralTab('X');
  kb += nkb; k += nk; kk += nkk;

  k += `<rect x="20" y="400" width="360" height="180"/>`;
  k += shapes;

  // stripes across the body
  for (let t = -112; t >= -246; t -= 13) {
    const w = hw(t);
    const [x1, y1] = P(t + 2, r + w - 1), [x2, y2] = P(t - 2, r + w * 0.15);
    kk += `<path d="${wedge(x1, y1, x2, y2, 4.4, 0.5)}"/>`;
    const [x3, y3] = P(t - 5, r - w + 1), [x4, y4] = P(t - 8, r - w * 0.25);
    kk += `<path d="${wedge(x3, y3, x4, y4, 3.4, 0.5)}"/>`;
  }
  for (let t = -300; t >= -376; t -= 15) {
    const w = hw(t);
    const [x1, y1] = P(t, r + w), [x2, y2] = P(t - 3, r - w);
    kk += `<path d="${lens(x1, y1, x2, y2, 1.1)}"/>`;
  }
  // eyes and ear notches
  for (const sd of [-1, 1]) {
    const p1 = L(12, sd * 8), p2 = L(8, sd * 20);
    kk += `<path d="${lens(p1[0], p1[1], p2[0], p2[1], 1.7)}"/>`;
    const c = L(-25, sd * 35), d = L(-12, sd * 24);
    kk += `<path d="${wedge(c[0], c[1], d[0], d[1], 2.6)}"/>`;
  }
  { const p1 = L(24, -3), p2 = L(24, 3); kk += `<path d="${lens(p1[0], p1[1], p2[0], p2[1], 1.2)}"/>`; }
  // neck line
  
  kk += roofTiles();
  kk += titleBand('КОЛЕСО ФОРТУНЫ', 25, 2.5);
  return assemble(id, 101, kb, k, kk);
}

// ---------- card back ----------
function cardBack(id) {
  const R = rng(99);
  let kk = '';
  // double frame
  kk += `<rect x="34" y="34" width="332" height="532" fill="none" stroke="#000" stroke-width="3"/>`;
  kk += `<rect x="42" y="42" width="316" height="516" fill="none" stroke="#000" stroke-width="1.4"/>`;
  // lattice of sparkles
  for (let j = 0; j < 13; j++) {
    for (let i = 0; i < 7; i++) {
      const x = 68 + i * 44 + (j % 2 ? 22 : 0);
      const y = 72 + j * 38;
      if (x > 340) continue;
      if (Math.hypot(x - 200, (y - 300) * 0.8) < 82) continue;
      const big = (i + j) % 3 === 0;
      kk += `<path d="${sparkle(x, y, big ? 11 : 6, 0)}"/>`;
    }
  }
  // medallion
  kk += `<ellipse cx="200" cy="300" rx="64" ry="82"/>`;
  kk += `<ellipse cx="200" cy="300" rx="72" ry="90" fill="none" stroke="#000" stroke-width="2"/>`;
  // sitting cat stays black inside the medallion
  kk += `<g fill="#fff" transform="translate(200,362) scale(0.74)"><path d="${CAT_BACK}"/><path d="M36,-9 C60,-3 78,-8 80,-28" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/></g>`;
  kk += `<g fill="#fff"><path d="${sparkle(200, 238, 8, 0)}"/></g>`;
  const k = `<rect x="20" y="20" width="360" height="560"/>`;
  return `<svg id="${id}" xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>${filters(id, 77)}
<mask id="${id}-mk" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><g fill="#000">${kk}</g></mask>
</defs>
<g filter="url(#${id}-k)"><g mask="url(#${id}-mk)" fill="${INK}">${k}</g></g>
</svg>`;
}


// ---------- small two-colour stamps for list rows ----------
function iconFilters(id, seed) {
  const one = (suffix, sd) => `
<filter id="${id}-${suffix}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="${sd}" result="w1"/>
  <feDisplacementMap in="SourceGraphic" in2="w1" scale="4" xChannelSelector="R" yChannelSelector="G" result="d1"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="${sd + 3}" result="w2"/>
  <feDisplacementMap in="d1" in2="w2" scale="1.4" xChannelSelector="G" yChannelSelector="R" result="d2"/>
  <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="2" seed="${sd + 7}" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 16 -2.7" result="holes"/>
  <feComposite in="d2" in2="holes" operator="in"/>
</filter>`;
  return one('b', seed) + one('k', seed + 20);
}
function icon(id, seed, blue, black) {
  return `<svg id="${id}" xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
<defs>${iconFilters(id, seed)}</defs>
<g filter="url(#${id}-b)" transform="translate(0.8,-0.8)" fill="${BLUE}">${blue}</g>
<g filter="url(#${id}-k)" fill="${INK}">${black}</g>
</svg>`;
}
function icons() {
  let h = '';
  // yes / no: two halves of one coin
  h += icon('ic-yesno', 3,
    `<path d="M53.5,10 A40,40 0 0 1 53.5,90 Z"/>`,
    `<path d="M46.5,10 A40,40 0 0 0 46.5,90 Z"/>`);
  // compatibility: two discs, the overlap is left as paper
  h += `<svg id="ic-pair" xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
<defs>${iconFilters('ic-pair', 9)}
<mask id="ic-pair-m1" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="#fff"/><circle cx="65" cy="50" r="29" fill="#000"/></mask>
<mask id="ic-pair-m2" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="#fff"/><circle cx="35" cy="50" r="29" fill="#000"/></mask>
</defs>
<g filter="url(#ic-pair-b)" transform="translate(0.8,-0.8)"><g mask="url(#ic-pair-m2)"><circle cx="65" cy="50" r="29" fill="${BLUE}"/></g></g>
<g filter="url(#ic-pair-k)"><g mask="url(#ic-pair-m1)"><circle cx="35" cy="50" r="29" fill="${INK}"/></g></g>
</svg>`;
  // matrix: two squares making an eight-point figure
  h += icon('ic-matrix', 15,
    `<circle cx="50" cy="50" r="9"/>`,
    `<rect x="22" y="22" width="56" height="56" fill="none" stroke="${INK}" stroke-width="6.5"/><rect x="22" y="22" width="56" height="56" fill="none" stroke="${INK}" stroke-width="6.5" transform="rotate(45 50 50)"/>`);
  // portrait: cameo with the cat
  h += `<svg id="ic-portrait" xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
<defs>${iconFilters('ic-portrait', 21)}
<mask id="ic-portrait-m" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="#fff"/><g fill="#000" transform="translate(50,84) scale(0.44)"><path d="${CAT_BACK}"/></g></mask>
</defs>
<g filter="url(#ic-portrait-b)" transform="translate(0.8,-0.8)"><g mask="url(#ic-portrait-m)"><ellipse cx="50" cy="50" rx="33" ry="42" fill="${BLUE}"/></g></g>
<g filter="url(#ic-portrait-k)"><ellipse cx="50" cy="50" rx="39" ry="47" fill="none" stroke="${INK}" stroke-width="4.5"/></g>
</svg>`;
  // week: a calendar leaf with a seven
  h += icon('ic-week', 27,
    `<path d="M34,46 L67,46 L49,82" fill="none" stroke="${BLUE}" stroke-width="9" stroke-linejoin="miter"/>`,
    `<path d="M14,10 H86 V92 H14 Z M21,34 V85 H79 V34 Z" fill-rule="evenodd"/>`);
  // year: twelve months around one card
  let rays12 = '';
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    rays12 += `<path d="${wedge(50 + Math.cos(a) * 45, 50 + Math.sin(a) * 45, 50 + Math.cos(a) * 25, 50 + Math.sin(a) * 25, 9, 0.5)}"/>`;
  }
  h += icon('ic-year', 33, `<circle cx="50" cy="50" r="15"/>`, rays12);
  // spread: three cards, the middle one in blue
  h += icon('ic-cards', 39,
    `<rect x="37" y="14" width="26" height="62"/>`,
    `<rect x="6" y="26" width="25" height="60"/><rect x="69" y="26" width="25" height="60"/>`);
  // the stars: a chart wheel with a sparkle in the middle
  let ticks4 = '';
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    ticks4 += `<path d="${lens(50 + Math.cos(a) * 40, 50 + Math.sin(a) * 40, 50 + Math.cos(a) * 25, 50 + Math.sin(a) * 25, 3.6)}"/>`;
  }
  h += icon('ic-stars', 45,
    `<path d="${sparkle(50, 50, 27, 0)}"/>`,
    `<circle cx="50" cy="50" r="40" fill="none" stroke="${INK}" stroke-width="6"/>${ticks4}`);
  return h;
}

const REG = { star: cardStar, moon: cardMoon, lovers: cardLovers, wheel: cardWheel, back: cardBack };

