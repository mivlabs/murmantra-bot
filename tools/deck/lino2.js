// Second part of the deck: card builder, cat poses, props.
// Uses helpers from lino.js (wedge, lens, sparkle, drop, chimney, numeralTab, roofTiles, titleBand, assemble).

const circ = (x, y, r, extra) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}"${extra || ''}/>`;
const P_ = (d, extra) => `<path d="${d}"${extra || ''}/>`;
const strokeCut = (d, w) => `<path d="${d}" fill="none" stroke="#000" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

// frontal head, origin = centre of the head
const HEAD = 'M-24,27 C-34,24 -40,14 -38,2 L-37,-34 L-14,-14 Q0,-19 14,-14 L37,-34 L38,2 C40,14 34,24 24,27 Q0,35 -24,27 Z';

function headWhiskers() {
  let d = '';
  for (const s of [-1, 1]) {
    d += wedge(s * 63, 5, s * 41, 12, 2.2, 0.8);
    d += wedge(s * 67, 17, s * 42, 17, 2.2, 0.8);
    d += wedge(s * 62, 29, s * 41, 22, 2.2, 0.8);
  }
  return d;
}

// carved face in head coordinates. style: open | round | up | closed | stern | narrow
function face(style) {
  let s = P_(wedge(-7, -18, -9, -9, 2.4) + wedge(0, -20, 0, -10, 2.4) + wedge(7, -18, 9, -9, 2.4));
  s += P_(wedge(-31, -23, -27, -6, 3) + wedge(31, -23, 27, -6, 3));
  if (style === 'round' || style === 'up') {
    const py = style === 'up' ? -2.4 : 0;
    s += circ(-15, 2, 6) + circ(15, 2, 6);
    s += circ(-15, 2 + py, 2.5, ' fill="#fff"') + circ(15, 2 + py, 2.5, ' fill="#fff"');
  } else if (style === 'closed') {
    s += strokeCut('M-23,0 Q-15.5,6 -8,0', 2.6) + strokeCut('M8,0 Q15.5,6 23,0', 2.6);
  } else if (style === 'stern') {
    s += P_('M-25,-1 L-7,1 Q-15,8 -25,-1Z') + P_('M25,-1 L7,1 Q15,8 25,-1Z');
    s += `<ellipse cx="-15.5" cy="2.2" rx="1.7" ry="2.6" fill="#fff"/><ellipse cx="15.5" cy="2.2" rx="1.7" ry="2.6" fill="#fff"/>`;
  } else if (style === 'narrow') {
    s += P_(lens(-25, -4, -7, 2, 1.5) + lens(7, 2, 25, -4, 1.5));
  } else {
    s += P_(lens(-25, -2, -7, 2, 2.9) + lens(7, 2, 25, -2, 2.9));
    s += `<ellipse cx="-16" cy="0" rx="1.8" ry="3.4" fill="#fff"/><ellipse cx="16" cy="0" rx="1.8" ry="3.4" fill="#fff"/>`;
  }
  s += P_('M-3.8,10 L3.8,10 L0,15Z');
  return s;
}

// back of the head (cat looks away)
function headBack() {
  return P_(wedge(-6, -5, -9, 5, 2.4) + wedge(6, -5, 9, 5, 2.4) + wedge(0, -7, 0, 4, 2.4) + wedge(-31, -23, -27, -6, 3) + wedge(31, -23, 27, -6, 3));
}

const POSES = {
  // sitting, seen from the back or from the front (same outline)
  sit: {
    body: CAT_BACK, head: [0, -118, 0], ownHead: true,
    tail: 'M38,-9 C64,-3 94,-4 99,-30 C102,-50 84,-58 78,-45', tailW: 12.5,
    back(R) {
      let d = '';
      for (let i = 0; i < 6; i++) {
        const y = -76 + i * 11, s = i % 2 ? 1 : -1;
        d += wedge(s * 1.5, y, s * (7 + R() * 3), y + 7 + R() * 2, 3.2);
      }
      d += lens(-21, -72, -30, -47, 1.3) + lens(21, -72, 30, -47, 1.3);
      d += lens(-43, -40, -29, -8, 1.5) + lens(43, -40, 29, -8, 1.5);
      return P_(d);
    },
    front(R) {
      let d = '';
      d += wedge(0, -82, -6, -70, 3.2) + wedge(0, -82, 6, -70, 3.2) + wedge(0, -70, -5, -60, 2.8) + wedge(0, -70, 5, -60, 2.8);
      d += lens(-17, -50, -18, -3, 0.9) + lens(17, -50, 18, -3, 0.9) + lens(0, -44, 0, -3, 0.8);
      d += lens(-43, -40, -31, -8, 1.5) + lens(43, -40, 31, -8, 1.5);
      d += lens(-12, -5, -8, -1, 0.6) + lens(-5, -5, -4, -1, 0.6) + lens(12, -5, 8, -1, 0.6) + lens(5, -5, 4, -1, 0.6);
      return P_(d);
    },
  },
  // sitting in profile (facing left), head turned to the viewer
  side: {
    body: 'M-38,0 C-41,-5 -37,-10 -32,-12 C-33,-32 -44,-50 -41,-70 C-39,-84 -33,-90 -28,-93 L10,-93 C26,-84 40,-64 45,-42 C49,-24 50,-8 42,0 Z',
    head: [-10, -118, 0],
    tail: 'M36,-8 C60,-2 84,-6 86,-28 C87,-44 74,-50 70,-40', tailW: 12.5,
    front(R) {
      let s = strokeCut('M12,-50 C28,-46 38,-26 31,-5', 2.4);
      let d = lens(-25, -44, -26, -3, 0.9);
      d += wedge(-36, -76, -29, -68, 3) + wedge(-37, -64, -30, -56, 3) + wedge(-36, -52, -30, -45, 2.6);
      d += wedge(33, -74, 24, -68, 3.2) + wedge(41, -56, 31, -52, 3.2) + wedge(45, -38, 36, -36, 3);
      d += lens(-33, -5, -30, -1, 0.6) + lens(-27, -5, -26, -1, 0.6);
      return s + P_(d);
    },
  },
  // lying like a sphinx, facing left
  lie: {
    body: 'M-90,0 C-94,-7 -88,-13 -78,-13 L-60,-15 C-62,-26 -64,-38 -58,-48 L-18,-52 C6,-60 40,-62 60,-48 C74,-38 82,-16 76,0 Z',
    head: [-38, -74, 0],
    tail: 'M70,-7 C94,-2 112,-10 108,-28', tailW: 12,
    front(R) {
      let s = strokeCut('M38,-52 C58,-44 66,-24 57,-5', 2.4);
      let d = lens(-86, -6.5, -62, -7.5, 0.8) + lens(-58, -16, -44, -2, 0.9);
      for (let i = 0; i < 4; i++) d += wedge(2 + i * 14, -58 - (i === 1 || i === 2 ? 2 : 0), 4 + i * 14, -45, 3.4);
      d += lens(-84, -5, -82, -1, 0.5) + lens(-78, -5, -77, -1, 0.5);
      return s + P_(d);
    },
  },
  // the long stretch: front paws forward, rump in the air
  stretch: {
    body: 'M-100,0 C-103,-7 -96,-12 -86,-12 L-46,-16 C-42,-30 -32,-44 -16,-56 C8,-74 30,-92 48,-99 C62,-104 76,-94 76,-78 C76,-50 74,-24 72,0 L46,0 C46,-14 44,-30 38,-42 C22,-36 -2,-22 -16,-8 L-20,0 Z',
    head: [-66, -46, 0],
    tail: 'M66,-94 C80,-120 68,-146 84,-166', tailW: 12,
    front(R) {
      let d = lens(59, -44, 60, -3, 0.8) + lens(-96, -6, -62, -7, 0.7);
      for (let i = 0; i < 5; i++) {
        const t = i / 4, x = -6 + t * 58, y = -66 - t * 32;
        d += wedge(x, y, x + 5, y + 12, 3.4);
      }
      d += wedge(72, -70, 62, -66, 3) + wedge(73, -54, 63, -52, 3);
      return P_(d);
    },
  },
  // walking, facing left
  walk: {
    body: 'M-80,0 L-63,0 L-45,-40 L-38,-40 L-37,0 L-22,0 L-22,-38 C-6,-34 16,-34 28,-40 L21,0 L36,0 L44,-34 L52,-34 L63,0 L79,0 L70,-44 C74,-60 70,-76 58,-80 C30,-86 -10,-84 -34,-82 C-48,-80 -58,-72 -60,-60 C-62,-44 -70,-20 -80,0 Z',
    head: [-62, -100, 0],
    tail: 'M62,-76 C84,-88 94,-114 86,-138 C82,-150 70,-150 67,-141', tailW: 12,
    front(R) {
      let d = '';
      for (let i = 0; i < 6; i++) d += wedge(-22 + i * 15, -83 - (i > 0 && i < 5 ? 2 : 0), -19 + i * 15, -70, 3.4);
      d += lens(-48, -56, -40, -42, 0.9) + lens(46, -52, 50, -36, 0.9);
      return P_(d);
    },
  },
};

// card under construction: kb = paper shapes in the sky, k = black block, kk = cuts in the black block
class Card {
  constructor(id, seed, rs) { this.id = id; this.seed = seed; this.R = rng(rs); this.kb = ''; this.k = ''; this.kk = ''; this.opts = {}; }
  cut(s) { this.kb += s; return this; }
  ink(s, halo) {
    const h = halo === undefined ? 7.5 : halo;
    if (h > 0) this.kb += `<g stroke="#000" stroke-width="${h}" stroke-linejoin="round" stroke-linecap="round">${s}</g>`;
    this.k += s; return this;
  }
  line(d, w, halo, cap) {
    const h = halo === undefined ? 7.5 : halo, c = cap || 'round';
    if (h > 0) this.kb += `<path d="${d}" fill="none" stroke="#000" stroke-width="${w + h}" stroke-linecap="${c}" stroke-linejoin="round"/>`;
    this.k += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="${c}" stroke-linejoin="round"/>`;
    return this;
  }
  carve(s) { this.kk += s; return this; }
  roof() { this.k += `<rect x="20" y="400" width="360" height="180"/>`; this.kk += roofTiles(); return this; }
  title(t, size, sp) { this.kk += titleBand(t, size, sp); return this; }
  num(n) { const [a, b, c] = numeralTab(n); this.kb += c; this.k += a; this.kk += b; return this; }
  chimney(x, top, w) { const [a, b, c] = chimney(x, top, w); this.kb += c; this.k += a; this.kk += b; return this; }
  stars(list) { for (const [x, y, r] of list) this.kb += P_(sparkle(x, y, r, 0)); return this; }
  // small gouge marks in the sky; avoid(x, y) returns true where the sky must stay clean
  dust(n, avoid, dir) {
    const R = this.R;
    for (let i = 0; i < n; i++) {
      const x = 30 + R() * 340, y = 30 + R() * 352;
      if (y < 58 && Math.abs(x - 200) < 52) continue;
      if (avoid && avoid(x, y)) continue;
      const l = 3 + R() * 4.5;
      const a = dir ? dir(x, y) : (R() - 0.5) * 0.5;
      this.kb += P_(lens(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.7));
    }
    return this;
  }
  // a cat. o: s, flip, rot, face (style or undefined = back view), tail (path|null), tailW, headRot, whiskers, limbs [[d,w]], extra (svg in pose coords)
  cat(pose, x, y, o) {
    o = o || {};
    const P = POSES[pose], S = o.s || 1, fx = o.flip ? -1 : 1;
    const T = `translate(${x},${y}) rotate(${o.rot || 0}) scale(${S * fx},${S})`;
    const hd = [P.head[0], P.head[1], o.headRot === undefined ? (P.head[2] || 0) : o.headRot];
    const HT = `translate(${hd[0]},${hd[1]}) rotate(${hd[2]})`;
    const tail = o.tail === undefined ? P.tail : o.tail, tw = o.tailW || P.tailW || 12.5;
    const halo = 7.5 / S;
    const limbs = o.limbs || [];
    let shapes = P_(P.body);
    if (!P.ownHead) shapes += `<g transform="${HT}">${P_(HEAD)}</g>`;
    if (o.extra) shapes += o.extra;
    let kb = `<g transform="${T}"><g stroke="#000" stroke-width="${halo}" stroke-linejoin="round" stroke-linecap="round">${shapes}</g>`;
    let k = `<g transform="${T}">${shapes}`;
    const strokes = limbs.slice();
    if (tail) strokes.push([tail, tw]);
    for (const [d, w] of strokes) {
      kb += `<path d="${d}" fill="none" stroke="#000" stroke-width="${w + halo}" stroke-linecap="round" stroke-linejoin="round"/>`;
      k += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    if (o.whiskers !== false) kb += `<g transform="${HT}">${P_(headWhiskers())}</g>`;
    kb += `</g>`; k += `</g>`;
    let kk = `<g transform="${T}">`;
    const det = o.details === false;
    if (o.face) kk += (!det && P.front ? P.front(this.R) : '') + `<g transform="${HT}">${face(o.face)}</g>`;
    else kk += (det ? '' : (P.back ? P.back(this.R) : (P.front ? P.front(this.R) : ''))) + `<g transform="${HT}">${headBack()}</g>`;
    if (o.carve) kk += o.carve;
    kk += `</g>`;
    this.kb += kb; this.k += k; this.kk += kk;
    return this;
  }
  svg() { return assemble(this.id, this.seed, this.kb, this.k, this.kk, this.opts); }
}

