// Pixel art: the characters and the five rooms. Everything is drawn by code, once
// for each screen size. After that only flames, screens and signals change colour.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const ramp = (s) => s.split(" ").map((c) => rgb("#" + c));
const rnd = (x, y) => {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = rnd(xi, yi), b = rnd(xi + 1, yi), c = rnd(xi, yi + 1), d = rnd(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};
const clouds = (x, y) => vnoise(x, y) * 0.6 + vnoise(x * 2.2, y * 2.2) * 0.4;

// Takes the glare off: the brighter a colour, the more it is dimmed.
// `top` is the brightest value anything can reach (255 would be full white).
const soften = (c, top) => { const m = Math.max(c[0], c[1], c[2], 1), k = (top * (1 - Math.exp(-m / top))) / m; return [c[0] * k, c[1] * k, c[2] * k]; };
// How much light a room gets: 1 is as drawn, more is brighter.
const lit = (c, light) => soften([c[0] * light, c[1] * light, c[2] * light], 210);
const lamps = {};
function litSets(light) { return lamps[light] || (lamps[light] = SETS.map((s) => s.map((c) => lit(c, Math.min(light, 1.2))))); }
function lightWorld(W, light) {
  for (let o = 0; o < W.img.length; o += 4) { const c = lit([W.img[o], W.img[o + 1], W.img[o + 2]], light); W.img[o] = c[0]; W.img[o + 1] = c[1]; W.img[o + 2] = c[2]; }
}

/* ---------- characters ---------- */

// drawing tools that work on anything with a dot(x, y, colour)
const penFor = (dot) => {
  const pen = {
    dot,
    rect(x, y, rw, rh, c) { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) dot(x + i, y + j, c); },
    oval(cx, cy, rx, ry, c) {
      for (let y = Math.ceil(cy - ry); y <= cy + ry; y++) for (let x = Math.ceil(cx - rx); x <= cx + rx; x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) dot(x, y, c);
    },
    // rows of [y, left, right], joined up in between
    shape(rows, c) {
      for (let k = 0; k + 1 < rows.length; k++) {
        const [y0, l0, r0] = rows[k], [y1, l1, r1] = rows[k + 1];
        for (let y = y0; y <= y1; y++) {
          const t = (y - y0) / Math.max(1, y1 - y0);
          for (let x = Math.round(l0 + (l1 - l0) * t); x <= Math.round(r0 + (r1 - r0) * t); x++) dot(x, y, c);
        }
      }
    },
  };
  return pen;
};
// a thick bent line through the points
const limb = (p, pts, t, c) => {
  for (let k = 0; k + 1 < pts.length; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) p.rect(Math.round(x0 + (x1 - x0) * i / n - t / 2), Math.round(y0 + (y1 - y0) * i / n - t / 2), t, t, c);
  }
};
const GLOW = 600; // the brightest a character may get
function sprite(w, h, paint) {
  const g = Array(w * h).fill(null);
  const pen = penFor((x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) g[y * w + x] = c; });
  paint(pen);
  const mul = (hex, k) => rgb(hex).map((v) => Math.min(255, Math.round(v * k)));
  const make = (dim) => {
    const c = document.createElement("canvas");
    c.width = w + 2; c.height = h + 1;
    const q = c.getContext("2d"), im = q.createImageData(w + 2, h + 1);
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? null : g[y * w + x]);
    for (let y = -1; y < h; y++) for (let x = -1; x <= w; x++) {
      const col = at(x, y), o = ((y + 1) * (w + 2) + x + 1) * 4;
      let v = null;
      if (col) {
        // light comes from the left: a lit edge there, two shaded columns on the right
        const wide = at(x - 3, y) === col || at(x + 3, y) === col;
        v = mul(col, !wide ? 1 : at(x + 1, y) !== col ? 0.72 : at(x + 2, y) !== col ? 0.84 : at(x - 1, y) !== col ? 1.14 : 1);
      } else if (at(x - 1, y) || at(x + 1, y) || at(x, y + 1) || at(x, y - 1)) v = [15, 12, 27];
      if (v && col) v = soften(v, GLOW);
      if (v) { for (let i = 0; i < 3; i++) im.data[o + i] = dim ? v[i] * 0.86 + [15, 12, 27][i] * 0.3 : v[i]; im.data[o + 3] = 255; }
    }
    q.putImageData(im, 0, 0);
    return c;
  };
  return { on: make(false), off: make(true), w: w + 2, h: h + 1 };
}

