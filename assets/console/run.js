// The run through the forest, from the cave to the wise man: the drawings and the game.
// console.js starts it, tells it which buttons are pressed, and puts it on the screen.
const disc = (g, cx, cy, r) => { for (let y = -r; y <= r; y++) { const x = Math.floor(Math.sqrt(r * r - y * y)); g.fillRect(cx - x, cy + y, x * 2 + 1, 1); } };

const Run = (() => {
/* ---------- how it plays: every number to change is here ---------- */
const SPEED_X = 84, JUMP = 236, GRAVITY = 740; // screen dots per second
// Where on the path the caveman meets each one. Animals run towards him.
const MEET = [
  { kind: "log", x: 330, v: 0, w: 20, h: 15, tip: "a" },
  { kind: "boar", x: 680, v: 46, w: 26, h: 17, tip: "a" },
  { kind: "eagle", x: 1040, v: 58, w: 26, h: 14, tip: "down" },
  { kind: "leopard", x: 1410, v: 52, w: 30, h: 14, tip: "down" },
  { kind: "boar", x: 1760, v: 62, w: 26, h: 17 },
  { kind: "eagle", x: 1960, v: 58, w: 26, h: 14 },
];
const END = 2330; // the wise man's rock
const PACES = [1, 1.25, 1.5, 2, 3, 4]; // Right and Left choose one. Everything speeds up together, so every jump still works
const LEAP = 0.95; // seconds the leopard is in the air before it reaches him

/* ---------- drawings ---------- */
const SKIN = "#c98f63", SKIN2 = "#a9724b", HAIR = "#33211c", HIDE = "#f15a24", SPOT = "#8f3a1c", INK = "#1a1114";
// The caveman from the side. pose: 0 to 3 running, "jump", "ouch"
const paintRunner = (pose) => sprite(34, 43, (p) => {
  const legs = { 0: [[[18, 30], [24, 33], [28, 39]], [[14, 30], [12, 36], [5, 37]]], 1: [[[17, 30], [20, 35], [18, 40]], [[15, 30], [18, 34], [11, 37]]],
    jump: [[[18, 30], [25, 32], [24, 37]], [[14, 30], [11, 35], [4, 36]]], ouch: [[[18, 30], [24, 31], [29, 28]], [[14, 30], [20, 34], [26, 34]]] };
  const arms = { 0: [[[14, 19], [9, 24], [13, 28]], [[20, 19], [26, 23], [30, 19]]], 1: [[[14, 19], [12, 25], [17, 28]], [[20, 19], [22, 24], [26, 24]]],
    jump: [[[14, 19], [7, 17], [5, 11]], [[20, 19], [28, 17], [31, 11]]], ouch: [[[14, 19], [8, 14], [7, 8]], [[20, 19], [27, 15], [31, 10]]] };
  const key = pose === 2 ? 0 : pose === 3 ? 1 : pose, far = pose === 2 || pose === 3;
  const foot = ([x, y], c) => p.rect(x - 2, y, 6, 3, c), [l1, l2] = legs[key], [a1, a2] = arms[key];
  const back = far ? l1 : l2, front = far ? l2 : l1;
  limb(p, far ? a1 : a2, 4, SKIN2);
  limb(p, back, 5, SKIN2); foot(back[2], SKIN2); limb(p, front, 5, SKIN); foot(front[2], SKIN);
  p.shape([[14, 11, 22], [20, 9, 24], [26, 10, 23]], SKIN);
  p.shape([[14, 17, 22], [18, 13, 24], [24, 9, 24], [32, 8, 25]], HIDE);
  for (const [x, y] of [[16, 19], [21, 21], [13, 24], [18, 26], [11, 29], [22, 29], [16, 31]]) p.rect(x, y, 2, 2, SPOT);
  p.rect(18, 0, 6, 3, HAIR); p.oval(20, 8, 7, 6.5, SKIN); p.rect(14, 7, 2, 4, SKIN2); p.rect(26, 7, 3, 4, SKIN);
  p.shape([[10, 16, 26], [14, 15, 28], [18, 18, 26]], HAIR); p.rect(20, 5, 8, 2, HAIR);
  if (pose === "ouch") { p.dot(22, 7, INK); p.dot(24, 7, INK); p.dot(23, 8, INK); p.dot(22, 9, INK); p.dot(24, 9, INK); p.rect(22, 12, 4, 3, "#7a2a20"); }
  else { p.rect(23, 7, 2, 2, "#f4efe6"); p.dot(24, 7, INK); p.dot(24, 8, INK); p.rect(22, 12, 5, 1, "#f4efe6"); }
  limb(p, far ? a2 : a1, 4, SKIN);
});
const paintDuck = (n) => sprite(38, 23, (p) => {
  limb(p, [[10, 14], [6 - n * 2, 18]], 5, SKIN2); limb(p, [[24, 14], [25 + n * 3, 19]], 4, SKIN2);
  p.oval(14, 11, 11, 7, SKIN); p.shape([[4, 10, 18], [8, 4, 23], [16, 3, 21]], HIDE);
  for (const [x, y] of [[9, 7], [15, 6], [6, 11], [12, 12], [18, 11]]) p.rect(x, y, 2, 2, SPOT);
  limb(p, [[8, 15], [13, 17], [9 + n * 2, 20]], 4, SKIN); p.rect(7 + n * 3, 20, 7, 3, SKIN); limb(p, [[21, 14], [22 - n * 2, 20]], 4, SKIN); p.rect(20 - n * 2, 20, 5, 3, SKIN);
  p.oval(28, 9, 6.5, 6, SKIN); p.rect(24, 2, 6, 2, HAIR); p.rect(22, 8, 2, 4, SKIN2); p.shape([[11, 24, 34], [14, 23, 35], [18, 26, 33]], HAIR); p.rect(28, 6, 7, 2, HAIR);
  p.rect(31, 8, 2, 2, "#f4efe6"); p.dot(32, 8, INK); p.dot(32, 9, INK); p.rect(34, 8, 2, 3, SKIN); p.rect(30, 13, 4, 1, "#f4efe6");
});

// The animals all come from the right, so they face left.
const paintBoar = (n) => sprite(34, 23, (p) => {
  const fur = "#6b4a3c", dk = "#45302a", tusk = "#f0e6cc";
  const l = n ? [6, 11, 21, 28] : [10, 8, 26, 23];
  p.rect(l[1], 15, 3, 7, dk); p.rect(l[3], 15, 3, 7, dk);
  p.oval(20, 11, 12, 7.5, fur); p.oval(10, 12, 7.5, 6.5, fur); p.shape([[11, 1, 8], [16, 1, 8]], "#8a6250");
  p.rect(l[0], 16, 3, 7, fur); p.rect(l[2], 16, 3, 7, fur);
  for (let x = 8; x < 30; x += 2) p.rect(x, 2 + Math.round(Math.abs(x - 15) / 5) + (x % 4 ? 0 : 1), 1, 4, dk); // bristles
  p.rect(1, 12, 1, 3, INK); p.shape([[4, 11, 12], [8, 10, 14]], dk); p.rect(7, 9, 2, 2, "#ffcf5a"); p.dot(7, 10, INK);
  p.rect(3, 13, 2, 3, tusk); p.rect(2, 11, 2, 3, tusk); p.rect(32, 8, 1, 5, dk);
});
const paintEagle = (n) => sprite(38, 26, (p) => {
  const br = "#7a4f30", dk = "#4d3222", wh = "#efe6d2", yel = "#f2b53c";
  if (n) p.shape([[0, 24, 31], [6, 18, 28], [13, 13, 22]], dk); else p.shape([[13, 12, 22], [19, 16, 29], [24, 24, 31]], dk);
  p.shape([[12, 26, 36], [15, 24, 37], [17, 27, 35]], wh); p.oval(18, 14, 11, 4.5, br);
  if (n) p.shape([[1, 21, 28], [7, 15, 26], [14, 12, 22]], br); else p.shape([[12, 12, 23], [18, 15, 26], [23, 21, 28]], br);
  p.oval(7, 12, 4.6, 4.2, wh); p.shape([[11, 0, 4], [13, 0, 3], [15, 1, 1]], yel); p.rect(5, 10, 2, 2, INK); p.rect(4, 9, 4, 1, dk);
  p.rect(12, 18, 2, 3, yel); p.rect(10, 20, 2, 2, yel); p.rect(16, 18, 2, 3, yel); p.rect(14, 20, 2, 2, yel);
});
// pose: 0 and 1 waiting on the branch, 2 in the air, 3 landed
const paintLeopard = (pose) => sprite(44, 24, (p) => {
  const fur = "#dc9c3f", lt = "#f3d9a2", sp = "#4a2c1a", air = pose === 2;
  if (air) { limb(p, [[30, 11], [37, 8], [42, 3]], 3, fur); limb(p, [[28, 13], [35, 17], [41, 19]], 4, fur); limb(p, [[12, 14], [6, 18], [1, 18]], 4, fur); limb(p, [[13, 11], [5, 13], [0, 13]], 3, "#b87c2c"); }
  else { limb(p, pose === 1 ? [[33, 14], [39, 18], [42, 14]] : [[33, 14], [39, 19], [42, 21]], 2, fur); p.rect(8, 17, 9, 5, fur); p.rect(26, 15, 9, 7, fur); p.rect(6, 20, 6, 2, lt); p.rect(23, 20, 6, 2, lt); }
  p.oval(22, 13, 12, 5.5, fur); p.oval(21, 17, 8, 1.6, lt);
  for (const [x, y] of [[15, 10], [19, 9], [24, 9], [29, 11], [17, 13], [22, 12], [26, 14], [31, 14], [20, 15]]) p.rect(x, y, 2, 2, sp);
  p.oval(10, 8, 6, 5.5, fur); p.rect(6, 1, 3, 3, fur); p.rect(12, 1, 3, 3, fur); p.dot(7, 2, sp); p.dot(13, 2, sp); p.oval(7, 11, 3.4, 2.4, lt);
  p.rect(6, 7, 2, 2, "#d8f06a"); p.rect(11, 7, 2, 2, "#d8f06a"); p.dot(6, 8, INK); p.dot(11, 8, INK); p.rect(5, 10, 3, 1, INK);
  if (air) { p.rect(4, 12, 6, 3, "#8a2a24"); p.dot(5, 12, "#ffffff"); p.dot(9, 12, "#ffffff"); }
});
const paintLog = () => sprite(28, 17, (p) => {
  p.rect(4, 2, 22, 14, "#6b4a30"); p.oval(25, 9, 2.4, 7, "#6b4a30"); for (const [x, y, n] of [[9, 5, 8], [14, 9, 9], [8, 12, 7], [19, 6, 5]]) p.rect(x, y, n, 1, "#42301f");
  p.oval(5, 9, 4.6, 7, "#c79a62"); p.oval(5, 9, 3, 5, "#94683c"); p.oval(5, 9, 1.8, 3, "#c79a62");
  p.shape([[1, 12, 24], [3, 10, 26], [5, 13, 17]], "#5f8e42"); p.rect(20, 0, 2, 3, "#98b254");
});

/* strips of forest that slide past in the game. Each repeats after TW columns. */
const TW = 512;
function strips(w, h, G) {
  const mist = ramp("1c4038 2c5c48 4c8258 86ac66 c6cf80 f4e8a6"), leaf = ramp("07130f 0d2219 153626 225036 3a7044 68984e a2bc60"), bark = ramp("0b0f0d 1a1a15 30291f 4c3d2b 705a3c a08656");
  const grass = ramp("0b1c14 14301e 214a2a 376a36 5f8e42 98b254"), earth = ramp("1c130d 33241a 4d3826 6e5236 94724a b8925e"), dark = ramp("020504 050c09 091610 10241a");
  const pn = (x, y, per) => { const xi = Math.floor(x), yi = Math.floor(y), f = x - xi, e = y - yi, m = (n) => ((n % per) + per) % per, a = rnd(m(xi), yi), b = rnd(m(xi + 1), yi), c = rnd(m(xi), yi + 1), d = rnd(m(xi + 1), yi + 1), s = f * f * (3 - 2 * f), t = e * e * (3 - 2 * e); return a + (b - a) * s + (c - a) * t + (a - b - c + d) * s * t; };
  const strip = (paint) => {
    const W = canvasWorld(TW, h), sh = (x, y, r, v) => W.shade(((Math.floor(x) % TW) + TW) % TW, y, r, v);
    const clump = (x0, y0, r, v, tone = leaf) => { for (let k = 0; k < r * r * 0.55; k++) {
      const a = rnd(x0 + k, y0) * 6.283, q = Math.sqrt(rnd(y0 + k, x0)) * r, lx = Math.round(x0 + Math.cos(a) * q * 1.3), ly = Math.round(y0 + Math.sin(a) * q * 0.8), l = v + (y0 - ly) / r * 0.24 + (rnd(lx, ly) - 0.5) * 0.24;
      for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) if (Math.abs(i) + Math.abs(j) * 1.5 < 2.6) sh(lx + i, ly + j, tone, l - j * 0.14);
    } };
    const trunk = (x0, half, foot, r, v) => { for (let y = 0; y < foot; y++) { const flare = Math.max(0, 1 - (foot - y) / 13) ** 2 * half * 1.5, bend = Math.sin(y / 26 + x0) * half * 0.35; for (let i = Math.floor(-half - flare); i <= half + flare; i++) sh(x0 + i + bend, y, r, v - i / (half + flare) * 0.26 + (clouds((x0 + i) / 2, y / 9) - 0.5) * 0.36); } };
    paint({ sh, clump, trunk });
    const day = document.createElement("canvas"); day.width = TW; day.height = h;
    const night = document.createElement("canvas"); night.width = TW; night.height = h;
    day.getContext("2d").putImageData(new ImageData(W.img.slice(), TW, h), 0, 0);
    for (let o = 0; o < W.img.length; o += 4) { const a = (W.img[o] + W.img[o + 1] + W.img[o + 2]) / 3; W.img[o] = W.img[o] * 0.2 + a * 0.26 + 5; W.img[o + 1] = W.img[o + 1] * 0.24 + a * 0.32 + 8; W.img[o + 2] = W.img[o + 2] * 0.28 + a * 0.52 + 17; }
    night.getContext("2d").putImageData(new ImageData(W.img, TW, h), 0, 0);
    return { day, night };
  };
  const sky = (night) => { // does not slide
    const W = canvasWorld(w, h), r = night ? ramp("070a14 0c1220 141d30 1f2c44 2f4260 4a6484") : mist, gx = w * 0.68, gy = G * 0.36;
    for (let y = 0; y < G; y++) for (let x = 0; x < w; x++) W.shade(x, y, r, (night ? 0.12 : 0.16) + (1 - Math.hypot((x - gx) * 0.8, y - gy) / (G * 0.95)) * (night ? 0.7 : 0.95) + (clouds(x / 26, y / 12) - 0.5) * 0.24);
    if (night) for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) if (x * x + y * y < 82) W.shade(gx + x, gy + y, ramp("8e9cb4 c3cfe0 eef3fb"), 0.75 - (clouds(x / 4 + 9, y / 4) > 0.58 ? 0.45 : 0) - x / 40);
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(new ImageData(W.img, w, h), 0, 0); return c;
  };
  const far = strip(({ sh, clump, trunk }) => {
    for (let k = 0; k < 26; k++) trunk(Math.floor(k * 19.7 + rnd(k, 1) * 9), 2 + Math.floor(rnd(k, 2) * 2), G, mist, 0.3 + rnd(k, 3) * 0.1);
    for (let x = 0; x < TW; x += 9) clump(x, G - 12 - Math.floor(rnd(x, 8) * 10), 7 + rnd(x, 9) * 5, 0.5, mist.slice(0, 5));
    for (let i = 0; i < 90; i++) clump(Math.floor(rnd(i, 61) * TW), Math.floor(rnd(i, 62) * G * 0.2), 8 + rnd(i, 63) * 7, 0.4, mist.slice(0, 5));
  });
  const mid = strip(({ clump, trunk, sh }) => {
    for (const [k, half] of [[0, 8], [1, 5], [2, 9], [3, 6], [4, 7]]) {
      const x = Math.floor(30 + k * 102 + rnd(k, 5) * 26); trunk(x, half, G + 1, bark, 0.42);
      for (let i = 0; i < 4; i++) { const end = G * (0.24 + rnd(i, x) * 0.3); for (let y = 0; y < end; y++) sh(x + (i & 1 ? 1 : -1) * (12 + i * 5) + Math.sin(y / 11 + i) * 1.3, y, bark, 0.4); }
    }
    for (let x = 0; x < TW; x += 7) clump(x, G - 3 - Math.floor(rnd(x, 18) * 6), 5 + rnd(x, 19) * 5, 0.4);
    for (let i = 0; i < 120; i++) clump(Math.floor(rnd(i, 71) * TW), Math.floor(rnd(i, 72) * G * 0.17), 7 + rnd(i, 73) * 7, 0.26 + rnd(i, 74) * 0.18);
  });
  const ground = strip(({ sh, clump }) => {
    for (let y = G - 3; y < h; y++) for (let x = 0; x < TW; x++) {
      const d = y - G, edge = 13 + pn(x / 8, 3, 64) * 5;
      if (d < 1 + (rnd(x, 7) > 0.6 ? 1 : 0)) { if (d >= -Math.floor(rnd(x, 4) * 3.6)) sh(x, y, grass, 0.78 + rnd(x, y) * 0.2); }
      else if (d < edge) sh(x, y, earth, 0.72 - d / 30 + (pn(x / 4, y / 2, 128) - 0.5) * 0.34 + (rnd(x >> 1, y) > 0.965 ? 0.25 : 0));
      else sh(x, y, grass, 0.52 - (d - 13) / (h - G) * 0.5 + (rnd(x, y >> 1) - 0.5) * 0.28 + (d < edge + 2 ? 0.16 : 0));
    }
    for (let i = 0; i < 90; i++) { const x = rnd(i, 31) * TW, y = G + 22 + rnd(i, 32) * (h - G - 24), t = 3 + rnd(i, 33) * 5; for (let j = 0; j < t; j++) sh(x + j * (rnd(i, 34) - 0.5), y - j, grass, 0.42 + j * 0.08); }
    for (let i = 0; i < 16; i++) { const x = Math.floor(rnd(i, 41) * TW), y = Math.floor(G + 24 + rnd(i, 42) * Math.max(1, h - G - 40)); for (const [a, b] of [[0, 0], [-1, 1], [1, 1], [0, 2]]) sh(x + a, y + b, ramp(i & 1 ? "a84a58 f7a8bc" : "a8862c ffd36a"), 0.9); sh(x, y + 1, ramp("a08040 fff0c0"), 0.9); }
  });
  const front = strip(({ clump }) => { for (let x = 0; x < TW; x += 10) clump(x, h - Math.floor(rnd(x, 88) * 8) + (Math.sin(x / TW * 6.283 * 3) * 6 | 0) + 4, 9 + rnd(x, 89) * 6, 0.45, dark); });
  return { sky: { day: sky(false), night: sky(true) }, far, mid, ground, front };
}
// the branch the leopard waits on, with its tree
function paintPerch() {
  const c = document.createElement("canvas"), W = canvasWorld(92, 200), bark = ramp("0b0f0d 1a1a15 30291f 4c3d2b 705a3c a08656"), leaf = ramp("07130f 0d2219 153626 225036 3a7044 68984e a2bc60");
  c.width = 92; c.height = 200;
  for (let y = 0; y < 200; y++) { const f = Math.max(0, 1 - (200 - y) / 14) ** 2 * 9; for (let i = -7 - f; i <= 7 + f; i++) W.shade(72 + i + Math.sin(y / 30) * 2, y, bark, 0.5 - i / (8 + f) * 0.3 + (clouds(i / 2 + 40, y / 9) - 0.5) * 0.4); }
  for (let x = 4; x < 72; x++) { const t = 2 + (x - 4) / 14, m = 152 + Math.sin(x / 13) * 2; for (let y = Math.floor(m); y < m + t + 1; y++) W.shade(x, y, bark, 0.8 - (y - m) / (t + 1) * 0.5 + (rnd(x >> 1, y) - 0.5) * 0.2); }
  for (const [x0, y0, r] of [[6, 158, 6], [16, 161, 5], [30, 162, 4]]) for (let k = 0; k < r * 9; k++) { const a = rnd(k, x0) * 6.28, q = Math.sqrt(rnd(x0, k)) * r; W.shade(x0 + Math.cos(a) * q * 1.4, y0 + Math.sin(a) * q * 0.8, leaf, 0.4 + rnd(k, y0) * 0.4); }
  c.getContext("2d").putImageData(new ImageData(W.img, 92, 200), 0, 0); return c;
}
function paintBoulder() {
  const c = document.createElement("canvas"), W = canvasWorld(72, 34), rock = ramp("1a1f22 2c3436 454f4e 67726c 8f998a c2c6a8"), leaf = ramp("07130f 0d2219 153626 225036 3a7044 68984e a2bc60");
  c.width = 72; c.height = 34;
  for (let i = -35; i <= 35; i++) { const u = i / 34, top = 34 - 30 * Math.pow(Math.max(0, 1 - Math.abs(u) ** 3.2), 0.6); for (let y = Math.ceil(top); y < 34; y++) { const moss = y - top < 3 + vnoise(i / 3 + 30, 9) * 5 && Math.abs(u) > 0.42; W.shade(36 + i, y, moss ? leaf : rock, moss ? 0.66 - u * 0.16 : 0.64 - u * 0.36 - (y - top) / 120 + (clouds((i + 90) / 6, y / 5) - 0.5) * 0.36); } }
  c.getContext("2d").putImageData(new ImageData(W.img, 72, 34), 0, 0); return c;
}
// the river beyond the wise man's rock, at the end of the path, so that it is already there when they talk
function paintRiver(h, G) {
  const n = 170, W = canvasWorld(n, h), rock = ramp("1a1f22 2c3436 454f4e 67726c 8f998a c2c6a8"), leaf = ramp("07130f 0d2219 153626 225036");
  for (let y = G - 1; y < h; y++) {
    const d = y - G, l = 62 - d * 0.62 + (vnoise(y / 5, 3) - 0.5) * 5, r = 112 + d * 0.3 + (vnoise(y / 5, 9) - 0.5) * 5;
    for (let x = Math.floor(l) - 3; x <= r + 3; x++) {
      if (x < l || x > r) W.shade(x, y, rock, 0.36 + rnd(x >> 1, y >> 1) * 0.42);
      else if (x < l + 2 || x > r - 2) W.shade(x, y, leaf, 0.4);
      else { W.cycle(x, y, 5, vnoise(x / 11 + 9, y / 5) * 12 - y * 0.7); if (rnd(x >> 2, y) > 0.93) W.put(x, y, rgb("#e8e6a8")); }
    }
  }
  return Array.from({ length: 8 }, (_, f) => { const im = W.img.slice(), c = document.createElement("canvas"); c.width = n; c.height = h; for (let i = 0; i < W.cyc.length; i++) if (W.cyc[i]) im.set(litSets(1.1)[5][(W.cyc[i] - 1 + f) & 7], i * 4); c.getContext("2d").putImageData(new ImageData(im, n, h), 0, 0); return c; });
}