// ---------- pose sheet (no filters), for checking silhouettes ----------
REG.poses = function (id) {
  const c = new Card(id, 1, 1);
  const list = [['sit', 'open'], ['sit', undefined], ['side', 'open'], ['lie', 'closed'], ['stretch', 'stern'], ['walk', 'up']];
  let x = 90, out = '';
  const cards = [];
  list.forEach(([p, fc], i) => {
    const cc = new Card('p' + i, 1, i + 1);
    cc.cat(p, 0, 0, { face: fc });
    cards.push(cc);
  });
  let g = '';
  const xs = [80, 230, 390, 590, 830, 1070];
  cards.forEach((cc, i) => {
    g += `<g transform="translate(${xs[i]},230)"><g fill="#2B43D3" opacity="0.25"><rect x="-110" y="-190" width="220" height="190"/></g><g fill="#fff">${cc.kb}</g><g fill="${INK}">${cc.k}</g><g fill="#F2EDE3" stroke="none" class="cv">${cc.kk.replace(/stroke="#000"/g, 'stroke="#F2EDE3"').replace(/fill="#fff"/g, 'fill="#17130F"')}</g></g>`;
  });
  return `<svg id="${id}" xmlns="http://www.w3.org/2000/svg" width="1200" height="260" viewBox="0 0 1200 260"><rect width="1200" height="260" fill="#F2EDE3"/>${g}<rect x="0" y="230" width="1200" height="2" fill="#D8432B"/></svg>`;
};

// ---------- shared drawing helpers for the new cards ----------
function rays(c, cx, cy, n, r0, r1, w, opt) {
  const R = c.R; opt = opt || {};
  for (let i = 0; i < n; i++) {
    const a = (opt.rot || 0) + i * 2 * Math.PI / n;
    const long = i % 2 === 0;
    const rr = (long ? r1 : r1 * (opt.short || 0.75)) + R() * (opt.jit === undefined ? 8 : opt.jit);
    const x1 = cx + Math.cos(a) * rr, y1 = cy + Math.sin(a) * rr;
    const x0 = cx + Math.cos(a) * r0, y0 = cy + Math.sin(a) * r0;
    if (y1 < 58 && Math.abs(x1 - 200) < 50) continue;
    if (y1 > (opt.ymax || 392) || x1 < 26 || x1 > 374 || y1 < 26) continue;
    if (opt.skip && opt.skip(a, x1, y1)) continue;
    c.cut(P_(wedge(x1, y1, x0, y0, long ? w : w * 0.75, 0.72)));
  }
}

const BFLY = 'M0,0 C-5,-14 -22,-24 -29,-13 C-33,-5 -18,2 -6,3 C-18,5 -24,14 -17,20 C-10,25 -2,14 0,5 C2,14 10,25 17,20 C24,14 18,5 6,3 C18,2 33,-5 29,-13 C22,-24 5,-14 0,0Z';
function butterfly(c, x, y, s, rot) {
  const T = `translate(${x},${y}) rotate(${rot || 0}) scale(${s})`;
  c.cut(`<g transform="${T}">${P_(BFLY)}${strokeCut('M-1,-3 C-3,-10 -7,-15 -12,-16', 1.6)}${strokeCut('M1,-3 C3,-10 7,-15 12,-16', 1.6)}<ellipse cx="-17" cy="-9" rx="3.2" ry="2.4" fill="#fff"/><ellipse cx="17" cy="-9" rx="3.2" ry="2.4" fill="#fff"/></g>`);
}