const PAINT = {
  // Pose 0 is meditation: eyes shut and hands on his knees in chin mudra, the tip of the first
  // finger touching the thumb. 1 is eyes half open, 2 open, 3 open with his palms resting.
  sage: (pose) => sprite(46, 41, (p) => {
    const eyes = Math.min(+pose, 2), rest = +pose === 3;
    const skin = "#b87850", lite = "#d3925f", robe = "#f08a2c", fold = "#b85a1c", white = "#77726b", dark = "#5a2f28", o = 5;
    p.oval(23, 35, 17, 5, robe); p.rect(14, 36, 18, 1, fold); p.oval(13, 38, 6, 2, skin); p.oval(33, 38, 6, 2, skin);
    p.shape([[18, 11 + o, 24 + o], [22, 9 + o, 27 + o], [31, 11 + o, 25 + o]], skin);
    p.shape([[18, 18 + o, 25 + o], [24, 13 + o, 26 + o], [32, 9 + o, 27 + o]], robe);
    for (const s of [0, 1]) { // arms, straight down to the knees, then the hands
      const X = (x) => (s ? 45 - x : x);
      limb(p, [[X(15), 21], [X(10), 26], [X(8), 31]], 4, skin);
      if (rest) { // the back of the hand, with the fingers over the knee
        for (let x = 6; x < 12; x++) for (let y = 31; y < 35; y++) p.dot(X(x), y, lite);
        for (const x of [6, 8, 10]) for (let y = 35; y < 38; y++) { p.dot(X(x), y, lite); p.dot(X(x + 1), y, "#96593c"); }
        continue;
      }
      for (let x = 5; x < 9; x++) for (let y = 31; y < 35; y++) p.dot(X(x), y, skin); // palm
      for (const [x, y] of [[6, 30], [5, 29], [4, 28], [3, 28], [2, 28], [1, 29], [1, 30], [2, 31], [3, 31], [4, 31]]) p.dot(X(x), y, lite); // finger and thumb make a ring
      for (const [y, n] of [[33, 5], [35, 4]]) for (let i = 0; i < n; i++) p.dot(X(5 - i), y, lite); // the other fingers
    }
    p.oval(23, 11, 6, 7, skin); p.oval(23, 3, 3, 3, white); p.shape([[4, 19, 27], [7, 17, 29]], white);
    p.shape([[13, 17, 29], [18, 18, 28], [25, 22, 24]], white); p.rect(16, 8, 2, 7, white); p.rect(29, 8, 1, 7, white);
    p.rect(23, 11, 1, 2, "#96593c"); p.rect(21, 15, 5, 1, "#6b5f58");
    for (const x of [19, 25]) {
      if (!eyes) p.rect(x, 10, 3, 1, dark);
      else { p.rect(x, 8, 3, 1, white); p.rect(x, 9, 3, 1, eyes > 1 ? "#f7efe0" : dark); p.rect(x, 10, 3, 1, "#f7efe0"); p.dot(x + (eyes > 1 ? 0 : 1), 10, "#1a1114"); if (eyes > 1) p.dot(x, 9, "#1a1114"); }
    }
    for (let i = 0; i < 6; i++) p.dot(17 + i * 0.7, 20 + i * 1.6, "#7a2c20");
  }),
  // the caveman's friend: lean, hair tied up with a bone, and a bowl of fruit for the altar.
  // Steps 1 and 2 are walking.
  friend: (step) => sprite(30, 48, (p) => {
    const skin = "#a86a42", dk = "#83502f", hair = "#1d1518", hide = "#3f9a78", stripe = "#256350", bone = "#e9dfc6";
    const a = +step === 1 ? 4 : +step === 2 ? -3 : 0;
    limb(p, [[17, 34], [18 + a / 2, 39], [18 + a, 45]], 4, dk); p.rect(14 + a, 45, 6, 3, dk);
    limb(p, [[12, 34], [11 - a / 2, 39], [11 - a, 45]], 4, skin); p.rect(7 - a, 45, 6, 3, skin);
    p.shape([[18, 8, 21], [23, 8, 22], [30, 9, 20]], skin);
    p.shape([[18, 8, 13], [22, 8, 18], [27, 8, 21], [37, 6, 22]], hide);
    for (const [x, y] of [[11, 24], [16, 27], [9, 29], [14, 32], [19, 31], [8, 35], [17, 35]]) p.rect(x, y, 3, 1, stripe);
    for (let x = 6; x < 23; x += 3) p.rect(x, 38, 2, 1, hide);
    p.oval(14, 11, 6, 7, skin); p.shape([[3, 11, 18], [6, 9, 21], [8, 14, 21], [15, 18, 22], [20, 19, 21]], hair);
    p.oval(17, 2, 3, 2.4, hair); p.rect(12, 2, 10, 1, bone); p.dot(11, 1, bone); p.dot(11, 3, bone); p.dot(22, 1, bone); p.dot(22, 3, bone);
    p.rect(9, 9, 3, 1, hair); p.rect(14, 9, 3, 1, hair); p.rect(9, 11, 2, 2, "#f4efe6"); p.dot(9, 11, "#1a1114"); p.dot(9, 12, "#1a1114"); p.rect(14, 11, 2, 2, "#f4efe6"); p.dot(14, 11, "#1a1114"); p.dot(14, 12, "#1a1114");
    p.rect(11, 12, 2, 3, dk); p.rect(10, 16, 5, 1, "#f4efe6"); p.shape([[17, 10, 15], [19, 11, 14]], hair);
    limb(p, [[19, 21], [18, 27], [9, 29]], 3, skin);
    p.oval(3.5, 23, 2, 2, "#d9483b"); p.oval(7.5, 22.5, 2.2, 2.2, "#f2bf4e"); p.oval(11, 23.5, 1.8, 1.8, "#d9483b"); p.shape([[25, 1, 13], [28, 3, 11]], "#8a5a34"); p.rect(1, 25, 13, 1, "#b07a48");
  }),
  // a masala film hero: big quiff, dark glasses, moustache, scarf and an open jacket
  hero: () => sprite(34, 50, (p) => {
    const skin = "#b9784e", hair = "#17131c", jac = "#e0a01e", vest = "#f4f0e6", red = "#d32f35", jean = "#34507e", gold = "#ffe07a";
    p.shape([[33, 10, 23], [39, 8, 15], [47, 6, 12]], jean); p.shape([[36, 18, 24], [47, 20, 26]], jean);
    p.rect(4, 46, 10, 4, "#6b3a22"); p.rect(20, 46, 10, 4, "#6b3a22");
    p.shape([[19, 8, 25], [23, 6, 27], [34, 8, 25]], jac); p.shape([[19, 14, 19], [34, 12, 21]], vest);
    p.rect(9, 33, 16, 2, "#4a2a1c"); p.rect(15, 33, 4, 2, gold);
    p.shape([[20, 4, 8], [26, 1, 6], [32, 5, 9]], jac); p.oval(9, 32, 2.5, 2, skin); // one hand on the belt
    p.shape([[20, 25, 29], [25, 27, 32], [27, 28, 32]], jac); p.shape([[14, 29, 32], [26, 28, 32]], jac); p.oval(30, 12, 2.5, 2.5, skin); p.rect(29, 7, 2, 4, skin); // one finger up
    p.shape([[18, 11, 22], [21, 13, 20]], red); p.shape([[20, 11, 14], [27, 8, 12]], red);
    p.oval(16.5, 11.5, 6, 7, skin); p.shape([[1, 17, 25], [3, 12, 27], [5, 10, 25], [6, 10, 23]], hair); p.rect(10, 6, 2, 6, hair); p.rect(21, 6, 2, 6, hair); // swept-up hair
    for (let i = 0; i < 7; i++) { p.dot(13 + i * 1.6, 5 - i * 0.5, "#5b4a58"); p.dot(16 + i * 1.4, 6 - i * 0.6, "#40343f"); }
    p.rect(12, 7, 9, 2, skin);
    p.rect(11, 9, 5, 4, "#0c0a10"); p.rect(18, 9, 5, 4, "#0c0a10"); p.rect(16, 9, 2, 1, "#0c0a10"); p.dot(12, 10, "#9fd0e8"); p.dot(19, 10, "#9fd0e8");
    p.rect(12, 15, 10, 2, hair); p.dot(11, 16, hair); p.dot(22, 16, hair); p.dot(11, 14, hair); p.dot(22, 14, hair); p.rect(15, 17, 4, 1, "#fff8ee");
  }),
  // hunts for bugs with a magnifying glass
  detective: () => sprite(36, 50, (p) => {
    const coat = "#b08a55", dk = "#8a6838", skin = "#c98f63", hat = "#8a6838", ink = "#1f1720";
    p.rect(10, 41, 4, 6, "#3a3f4e"); p.rect(17, 41, 4, 6, "#3a3f4e"); p.rect(7, 46, 7, 4, "#4a2c1c"); p.rect(17, 46, 7, 4, "#4a2c1c");
    p.shape([[21, 8, 23], [30, 7, 24], [43, 4, 27]], coat); p.shape([[21, 13, 18], [27, 15, 16]], "#e9e4d6"); p.rect(15, 22, 2, 6, "#a8323c"); p.rect(7, 32, 18, 2, dk); p.rect(14, 32, 4, 2, "#f2bf4e"); p.rect(15, 35, 1, 8, dk);
    p.shape([[20, 6, 12], [25, 10, 13]], dk); p.shape([[20, 19, 25], [25, 18, 21]], dk); // collar
    p.shape([[22, 4, 8], [33, 3, 7]], coat); p.oval(5, 35, 2.2, 2.2, skin);
    p.shape([[22, 23, 26], [27, 26, 30], [29, 27, 31]], coat); p.shape([[22, 28, 31], [28, 28, 31]], coat); p.oval(29.5, 21, 2.2, 2.2, skin);
    p.rect(29, 17, 2, 5, "#5a3a22"); p.oval(30, 12, 5.4, 5.4, "#c9a24a"); p.oval(30, 12, 3.8, 3.8, "#9fd0e0"); p.rect(28, 10, 1, 2, "#ffffff");
    p.oval(15.5, 13, 6, 7, skin); p.rect(9, 10, 1, 4, ink); p.rect(21, 10, 1, 4, ink);
    for (const x of [12, 17]) { p.rect(x, 12, 3, 2, "#f4efe6"); p.rect(x + 1, 12, 1, 2, ink); } p.rect(12, 16, 8, 1, ink); p.dot(11, 17, ink); p.dot(20, 17, ink); p.rect(15, 13, 1, 2, "#a9724b"); p.rect(14, 18, 4, 1, "#8a4a3a");
    p.shape([[1, 11, 20], [7, 10, 21]], hat); p.rect(10, 7, 12, 2, ink); p.rect(6, 9, 20, 2, hat);
  }),
  // Floppy: a small robot puppy with a flip-flop inside. The bit it holds shows on
  // its chest, and its ears are floppy disks.
  floppy: (mood, wag) => sprite(24, 25, (p) => {
    const tone = mood === "?" ? "#ff6f7d" : mood === "1" ? "#ffe07a" : "#6fe0c4", steel = "#93a0ae", lite = "#c3ced8", dark = "#4d5764", ink = "#0b0f16";
    (wag ? [[18, 19], [19, 18], [20, 17], [21, 16]] : [[18, 19], [19, 18], [19, 17], [19, 16]]).forEach(([x, y]) => p.rect(x, y, 1, 2, dark)); // the tail is an aerial
    p.rect(wag ? 21 : 18, wag ? 14 : 14, 2, 2, tone);
    p.rect(6, 14, 11, 9, steel); p.rect(8, 15, 7, 7, ink); // sitting body, with the bit on its chest
    ({ 0: "111 101 101 101 111", 1: "010 110 010 010 111", "?": "111 001 011 000 010" })[mood].split(" ").forEach((r, j) => [...r].forEach((b, i) => { if (b === "1") p.dot(10 + i, 16 + j, tone); }));
    p.rect(5, 22, 5, 3, lite); p.rect(13, 22, 5, 3, lite); p.dot(7, 24, dark); p.dot(15, 24, dark); // paws
    p.rect(4, 3, 15, 11, steel); p.rect(5, 2, 13, 1, lite); p.rect(5, 13, 13, 1, dark); // a big head
    p.rect(5, 4, 13, 6, ink);
    if (mood === "?") for (const x of [6, 13]) { p.dot(x, 5, tone); p.dot(x + 3, 5, tone); p.rect(x + 1, 6, 2, 2, tone); p.dot(x, 8, tone); p.dot(x + 3, 8, tone); }
    else for (const x of [6, 13]) { p.rect(x, 5, 4, 4, tone); p.rect(x + 1, 6, 2, 3, ink); p.dot(x + 1, 6, "#ffffff"); }
    p.rect(8, 10, 7, 3, lite); p.rect(10, 10, 3, 1, ink); p.rect(11, 12, 1, 2, "#ff8f8f"); // muzzle, nose and tongue
    for (const x of [0, 18]) { p.rect(x, 3, 5, 8, "#3d4756"); p.rect(x + 1, 3, 3, 2, lite); p.rect(x + 1, 7, 3, 3, "#d5cfbf"); }
    p.rect(11, 0, 1, 2, dark); p.dot(11, 0, tone);
  }),
  // small and lean, holding the rope with one long arm
  monkey: () => sprite(24, 36, (p) => {
    const fur = "#96603a", dark = "#6f4528", face = "#e0b184", ink = "#1d1210", yel = "#ffd04a";
    for (const [x, y] of [[8, 26], [6, 27], [4, 27], [2, 26], [1, 24], [2, 22], [4, 22]]) p.rect(x, y, 2, 2, dark); // tail
    p.shape([[2, 18, 19], [11, 17, 18], [18, 13, 15]], fur); p.rect(17, 0, 4, 3, face);
    p.shape([[16, 9, 14], [21, 10, 13], [26, 9, 14]], fur); p.shape([[18, 11, 13], [25, 11, 12]], face);
    p.shape([[25, 9, 11], [29, 7, 8], [33, 9, 10]], fur); p.rect(8, 33, 4, 2, face);
    p.shape([[25, 13, 14], [29, 15, 16], [32, 14, 15]], fur); p.rect(14, 32, 4, 2, face);
    p.shape([[17, 8, 10], [20, 5, 6], [21, 3, 5]], fur); p.rect(2, 20, 2, 2, face); p.shape([[14, 0, 1], [17, 0, 1], [20, 1, 3]], yel); p.dot(0, 13, dark);
    p.oval(5, 10, 1.9, 2.2, face); p.oval(17, 10, 1.9, 2.2, face); p.oval(11, 9, 5.4, 5.4, fur); p.rect(11, 2, 1, 2, fur);
    p.oval(8.7, 8.6, 2.1, 2.4, face); p.oval(13.3, 8.6, 2.1, 2.4, face); p.oval(11, 12, 3.8, 2.4, face);
    p.rect(8, 8, 1, 2, ink); p.rect(13, 8, 1, 2, ink); p.dot(10, 11, ink); p.dot(12, 11, ink); p.rect(9, 13, 5, 1, "#8a3b30");
  }),
  weight: () => sprite(13, 15, (p) => {
    const m = "#7d8896", l = "#a9b4c1", ink = "#1b222c";
    p.rect(5, 0, 3, 1, l); p.rect(4, 1, 1, 2, l); p.rect(8, 1, 1, 2, l); p.shape([[3, 2, 10], [14, 0, 12]], m); p.rect(2, 3, 9, 1, l);
    "10001 11011 10101 10001 10001".split(" ").forEach((r, j) => [...r].forEach((b, i) => { if (b === "1") p.dot(4 + i, 7 + j, ink); }));
  }),
  pulley: () => sprite(15, 15, (p) => {
    p.oval(7, 7, 7, 7, "#8d98a6"); p.oval(7, 7, 5.2, 5.2, "#3a424f"); p.rect(6, 2, 2, 11, "#8d98a6"); p.rect(2, 6, 11, 2, "#8d98a6"); p.oval(7, 7, 1.6, 1.6, "#d5dde6");
  }),
  // an ivory raja, carved like an old Indian chess piece
  king: () => sprite(32, 54, (p) => {
    const iv = "#efdfba", skin = "#b87850", sh = "#c9ad7c", dk = "#4a3040", red = "#b8323f", gold = "#f2bf4e", green = "#3f9a78";
    p.rect(2, 49, 28, 5, iv); p.rect(4, 46, 24, 3, sh); for (let x = 4; x < 28; x += 4) p.rect(x, 50, 2, 3, red); // a lotus base
    p.shape([[25, 9, 22], [30, 6, 25], [36, 7, 24], [46, 4, 27]], iv);
    p.shape([[26, 9, 12], [36, 17, 20], [46, 22, 26]], red); p.shape([[26, 8, 8], [36, 16, 16], [46, 21, 21]], gold); // a sash
    p.shape([[27, 5, 9], [33, 3, 7], [37, 8, 13]], iv); p.shape([[27, 22, 26], [33, 24, 28], [37, 18, 23]], iv); p.rect(12, 36, 8, 3, skin); // folded hands
    p.rect(4, 31, 4, 1, gold); p.rect(24, 31, 4, 1, gold); p.rect(8, 42, 15, 1, gold);
    p.oval(15.5, 18, 7.5, 8, skin); p.rect(7, 19, 2, 4, gold); p.rect(23, 19, 2, 4, gold); // earrings
    p.shape([[25, 11, 20], [27, 13, 18]], gold); p.oval(15.5, 28, 1.5, 1.5, green);
    p.oval(15.5, 9, 10, 6, red); p.shape([[7, 6, 14], [12, 9, 25]], "#d9525a"); p.rect(7, 12, 18, 2, gold); // turban, jewel and plume
    p.oval(15.5, 9, 2, 2.5, gold); p.dot(15, 9, green); p.dot(16, 9, green); p.shape([[0, 17, 19], [3, 16, 19], [6, 15, 16]], "#f7efe0");
    for (const x of [11, 18]) { p.rect(x, 17, 3, 2, "#f7efe0"); p.rect(x + 1, 17, 1, 2, dk); } p.rect(10, 15, 4, 1, dk); p.rect(18, 15, 4, 1, dk);
    p.rect(11, 21, 4, 1, dk); p.rect(17, 21, 4, 1, dk); p.rect(13, 22, 6, 1, dk); p.dot(10, 20, dk); p.dot(9, 19, dk); p.dot(21, 20, dk); p.dot(22, 19, dk); p.rect(15, 18, 2, 2, "#96593c"); p.rect(14, 24, 4, 1, "#7a3a34");
  }),
};
const made = {};
let CAVEMAN = null; // cut out of the home page picture when it loads
let SITTING = null;
function actor(id, mood, wag) {
  if (id === "caveman") return CAVEMAN;
  if (id !== "floppy" && id !== "sage" && id !== "friend") mood = "";
  const key = id + (mood || "0") + (id === "floppy" && !!wag);
  return made[key] || (made[key] = PAINT[id](mood || "0", wag));
}

