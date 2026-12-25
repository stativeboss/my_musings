/* Title-screen scene: a rainy gorge drawn pixel by pixel, then animated the
   way 16-bit games did it. The picture is drawn once. After that only the
   colours of the water, fire and pool pixels rotate (colour cycling), plus rain.
   Nothing here is loaded from elsewhere except the caveman sprite. */
(function () {
  "use strict";

  var W = 640, H = 280, FALL = 405, LEDGE = 176, FPS = 12;
  var RIGHT = 566; // world column that sits at the right edge of the screen
  var BASE = 220;  // lowest row on wide screens; tall phone screens show more
  var UP = 120;    // extra rows above row 0, for tall screens
  var ROWS = H + UP;

  // Colour ramps, dark to light
  var SKY = ["#2b2447", "#3a3160", "#4d4278", "#655890", "#8276a8", "#a297c1", "#c2b8d8"];
  var FAR = ["#453b68", "#544a7a", "#655b8c", "#786f9e", "#8d85b0"];
  var MID = ["#221c39", "#2e2749", "#3d345c", "#4f4570", "#655a87"];
  var NEAR = ["#0f0c1b", "#171327", "#211b36", "#2e2647", "#3f355c"];
  var LEAF = ["#0c1420", "#12222c", "#19343a", "#25494a", "#38645e", "#558479"];
  var PINE = ["#1d2440", "#26344f", "#33485f", "#476073"];
  var CAVE = ["#1a1020", "#2c1826", "#46242c", "#6b3833", "#93513a", "#bd7346"];
  // Rotating ramps
  var WATER = ["#5f8fa8", "#6ea3b4", "#86bac2", "#a5d2d2", "#c9e8e2", "#a5d2d2", "#86bac2", "#6ea3b4"];
  var POOL = ["#22354f", "#294463", "#345a75", "#4a7a8c", "#6ea3b4", "#4a7a8c", "#345a75", "#294463"];
  var FIRE = ["#ffe9a8", "#ffc65a", "#ff9238", "#f25a24", "#b8344a", "#f25a24", "#ff9238", "#ffc65a"];
  var GLOW = ["#46242c", "#4e2830", "#5c3032", "#6b3833", "#7a4236", "#6b3833", "#5c3032", "#4e2830"];

  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  function rgbs(list) { return list.map(rgb); }
  function hash(x, y) {
    var n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function fbm(x, y) { return noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15; }

  function build() {
    var img = new Uint8ClampedArray(W * ROWS * 4);
    var cyc = new Uint8Array(W * ROWS); // 0 = still, else 1 + set * 8 + phase
    var dry = new Uint8Array(W * ROWS); // 1 = sheltered from the rain

    function put(x, y, c) {
      x = Math.floor(x); y = Math.floor(y);
      if (x < 0 || y < -UP || x >= W || y >= H) return;
      var i = (y + UP) * W + x, o = i * 4;
      img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; img[o + 3] = 255;
      cyc[i] = 0;
    }
    function shade(x, y, ramp, v) { // ordered dithering between ramp steps
      var t = Math.max(0, Math.min(0.999, v)) * (ramp.length - 1);
      put(x, y, ramp[Math.min(ramp.length - 1, Math.floor(t + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16))]);
    }
    function cycle(x, y, set, phase) {
      if (x < 0 || y < -UP || x >= W || y >= H) return;
      cyc[(y + UP) * W + x] = 1 + set * 8 + (((phase | 0) % 8) + 8) % 8;
    }

    var sky = rgbs(SKY), far = rgbs(FAR), mid = rgbs(MID), near = rgbs(NEAR), leaf = rgbs(LEAF), pine = rgbs(PINE);
    var x, y, i;

    for (y = -UP; y < H; y++) for (x = 0; x < W; x++)
      shade(x, y, sky, y / 72 + (fbm(x / 60, y / 14) - 0.5) * 0.35 - Math.abs(x - FALL) / 900);

    // A rock wall: `edge` is how far from the falls it starts at each height
    function wall(side, top, edge, ramp, grain, lift) {
      for (var d = 0; d < W; d++) {
        var px = FALL + side * d;
        if (px < 0 || px >= W) continue;
        for (var py = Math.max(-UP, Math.floor(top(d, px))); py < H; py++) {
          var e = edge(py);
          if (d < e) continue;
          var n = fbm(px / grain, py / (grain * 3.2)), n2 = fbm((px + 1.5 * side) / grain, py / (grain * 3.2));
          var rim = Math.max(0, 1 - (d - e) / 14) * 0.35;
          var lip = py - top(d, px) < 2 ? 0.25 : 0;
          shade(px, py, ramp, lift + (n - 0.5) * 0.7 + (n - n2) * 3.2 + rim + lip);
        }
      }
    }
    function tree(tx, ty, h, ramp) {
      for (var r = 0; r < h; r++) {
        var w = ((r % 5) + 1) * 0.35 + r * 0.24;
        for (var dx = -Math.ceil(w); dx <= w; dx++)
          if (hash(tx + dx, ty + r) > 0.18) shade(tx + dx, ty - h + r, ramp, 0.5 - dx / (w + 1) * 0.35 + (r % 5 === 0 ? 0.2 : 0));
      }
    }
    function bush(cx, cy, r, bright) {
      for (var k = 0; k < r * r * 0.5; k++) {
        var a = hash(cx + k, cy) * 6.283, q = Math.sqrt(hash(cy + k, cx)) * r;
        var lx = Math.round(cx + Math.cos(a) * q * 1.25), ly = Math.round(cy + Math.sin(a) * q * 0.8);
        var v = bright + (cy - ly) / r * 0.35 + (hash(lx, ly) - 0.5) * 0.35;
        for (var dx = -2; dx <= 2; dx++) for (var dy = -1; dy <= 1; dy++)
          if (Math.abs(dx) + Math.abs(dy) * 1.5 < 2.6) shade(lx + dx, ly + dy, leaf, v - dy * 0.18);
      }
    }

    var farTop = function (d, px) { return 62 - Math.min(d, 90) * 0.32 + (fbm(px / 26, 3) - 0.5) * 46; };
    wall(-1, farTop, function () { return 0; }, far, 9, 0.55);
    wall(1, farTop, function () { return 0; }, far, 9, 0.5);
    for (i = 0; i < 46; i++) {
      x = Math.floor(hash(i, 71) * W);
      if (Math.abs(x - FALL) > 24) tree(x, Math.floor(farTop(Math.abs(x - FALL), x)) + 3, 9 + Math.floor(hash(i, 5) * 9), pine);
    }

    // The falls, in two drops
    for (y = 52; y < 186; y++) {
      var half = y < 112 ? 13 + (y - 52) * 0.07 : 21 + (y - 112) * 0.16;
      for (x = Math.floor(FALL - half - 2); x <= FALL + half + 2; x++) {
        if (y < farTop(Math.abs(x - FALL), FALL) + 1) continue; // starts at the cliff edge
        if (Math.abs(x - FALL) > half + (noise(x / 2, y / 7) - 0.5) * 5) continue;
        if (fbm(x / 5, y / 26 + 9) > 0.71) continue; // rock showing through
        cycle(x, y, 0, hash(x, 1) * 8 - y / (3 + hash(x, 2) * 3));
      }
    }

    // Middle walls, stepping back from the water
    var midTopL = function (d, px) { return 78 - Math.min(150, Math.max(0, d - 30)) * 0.5 + (fbm(px / 20, 8) - 0.5) * 40; };
    var midTopR = function (d, px) { return 92 - Math.min(150, Math.max(0, d - 26)) * 0.42 + (fbm(px / 18, 12) - 0.5) * 40; };
    wall(-1, midTopL, function (py) { return 30 + (fbm(2, py / 16) - 0.5) * 26 - (py > 130 ? 4 : 0); }, mid, 11, 0.5);
    wall(1, midTopR, function (py) { return 28 + (fbm(7, py / 16) - 0.5) * 24; }, mid, 11, 0.45);
    for (i = 0; i < 60; i++) {
      x = Math.floor(hash(i, 33) * W);
      var md = Math.abs(x - FALL);
      if (md > 40) tree(x, Math.floor((x < FALL ? midTopL : midTopR)(md, x)) + 3, 13 + Math.floor(hash(i, 9) * 13), leaf.slice(1, 5));
    }
    for (i = 0; i < 46; i++) {
      x = FALL + (hash(i, 90) > 0.5 ? 1 : -1) * (42 + hash(i, 91) * 190);
      bush(Math.floor(x), Math.floor(92 + hash(i, 92) * 80), 5 + hash(i, 93) * 7, 0.5);
    }

    // Pool
    for (y = 184; y < H; y++) for (x = FALL - 130; x < FALL + 130; x++)
      cycle(x, y, 1, noise(x / 9, y / 1.4) * 14 + y * 0.8 + Math.abs(x - FALL) / 9);
    // Spray where the water lands
    var spray = rgbs(["#8fb9c4", "#c9e8e2"]);
    for (i = 0; i < 420; i++) {
      var sx = (hash(i, 40) + hash(i, 41) - 1) * 46, sy = hash(i, 42) * hash(i, 43) * 20;
      put(FALL + sx, 188 - sy, spray[i & 1]);
    }

    // Front left cliff, dark enough to carry the title
    var nearTop = function (d, px) { return 96 - Math.min(210, Math.max(0, d - 70)) * 0.62 + (fbm(px / 24, 21) - 0.5) * 44; };
    wall(-1, nearTop, function (py) { return 74 - Math.max(0, py - 150) * 0.35 + (fbm(4, py / 18) - 0.5) * 34; }, near, 13, 0.42);
    for (i = 0; i < 90; i++) {
      var bd = 84 + hash(i, 60) * 320;
      x = Math.floor(FALL - bd);
      y = nearTop(bd, x) + hash(i, 61) * hash(i, 64) * 150;
      bush(x, Math.floor(y), 6 + hash(i, 62) * 9, 0.42);
    }

    // Ledge on the right
    var ledgeTop = function (d, px) { return LEDGE + (d < 46 ? (46 - d) * 1.6 : 0) + Math.round((noise(px / 7, 2) - 0.5) * 2); };
    wall(1, ledgeTop, function () { return 34; }, near, 10, 0.5);
    wall(1, function (d, px) { return 40 + (fbm(px / 16, 31) - 0.5) * 60 - Math.max(0, d - 150) * 0.8; },
      function (py) { return 146 + (fbm(5, py / 14) - 0.5) * 22; }, near, 12, 0.4);
    for (i = 0; i < 34; i++)
      bush(Math.floor(FALL + 148 + hash(i, 80) * 84), Math.floor(24 + hash(i, 81) * 170), 6 + hash(i, 82) * 7, 0.45);
    for (i = 0; i < 26; i++)
      bush(Math.floor(FALL + 44 + i * 5 + hash(i, 85) * 4), Math.floor(204 + hash(i, 86) * 14), 5 + hash(i, 87) * 5, 0.4);
    for (i = 0; i < 40; i++)
      bush(Math.floor(i * 9), Math.floor(212 + hash(i, 88) * 8), 6 + hash(i, 89) * 6, 0.3);

    for (i = 0; i < 260; i++) // undergrowth below the wide-screen edge
      bush(Math.floor(hash(i, 94) * W), Math.floor(226 + i / 260 * 58), 6 + hash(i, 95) * 7, 0.36 - i / 1300);

    // The cave: an arch cut into the ledge wall, lit by the fire inside
    var fx = FALL + 57, cx = FALL + 97, cave = rgbs(CAVE), rim = rgbs(["#17111f", "#2e2647", "#4a3a5c", "#6d5570"]);
    function arch(px) { // height of the cave roof at this column
      var u = Math.abs(px - cx) / 59;
      if (u >= 1) return LEDGE + 1;
      var roof = LEDGE - 74 * Math.pow(1 - Math.pow(u, 2.6), 0.5) + (noise(px / 5, 44) - 0.5) * 7;
      if (hash(px >> 2, 45) > 0.72) roof += 3 + hash(px >> 2, 46) * 7 - Math.abs((px & 3) - 1.5) * 2; // stalactites
      return roof;
    }
    for (x = cx - 66; x <= cx + 66; x++) {
      var roof = arch(x), outer = LEDGE - 82 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x - cx) / 66, 2.6)));
      for (y = Math.floor(outer); y < LEDGE; y++) {
        if (y < roof) { // stone lip around the opening
          shade(x, y, rim, 0.45 + (fbm(x / 6, y / 5) - 0.5) * 0.9 + (y - outer < 2 ? 0.35 : 0) - (roof - y < 2 ? 0.4 : 0));
          continue;
        }
        var far2 = Math.hypot((x - fx) * 0.72, y - (LEDGE - 8)) / 74;
        var lit = 1.02 - far2 + (fbm(x / 7, y / 6) - 0.5) * 0.42 - (y - roof < 4 ? 0.22 : 0);
        shade(x, y, cave, lit);
        // where the light fades, let it flicker with the fire
        if (lit > 0.4 && lit < 0.6 && ((x + y) & 1)) cycle(x, y, 3, hash(x >> 2, y >> 2) * 3);
        dry[(y + UP) * W + x] = 1;
      }
    }
    for (x = cx - 56; x < cx + 58; x++) // warm light along the floor
      for (y = 0; y < 3; y++) shade(x, LEDGE + y, cave, 0.95 - Math.abs(x - fx) / 95 - y * 0.2);
    for (i = 0; i < 13; i++) // greenery over the top of the cave
      bush(Math.floor(cx - 58 + i * 9.5), Math.floor(LEDGE - 80 + Math.pow(Math.abs(i - 6) / 6, 2.6) * 34 - hash(i, 97) * 6), 5 + hash(i, 98) * 4, 0.48);
    for (i = 0; i < 9; i++) { // vines hanging across the opening
      x = Math.floor(cx - 44 + i * 11 + hash(i, 100) * 5);
      var vy = Math.floor(arch(x)) - 3, vl = 6 + hash(i, 101) * 13;
      for (y = 0; y < vl; y++) {
        put(x + Math.round(Math.sin(y / 4 + i) * 0.8), vy + y, leaf[2]);
        if (y % 3 === 1) put(x + (y & 1 ? 1 : -1), vy + y, leaf[4]);
      }
    }

    // Campfire
    var log = rgb("#4a2c34");
    for (y = 0; y < 17; y++) {
      var fw = y < 5 ? 4 + y * 0.4 : (17 - y) * 0.5;
      for (x = -Math.floor(fw); x <= fw; x++)
        if (hash(x + 50, y) > y / 34) cycle(fx + x, LEDGE - 1 - y, 2, y * 0.8 + Math.abs(x) * 1.2);
    }
    for (x = -8; x <= 8; x++) { put(fx + x, LEDGE, log); put(fx + x, LEDGE - (Math.abs(x) > 4 ? 1 : 0), log); }

    return { img: img, cyc: cyc, dry: dry, put: put, fx: fx };
  }

  // Tint the sprite for firelight and paint it into the scene
  function stamp(world, sprite, sx, sy) {
    var c = document.createElement("canvas");
    c.width = sprite.width; c.height = sprite.height;
    var g = c.getContext("2d");
    g.drawImage(sprite, 0, 0);
    var d = g.getImageData(0, 0, c.width, c.height).data;
    for (var y = 0; y < c.height; y++) for (var x = 0; x < c.width; x++) {
      var o = (y * c.width + x) * 4;
      if (d[o + 3] < 128) continue;
      var warm = Math.max(0, 1 - x / 80) * 0.36;
      world.put(sx + x, sy + y, [d[o] * (0.66 + warm), d[o + 1] * (0.56 + warm * 0.75), d[o + 2] * (0.6 + warm * 0.3)]);
    }
  }

  var world = null, spriteReady = null, stop = null;

  function mount() {
    if (stop) { stop(); stop = null; }
    var root = document.querySelector("[data-console]");
    if (!root) return;

    var canvas = root.querySelector("canvas"), g = canvas.getContext("2d");
    if (!world) {
      world = build();
      spriteReady = new Promise(function (done) {
        var im = new Image();
        im.onload = function () { 
          world.head = { x: world.fx + 9 + 12, y: LEDGE + 1 - im.height + 8 };
          stamp(world, im, world.fx + 9, LEDGE + 1 - im.height);
          done();
        };
        im.onerror = done; // the scene still works without the sprite
        im.src = canvas.dataset.sprite;
      });
    }

    var sets = [WATER, POOL, FIRE, GLOW].map(rgbs), speed = [1, 0.34, 0.6, 0.4];
    var frame = 0, left = 0, top = 0, out = null, drops = [];
    var still = matchMedia("(prefers-reduced-motion: reduce)");
    var paused = still.matches, visible = true, timer = 0;

    function size() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      // Pixel size: 2 or more on most screens. Short screens get smaller pixels,
      // matched to the device's own, so that the whole scene still shows.
      var fine = window.devicePixelRatio || 1;
      var s = Math.max(w / 460, h / ROWS, Math.min(2, h / 200));
      s = s >= 2 ? Math.ceil(s) : Math.ceil(s * fine) / fine;
      canvas.width = Math.min(W, Math.ceil(w / s));
      canvas.height = Math.min(ROWS, Math.ceil(h / s));
      left = Math.max(0, Math.min(W - canvas.width, RIGHT - (canvas.width < 220 ? 24 : 0) - canvas.width));
      // tall screens gain rows both above and below the usual view
      var bottom = Math.min(H, BASE + Math.max(0, canvas.height - BASE) * 0.45);
      if (canvas.width < 220) bottom = Math.max(LEDGE + 60, bottom); // keep the cave clear of the menu
      top = Math.max(-UP, Math.floor(bottom) - canvas.height);
      out = g.createImageData(canvas.width, canvas.height);
      drops = [];
      for (var i = 0; i < canvas.width * canvas.height / 420; i++)
        drops.push([Math.floor(hash(i, 200) * canvas.width), hash(i, 201) * canvas.height, 5 + Math.floor(hash(i, 202) * 7), 7 + hash(i, 203) * 5]);
      draw();
    }

    function draw() {
      if (!out) return;
      var w = canvas.width, h = canvas.height, px = out.data, x, y, o;
      for (y = 0; y < h; y++) {
        var from = ((y + top + UP) * W + left);
        px.set(world.img.subarray(from * 4, (from + w) * 4), y * w * 4);
        for (x = 0; x < w; x++) {
          var c = world.cyc[from + x];
          if (!c) continue;
          var set = (c - 1) >> 3, step = Math.floor(frame * speed[set]);
          var col = sets[set][((c - 1) + step) & 7];
          o = (y * w + x) * 4;
          px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
        }
      }
      for (var i = 0; i < drops.length; i++) {
        var d = drops[i], y0 = Math.floor((d[1] + frame * d[3]) % (h + 12)) - 12;
        for (var k = 0; k < d[2]; k++) {
          y = y0 + k;
          if (y < 0 || y >= h || world.dry[(y + top + UP) * W + left + d[0]]) continue;
          o = (y * w + d[0]) * 4;
          px[o] += 26; px[o + 1] += 28; px[o + 2] += 38;
        }
      }
      g.putImageData(out, 0, 0);
    }

    function run() {
      clearInterval(timer);
      if (!paused && visible && !document.hidden)
        timer = setInterval(function () { frame++; draw(); }, 1000 / FPS);
    }

    // Start the picture first, so that nothing below can leave the screen blank
    var ro = new ResizeObserver(function () { size(); place(); });
    var io = new IntersectionObserver(function (e) {
      visible = e[e.length - 1].isIntersecting; run();
    });
    var words = new ResizeObserver(function () { place(); });
    ro.observe(canvas); io.observe(canvas);
    document.addEventListener("visibilitychange", run);
    var typer = 0; // the timer that types a line or waits for the next one
    var gone = false;
    stop = function () {
      gone = true; clearTimeout(typer);
      clearInterval(timer); ro.disconnect(); io.disconnect(); words.disconnect();
      document.removeEventListener("visibilitychange", run);
    };
    size(); run();
    spriteReady.then(draw);

    // Console controls
    var pause = root.querySelector("[data-pause]");
    function label() {
      pause.textContent = paused ? "Play" : "Pause";
      pause.setAttribute("aria-label", paused ? "Play the animation" : "Pause the animation");
      root.classList.toggle("is-paused", paused);
    }
    pause.onclick = function () { paused = !paused; label(); run(); };
    var items = Array.prototype.slice.call(root.querySelectorAll(".sift-menu a")), at = 0;
    var bubble = root.querySelector(".sift-bubble"), heard = root.querySelector(".sift-heard");

    function place() { // his words sit above his head
      if (!bubble || bubble.hidden || !world.head) return;
      var s = canvas.clientWidth / canvas.width, box = canvas.clientWidth;
      var hx = (world.head.x - left) * s, hy = (world.head.y - top) * s;
      var bx = Math.max(10, Math.min(box - bubble.offsetWidth - 10, hx - bubble.offsetWidth / 2));
      bubble.style.left = bx + "px";
      bubble.style.top = Math.max(6, hy - bubble.offsetHeight - 4 * s) + "px";
    }
    // Types one line, holds it, then moves to the next. The last line stays.
    function say(lines, k) {
      if (!bubble) return;
      clearTimeout(typer);
      var text = lines[k], a = bubble.children[0], b = bubble.children[1];
      var n = still.matches ? text.length : 0;
      bubble.hidden = false;
      (function step() { // the rest is laid out but unseen, so the lines do not jump
        a.textContent = text.slice(0, n);
        b.textContent = text.slice(n);
        if (n++ < text.length) typer = setTimeout(step, 32);
        else if (k + 1 < lines.length) typer = setTimeout(function () { say(lines, k + 1); }, 1800);
      })();
    }

    function select(n) {
      var next = (n + items.length) % items.length;
      if (next === at && !bubble.hidden) return;
      at = next;
      var lines = (items[at].dataset.says || "").split("|");
      if (heard) heard.textContent = lines.join(" ");
      say(lines, 0);
      items.forEach(function (a, i) { a.classList.toggle("is-on", i === at); });
    }
    items.forEach(function (a, i) {
      a.onfocus = a.onmouseenter = function () { select(i); };
      a.onkeydown = function (e) {
        var by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (by) { e.preventDefault(); e.stopPropagation(); select(at + by); items[at].focus(); }
      };
    });
    root.querySelectorAll("[data-move]").forEach(function (b) {
      b.onclick = function () { select(at + Number(b.dataset.move)); };
    });
    root.querySelector("[data-open]").onclick = function () { items[at].click(); };

    label();
    items[0].classList.add("is-on");
    spriteReady.then(function () { // the first lines wait until he is on screen
      if (!gone) select(at);
    });
    // The words change size when a line changes or their font arrives late
    if (bubble) words.observe(bubble);
  }

  // Material swaps pages without a reload, so set up again after each one
  if (window.document$) window.document$.subscribe(mount);
  else document.addEventListener("DOMContentLoaded", mount);
})();