function yarn(c, x, y, r) {
  c.cut(circ(x, y, r));
  const A = [
    `M${f(x - r * 0.86)},${f(y - r * 0.3)} C${f(x - r * 0.3)},${f(y - r * 0.95)} ${f(x + r * 0.5)},${f(y - r * 0.75)} ${f(x + r * 0.9)},${f(y - r * 0.15)}`,
    `M${f(x - r * 0.95)},${f(y + r * 0.1)} C${f(x - r * 0.3)},${f(y - r * 0.45)} ${f(x + r * 0.4)},${f(y - r * 0.3)} ${f(x + r * 0.95)},${f(y + r * 0.25)}`,
    `M${f(x - r * 0.45)},${f(y - r * 0.85)} C${f(x - r * 0.75)},${f(y - r * 0.1)} ${f(x - r * 0.5)},${f(y + r * 0.5)} ${f(x + r * 0.05)},${f(y + r * 0.95)}`,
    `M${f(x + r * 0.15)},${f(y - r * 0.95)} C${f(x - r * 0.2)},${f(y - r * 0.2)} ${f(x + r * 0.1)},${f(y + r * 0.45)} ${f(x + r * 0.6)},${f(y + r * 0.78)}`,
  ];
  for (const d of A) c.k += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
}

function feather(c, x1, y1, x2, y2, w) {
  c.cut(P_(lens(x1, y1, x2, y2, w)));
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  c.k += `<path d="M${f(x1 + ux * 6)},${f(y1 + uy * 6)} L${f(x2 + ux * 9)},${f(y2 + uy * 9)}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;
  let notch = '';
  for (const [t, sd] of [[0.3, 1], [0.5, -1], [0.68, 1]]) {
    const px = x1 + dx * t, py = y1 + dy * t;
    notch += `<path d="${wedge(px + nx * sd * w * 1.3, py + ny * sd * w * 1.3 - 4, px + nx * sd * 1.5, py + ny * sd * 1.5 + 3, 3)}" fill="#fff"/>`;
  }
  c.cut(notch);
}

// a whole fish, nose to the left when flip is false
function fishShape(c, x, y, len, flip) {
  const s = flip ? -1 : 1, h = len * 0.2;
  const d = `M${f(x - s * len * 0.5)},${f(y)} C${f(x - s * len * 0.3)},${f(y - h * 1.5)} ${f(x + s * len * 0.15)},${f(y - h * 1.3)} ${f(x + s * len * 0.3)},${f(y)} C${f(x + s * len * 0.15)},${f(y + h * 1.3)} ${f(x - s * len * 0.3)},${f(y + h * 1.5)} ${f(x - s * len * 0.5)},${f(y)}Z`;
  const t = `M${f(x + s * len * 0.26)},${f(y)} L${f(x + s * len * 0.5)},${f(y - h * 1.2)} L${f(x + s * len * 0.43)},${f(y)} L${f(x + s * len * 0.5)},${f(y + h * 1.2)}Z`;
  c.cut(P_(d) + P_(t) + circ(x - s * len * 0.32, y - h * 0.3, 2.2, ' fill="#fff"') + `<path d="${lens(x - s * len * 0.12, y - h * 0.6, x - s * len * 0.06, y + h * 0.6, 0.9)}" fill="#fff"/>`);
}

function bell(c, x, y, s) {
  const d = `M${f(x - 13 * s)},${f(y)} C${f(x - 11 * s)},${f(y - 12 * s)} ${f(x - 9 * s)},${f(y - 25 * s)} ${f(x)},${f(y - 28 * s)} C${f(x + 9 * s)},${f(y - 25 * s)} ${f(x + 11 * s)},${f(y - 12 * s)} ${f(x + 13 * s)},${f(y)}Z`;
  c.cut(P_(d) + circ(x, y + 3.5 * s, 3.6 * s) + `<circle cx="${f(x)}" cy="${f(y - 31 * s)}" r="${f(3.4 * s)}" fill="none" stroke="#000" stroke-width="${f(2 * s)}"/>` + `<path d="${lens(x - 8 * s, y - 7 * s, x + 8 * s, y - 7 * s, 0.9)}" fill="#fff"/>`);
}

// small bird in paper colour, facing left; origin at the feet
const BIRD = 'M-20,-20 C-22,-27 -14,-32 -8,-28 C2,-34 18,-26 22,-14 L37,-11 L22,-6 C14,-2 -2,-2 -8,-8 C-14,-10 -18,-14 -20,-20Z';
function bird(c, x, y, s, flip, black) {
  const T = `translate(${x},${y}) scale(${(flip ? -1 : 1) * s},${s})`;
  const legs = `<path d="M0,-4 L-1,0 M8,-4 L8,0" fill="none" stroke="${black ? INK : '#000'}" stroke-width="2" stroke-linecap="round"/>`;
  if (black) {
    c.ink(`<g transform="${T}">${P_(BIRD)}${P_('M-20,-24 L-31,-20.5 L-20,-18Z')}</g>`);
    c.k += `<g transform="${T}">${legs}</g>`;
    c.carve(`<g transform="${T}">${circ(-14, -23, 1.9)}${P_(lens(-2, -19, 16, -12, 1.4))}</g>`);
  } else {
    c.cut(`<g transform="${T}">${P_(BIRD)}${P_('M-20,-24 L-31,-20.5 L-20,-18Z')}${legs}${circ(-14, -23, 1.9, ' fill="#fff"')}<path d="${lens(-2, -19, 16, -12, 1.4)}" fill="#fff"/></g>`);
  }
}

function chimney2(c, x, top, w, cols, bot) {
  bot = bot || 404;
  c.kb += `<rect x="${x - 10}" y="${top - 5}" width="${w + 20}" height="${bot + 6 - top}"/>`;
  c.k += `<rect x="${x}" y="${top + 10}" width="${w}" height="${bot - top - 10}"/><rect x="${x - 6}" y="${top}" width="${w + 12}" height="13"/>`;
  const rows = Math.floor((bot - 4 - top - 18) / 16);
  let kk = '';
  for (let i = 0; i < rows; i++) {
    const y = top + 26 + i * 16;
    kk += lens(x + 4, y, x + w - 4, y, 0.6);
    for (let j = 0; j < cols; j++) {
      if (i % 2 && j === 0) continue;
      const xx = x + w * (i % 2 ? j / cols : (j + 0.5) / cols);
      kk += lens(xx, y - 13, xx, y - 2, 0.5);
    }
  }
  c.kk += P_(kk);
}

function whiteChimney(c, x, top, w) {
  c.kb += `<rect x="${x - 8}" y="${top - 2}" width="${w + 16}" height="${412 - top}"/>`;
  let s = `<rect x="${x}" y="${top + 12}" width="${w}" height="${390 - top}" fill="none" stroke="${INK}" stroke-width="3.2"/><rect x="${x - 6}" y="${top}" width="${w + 12}" height="13" fill="none" stroke="${INK}" stroke-width="3.2"/>`;
  const rows = Math.floor((400 - top - 18) / 16);
  let d = '';
  for (let i = 0; i < rows; i++) {
    const y = top + 26 + i * 16;
    d += `M${x + 3},${y} L${x + w - 3},${y} `;
    const xs = i % 2 ? [x + w * 0.5] : [x + w * 0.28, x + w * 0.72];
    for (const xx of xs) d += `M${f(xx)},${y - 13} L${f(xx)},${y - 2} `;
  }
  s += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;
  c.k += s;
}

// far roofs in paper colour along the horizon, with a few blue windows
function skyline(c, pts, wins) {
  c.cut(P_('M' + pts.map((p) => p[0] + ',' + p[1]).join(' L') + 'Z'));
  let s = '';
  for (const [x, y] of (wins || [])) s += `<rect x="${x}" y="${y}" width="5" height="7" fill="#fff"/>`;
  c.cut(s);
}

const lemniscate = (x, y, w, h) => `M${x},${y} C${x - w * 0.4},${y - h} ${x - w},${y - h} ${x - w},${y} C${x - w},${y + h} ${x - w * 0.4},${y + h} ${x},${y} C${x + w * 0.4},${y - h} ${x + w},${y - h} ${x + w},${y} C${x + w},${y + h} ${x + w * 0.4},${y + h} ${x},${y}Z`;

// ---------- 0 The Fool ----------
REG.fool = function (id, num) {
  const c = new Card(id, 3, 100);
  c.opts.blueH = 472;
  // sun in the corner
  c.cut(circ(318, 104, 33));
  rays(c, 318, 104, 18, 43, 82, 7, { jit: 6 });
  c.stars([[56, 74, 12], [148, 128, 7], [246, 186, 6], [352, 232, 8], [44, 316, 7], [200, 96, 5], [118, 190, 5], [300, 330, 6], [56, 398, 5]]);
  c.dust(46, (x, y) => Math.hypot(x - 318, y - 104) < 96 || (x > 96 && y > 200) || (x < 130 && y > 180 && y < 280));
  // the moth it is following, with a looping trail
  butterfly(c, 70, 236, 0.92, -18);
  let tr = '';
  for (const [x1, y1, x2, y2] of [[96, 262, 104, 270], [112, 280, 116, 290], [112, 302, 104, 310], [92, 314, 82, 310], [76, 298, 80, 288]]) tr += lens(x1, y1, x2, y2, 1.1);
  c.cut(P_(tr));
  // far roofs below the edge
  skyline(c, [[20, 490], [20, 452], [34, 452], [34, 440], [46, 440], [46, 458], [66, 446], [88, 462], [88, 474], [106, 474], [106, 490]], [[26, 462], [52, 468], [72, 462]]);
  c.num(num || '0');
  // roof ends at the left: the cat steps into the air
  c.k += P_('M126,400 L380,400 L380,580 L20,580 L20,486 L110,486 Z');
  c.kb += P_('M133,405 L384,405 L384,500 L16,500 L16,491 L117,491 Z');
  let kk = P_(lens(134, 412, 374, 412, 0.8));
  for (let j = 0; j < 4; j++) {
    const y = 420 + j * 17, off = j % 2 ? 14 : 0;
    for (let x = 20 - off; x < 380; x += 28) {
      if (x < 128 - j * 3) continue;
      kk += `<path d="M${x + 2},${y} a12,12 0 0 0 24,0" fill="none" stroke="#000" stroke-width="2.6" stroke-linecap="round"/>`;
    }
  }
  c.carve(kk);
  c.cat('walk', 192, 403, { face: 'up', headRot: -13 });
  c.title('ШУТ', 44, 14);
  return c.svg();
};

// ---------- I The Magician ----------
REG.magician = function (id) {
  const c = new Card(id, 11, 101);
  // the star the paw points at
  c.cut(P_(starPath(300, 138, [40, 22, 40, 22, 40, 22, 40, 22], 9, -Math.PI / 2, c.R)));
  rays(c, 300, 138, 16, 50, 78, 5, { jit: 6 });
  c.cut(strokeCut(lemniscate(200, 190, 36, 19), 5.5));
  c.stars([[54, 78, 13], [96, 168, 7], [48, 250, 9], [356, 250, 8], [140, 100, 6], [338, 318, 6]]);
  c.dust(40, (x, y) => Math.hypot(x - 300, y - 138) < 90 || (Math.abs(x - 200) < 96 && y > 150));
  c.num('I');
  c.roof();
  // tools on the ridge: yarn, feather, fish, bell
  yarn(c, 62, 379, 21);
  c.carve(strokeCut('M64,401 C84,416 104,404 120,412', 2.4));
  feather(c, 112, 318, 124, 398, 7.5);
  fishShape(c, 336, 389, 60, false);
  bell(c, 348, 350, 1.05);
  c.cat('sit', 200, 403, { s: 1.12, face: 'open', tail: 'M38,-9 C58,-4 78,-8 80,-28 C81,-42 70,-48 66,-38', limbs: [['M30,-74 C40,-100 50,-124 58,-150', 15]] });
  c.title('МАГ', 44, 14);
  return c.svg();
};

// ---------- II The High Priestess ----------
REG.priestess = function (id) {
  const c = new Card(id, 21, 102);
  // triple moon above the head
  c.cut(circ(200, 150, 21));
  c.cut(P_('M160,128 A24,24 0 1 0 160,172 A18,22 0 1 1 160,128Z') + P_('M240,128 A24,24 0 1 1 240,172 A18,22 0 1 0 240,128Z'));
  // veil: a garland of seeds between the pillars
  let g = '';
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, x = 96 + t * 208, y = 262 + Math.sin(t * Math.PI) * 30;
    if (Math.abs(x - 200) < 58) continue;
    g += drop(x, y, i % 2 ? 7 : 5);
  }
  c.cut(P_(g));
  c.stars([[60, 80, 12], [340, 80, 12], [110, 150, 6], [290, 150, 6], [200, 86, 7]]);
  c.dust(36, (x, y) => (Math.abs(x - 200) < 80 && y > 110) || x < 100 && y > 240 || x > 300 && y > 240);
  c.num('II');
  c.roof();
  c.chimney(44, 250, 48);
  whiteChimney(c, 308, 250, 48);
  c.carve(P_(sparkle(68, 300, 10, 0)));
  c.k += P_(sparkle(332, 300, 10, 0));
  c.cat('sit', 200, 403, { s: 1.14, face: 'stern' });
  c.title('ВЕРХОВНАЯ ЖРИЦА', 23, 2);
  return c.svg();
};

// ---------- III The Empress ----------
REG.empress = function (id) {
  const c = new Card(id, 33, 103);
  // crown of twelve stars
  for (let i = 0; i < 12; i++) {
    const t = i / 11, a = Math.PI * (1.12 - t * 0.24) ;
    const ang = Math.PI + t * Math.PI;
    const x = 200 + Math.cos(ang) * 150, y = 236 + Math.sin(ang) * 150;
    if (y < 60 && Math.abs(x - 200) < 50) continue;
    c.cut(P_(sparkle(x, y, i % 2 ? 8 : 11, 0)));
  }
  // heart of the card: a soft disc behind her
  c.cut(circ(200, 190, 44));
  rays(c, 200, 190, 20, 56, 92, 6, { jit: 6, ymax: 300 });
  c.dust(30, (x, y) => Math.hypot(x - 200, y - 190) < 150 || y > 280);
  c.num('III');
  c.roof();
  // flowers in a pot at the right
  c.k += `<path d="M330,404 L334,378 L372,378 L376,404Z"/>`;
  c.kb += `<path d="M326,406 L331,374 L375,374 L380,406Z"/>`;
  c.carve(P_(lens(336, 386, 370, 386, 0.7)));
  for (const [x, top, r] of [[340, 318, 9], [354, 296, 10], [367, 326, 8]]) {
    c.cut(strokeCut(`M${x},378 C${x - 3},${top + 40} ${x + 3},${top + 22} ${x},${top + 8}`, 3));
    c.cut(P_(`M${x - r},${top} C${x - r},${top + r * 1.6} ${x + r},${top + r * 1.6} ${x + r},${top} L${x + r * 0.4},${top + r * 0.6} L${x},${top - r * 0.3} L${x - r * 0.4},${top + r * 0.6}Z`));
  }
  c.cat('lie', 196, 403, { s: 1.16, face: 'closed' });
  // kittens
  c.cat('sit', 60, 403, { s: 0.42, tail: null });
  c.cat('sit', 256, 345, { s: 0.42, face: 'round', tail: null, whiskers: false });
  c.title('ИМПЕРАТРИЦА', 29, 3);
  return c.svg();
};

// ---------- IV The Emperor ----------
REG.emperor = function (id) {
  const c = new Card(id, 41, 104);
  skyline(c, [[20, 404], [20, 350], [52, 326], [92, 354], [92, 372], [126, 372], [126, 404]], [[34, 362], [62, 352], [104, 384]]);
  skyline(c, [[274, 404], [274, 366], [300, 366], [300, 344], [316, 344], [316, 358], [348, 332], [380, 356], [380, 404]], [[284, 378], [334, 362], [360, 372]]);
  c.stars([[176, 96, 7], [200, 82, 10], [224, 96, 7], [58, 96, 11], [342, 96, 11], [70, 220, 7], [334, 220, 7]]);
  c.dust(40, (x, y) => Math.abs(x - 200) < 104 || y > 300);
  c.num('IV');
  c.roof();
  chimney2(c, 134, 300, 132, 4);
  c.cat('sit', 200, 303, { s: 1.2, face: 'stern', tail: 'M38,-9 C58,-8 64,8 62,30 C60,50 64,62 74,66' });
  c.title('ИМПЕРАТОР', 34, 4.5);
  return c.svg();
};

// ---------- V The Hierophant ----------
REG.hierophant = function (id) {
  const c = new Card(id, 51, 105);
  c.stars([[58, 84, 11], [342, 84, 11], [92, 190, 7], [308, 190, 7], [46, 268, 6], [354, 268, 6]]);
  c.dust(40, (x, y) => Math.abs(x - 200) < 70 || y > 290 || Math.abs((y - 150) - Math.abs(x - 200) * 1.14) < 16);
  c.num('V');
  c.roof();
  c.chimney(30, 322, 36);
  c.chimney(334, 322, 36);
  // aerial with three crossbars, wired to the chimneys
  c.line('M200,150 L48,323', 1.8, 4);
  c.line('M200,150 L352,323', 1.8, 4);
  c.line('M200,62 L200,280', 5);
  for (const [y, w] of [[86, 24], [112, 38], [140, 54]]) {
    c.line(`M${200 - w},${y} L${200 + w},${y}`, 4.5);
    c.ink(circ(200 - w, y, 4) + circ(200 + w, y, 4));
  }
  c.cat('sit', 200, 403, { s: 1.1, face: 'open', limbs: [['M-30,-74 C-42,-92 -50,-110 -56,-128', 14]] });
  c.cat('sit', 106, 403, { s: 0.5, tail: null });
  c.cat('sit', 294, 403, { s: 0.5, tail: null });
  c.title('ИЕРОФАНТ', 36, 5);
  return c.svg();
};

// ---------- VII The Chariot ----------
REG.chariot = function (id) {
  const c = new Card(id, 71, 107);
  c.opts.defs = `<clipPath id="${id}-clip"><rect x="0" y="0" width="400" height="301"/></clipPath>`;
  // canopy of stars and two moons
  c.stars([[96, 132, 9], [142, 100, 11], [200, 86, 14], [258, 100, 11], [304, 132, 9], [44, 220, 7], [356, 220, 7]]);
  c.cut(P_('M70,62 A20,20 0 1 0 70,102 A15,18 0 1 1 70,62Z') + P_('M330,62 A20,20 0 1 1 330,102 A15,18 0 1 0 330,62Z'));
  c.dust(40, (x, y) => (Math.abs(x - 200) < 110 && y > 150) || y > 330);
  c.num('VII');
  c.roof();
  // the box
  c.cut(`<rect x="123" y="297" width="154" height="110"/>` + P_('M126,300 L92,282 L92,300 L126,318Z') + P_('M274,300 L308,282 L308,300 L274,318Z'));
  c.k += `<path d="M126,300 L274,300 L274,402 L126,402Z M126,300 L92,282 L92,300 L126,318 M274,300 L308,282 L308,300 L274,318" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>`;
  c.k += `<text x="201" y="338" text-anchor="middle" font-size="13.5" font-weight="700" letter-spacing="1.6">НЕ КАНТОВАТЬ</text>`;
  c.k += P_('M-3.5,0 L-3.5,-17 L-10,-17 L0,-31 L10,-17 L3.5,-17 L3.5,0Z', ' transform="translate(180,386)"') + P_('M-3.5,0 L-3.5,-17 L-10,-17 L0,-31 L10,-17 L3.5,-17 L3.5,0Z', ' transform="translate(222,386)"');
  c.k += `<path d="M150,352 L252,352" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
  // wheels
  for (const wx of [124, 276]) {
    c.ink(circ(wx, 384, 21));
    let sp = '';
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3; sp += lens(wx + Math.cos(a) * 5, 384 + Math.sin(a) * 5, wx + Math.cos(a) * 17, 384 + Math.sin(a) * 17, 1.1); }
    c.carve(P_(sp) + `<circle cx="${wx}" cy="384" r="17.5" fill="none" stroke="#000" stroke-width="1.6"/>` + circ(wx, 384, 3));
  }
  // the cat in the box
  const t = new Card('t', 1, 1); t.R = c.R;
  t.cat('sit', 200, 358, { s: 1.08, face: 'open', tail: null });
  const wrap = (s) => `<g clip-path="url(#${id}-clip)">${s}</g>`;
  c.kb += wrap(t.kb); c.k += wrap(t.k); c.kk += wrap(t.kk);
  c.ink(`<ellipse cx="170" cy="301" rx="12" ry="8"/><ellipse cx="230" cy="301" rx="12" ry="8"/>`, 5);
  c.carve(P_(lens(165, 298, 164, 306, 0.7) + lens(171, 298, 171, 307, 0.7) + lens(177, 298, 178, 306, 0.7) + lens(225, 298, 224, 306, 0.7) + lens(231, 298, 231, 307, 0.7) + lens(237, 298, 238, 306, 0.7)));
  // reins and the pair in harness: one black, one white
  c.line('M162,304 C142,326 110,352 88,364', 1.8, 3.5);
  c.line('M238,304 C258,326 290,352 312,364', 1.8, 3.5);
  bird(c, 72, 403, 1.3, false, true);
  bird(c, 328, 403, 1.3, true, false);
  c.title('КОЛЕСНИЦА', 34, 4.5);
  return c.svg();
};