/* ---------- rooms ---------- */

// Colours that rotate: flame, green signal, rain on film, lamp glow, amber signal, river, moonlit glass
const SETS = [
  ramp("ffe9a8 ffc65a ff9238 f25a24 b8344a f25a24 ff9238 ffc65a"),
  ramp("d6fff0 6fe0c4 2f8f86 1f5f62 1f5f62 1f5f62 1f5f62 2f8f86"),
  ramp("b8c4d0 7c8894 59636e 4c555f 4c555f 4c555f 59636e 7c8894"),
  ramp("ffb04a f79c40 e98838 d87634 c96a34 d87634 e98838 f79c40"),
  ramp("fff0b0 ffb347 a85a3a 5c3a48 5c3a48 5c3a48 5c3a48 a85a3a"),
  ramp("2f6f86 3a8094 4c93a4 6cacb6 a4d2cc 6cacb6 4c93a4 3a8094"),
  ramp("8fb4dc 86aad4 7da0cc 7496c2 7da0cc 86aad4 8fb4dc 98bee4"),
];
const SPEED = [0.6, 0.5, 0.7, 0.35, 0.4, 0.22, 0.2];

function canvasWorld(w, h) {
  const img = new Uint8ClampedArray(w * h * 4), cyc = new Uint8Array(w * h);
  const put = (x, y, c) => {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x; img.set(c, i * 4); img[i * 4 + 3] = 255; cyc[i] = 0;
  };
  const shade = (x, y, r, v) => {
    x = Math.floor(x); y = Math.floor(y);
    const t = Math.max(0, Math.min(0.999, v)) * (r.length - 1);
    put(x, y, r[Math.min(r.length - 1, Math.floor(t + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16))]);
  };
  const cycle = (x, y, set, phase) => {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    img[(y * w + x) * 4 + 3] = 255;
    cyc[y * w + x] = 1 + set * 8 + (((phase | 0) % 8) + 8) % 8;
  };
  const rect = (x, y, rw, rh, fn) => { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) fn(x + i, y + j, i, j); };
  const flame = (fx, fy, size) => {
    for (let y = 0; y < size; y++) {
      const half = y < size * 0.3 ? size * 0.22 + y * 0.3 : (size - y) * 0.42;
      for (let x = -Math.floor(half); x <= half; x++) if (rnd(x + 50, y) > y / size / 2) cycle(fx + x, fy - y, 0, y * 0.9 + Math.abs(x) * 1.3);
    }
  };
  return { img, cyc, w, h, put, shade, cycle, rect, flame, motes: null };
}