/* ---------- the game ---------- */
let pace = 0, told = 0; // the chosen pace stays for the next try, and is told for a moment when it changes
let G = null, RUN = null, BEAST = null, pack = null;
// Draws everything for a screen of this size. F is the row of the ground.
function fit(w, h, F) {
  if (!RUN) {
    RUN = { run: [0, 1, 2, 3].map(paintRunner), jump: paintRunner("jump"), ouch: paintRunner("ouch"), duck: [0, 1].map(paintDuck), get stand() { return actor("caveman") || this.run[1]; } };
    BEAST = { log: paintLog(), boar: [0, 1].map(paintBoar), eagle: [0, 1].map(paintEagle), leopard: [0, 1, 2, 3].map(paintLeopard), perch: paintPerch(), boulder: paintBoulder() };
  }
  if (pack && pack.w === w && pack.h === h) return;
  pack = Object.assign(strips(w, h, F), { w, h, F, px: Math.round(Math.min(w * 0.19, 52)), river: paintRiver(h, F) });
}
function start() { G = { x: 60, y: 0, vy: 0, want: 0, down: false, duckFor: 0, hit: 0, by: null, misses: 0, done: 0, t: 0 }; }
const low = () => G.y === 0 && (G.down || G.duckFor > 0);
function where(m) { // where this one is now, measured from its feet: x along the path, y above the ground
  if (m.kind === "leopard") {
    const wait = m.x + m.v * LEAP, since = (G.x - (m.x - SPEED_X * LEAP)) / SPEED_X;
    if (since <= 0) return { x: wait, y: 47, pose: 0 };
    const y = since < LEAP ? 47 + 30 * since - (47 + 30 * LEAP - 25) * (since / LEAP) ** 2 : Math.max(0, 25 - 12 * (since - LEAP) - 160 * (since - LEAP) ** 2);
    return { x: wait - m.v * since, y, pose: y > 0 ? 2 : 3 };
  }
  const x = m.x + (m.x - G.x) * m.v / SPEED_X;
  return { x, y: m.kind === "eagle" ? 23 + Math.max(0, Math.abs(x - G.x) - 34) * 0.42 : 0, pose: 0 };
}
// Moves everything on by dt seconds. Says "there" once he has reached the wise man, and "again" when he starts over.
function step(dt) {
  told = Math.max(0, told - dt);
  const n = Math.ceil(PACES[pace]); let news = ""; // more steps, not longer ones, so that the jumps stay the same
  for (let i = 0; i < n && !news; i++) news = move(dt * PACES[pace] / n);
  return news;
}
function move(dt) {
  G.t += dt;
  if (G.done) { G.done += dt; return G.done > 1.5 ? "there" : ""; }
  if (G.hit) { // a pause, then again from just before this one
    G.hit += dt; G.y = Math.max(0, G.y - 90 * dt);
    if (G.hit > 0.95) { const m = G.by; Object.assign(G, { x: Math.max(60, m.x - 235), y: 0, vy: 0, want: 0, duckFor: 0, hit: 0, by: null }); return "again"; }
    return "";
  }
  G.x += SPEED_X * dt; G.want = Math.max(0, G.want - dt); G.duckFor = Math.max(0, G.duckFor - dt);
  if (G.want && G.y === 0) { G.vy = JUMP; G.want = 0; G.duckFor = 0; G.y = 0.01; }
  if (G.y > 0) { G.vy -= GRAVITY * (G.down ? 1.8 : 1) * dt; G.y = Math.max(0, G.y + G.vy * dt); }
  const half = low() ? 8 : 6, tall = low() ? 18 : 35;
  for (const m of MEET) {
    const a = where(m); if (Math.abs(a.x - G.x) > m.w / 2 + half - 3) continue;
    if (G.y < a.y + m.h - 3 && G.y + tall > a.y + 2) { G.hit = 0.01; G.by = m; G.misses++; return ""; }
  }
  if (G.x >= END - 58) { G.x = END - 58; G.y = 0; G.done = 0.01; }
  return "";
}
function tip() {
  if (G.hit) return G.misses > 2 ? "Ouch! B skips the game." : "Ouch! Try again.";
  if (G.done) return "";
  if (told) return `Pace ${speed()}`;
  const m = MEET.find((q) => q.x > G.x && q.x - G.x < 215);
  if (m && (m.tip || G.misses)) return m.kind === "log" || m.kind === "boar" ? "Press A to jump" : "Hold Down to duck";
  return G.x < 190 ? "To the old man in the forest!" : "";
}
function draw(g, still) {
  const { w, h, F, px } = pack, cam = G.x - px, day = Math.max(0, Math.min(1, (G.x - 500) / 1300)), night = (o, f) => f(o.night, 1) || (day > 0 && f(o.day, day));
  const slide = (o, v) => night(o, (c, a) => { g.globalAlpha = a; for (let x = -Math.floor(((cam * v) % TW + TW) % TW); x < w; x += TW) g.drawImage(c, x, 0); g.globalAlpha = 1; });
  night(pack.sky, (c, a) => { g.globalAlpha = a; g.drawImage(c, 0, 0); g.globalAlpha = 1; });
  slide(pack.far, 0.22); slide(pack.mid, 0.55); slide(pack.ground, 1);
  const at = (x) => Math.round(x - cam), t = G.hit ? 0 : G.t, two = (n) => Math.floor(t * n) & 1;
  const shadow = (x, half, y = 0) => { const s = Math.max(3, half - y / 6); g.fillStyle = "#08080a66"; g.fillRect(Math.round(x - s), F + 2, Math.round(s * 2), 2); };
  const put = (s, x, y) => { const b = s.on; g.drawImage(b, Math.round(at(x) - b.width / 2), Math.round(F + 3 - y - b.height)); };
  if (at(END) < w + 60) g.drawImage(pack.river[still ? 0 : Math.floor(G.t * 2.6) & 7], at(END), 0);
  // the wise man on his rock
  if (at(END) < w + 60) { const x = at(END); g.drawImage(BEAST.boulder, x - 36, F + 3 - 34); const s = actor("sage").on; g.fillStyle = "#ffe9a81c"; disc(g, x, F - 46, 30); disc(g, x, F - 46, 24); g.drawImage(s, x - 24, F - 28 - s.height + 5); }
  for (const m of MEET) {
    if (m.kind === "leopard") { const x = at(m.x + m.v * LEAP); if (x > -120 && x < w + 120) g.drawImage(BEAST.perch, x - 26, F - 47 - 152); }
  }
  for (const m of MEET) {
    const a = where(m), x = at(a.x); if (x < -40 || (x > w + 40 && x - w > 130)) continue;
    if (m.v && x > w + 14 && m.kind !== "leopard") { // something is coming
      if (Math.floor(G.t * 8) & 1) { const y = F - (m.kind === "eagle" ? 72 : 22); g.fillStyle = "#08080a"; g.fillRect(w - 15, y - 1, 9, 17); g.fillStyle = "#f25a24"; g.fillRect(w - 13, y + 1, 5, 8); g.fillRect(w - 13, y + 11, 5, 3); }
      continue;
    }
    shadow(x, m.w / 2, a.y > 40 ? 90 : a.y);
    if (m.kind === "log") put(BEAST.log, a.x, 0);
    if (m.kind === "boar") { put(BEAST.boar[two(11)], a.x, two(11)); if (!G.hit) for (let i = 0; i < 4; i++) { const q = (G.t * 3 + i / 4) % 1; g.fillStyle = "#b8925e88"; g.fillRect(x + 14 + Math.round(q * 18), F - Math.round(q * 7) + (i & 1), 3 - Math.round(q * 2), 2); } }
    if (m.kind === "eagle") put(BEAST.eagle[two(7)], a.x, a.y - 5);
    if (m.kind === "leopard") put(BEAST.leopard[a.pose === 0 ? two(2) : a.pose], a.x, a.y - (a.pose === 2 ? 5 : 0));
  }
  // the caveman
  const x = px; shadow(x, 11, G.y);
  if (G.hit) { put(RUN.ouch, G.x, G.y); for (let i = 0; i < 3; i++) { const a = G.hit * 7 + i * 2.1; g.fillStyle = "#ffe07a"; g.fillRect(Math.round(x + 3 + Math.cos(a) * 13), Math.round(F - G.y - 44 + Math.sin(a) * 4), 2, 2); } }
  else if (G.done) put(RUN.stand, G.x, 0);
  else if (low()) put(RUN.duck[two(9)], G.x + 3, 0);
  else if (G.y > 0) put(RUN.jump, G.x, G.y);
  else { const f = Math.floor(G.t * 11) & 3; put(RUN.run[f], G.x, f & 1); }
  // rain while it is still night, then fireflies
  if (day < 0.5) { g.fillStyle = `rgba(150,170,200,${0.3 * (1 - day * 2)})`; for (let i = 0; i < w / 5; i++) { const v = 150 + rnd(i, 203) * 90, y = (rnd(i, 201) * h + G.t * v) % (h + 10) - 10; g.fillRect(Math.floor(((rnd(i, 200) * w - G.x * 0.6) % w + w) % w), Math.floor(y), 1, 6); } }
  else { g.fillStyle = `rgba(244,240,150,${(day - 0.5) * 1.3})`; for (let i = 0; i < 18; i++) if (Math.sin(G.t * 3 + i * 2) > -0.2) g.fillRect(Math.floor(((rnd(i, 1) * w - G.x * 0.4 + Math.sin(G.t + i) * 6) % w + w) % w), Math.floor(F * (0.25 + rnd(i, 2) * 0.7) + Math.sin(G.t * 1.3 + i * 3) * 5), 1, 1); }
  slide(pack.front, 1.35);
  // how far there is to go
  const a = 14, b = w - 16, p = a + (b - a - 9) * Math.min(1, (G.x - 60) / (END - 118)); g.fillStyle = "#08080aa0"; g.fillRect(4, 4, w - 8, 13);
  for (let i = a; i < b - 5; i += 4) { g.fillStyle = i < p ? "#d3b878" : "#66676b"; g.fillRect(i, 10, 2, 1); }
  g.fillStyle = "#77726b"; g.fillRect(b - 3, 6, 6, 9); g.fillStyle = "#b87850"; g.fillRect(b - 2, 8, 4, 3); g.fillStyle = "#f08a2c"; g.fillRect(b - 4, 13, 8, 2);
  g.fillStyle = SKIN; g.fillRect(Math.round(p) - 3, 6, 6, 5); g.fillStyle = HAIR; g.fillRect(Math.round(p) - 3, 10, 6, 4); g.fillRect(Math.round(p) - 1, 5, 3, 1); g.fillRect(Math.round(p), 7, 3, 1);
}
const speed = () => PACES[pace] + "x";
function press(b) {
  if (b === "left" || b === "right") { pace = Math.max(0, Math.min(PACES.length - 1, pace + (b === "right" ? 1 : -1))); told = 0.8; }
  if (b === "a" || b === "up") G.want = 0.14; // a jump asked for just before landing still counts
  if (b === "down") { G.down = true; G.duckFor = 0.45; }
}
const release = () => { if (G) G.down = false; };
return { start, fit, step, draw, tip, press, release, speed };
})();