// ---------- VIII Strength ----------
REG.strength = function (id, num) {
  const c = new Card(id, 81, 108);
  c.cut(strokeCut(lemniscate(200, 118, 36, 19), 5.5));
  c.stars([[60, 86, 13], [340, 86, 13], [92, 200, 8], [308, 200, 8], [44, 300, 6], [356, 300, 6]]);
  // far birds
  let v = '';
  for (const [x, y, s] of [[112, 128, 9], [286, 150, 8], [322, 126, 6]]) v += lens(x - s, y - s * 0.5, x, y, 0.9) + lens(x, y, x + s, y - s * 0.6, 0.9);
  c.cut(P_(v));
  c.dust(40, (x, y) => (Math.abs(x - 200) < 100 && y > 90));
  c.num(num || 'VIII');
  c.roof();
  // garland of flowers across the chest, legs
  let g = '', centres = '';
  for (let i = 0; i < 7; i++) {
    const t = i / 6, x = -39 + t * 78, y = -80 + Math.sin(t * Math.PI) * 26;
    const r = i % 2 ? 3.1 : 3.9;
    for (let p = 0; p < 5; p++) { const a = p * 2 * Math.PI / 5 - Math.PI / 2; g += `<circle cx="${f(x + Math.cos(a) * r * 1.25)}" cy="${f(y + Math.sin(a) * r * 1.25)}" r="${f(r)}"/>`; }
    centres += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.62)}" fill="#fff"/>`;
  }
  const legs = P_(lens(-17, -44, -18, -3, 0.9) + lens(17, -44, 18, -3, 0.9) + lens(0, -40, 0, -3, 0.8) + lens(-43, -40, -31, -8, 1.5) + lens(43, -40, 31, -8, 1.5));
  c.cat('sit', 200, 403, { s: 1.22, face: 'closed', details: false, carve: g + centres + legs });
  bird(c, 204, 240, 1.2, false, false);
  c.title('СИЛА', 44, 12);
  return c.svg();
};