// four figures: carved on the stone wall, and painted on the cave wall
const elephant = (p) => {
  p.oval(16, 10, 9, 6.5); p.oval(6, 8, 5, 5); p.shape([[8, 1, 5], [14, 0, 2], [19, 0, 2]]); p.rect(0, 19, 4, 1);
  p.rect(8, 14, 4, 8); p.rect(13, 15, 3, 6); p.rect(20, 13, 4, 9); p.rect(25, 9, 1, 6); p.shape([[11, 3, 4], [14, 3, 6]]);
  p.rect(12, 1, 9, 3); p.oval(9, 8, 2, 3.5, 1); p.oval(9.5, 8, 1.2, 2.5); p.dot(4, 7, 1); for (let x = 12; x < 22; x += 2) p.dot(x, 6, 1);
};
const horse = (p) => {
  p.oval(14, 11, 7, 4); p.shape([[3, 5, 7], [8, 6, 11], [12, 8, 13]]); p.shape([[3, 3, 7], [6, 1, 6]]); p.rect(6, 1, 1, 2);
  p.shape([[13, 8, 10], [17, 5, 7], [21, 6, 7]]); p.rect(11, 13, 2, 9); p.rect(18, 12, 2, 10); p.shape([[13, 20, 21], [17, 21, 22], [21, 20, 21]]); p.shape([[8, 20, 22], [14, 23, 24]]);
  p.dot(4, 4, 1); p.rect(12, 7, 5, 1, 1);
};
const chariot = (p) => {
  p.oval(17, 15, 6.5, 6.5); p.oval(17, 15, 4.7, 4.7, 1); p.rect(17, 9, 1, 13); p.rect(11, 15, 13, 1); p.oval(17, 15, 1.5, 1.5);
  for (const d of [-3, -2, 2, 3]) { p.dot(17 + d, 15 + d); p.dot(17 + d, 15 - d); }
  p.rect(11, 7, 13, 2); p.rect(23, 1, 1, 7); p.rect(12, 1, 1, 7); p.shape([[-1, 17, 18], [1, 11, 24]]); p.oval(17, 4, 1.5, 1.6); p.rect(16, 5, 4, 3); p.shape([[8, 8, 11], [12, 0, 3]]);
};
const soldier = (p) => {
  p.oval(12, 3, 2.6, 2.8); p.rect(9, 0, 6, 1); p.shape([[6, 9, 15], [13, 10, 14], [16, 8, 16]]); p.rect(8, 16, 3, 6); p.rect(14, 16, 3, 6);
  p.rect(20, -1, 1, 23); p.shape([[-2, 20, 20], [1, 19, 21]]); p.shape([[7, 15, 17], [10, 18, 20]]); p.oval(7, 10, 4, 4.5); p.oval(7, 10, 2, 2.4, 1); p.dot(7, 10);
};