// ---------- IX The Hermit ----------
REG.hermit = function (id) {
  const c = new Card(id, 91, 109);
  const lx = 300, ly = 216;
  c.cut(circ(lx, ly, 28));
  rays(c, lx, ly, 16, 38, 66, 5, { jit: 5 });
  c.cut(`<path d="${starPath(lx, ly, [16, 16, 16, 16, 16, 16], 8.5, -Math.PI / 2)}" fill="#fff"/>`);
  skyline(c, [[20, 404], [20, 376], [44, 358], [70, 378], [100, 378], [100, 404]], [[30, 386], [82, 388]]);
  skyline(c, [[326, 404], [326, 384], [350, 368], [380, 386], [380, 404]], [[346, 388]]);
  c.stars([[58, 80, 9], [342, 92, 7], [110, 170, 5], [230, 110, 5]]);
  c.dust(30, (x, y) => Math.hypot(x - lx, y - ly) < 80 || (Math.abs(x - 172) < 70 && y > 80) || y > 340);
  c.num('IX');
  c.roof();
  chimney2(c, 140, 252, 64, 2);
  // crook with the lantern
  c.line('M262,404 L262,172 C262,146 300,146 300,170 L300,184', 5);
  c.k += P_('M285,194 L315,194 L300,182Z') + `<rect x="284" y="240" width="32" height="6"/><path d="M288,194 L288,240 M312,194 L312,240" fill="none" stroke="${INK}" stroke-width="3"/>`;
  c.cat('sit', 172, 255, { s: 0.96, tail: 'M-38,-9 C-58,-8 -64,8 -62,30 C-60,50 -64,62 -74,66' });
  c.title('ОТШЕЛЬНИК', 34, 4.5);
  return c.svg();
};

// ---------- XI Justice ----------
REG.justice = function (id, num) {
  const c = new Card(id, 111, 111);
  const by = 100;
  c.cut(strokeCut(`M200,50 L200,${by - 6}`, 3));
  c.cut(P_(lens(98, by, 302, by, 3.4)) + circ(200, by, 7.5));
  for (const sx of [-1, 1]) {
    const px = 200 + sx * 98, py = 180;
    c.cut(strokeCut(`M${px},${by} L${px - 31},${py} M${px},${by} L${px + 31},${py}`, 1.8));
    c.cut(P_(`M${px - 36},${py} L${px + 36},${py} C${px + 31},${py + 22} ${px - 31},${py + 22} ${px - 36},${py}Z`));
  }
  // a heart against a feather
  c.cut(P_('M102,176 C92,166 86,158 92,152 C97,148 101,151 102,155 C103,151 107,148 112,152 C118,158 112,166 102,176Z'));
  feather(c, 286, 176, 312, 150, 6);
  c.stars([[58, 84, 10], [342, 84, 10], [200, 152, 6], [48, 236, 6], [352, 236, 6]]);
  c.dust(36, (x, y) => (y < 210 && Math.abs(x - 200) < 150 && y > 80) || (Math.abs(x - 200) < 90 && y > 200) || y > 280);
  c.num(num || 'XI');
  c.roof();
  c.chimney(34, 300, 40);
  c.chimney(326, 300, 40);
  c.cat('sit', 200, 403, { s: 1.12, face: 'open', tail: 'M38,-9 C60,-8 68,-30 66,-60 L66,-146' });
  c.title('СПРАВЕДЛИВОСТЬ', 24, 2.2);
  return c.svg();
};

// ---------- XII The Hanged Man ----------
REG.hanged = function (id) {
  const c = new Card(id, 121, 112);
  const ox = 200, oy = 132;
  rays(c, ox, oy + 74, 24, 52, 74, 5, { jit: 4 });
  c.stars([[92, 70, 9], [308, 70, 9], [120, 300, 6], [286, 316, 6], [84, 250, 5]]);
  c.dust(30, (x, y) => (Math.abs(x - 200) < 96) || y < 140 || (x < 150 && y < 210) || (x > 260 && y < 220));
  c.num('XII');
  c.roof();
  // washing line
  c.line('M52,404 L52,106', 7); c.line('M34,110 L70,110', 6);
  c.line('M348,404 L348,106', 7); c.line('M330,110 L366,110', 6);
  c.line('M34,120 Q200,144 366,120', 2.2, 4);
  // a sock and a towel
  c.cut(P_('M96,127 L114,128 L114,166 C114,174 122,180 132,180 C141,180 141,196 130,196 L106,196 C98,196 96,188 96,180Z') + `<rect x="96" y="134" width="18" height="5" fill="#fff"/><rect x="96" y="143" width="18" height="3" fill="#fff"/>`);
  c.cut(P_('M276,129 L326,125 L326,198 L276,202Z') + P_('M276,146 L326,142 L326,148 L276,152Z', ' fill="#fff"') + P_('M276,180 L326,176 L326,182 L276,186Z', ' fill="#fff"'));
  c.k += `<rect x="102" y="120" width="5" height="13"/><rect x="284" y="121" width="5" height="13"/><rect x="314" y="119" width="5" height="13"/>`;
  // the cat
  const T = `translate(${ox},${oy})`;
  c.line(`M${ox - 24},${oy + 2} L${ox - 19},${oy + 90}`, 14);
  c.line(`M${ox + 24},${oy + 2} L${ox + 19},${oy + 90}`, 14);
  c.line(`M${ox - 12},${oy + 206} L${ox - 17},${oy + 248}`, 13);
  c.line(`M${ox + 12},${oy + 206} L${ox + 17},${oy + 248}`, 13);
  c.line(`M${ox + 12},${oy + 212} C${ox + 38},${oy + 222} ${ox + 50},${oy + 246} ${ox + 40},${oy + 266}`, 11);
  c.ink(`<g transform="${T}"><ellipse cx="-24" cy="-3" rx="10.5" ry="8"/><ellipse cx="24" cy="-3" rx="10.5" ry="8"/><path d="M-25,96 C-31,128 -32,168 -27,204 C-24,220 24,220 27,204 C32,168 31,128 25,96 Z"/><g transform="translate(0,74)">${P_(HEAD)}</g></g>`);
  c.cut(`<g transform="translate(${ox},${oy + 74})">${P_(headWhiskers())}</g>`);
  let d = wedge(0, 108, -6, 120, 3.2) + wedge(0, 108, 6, 120, 3.2) + wedge(0, 120, -5, 130, 2.8) + wedge(0, 120, 5, 130, 2.8);
  for (let i = 0; i < 4; i++) { const y = 140 + i * 16; d += wedge(-29, y, -17, y + 5, 3.2) + wedge(29, y, 17, y + 5, 3.2); }
  d += lens(0, 190, 0, 214, 0.8) + lens(-27, -7, -26, 1, 0.6) + lens(-21, -7, -21, 1, 0.6) + lens(27, -7, 26, 1, 0.6) + lens(21, -7, 21, 1, 0.6);
  c.carve(`<g transform="${T}">${P_(d)}<g transform="translate(0,74)">${face('closed')}</g></g>`);
  c.title('ПОВЕШЕННЫЙ', 30, 4);
  return c.svg();
};

// ---------- XIII Death, named Transformation in the app ----------
REG.death = function (id) {
  const c = new Card(id, 131, 113);
  c.cut(P_('M55,406 A36,36 0 0 1 127,406Z'));
  rays(c, 91, 404, 34, 48, 112, 7, { jit: 6, ymax: 398, skip: (a) => Math.sin(a) > -0.12 });
  c.cut(P_('M306,70 A26,26 0 1 1 306,122 A20,23 0 1 0 306,70Z'));
  butterfly(c, 214, 286, 0.86, 12);
  let tr = '';
  for (const [x1, y1, x2, y2] of [[208, 366, 212, 356], [218, 346, 224, 338], [230, 328, 230, 318], [224, 310, 220, 304]]) tr += lens(x1, y1, x2, y2, 1.1);
  c.cut(P_(tr));
  c.stars([[348, 170, 8], [236, 132, 7], [60, 110, 9], [130, 180, 5], [330, 236, 6], [250, 76, 5]]);
  c.dust(36, (x, y) => (x < 190 && y > 280) || (x > 230 && y > 230) || Math.hypot(x - 214, y - 286) < 44 || Math.hypot(x - 306, y - 96) < 40);
  c.num('XIII');
  c.roof();
  c.chimney(24, 336, 24);
  c.chimney(134, 336, 24);
  // what is left of the fish
  const fy = 385;
  let b = lens(182, fy, 232, fy, 1.7);
  for (let i = 0; i < 6; i++) { const x = 190 + i * 7.6, h = 12 - Math.abs(i - 2) * 1.6; b += wedge(x - 4, fy - h, x, fy, 3.2, 0.5) + wedge(x - 4, fy + h, x, fy, 3.2, 0.5); }
  c.cut(P_(b) + P_(`M230,${fy - 12} C242,${fy - 12} 252,${fy - 6} 256,${fy} C252,${fy + 6} 242,${fy + 12} 230,${fy + 12}Z`) + circ(241, fy - 3, 3, ' fill="#fff"') + P_(`M186,${fy} L170,${fy - 12} L175,${fy} L170,${fy + 12}Z`));
  c.cat('side', 306, 403, { s: 1.06, face: 'stern', tail: 'M40,-10 C56,-10 62,-28 58,-50' });
  c.title('ТРАНСФОРМАЦИЯ', 25, 2);
  return c.svg();
};

// ---------- XIV Temperance ----------
const BOWL = 'M-29,-22 L29,-22 C29,-6 18,0 0,0 C-18,0 -29,-6 -29,-22Z';
REG.temperance = function (id) {
  const c = new Card(id, 141, 114);
  c.cut(P_(starPath(306, 112, [36, 19, 36, 19, 36, 19, 36, 19], 8, -Math.PI / 2, c.R)));
  rays(c, 306, 112, 16, 46, 72, 5, { jit: 5 });
  c.stars([[58, 86, 11], [150, 120, 6], [226, 176, 6], [350, 222, 7], [40, 190, 6]]);
  c.dust(36, (x, y) => Math.hypot(x - 306, y - 112) < 84 || (x > 60 && x < 240 && y > 220) || (x > 230 && y > 210));
  c.num('XIV');
  c.roof();
  c.chimney(40, 272, 52);
  // the upper bowl pours into the lower one
  c.cut(`<g transform="translate(70,270) rotate(24)">${P_(BOWL)}</g>`);
  c.cut(strokeCut('M102,262 C148,250 188,300 196,376', 7));
  c.cut(`<g transform="translate(196,402)">${P_(BOWL)}</g><ellipse cx="196" cy="383.5" rx="21" ry="2.6" fill="#fff"/>`);
  let sp = '';
  for (const [x, y, sz] of [[166, 360, 5.5], [226, 356, 5.5], [240, 372, 4.5], [154, 376, 4.5], [208, 344, 4]]) sp += drop(x, y, sz);
  c.cut(P_(sp));
  c.cat('side', 298, 403, { s: 1.1, face: 'open', tail: 'M40,-10 C56,-10 62,-28 58,-50', limbs: [['M-30,-66 C-52,-64 -74,-62 -95,-64', 13]] });
  c.title('УМЕРЕННОСТЬ', 29, 3);
  return c.svg();
};