const ROOM_ART = {
  // the cave wall behind each list of articles, with old paintings on it
  cave(W, F, cx) {
    const { w, h, shade } = W, rock = ramp("0c0908 1d1512 35261d 54402f 7a5f45 a3845f"), wide = w > h;
    const py = Math.round(h * (wide ? 0.6 : 0.79)), ink = [ramp("a03c1e d8602c"), ramp("1c0f0b 2c1811")];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      shade(x, y, rock, 0.12 + Math.max(0, 1 - Math.hypot((x - cx) * 0.8, y - py) / (h * 0.7)) * 0.42 + (clouds(x / 22 + 3, y / 15) - 0.5) * 0.5 + (vnoise(x / 3, y / 2) - 0.5) * 0.14 - (Math.abs(vnoise(x / 30 + 7, y / 12) - 0.5) < 0.012 ? 0.2 : 0));
    const draw = (x0, y0, tone, figure, k = 1) => {
      const m = new Set(); figure(penFor((x, y, off) => { const n = Math.round(y) * 4096 + Math.round(x); if (off) m.delete(n); else m.add(n); }));
      for (const n of m) { const x = n % 4096, y = Math.floor(n / 4096); if (rnd(x + x0, y + y0) > 0.1) shade(x0 + x * k, y0 + y, ink[tone], 0.4 + rnd(x, y) * 0.5); }
    };
    const hand = (p) => { p.oval(5, 9, 3.2, 3.4); for (const [x, y, r] of [[2, 2, 5], [4, 0, 7], [6, 0, 7], [8, 2, 5]]) p.rect(x, y, 1, r); p.shape([[7, 0, 0], [10, 2, 3]]); };
    draw(cx - 58, py - 14, 0, horse); draw(cx - 24, py - 22, 0, horse); draw(cx + 12, py - 12, 1, elephant); draw(cx + 42, py - 20, 0, soldier);
    draw(cx - 40, py + 14, 1, hand); draw(cx - 6, py + 10, 0, hand); draw(cx + 46, py + 12, 0, hand);
    W.motes = { color: [255, 200, 130], n: 14, dy: -0.15, dx: 0.1, floor: h };
  },

  forest(W, F, cx) {
    const { w, h, shade, put, cycle } = W;
    const mist = ramp("1c4038 2c5c48 4c8258 86ac66 c6cf80 f4e8a6"), leaf = ramp("07130f 0d2219 153626 225036 3a7044 68984e a2bc60");
    const bark = ramp("0b0f0d 1a1a15 30291f 4c3d2b 705a3c a08656"), grass = ramp("0b1c14 14301e 214a2a 376a36 5f8e42 98b254"), rock = ramp("1a1f22 2c3436 454f4e 67726c 8f998a c2c6a8");
    const far = F - 40, near = F - 7, gx = cx - 12, gy = F * 0.36; // the ground runs from far to near
    for (let y = 0; y < far; y++) for (let x = 0; x < w; x++) {
      const glow = 1 - Math.hypot((x - gx) * 0.8, y - gy) / (F * 0.86), ray = Math.sin((x - gx + (y - gy) * 0.55) / 9) > 0.55 ? 0.1 : 0;
      shade(x, y, mist, 0.1 + glow * 0.95 + (glow > 0.2 ? ray : 0) + (clouds(x / 26, y / 12) - 0.5) * 0.22);
    }
    const clump = (x0, y0, r, v) => { for (let k = 0; k < r * r * 0.55; k++) {
      const a = rnd(x0 + k, y0) * 6.283, q = Math.sqrt(rnd(y0 + k, x0)) * r, lx = Math.round(x0 + Math.cos(a) * q * 1.3), ly = Math.round(y0 + Math.sin(a) * q * 0.8);
      const lit = v + (y0 - ly) / r * 0.24 + (rnd(lx, ly) - 0.5) * 0.24;
      for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) if (Math.abs(i) + Math.abs(j) * 1.5 < 2.6) shade(lx + i, ly + j, leaf, lit - j * 0.14);
    } };
    const trunk = (x0, half, foot, r, v) => { for (let y = 0; y < foot; y++) {
      const flare = Math.max(0, 1 - (foot - y) / 13) ** 2 * half * 1.5, bend = Math.sin(y / 26 + x0) * half * 0.35;
      for (let i = Math.floor(-half - flare); i <= half + flare; i++) shade(x0 + i + bend, y, r, v - i / (half + flare) * 0.26 * (x0 < gx ? -1 : 1) + (clouds((x0 + i) / 2, y / 9) - 0.5) * 0.36);
    } };
    // three rows of trees, paler with distance
    for (let k = -30; k < 30; k++) trunk(Math.floor(cx + k * 15 + rnd(k, 1) * 9), 1 + Math.floor(rnd(k, 2) * 2), far, mist, 0.3 + rnd(k, 3) * 0.08);
    for (let k = -16; k < 16; k++) trunk(Math.floor(cx + k * 33 + 14 + rnd(k, 5) * 9), 3, far + 1, leaf, 0.36);
    for (let x = -4; x < w + 8; x += 7) clump(x, far - 2 - Math.floor(rnd(x, 8) * 5), 5 + rnd(x, 9) * 4, 0.46);
    // grass from the trees to our feet, and a river that comes down past the right side
    const span = h - far, side = (y) => { const t = (y - far) / (F + 8 - far); return { mid: cx + 54 + t * 24 + Math.sin(t * 4.2) * 4, half: 9 + t * 22 }; };
    for (let y = far; y < h; y++) {
      const { mid, half: hw } = side(y), t = Math.min(1, (y - far) / (near - far));
      for (let x = 0; x < w; x++) {
        const wob = (vnoise(y / 5, 3 + (x > mid)) - 0.5) * 5 * t, u = (x - mid) / (hw + wob), a = Math.abs(u);
        if (a < 1) {
          cycle(x, y, 5, vnoise(u * 5 + 9, y / (3 + t * 3)) * 12 - y * 0.7);
          if (a > 0.86) shade(x, y, leaf, 0.2);
          else if (a < 0.3 && rnd(x >> 2, y) > 0.72 - (1 - t) * 0.3) put(x, y, rgb("#e8e6a8"));
        } else if (a < 1 + 2.6 / hw) shade(x, y, rock, 0.36 + rnd(x >> 1, y >> 1) * 0.42); // pebbles
        else shade(x, y, grass, 0.72 - (y - far) / span * 0.6 - Math.abs(x - gx) / 420 + (rnd(x, y >> 1) - 0.5) * 0.26 + (y - far < 2 ? 0.12 : 0));
      }
    }
    const wet = (x, y) => { const r = side(y); return Math.abs(x - r.mid) < r.half + 4; };
    for (let i = 0; i < w * 0.8; i++) { const x = rnd(i, 31) * w, y = far + 4 + rnd(i, 32) ** 1.5 * (h - far), t = 2 + rnd(i, 33) * 4; if (!wet(x, y)) for (let j = 0; j < t; j++) shade(x + j * (rnd(i, 34) - 0.5), y - j, grass, 0.5 + j * 0.09); }
    for (const [d, u] of [[17, 0.45], [25, -0.5], [33, 0.3], [41, -0.35], [47, 0.5]]) { // lotus leaves
      const r = side(far + d), lx = Math.round(r.mid + r.half * u);
      for (let x = -4; x <= 4; x++) for (let y = -1; y <= 1; y++) if (Math.abs(x) + Math.abs(y) * 2.5 < 5 && !(x > 1 && y === 0)) shade(lx + x, far + d + y, leaf, 0.72 - y * 0.12);
      if (d % 4 === 1) { put(lx - 1, far + d - 2, rgb("#f7a8bc")); put(lx + 1, far + d - 2, rgb("#f7a8bc")); put(lx, far + d - 3, rgb("#ffe0e4")); put(lx, far + d - 2, rgb("#ffd36a")); }
    }
    // the boulder
    const bh = Math.round(Math.max(20, Math.min(36, F * 0.23))), bx = cx - 2, half = 34, foot = F + 5;
    for (let i = -half - 2; i <= half + 2; i++) {
      const u = i / half, top = foot - bh * Math.pow(Math.max(0, 1 - Math.abs(u) ** 3.2), 0.6) + (Math.abs(u) > 0.62 ? (vnoise(i / 4, 3) - 0.5) * 5 : 0);
      for (let y = Math.ceil(top); y < foot; y++) {
        const crack = Math.abs(vnoise(i / 9 + 4, y / 7) - 0.5) < 0.025, moss = y - top < 3 + vnoise(i / 3, 9) * 5 && Math.abs(u) > 0.42;
        shade(bx + i, y, moss ? leaf : rock, moss ? 0.66 - u * 0.16 : 0.62 - u * 0.36 - (y - top) / bh * 0.24 + (y - top < 2 ? 0.2 : 0) + (clouds((i + 90) / 6, y / 5) - 0.5) * 0.36 - (crack ? 0.22 : 0));
      }
    }
    for (let i = 0; i < 26; i++) { const x = bx - half + rnd(i, 51) * half * 2; for (let j = 0; j < 3 + rnd(i, 52) * 4; j++) shade(x + (j > 2 ? 1 : 0), foot + 1 - j, grass, 0.42 + j * 0.1); }
    // an old banyan on each side, with hanging roots
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { // the right one stands across the river
      const tx = Math.round(s < 0 ? cx - Math.max(84, Math.min(96, cx - 3)) - k * 104 : cx + 134 + k * 104); if (tx < -20 || tx > w + 20) continue;
      trunk(tx, 8, F + 2, bark, 0.4);
      for (let i = 0; i < 6; i++) { const rx = tx - s * (11 + i * 5 + rnd(i, tx) * 3), end = F * (0.34 + rnd(i, tx + 5) * 0.24); for (let y = 0; y < end; y++) shade(rx + Math.sin(y / 11 + i) * 1.3, y, bark, 0.42); }
    }
    for (let i = 0; i < w / 2.4; i++) { const x = rnd(i, 61) * w, edge = Math.min(1, Math.abs(x - cx) / 86); clump(Math.floor(x), Math.floor(rnd(i, 62) * F * (0.07 + edge * 0.2)), 6 + rnd(i, 63) * 6, 0.24 + rnd(i, 64) * 0.16); }
    W.seats = { sage: [bx - 1, foot - bh + 3], caveman: [cx - 55, F + 5] };
    W.motes = { color: [240, 240, 150], n: 24, dy: -0.12, dx: 0.14, floor: F };
  },

  // a dark hall, with an old black and white film on: two people share an umbrella in the rain
  cinema(W, F, cx) {
    const { w, h, shade, put, cycle, rect } = W;
    const wall = ramp("050609 0a0c12 11141c 1a1f2a 272e3c"), film = ramp("0c0f13 1d2228 353c44 59636e 8b97a3 c3ced8"), seat = ramp("040508 0a0b11 14151e 23222e");
    const half = Math.min(60, Math.floor(w * 0.37)), sh = Math.round(Math.min(half * 1.16, F * 0.56)), top = Math.max(10, Math.floor(F * 0.3) - Math.floor(sh * 0.18)), low = top + sh;
    for (let y = 0; y < F; y++) for (let x = 0; x < w; x++) { // wall panels, lit a little by the screen
      const d = Math.max(Math.abs(x - cx) - half, 0), e = Math.max(top - y, y - low, 0), panel = (Math.abs(x - cx) + 9) % 22;
      shade(x, y, wall, 0.26 + 0.42 * Math.max(0, 1 - Math.hypot(d, e) / 46) + (panel === 0 ? -0.2 : panel === 1 ? 0.12 : 0) - (F - y < 7 ? 0.15 : 0));
    }
    rect(cx - half - 3, top - 3, half * 2 + 7, sh + 6, (x, y) => put(x, y, rgb("#030406")));
    rect(cx - half, top, half * 2 + 1, sh, (x, y, i, j) => {
      const u = i / (half * 2), v = j / sh, lamp = Math.hypot((u - 0.2) * 1.5, v - 0.34), edge = Math.min(i, half * 2 - i, j, sh - j);
      if (v > 0.8) shade(x, y, film, 0.2 + Math.max(0, 0.3 - Math.abs(u - 0.24)) + (rnd(i >> 3, j) > 0.72 ? 0.22 : 0)); // wet road
      else shade(x, y, film, 0.24 + Math.max(0, 0.62 - lamp * 1.25) + (clouds(i / 16, j / 9) - 0.5) * 0.2 - (edge < 5 ? 0.12 : 0));
      if (rnd(x * 3 + (y >> 3), 77) > 0.9 && (y + x * 5) % 9 < 5) cycle(x, y, 2, -y * 0.8 + rnd(x, 5) * 8); // rain
    });
    const ink = rgb("#06080b"), at = penFor((x, y) => { if (Math.abs(x - cx) <= half && y >= top && y < low) put(x, y, ink); });
    const road = top + Math.round(sh * 0.9), lx = Math.round(cx - half * 0.62), ly = Math.round(top + sh * 0.34); // a street lamp
    at.rect(lx - 5, ly - 4, 2, road - ly + 4); at.rect(lx - 7, road - 1, 6, 2); at.rect(lx - 5, ly - 5, 7, 1); at.rect(lx - 1, ly - 4, 5, 2);
    rect(lx - 1, ly - 2, 5, 3, (x, y) => put(x, y, rgb("#f4f8ff")));
    for (let k = 0, x0 = cx - 4; x0 < cx + half; k++) { const bw = 9 + Math.floor(rnd(k, 71) * 8), bh = Math.floor(sh * (0.16 + rnd(k, 72) * 0.2)); rect(x0, Math.floor(top + sh * 0.8) - bh, bw, bh, (x, y) => { if (x <= cx + half) shade(x, y, film, rnd(x >> 1, y >> 1) > 0.94 ? 0.6 : 0.13); }); x0 += bw + 1; }
    const px = Math.round(cx + half * 0.02), py = road; // the pair, under one umbrella
    for (let x = -15; x <= 15; x++) { const t = Math.round(11 * Math.sqrt(Math.max(0, 1 - (x / 15.5) ** 2))); for (let y = 0; y < t - (Math.abs(x) % 10 === 5 ? 0 : 1); y++) put(px + x, py - 29 - y, y === t - 2 ? film[4] : ink); }
    at.rect(px, py - 43, 1, 30);
    at.oval(px - 5, py - 24, 2.5, 3); at.shape([[py - 21, px - 9, px - 2], [py - 10, px - 8, px - 2]]); at.rect(px - 8, py - 10, 3, 10); at.rect(px - 4, py - 10, 3, 10); at.rect(px - 3, py - 19, 4, 2);
    at.oval(px + 6, py - 22, 2.5, 3); at.oval(px + 9, py - 21, 1.6, 2); at.shape([[py - 19, px + 4, px + 8], [py - 12, px + 4, px + 8], [py, px + 1, px + 12]]); at.rect(px + 1, py - 17, 4, 2);
    // the projector's beam, from the back of the hall
    for (let y = 0; y < top + sh * 0.4; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, t = (w - x) / Math.max(1, w - cx - half), up = y - t * (top - 2), dn = y - 5 - t * (sh * 0.4 + top - 5);
      if (x > cx + half + 3 && t < 1 && up > 0 && dn < 0 && BAYER[(y & 3) * 4 + (x & 3)] < 7) for (let k = 0; k < 3; k++) W.img[o + k] += 22;
    }
    // small aisle lamps, the stage edge, then the backs of the seats
    for (let k = 1; k < 9; k++) for (const s of [-1, 1]) { const x = cx + s * (half + 9 + (k - 1) * 44); rect(x - 1, F - 20, 3, 2, (a, b) => cycle(a, b, 3, k)); for (let y = 0; y < 13; y++) for (let i = -y / 2; i <= y / 2; i++) if (rnd(x + i, y) > 0.45 + y / 26) shade(x + i, F - 18 + y, ramp("1a1410 3a2616 6a3e1c"), 0.9 - y / 15); }
    for (let y = F - 2; y < h; y++) for (let x = 0; x < w; x++) shade(x, y, ramp("060609 0e0e14 1b1a22 2c2a33"), y < F + 7 ? 0.9 - Math.abs(x - cx) / 170 + ((x + 500 - cx) % 14 === 0 ? -0.3 : 0) : 0.05);
    for (let row = 0, y0 = F + 16; y0 < h + 12; row++, y0 += 17) {
      const sw = 17 + row * 2;
      for (let sx = cx - 400 - (row & 1) * sw / 2; sx < w + sw; sx += sw) rect(Math.floor(sx), y0, sw - 2, 24, (x, y, i, j) => { const c = Math.min(i, sw - 3 - i); if (j >= 4 - c) shade(x, y, seat, 0.6 - j / 26 + (j < 2 || c < 1 ? 0.3 : 0)); });
    }
    W.motes = { color: [150, 165, 185], n: 16, dy: -0.12, dx: 0.3, floor: F };
  },

  lab(W, F, cx) {
    const { w, h, shade, put, cycle, rect } = W;
    const air = ramp("060d1c 0a1a2c 0f2c3e 15434f 1c5c5e"), board = ramp("06201f 0a302b 0f4538 176048"), chip = ramp("080a16 14182c 232a48 38426a 5a6894");
    for (let y = 0; y < F; y++) for (let x = 0; x < w; x++) shade(x, y, air, 0.08 + y / F * 0.75 + (clouds(x / 30, y / 22) - 0.5) * 0.25);
    // a square wave runs across the sky
    const wy = Math.floor(F * 0.5);
    for (let x = 0, up = 0; x < w; x++) {
      if (x % 13 === 0) { up ^= 1; for (let y = 0; y <= 13; y++) cycle(x, wy - y, 1, -x / 3); }
      cycle(x, wy - (up ? 13 : 0), 1, -x / 3);
    }
    // chips stand like a city, far then near
    const tower = (x0, tw, thh, lift, seed) => {
      const y0 = F - thh;
      for (let y = y0 + 4; y < F - 3; y += 5) { rect(x0 - 3, y, 3, 2, (x, yy) => shade(x, yy, ramp("4a5878 8a98b8 c9d1de"), lift)); rect(x0 + tw, y, 3, 2, (x, yy) => shade(x, yy, ramp("4a5878 8a98b8 c9d1de"), lift - 0.2)); }
      rect(x0, y0, tw, thh, (x, y, i, j) => shade(x, y, chip, lift + (i < 2 || j < 2 ? 0.3 : 0) - i / tw * 0.25));
      for (let y = y0 + 6; y < F - 8; y += 6) for (let i = 4; i < tw - 4; i += 5) if (rnd(i + seed, y) > 0.45) rect(x0 + i, y, 3, 2, (x, yy) => rnd(seed + i, y + 9) > 0.62 ? cycle(x, yy, rnd(y, i) > 0.5 ? 1 : 4, rnd(i, y + seed) * 8) : shade(x, yy, chip, 0.85));
    };
    for (let i = 0; i < w / 24 + 1; i++) tower(Math.floor(i * 25 - 6 + rnd(i, 3) * 6), 17, Math.floor(F * (0.28 + rnd(i, 7) * 0.24)), 0.26, i * 13);
    for (let k = -8; k <= 8; k++) if (k) tower(Math.floor(cx + k * 46 + (k < 0 ? 0 : -30)), 28, Math.floor(F * (0.2 + rnd(k, 41) * 0.2)), 0.45, k * 31);
    for (let y = F - 3; y < h; y++) for (let x = 0; x < w; x++) shade(x, y, board, 0.95 - (y - F) / (h - F) * 0.75 - Math.abs(x - cx) / 260 + (y === F - 3 ? 0.5 : 0));
    // tracks on the board, with signals moving along them
    for (let k = -30; k <= 30; k++) {
      const tone = k % 3 === 0 ? 4 : 1, bend = 8 + rnd(k, 5) * 34;
      let x = cx + k * 11;
      for (let y = F + 2; y < h; y++) { const d = y - F; if (d > bend && d < bend + 8) x += k < 0 ? -1 : 1; cycle(x, y, tone, -d / 3 + rnd(k, 1) * 8); }
      rect(Math.floor(cx + k * 11) - 1, F, 3, 3, (a, b) => put(a, b, rgb("#d8b25a")));
    }
    W.motes = { color: [120, 235, 210], n: 20, dy: -0.8, dx: 0, floor: F };
  },

  // a bare stone cell. Moonlight comes in through a barred window.
  dungeon(W, F, cx) {
    const { w, h, shade, put, rect } = W;
    const rock = ramp("10101c 1f2030 34364a 50536a 747690 a3a6bc"), iron = ramp("1c2028 3a414e 66707f 98a3b0");
    const wx = Math.round(cx - 2), wy = F - 76, ww = 9, wh = 24; // the window
    const beam = (x, y) => { const t = (y - wy - 6) / (F + 30 - wy), mid = wx + t * 34, half = ww + t * 16; return t < 0 ? 0 : Math.max(0, 1 - Math.abs(x - mid) / half) * (1 - t * 0.45); };
    const glow = (x, y) => Math.max(0, 1 - Math.hypot(x - wx, y - wy - wh / 2) / 90);
    for (let y = 0; y < F; y++) for (let x = 0; x < w; x++) {
      const r = Math.floor(y / 11), bx = x + (r & 1) * 12 + 4, c = Math.floor(bx / 24), edge = y % 11 === 0 || bx % 24 === 0, lip = y % 11 === 1 || bx % 24 === 1;
      shade(x, y, rock, (edge ? 0.06 : 0.25 + rnd(c, r) * 0.13 + (lip ? 0.1 : 0)) + glow(x, y) * 0.2 + Math.min(0.24, beam(x, y) * 0.4) + (clouds(x / 3, y / 3) - 0.5) * 0.18);
    }
    rect(wx - ww - 3, wy - 3, ww * 2 + 7, wh + 6, (x, y, i, j) => {
      const dx = Math.abs(x - wx), arch = wy + ww - Math.sqrt(Math.max(0, ww * ww - dx * dx)), outer = wy - 3 + (ww + 3) - Math.sqrt(Math.max(0, (ww + 3) ** 2 - dx * dx));
      if (y < outer) return;
      if (dx > ww || y < arch || y >= wy + wh) return shade(x, y, rock, 0.82 - i / 60 - (j > wh ? 0.1 : 0));
      if (dx === 0 || dx === 5) return shade(x, y, iron, 0.12);
      if (Math.hypot(x - wx - 3, y - wy - 10) < 5) return shade(x, y, ramp("b9c4dc e6ecf8 ffffff"), 0.8);
      shade(x, y, ramp("22386a 3a5a94 6688c0"), 0.2 + j / wh * 0.6);
    });
    for (let y = F - 2; y < h; y++) for (let x = 0; x < w; x++) {
      const d = y - F + 7, row = Math.floor(Math.log(d) * 4), seam = Math.abs(((x - cx) * 24 / d + (row & 1) * 13 + 2600) % 26) < 0.8 || Math.floor(Math.log(d - 1) * 4) !== row;
      shade(x, y, rock, (seam ? 0.1 : 0.56 + rnd(row, Math.floor(((x - cx) * 24 / d + (row & 1) * 13 + 2600) / 26)) * 0.14) - d / (h - F) * 0.3 - Math.abs(x - cx) / 520 + Math.min(0.2, beam(x, y) * 0.3));
    }
    for (let i = 0; i < 3; i++) rect(Math.max(2, cx - 72) + i, F + 1 - i * 3, 18 - i, 3, (x, y, a) => shade(x, y, ramp("7a6a5c b8a68a ece0c0"), 0.95 - a / 22 - i * 0.05)); // old papers
    // the classic problem: a monkey on one end of a rope, a weight on the other. The pulley is in the top right corner.
    const left = w - 23, top = 13;
    rect(left + 6, 0, 2, top, (x, y) => shade(x, y, iron, y % 4 < 2 ? 0.95 : 0.5));
    W.seats = { caveman: [Math.max(15, cx - 33), F + 4], monkey: [left - 5, F - 10] };
    W.rope = { left, right: left + 14, top };
    W.motes = { color: [190, 205, 235], n: 18, dy: 0.12, dx: 0.1, floor: F };
  },

  // an old Indian stone hall. Chess began here as chaturanga, "four parts of an army":
  // the elephants, horses, chariots and foot soldiers carved on the wall.
  chaturanga(W, F, cx) {
    const { w, h, shade, put, rect, flame } = W;
    const stone = ramp("0e0908 1f1410 38241a 5a3a28 82573a b0805a d8b088"), gold = rgb("#e0a84a");
    const lampY = F - 24, lamps = [];
    for (let k = -5; k <= 5; k++) if (k) lamps.push(Math.round(cx + Math.sign(k) * (68 + (Math.abs(k) - 1) * 82)));
    const light = (x, y) => lamps.reduce((m, t) => Math.max(m, 1 - Math.hypot(x - t, (y - lampY) * 0.9) / 84), 0);
    for (let y = 0; y < F; y++) for (let x = 0; x < w; x++) {
      const r = Math.floor(y / 15), bx = x + (r & 1) * 17 + 5, edge = y % 15 === 0 || bx % 34 === 0;
      shade(x, y, stone, (edge ? 0.06 : 0.16 + rnd(Math.floor(bx / 34), r) * 0.05) + light(x, y) * 0.24 + (clouds(x / 5, y / 4) - 0.5) * 0.12);
    }
    // carvings stand out of the wall: lit from the left, with a shadow on the right
    const carve = (x0, y0, v, paint) => {
      const m = new Set(), key = (x, y) => y * 4096 + x;
      paint(penFor((x, y, off) => { x = Math.round(x); y = Math.round(y); if (off) m.delete(key(x, y)); else m.add(key(x, y)); }));
      for (const n of m) { const x = n % 4096, y = Math.floor(n / 4096); if (!m.has(key(x + 1, y))) shade(x0 + x + 1, y0 + y, stone, 0.03); if (!m.has(key(x, y + 1))) shade(x0 + x, y0 + y + 1, stone, 0.03); }
      for (const n of m) { const x = n % 4096, y = Math.floor(n / 4096); shade(x0 + x, y0 + y, stone, v + (!m.has(key(x - 1, y)) || !m.has(key(x, y - 1)) ? 0.2 : 0) - (!m.has(key(x + 1, y)) ? 0.12 : 0)); }
    };
    // a row of four carved panels, one for each part of the army
    const pw = 34, ph = 30, py = Math.max(14, Math.min(F - 86, Math.round(F * 0.33)));
    for (let x = 0; x < w; x++) for (const y0 of [py - 7, py + ph + 2]) for (let j = 0; j < 4; j++) shade(x, y0 + j, stone, 0.5 - j * 0.1 + ((((x - cx) % 6) + 6) % 6 < 3 - j ? 0.16 : 0) + light(x, y0) * 0.2);
    const many = Math.ceil(w / pw / 2) + 3;
    for (let k = -many; k < many; k++) {
      const x0 = cx + k * pw;
      rect(x0 + 2, py - 1, pw - 4, ph, (x, y, i, j) => shade(x, y, stone, i < 1 || j < 1 ? 0.02 : 0.1 + light(x, y) * 0.12));
      carve(x0 + 4, py + 5, 0.5 + light(x0 + pw / 2, py + 14) * 0.12, [elephant, horse, chariot, soldier][(((k + 2) % 4) + 4) % 4]);
    }
    // round stone pillars with lotus tops
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
      const x0 = cx + s * (76 + k * 78 + (k ? 38 : 0)); if (!k) continue;
      for (let y = 0; y < F + 2; y++) { const cap = y < 10 ? 13 - y * 0.4 : y > F - 8 ? 11 : y % 34 < 3 ? 9 : 7; for (let x = -cap; x <= cap; x++) shade(x0 + x, y, stone, 0.42 - x / cap * 0.26 + (y % 34 === 0 ? 0.2 : 0) + (cap === 7 && (x + 14) % 4 === 0 ? -0.12 : 0) + light(x0, y) * 0.12); }
    }
    // the floor is an old eight by eight board: plain squares, some marked with a cross
    for (let y = F - 8; y < h; y++) for (let x = 0; x < w; x++) {
      const d = y - F + 20, uu = (x - cx) * 30 / d / 14 + 0.5, vv = 260 / d, fu = uu - Math.floor(uu), fv = vv - Math.floor(vv), u = Math.floor(uu), v = Math.floor(vv);
      const line = fu < 0.42 / d * 5 || fv < 0.07, cross = (u + v * 3) % 4 === 0 && (Math.abs(fu - fv) < 0.09 || Math.abs(fu + fv - 1) < 0.09) && fu > 0.15 && fu < 0.88;
      shade(x, y, stone, line ? 0.1 : (cross ? 0.72 : 0.5 + rnd(u, v) * 0.07) - d / (h - F + 30) * 0.3 - Math.abs(x - cx) / 520 + light(x, F) * 0.1);
    }
    // stone elephants and brass lamps on each side
    for (const s of [-1, 1]) {
      const ex = cx + s * 92; if (ex < 14 || ex > w - 14) continue;
      rect(ex - 14, F, 28, 5, (x, y, i, j) => shade(x, y, stone, 0.6 - i / 60 - j * 0.06));
      carve(ex - 13, F - 22, 0.52, (p) => elephant(s < 0 ? penFor((x, y, off) => p.dot(25 - x, y, off)) : p));
    }
    for (const x of lamps) { rect(x, lampY, 1, 27, (a, b) => put(a, b, gold)); rect(x - 3, lampY, 7, 2, (a, b) => put(a, b, gold)); rect(x - 4, F + 3, 9, 2, (a, b) => put(a, b, gold)); flame(x, lampY - 1, 9); }
    W.motes = { color: [255, 190, 110], n: 16, dy: -0.4, dx: 0.08, floor: F };
  },
};