// ---------- XV The Devil ----------
REG.devil = function (id) {
  const c = new Card(id, 151, 115);
  // star turned point down
  let pts = [];
  for (let i = 0; i < 5; i++) { const a = Math.PI / 2 + i * 4 * Math.PI / 5; pts.push(f(200 + Math.cos(a) * 44) + ',' + f(116 + Math.sin(a) * 44)); }
  c.cut(strokeCut('M' + pts.join(' L') + 'Z', 4.4));
  c.stars([[58, 84, 10], [342, 84, 10], [52, 190, 6], [350, 170, 6], [96, 130, 5]]);
  c.dust(36, (x, y) => Math.hypot(x - 200, y - 116) < 66 || (x > 150 && y > 170) || (x < 190 && y > 240));
  c.num('XV');
  c.roof();
  chimney2(c, 176, 294, 132, 4);
  // the cup going over the edge, and the one before it
  const CUP = `${P_('M-13,-24 L13,-24 L10,0 L-10,0Z')}<path d="M12,-19 C24,-19 24,-6 11,-6" fill="none" stroke="#000" stroke-width="3.6"/>`;
  c.cut(`<g transform="translate(160,292) rotate(-30)">${CUP}</g>`);
  c.cut(`<g transform="translate(120,352) rotate(-152)">${CUP}</g>`);
  let sp = '';
  for (const [x, y, sz] of [[104, 322, 5], [92, 346, 4.5], [112, 372, 4], [134, 322, 4]]) sp += drop(x, y, sz);
  c.cut(P_(sp) + P_('M84,402 L94,386 L103,402Z') + P_('M112,402 L118,391 L130,402Z') + P_('M140,402 L151,393 L156,402Z'));
  c.cat('side', 252, 297, { s: 1.0, face: 'narrow', tail: 'M36,-8 C64,-4 92,-14 96,-44 C98,-62 90,-76 86,-90', extra: P_('M73,-88 L99,-88 L86,-114Z'), limbs: [['M-30,-58 C-48,-50 -66,-40 -80,-26', 13]] });
  c.title('ДЬЯВОЛ', 42, 8);
  return c.svg();
};

// ---------- XVI The Tower ----------
// puffed-up tail: a zigzag outline along a cubic curve
function brushTail(p0, p1, p2, p3, w0, w1, n) {
  const pt = (t) => { const u = 1 - t; return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]; };
  const A = [], B = [];
  let tip;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = pt(Math.max(0, t - 0.02)), b = pt(Math.min(1, t + 0.02));
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
    const [x, y] = pt(t);
    const w = (w0 + (w1 - w0) * Math.pow(Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62), 0.8)) * (i % 2 ? 1 : 0.6);
    const back = i % 2 ? 3 : -2;
    A.push([x + nx * w - ux * back, y + ny * w - uy * back]); B.push([x - nx * w - ux * back, y - ny * w - uy * back]);
    if (i === n) tip = [x + ux * 9, y + uy * 9];
  }
  const q = (p) => f(p[0]) + ',' + f(p[1]);
  return 'M' + A.map(q).join(' L') + ' L' + q(tip) + ' L' + B.reverse().map(q).join(' L') + 'Z';
}
function leapCat(c, x, y, rot, flip, s) {
  const T = `translate(${x},${y}) rotate(${rot}) scale(${(flip ? -1 : 1) * s},${s})`;
  const body = 'M-58,-8 C-50,-36 8,-46 50,-36 C68,-31 72,-14 60,-4 C30,8 -30,10 -58,-8 Z';
  const strokes = [['M46,-12 L90,12', 11], ['M34,-4 L72,26', 11], ['M-48,-10 L-92,8', 11], ['M-38,-2 L-76,28', 11]];
  const HT = 'translate(64,-50) rotate(10)';
  const halo = 7.5 / s;
  const tail = P_(brushTail([-50, -14], [-76, -26], [-96, -50], [-88, -86], 7, 15, 10));
  const shapes = P_(body) + tail + `<g transform="${HT}">${P_(HEAD)}</g>`;
  let kb = `<g transform="${T}"><g stroke="#000" stroke-width="${halo}" stroke-linejoin="round">${shapes}</g>`;
  let k = `<g transform="${T}">${shapes}`;
  for (const [d, w] of strokes) {
    kb += `<path d="${d}" fill="none" stroke="#000" stroke-width="${w + halo}" stroke-linecap="round"/>`;
    k += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>`;
  }
  kb += `<g transform="${HT}">${P_(headWhiskers())}</g></g>`; k += '</g>';
  let d = '';
  for (let i = 0; i < 5; i++) d += wedge(-34 + i * 18, -40 - (i > 0 && i < 4 ? 3 : 0), -31 + i * 18, -27, 3.4);
  c.kb += kb; c.k += k;
  c.kk += `<g transform="${T}">${P_(d)}<g transform="${HT}">${face('round')}</g></g>`;
}
REG.tower = function (id) {
  const c = new Card(id, 161, 116);
  c.cut(P_('M324,34 L276,98 L300,102 L232,186 L268,126 L244,122 L298,34Z'));
  // sparks out of the broken top
  let sp = '';
  for (let i = 0; i < 9; i++) {
    const a = rad(-158 + i * 17), r0 = 24, r1 = 48 + (i % 2) * 16;
    sp += wedge(200 + Math.cos(a) * r1, 204 + Math.sin(a) * r1, 200 + Math.cos(a) * r0, 204 + Math.sin(a) * r0, 6, 0.7);
  }
  c.cut(P_(sp));
  let dr = '';
  for (const [x, y, sz] of [[70, 118, 7], [112, 88, 6], [50, 190, 7], [338, 176, 7], [354, 250, 6], [150, 372, 5], [250, 384, 5], [352, 118, 5], [42, 372, 5]]) dr += drop(x, y, sz);
  c.cut(P_(dr));
  c.dust(30, (x, y) => Math.abs(x - 200) < 60 || (x > 230 && y < 200) || (y > 216));
  c.num('XVI');
  c.roof();
  // the broken stack
  c.ink(P_('M174,404 L174,216 L184,204 L192,218 L200,202 L209,216 L217,206 L226,218 L226,404Z'));
  let kk = '';
  for (let i = 0; i < 11; i++) {
    const y = 236 + i * 16;
    kk += lens(178, y, 222, y, 0.6);
    for (const xx of (i % 2 ? [200] : [188, 212])) kk += lens(xx, y - 13, xx, y - 2, 0.5);
  }
  c.carve(P_(kk));
  // its cap and loose bricks in the air
  c.ink(`<rect x="-34" y="-7" width="68" height="14" transform="translate(140,152) rotate(-24)"/>`);
  for (const [x, y, r] of [[104, 206, 24], [276, 204, -32], [58, 238, 52], [330, 268, 14], [84, 158, -14], [262, 150, 40]]) c.ink(`<rect x="-10" y="-5.5" width="20" height="11" transform="translate(${x},${y}) rotate(${r})"/>`, 5);
  leapCat(c, 108, 308, -24, true, 0.62);
  leapCat(c, 292, 338, 24, false, 0.62);
  c.title('БАШНЯ', 44, 9);
  return c.svg();
};

// ---------- XIX The Sun ----------
function sunflower(c, x, top, R) {
  c.cut(strokeCut(`M${x},404 C${x - 5},${top + 64} ${x + 5},${top + 30} ${x},${top + R * 0.4}`, 3.6));
  c.cut(P_(lens(x, top + 58, x + 20, top + 44, 3.4) + lens(x, top + 74, x - 19, top + 62, 3.2)));
  let p = '';
  for (let i = 0; i < 13; i++) {
    const a = i * 2 * Math.PI / 13;
    p += wedge(x + Math.cos(a) * R, top + Math.sin(a) * R, x + Math.cos(a) * R * 0.42, top + Math.sin(a) * R * 0.42, R * 0.34, 0.45);
  }
  c.cut(P_(p) + circ(x, top, R * 0.5));
  let seeds = circ(x, top, R * 0.07, ' fill="#fff"');
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3; seeds += circ(x + Math.cos(a) * R * 0.27, top + Math.sin(a) * R * 0.27, R * 0.07, ' fill="#fff"'); }
  c.cut(seeds);
}
REG.sun = function (id) {
  const c = new Card(id, 191, 119);
  const cx = 200, cy = 162;
  c.cut(circ(cx, cy, 60));
  for (let i = 0; i < 20; i++) {
    const a = i * 2 * Math.PI / 20 - Math.PI / 2;
    const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
    const pt = (r, o) => [cx + ux * r + nx * (o || 0), cy + uy * r + ny * (o || 0)];
    if (i % 2 === 0) {
      const [x1, y1] = pt(140 + c.R() * 8), [x0, y0] = pt(72);
      if ((y1 < 58 && Math.abs(x1 - 200) < 50) || x1 < 26 || x1 > 374 || y1 < 26) continue;
      c.cut(P_(wedge(x1, y1, x0, y0, 10, 0.75)));
    } else {
      const a0 = pt(72), a1 = pt(86, 8), a2 = pt(100), a3 = pt(114, -8), a4 = pt(126);
      if (a4[1] < 58 && Math.abs(a4[0] - 200) < 50) continue;
      c.cut(strokeCut(`M${f(a0[0])},${f(a0[1])} Q${f(a1[0])},${f(a1[1])} ${f(a2[0])},${f(a2[1])} Q${f(a3[0])},${f(a3[1])} ${f(a4[0])},${f(a4[1])}`, 4.6));
    }
  }
  c.stars([[46, 70, 8], [354, 70, 8]]);
  c.dust(26, (x, y) => Math.hypot(x - cx, y - cy) < 156 || y > 290);
  c.num('XIX');
  c.roof();
  sunflower(c, 52, 316, 26);
  sunflower(c, 344, 300, 27);
  c.cat('stretch', 204, 403, { s: 1.1, face: 'closed' });
  c.title('СОЛНЦЕ', 42, 8);
  return c.svg();
};

// ---------- XX Judgement ----------
function headOnly(c, x, y, s, style, paws) {
  const T = `translate(${x},${y}) scale(${s})`;
  c.ink(`<g transform="${T}">${P_(HEAD)}</g>`, 7.5);
  c.cut(`<g transform="${T}">${P_(headWhiskers())}</g>`);
  c.carve(`<g transform="${T}">${face(style)}</g>`);
  for (const [px, py] of (paws || [])) {
    c.ink(`<ellipse cx="${px}" cy="${py}" rx="${f(10 * s)}" ry="${f(7.5 * s)}"/>`, 5);
    c.carve(P_(lens(px - 3 * s, py - 4 * s, px - 3.5 * s, py + 4 * s, 0.6) + lens(px + 3 * s, py - 4 * s, px + 3.5 * s, py + 4 * s, 0.6)));
  }
}
REG.judgement = function (id) {
  const c = new Card(id, 201, 120);
  // cloud under the number
  c.cut(circ(136, 96, 20) + circ(166, 82, 26) + circ(202, 76, 29) + circ(238, 82, 26) + circ(268, 96, 20) + `<rect x="118" y="92" width="168" height="24" rx="12"/>`);
  // the horn
  const A = [224, 104], B = [150, 208];
  const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const q = (t, o) => f(A[0] + dx * t + nx * o) + ',' + f(A[1] + dy * t + ny * o);
  c.cut(P_(`M${q(0, 3.5)} L${q(0.8, 6)} L${q(1, 25)} L${q(1, -25)} L${q(0.8, -6)} L${q(0, -3.5)}Z`));
  const ang = Math.atan2(ny, nx) * 180 / Math.PI;
  c.cut(`<ellipse cx="${B[0]}" cy="${B[1]}" rx="25" ry="7.5" transform="rotate(${f(ang)} ${B[0]} ${B[1]})"/><ellipse cx="${B[0]}" cy="${B[1]}" rx="17" ry="3.6" fill="#fff" transform="rotate(${f(ang)} ${B[0]} ${B[1]})"/>`);
  // banner with a fish
  c.cut(P_('M196,146 L236,156 L236,196 L216,188 L196,186Z') + `<path d="${lens(204, 168, 224, 172, 3.2)}" fill="#fff"/><path d="M222,172 L230,167 L229,179Z" fill="#fff"/>`);
  // sound
  let snd = '';
  const base = Math.atan2(uy, ux);
  for (const [r, n] of [[38, 3], [52, 4], [66, 5]]) for (let i = 0; i < n; i++) {
    const a = base + (i - (n - 1) / 2) * 0.3;
    snd += lens(B[0] + Math.cos(a - 0.1) * r, B[1] + Math.sin(a - 0.1) * r, B[0] + Math.cos(a + 0.1) * r, B[1] + Math.sin(a + 0.1) * r, 1.3);
  }
  c.cut(P_(snd));
  c.stars([[52, 92, 10], [348, 92, 10], [320, 190, 7], [56, 210, 6], [300, 262, 5]]);
  c.dust(30, (x, y) => (y < 130) || Math.hypot(x - 150, y - 208) < 90 || y > 250 || (x > 180 && x < 250 && y < 210));
  c.num('XX');
  c.roof();
  chimney2(c, 42, 320, 58, 2);
  chimney2(c, 300, 336, 58, 2);
  headOnly(c, 71, 300, 0.9, 'up', [[51, 321], [91, 321]]);
  headOnly(c, 329, 318, 0.84, 'up', [[311, 337], [347, 337]]);
  headOnly(c, 196, 374, 1.05, 'up', [[160, 400], [232, 400]]);
  c.title('СУД', 44, 14);
  return c.svg();
};

// ---------- XXI The World ----------
REG.world = function (id) {
  const c = new Card(id, 211, 121);
  const cx = 200, cy = 218, rx = 118, ry = 148;
  let lv = '';
  for (let i = 0; i < 46; i++) {
    const a = i * 2 * Math.PI / 46;
    const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
    if (y < 64 && Math.abs(x - 200) < 56) continue;
    const dir = Math.cos(a) >= 0 ? 1 : -1; // leaves climb towards the top on both sides
    let tx = Math.sin(a) * rx * dir, ty = -Math.cos(a) * ry * dir;
    const L = Math.hypot(tx, ty), ux = tx / L, uy = ty / L, nx = -uy, ny = ux;
    lv += lens(x, y, x + ux * 18 + nx * 10, y + uy * 18 + ny * 10, 3.6) + lens(x, y, x + ux * 18 - nx * 10, y + uy * 18 - ny * 10, 3.6);
  }
  c.cut(P_(lv));
  c.cut(P_(lens(186, 360, 214, 374, 2.6) + lens(214, 360, 186, 374, 2.6)));
  // the four tools are back in their corners
  yarn(c, 56, 78, 17);
  feather(c, 334, 100, 354, 58, 6.5);
  fishShape(c, 58, 366, 46, false);
  bell(c, 346, 378, 0.92);
  c.dust(24, (x, y) => Math.hypot((x - cx) / 140, (y - cy) / 170) < 1 || y > 330 || y < 110);
  c.num('XXI');
  c.roof();
  // asleep, curled into a ring: head on the paws, tail wrapped round to the chin
  const T = `translate(${cx},${cy + 4})`;
  const bx = 10, brx = 66, bry = 50;
  const HT = 'translate(-52,22) rotate(-26) scale(0.96)';
  const el = (rxx, ryy, deg) => [bx + Math.cos(rad(deg)) * rxx, Math.sin(rad(deg)) * ryy];
  const t0 = el(brx + 4, bry + 4, -24), t1 = el(brx + 5, bry + 5, 124);
  const tailD = `M${f(t0[0])},${f(t0[1])} A${brx + 5},${bry + 5} 0 0 1 ${f(t1[0])},${f(t1[1])}`;
  const shapes = `<ellipse cx="${bx}" cy="0" rx="${brx}" ry="${bry}"/><g transform="${HT}">${P_(HEAD)}</g>`;
  c.kb += `<g transform="${T}"><g stroke="#000" stroke-width="7.5" stroke-linejoin="round">${shapes}</g><path d="${tailD}" fill="none" stroke="#000" stroke-width="20.5" stroke-linecap="round"/><g transform="${HT}">${P_(headWhiskers())}</g></g>`;
  c.k += `<g transform="${T}">${shapes}<path d="${tailD}" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/></g>`;
  let d = '';
  for (const deg of [222, 244, 266, 288, 310, 332]) {
    const a = rad(deg), ex = bx + Math.cos(a) * brx, ey = Math.sin(a) * bry;
    d += wedge(ex, ey, ex - Math.cos(a) * 15, ey - Math.sin(a) * 13, 3.6);
  }
  // rings on the tail
  for (const deg of [40, 62, 84, 104]) {
    const a = el(brx + 11, bry + 11, deg), b2 = el(brx + 1, bry + 1, deg + 4);
    d += lens(a[0], a[1], b2[0], b2[1], 1.1);
  }
  const e0 = el(brx - 1.5, bry - 1.5, -2), e1 = el(brx - 1.5, bry - 1.5, 112);
  const edge = `M${f(e0[0])},${f(e0[1])} A${brx - 1.5},${bry - 1.5} 0 0 1 ${f(e1[0])},${f(e1[1])}`;
  c.kk += `<g transform="${T}">${strokeCut(edge, 2.2)}${strokeCut('M2,-12 C16,-36 56,-28 58,4 C59,22 44,32 22,32', 2.4)}${P_(d)}<g transform="${HT}">${strokeCut(HEAD, 2.6)}${face('closed')}</g></g>`;
  c.title('МИР', 44, 14);
  return c.svg();
};

// ---------- matrix numbering (Ladini: 8 = Justice, 11 = Strength, 22 = Fool): same art, other numeral ----------
REG['fool-m'] = (id) => REG.fool(id, 'XXII');
REG['strength-m'] = (id) => REG.strength(id, 'XI');
REG['justice-m'] = (id) => REG.justice(id, 'VIII');
