// The console: menus, conversations and buttons.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The menus, rooms and names come from docs/index.md, and the articles from docs/articles.
// hooks/rooms.py checks them and puts them in the page.
const DATA = JSON.parse($("console-data").textContent);
const BASE = new URL(DATA.base, location.href);
const { title: TITLE, tagline: TAGLINE, menu: HOME, tools: TOOLS, rooms: ROOMS, characters: NAMES, articles: STORIES } = DATA;
const inRoom = (r) => STORIES.filter((s) => s.room === ROOMS[r].id);

// An article's own page carries its scene. The others are fetched when they are picked.
const fetching = new Map();
function load(a) {
  if (a.steps) return Promise.resolve(a);
  if (!fetching.has(a)) fetching.set(a, fetch(new URL(a.scene, BASE)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((s) => Object.assign(a, s)).finally(() => fetching.delete(a)));
  return fetching.get(a);
}

/* ---------- things shown during a conversation ---------- */
function wave(body) {
  const rows = body.map((l) => l.trim().split(/\s+/)), n = rows[0][1].length, L = 62, R = 330, step = (R - L) / n, H = 31;
  let out = "";
  [...rows[0][1]].forEach((c, i) => { if (c === "-" && rows[0][1][i - 1] === "_") out += `<path class="edge" d="M${L + i * step} 2V${rows.length * H - 2}"/>`; });
  rows.forEach(([name, sig], r) => {
    const hi = r * H + 7, lo = r * H + 25, y = (c) => (c === "-" ? hi : lo);
    let d = "", was = null, bad = "";
    [...sig].forEach((c, i) => {
      const x = L + i * step, x2 = x + step;
      if (c === "?") {
        const mid = (hi + lo) / 2;
        if (was && was !== "?") d += `V${mid}`;
        bad += `M${x} ${mid}L${x + step * 0.25} ${hi}L${x + step * 0.75} ${lo}L${x2} ${mid}`;
      } else d += (was === null || was === "?" ? `M${x} ${was ? (hi + lo) / 2 : y(c)}V${y(c)}` : was !== c ? `V${y(c)}` : "") + `H${x2}`;
      was = c;
    });
    out += `<text x="0" y="${r * H + 22}">${esc(name)}</text><path class="${r ? "sig" : "clk"}" d="${d}"/>` + (bad ? `<path class="bad" d="${bad}"/>` : "");
  });
  return `<svg class="wave" viewBox="0 0 332 ${rows.length * H}" role="img" aria-label="${esc("Signals: " + rows.map((r) => r[0]).join(", "))}">${out}</svg>`;
}
const MEN = {
  k: "...#... ..###.. ...#... .##.##. ####### ####### .#####. .#####.", r: "....... #.#.#.# ####### .#####. .#####. .#####. .#####. #######",
  p: "....... ....... ..###.. ..###.. ...#... ..###.. .#####. .#####.",
};
function board(body) {
  let out = "";
  body[0].split("/").forEach((row, y) => {
    let x = 0;
    for (const c of row) {
      if (+c) { x += +c; continue; }
      let d = "";
      MEN[c.toLowerCase()].split(" ").forEach((r, j) => [...r].forEach((b, i) => { if (b === "#") d += `M${x * 10 + 1.5 + i} ${y * 10 + 1 + j}h1v1h-1z`; }));
      out += `<path class="${c < "a" ? "white" : "black"}" d="${d}"/>`; x++;
    }
  });
  let sq = "";
  for (let i = 0; i < 64; i++) if (((i >> 3) + i) & 1) sq += `M${(i & 7) * 10} ${(i >> 3) * 10}h10v10h-10z`;
  return `<svg class="board" viewBox="0 0 80 80" role="img" aria-label="Chess position ${esc(body[0])}"><path class="light" d="M0 0h80v80H0z"/><path class="dark" d="${sq}"/>${out}</svg>`;
}
function exhibit(e) {
  const inner = e.kind === "wave" ? wave(e.body) : e.kind === "board" ? board(e.body) : `<pre class="${e.kind}">${e.kind === "code"
    ? esc(e.body.join("\n")).replace(/\b(always_ff|posedge|negedge|if|else|begin|end|or)\b/g, "<b>$1</b>") : esc(e.body.join("\n"))}</pre>`;
  return (e.title ? `<p>${esc(e.title)}</p>` : "") + inner;
}

/* ---------- state: a stack of screens, B takes one off ---------- */
let done = {};
try { done = JSON.parse(localStorage.getItem("chronicles-done") || "{}"); } catch {}
let stack = [{ v: "home", i: 0 }];
const top_ = () => stack.at(-1);
const story = (s) => inRoom(s.r)[s.a];
const after = (s, from) => { const st = story(s).steps; let n = from; while (n < st.length && st[n].t === "show") n++; return n; };
const before = (s) => { const st = story(s).steps; let n = s.n - 1; while (n >= 0 && st[n].t === "show") n--; return n; };

function options(s) {
  if (s.v === "home") return HOME.map((h) => [h.name]);
  if (s.v === "tools") return TOOLS.map((t) => [t.name]);
  if (s.v === "rooms") return ROOMS.map((r, i) => [r.name, "", inRoom(i).length > 0 && inRoom(i).every((x) => done[x.url])]);
  if (s.v === "room") return inRoom(s.r).map((x) => [x.title, x.tag, done[x.url]]);
  if (s.v === "end") return [["Play again"], ["Read as text"], ["Back to the list"]];
  if (s.v === "scene" && !s.picked) { const st = story(s).steps[s.n]; if (st.t === "ask") return st.opts.map((o) => [o.text]); }
  return [];
}
function help(s) {
  const many = options(s).length > 1, out = [];
  if (s.v === "text") return [["ud", "Scroll"], ["b", "Back"]];
  if (s.v === "scene") {
    if (many) out.push(["ud", "Pick"]);
    if (before(s) >= 0 || s.picked) out.push(["l", "Previous"]);
    out.push(["a", many ? "Answer" : "Next"], ["b", "Leave"]);
    return out;
  }
  if (many) out.push(["ud", "Pick"]);
  if (options(s).length) out.push(["a", s.v === "room" ? "Enter" : "Open"]);
  if (s.v === "room" && options(s).length) out.push(["r", "Read"]);
  if (s.v !== "home") out.push(["b", "Back"]);
  return out;
}

/* ---------- typing ---------- */
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let typer = 0, typing = null;
function type(el, text, then) {
  clearTimeout(typer);
  let n = calm.matches ? text.length : 0;
  const put = () => { el.innerHTML = `${esc(text.slice(0, n))}<i>${esc(text.slice(n))}</i>`; };
  typing = () => { clearTimeout(typer); n = text.length; put(); typing = null; then && then(); };
  (function step() { put(); if (n++ < text.length) typer = setTimeout(step, 24); else { typing = null; then && then(); } })();
}
function speak(lines, k = 0) { // one sentence at a time, and the last one stays
  type($("say"), lines[k], () => { if (k + 1 < lines.length) typer = setTimeout(() => speak(lines, k + 1), 1500); });
}

/* ---------- drawing the words ---------- */
const STAR = '<svg class="star" viewBox="0 0 9 9" role="img" aria-label="Finished"><path d="M4 0h1v2h1v1h3v1h-1v1h-1v1h1v3h-1v-1h-2v-1h-1v1h-2v1h-1v-3h1v-1h-1v-1h-1v-1h3v-1h1z"/></svg>';
const ICON = { ud: ["M5 0L8 4H2ZM5 10L2 6H8Z", "Up and Down"], l: ["M1 5L7 1V9Z", "Left"], r: ["M9 5L3 1V9Z", "Right"] };
const menu = (s) => `<ul class="menu">${options(s).map((o, i) => `<li class="${i === s.i ? "on" : ""}"><span>${esc(o[0])}</span>${o[1] ? `<small>${esc(o[1])}</small>` : ""}${o[2] ? STAR : ""}</li>`).join("")}</ul>`;

function render(fresh) {
  const s = top_(), ui = $("ui");
  clearTimeout(typer); typing = null;
  document.querySelector(".screen").dataset.view = s.v;
  document.querySelector(".screen").dataset.room = s.v === "home" || s.v === "tools" || s.v === "room" ? "" : ROOMS[s.v === "rooms" ? s.i : s.r].id;
  let heard = "";
  if (s.v === "home" || s.v === "tools") {
    const it = (s.v === "home" ? HOME : TOOLS)[s.i];
    ui.innerHTML = `<div class="name">${s.v === "home" ? '<h1>' + esc(TITLE).replace(" ", "<br>") + `</h1><p class="outline">${esc(TAGLINE)}</p>` : '<h2 class="outline">Tools</h2>'}</div><p id="say" class="say outline"></p><div class="box low">${menu(s)}</div>`;
    speak(it.says); heard = `${it.name}. ${it.says.join(" ")}`;
  } else if (s.v === "rooms" || s.v === "room") {
    const r = ROOMS[s.v === "rooms" ? s.i : s.r];
    ui.innerHTML = `<div class="name room"><h2 class="outline${r.name.length > 13 ? " long" : ""}">${esc(r.name)}</h2><p id="say" class="outline say2"></p></div>
      <div class="box low fill">${options(s).length ? menu(s) : '<p class="ask">Come back soon.</p>'}</div>`;
    const lines = s.v === "rooms" ? r.says : [inRoom(s.r).length ? "Pick one, then go in." : "Nothing here yet."];
    speak(lines); heard = `${r.name}. ${lines.join(" ")} ${options(s)[s.i]?.[0] || ""}`;
  } else if (s.v === "scene") {
    const st = story(s).steps, cur = st[s.n], opt = s.picked ? cur.opts[s.picked - 1] : null, text = opt ? opt.reply : cur.text;
    let show = null;
    for (let k = 0; k < s.n; k++) if (st[k].t === "show") show = st[k];
    const picking = cur.t === "ask" && !opt;
    ui.innerHTML = `${show ? `<div class="show ${show.kind}">${exhibit(show)}</div>` : ""}<div class="box low fill talk"><p class="who">${esc(NAMES[cur.who])}</p><p id="say"></p>${picking ? menu(s) : '<b class="more" hidden></b>'}</div>`;
    if (fresh === false) $("say").textContent = text;
    else type($("say"), text, () => { const m = ui.querySelector(".more"); if (m) m.hidden = false; });
    heard = `${NAMES[cur.who]}: ${text} ${picking ? options(s)[s.i][0] : ""}`;
  } else if (s.v === "end") {
    const a = story(s);
    ui.innerHTML = `<div class="name room"><h2 class="outline">Scene clear ${STAR}</h2></div>
      <div class="box low fill"><p class="ask">Remember</p><ul class="keep">${a.keep.map((k) => `<li>${esc(k)}</li>`).join("")}</ul>${menu(s)}</div>`;
    heard = `Scene clear. ${a.keep.join(" ")} ${options(s)[s.i][0]}`;
  } else if (s.v === "text") {
    const a = story(s);
    ui.innerHTML = `<div class="box full"><h2>${esc(a.title)}</h2><div class="body" id="body">${a.steps.map((x) => x.t === "show" ? `<figure class="${x.kind}">${exhibit(x)}</figure>`
      : `<p><b>${esc(NAMES[x.who])}:</b> ${esc(x.text)}</p>` + (x.t === "ask" ? `<ul>${x.opts.map((o) => `<li>${esc(o.text)}: ${esc(o.reply)}</li>`).join("")}</ul>` : "")).join("")}
      <h3>Remember</h3><ul>${a.keep.map((k) => `<li>${esc(k)}</li>`).join("")}</ul></div></div>`;
    $("body").scrollTop = s.y || 0; heard = a.title;
  }
  $("help").innerHTML = help(s).map(([k, t]) => `<span>${ICON[k] ? `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="${ICON[k][0]}"/></svg><i>${ICON[k][1]}:</i>` : `<b class="${k}">${k.toUpperCase()}</b>`}${t}</span>`).join("");
  $("heard").textContent = heard;
  layout();
  const list = ui.querySelector(".menu"), on = ui.querySelector("li.on");
  if (list) { // a long name makes its menu's letters smaller, so no name is cut short
    const names = [...list.querySelectorAll("li")], cut = () => names.some((n) => n.firstChild.scrollWidth > n.firstChild.clientWidth + 1);
    for (let size = parseFloat(getComputedStyle(names[0]).fontSize); size > 15 && cut();) { size -= 1; names.forEach((n) => { n.style.fontSize = size + "px"; }); }
  }
  if (list && on) { // keep the chosen row in view, and show when there is more above or below
    if (s.v === "room") { // titles can take two lines, so start at the first row that still leaves room for the chosen one
      const rows = [...list.children], y = (n) => n.offsetTop - rows[0].offsetTop, end = y(on) + on.offsetHeight;
      list.scrollTop = y(rows.find((n) => end - y(n) <= list.clientHeight) || on);
    } else if (list.scrollHeight > list.clientHeight + 2) { // whole rows only
      const row = on.offsetHeight, fit = Math.max(1, Math.floor(list.clientHeight / row));
      list.style.flex = `0 0 ${fit * row}px`;
      list.scrollTop = Math.max(0, s.i - Math.floor(fit / 2)) * row;
    }
    list.parentElement.classList.toggle("above", list.scrollTop > 2);
    list.parentElement.classList.toggle("below", list.scrollTop + list.clientHeight < list.scrollHeight - 2);
  }
  draw();
}

/* ---------- buttons ---------- */
let wipe = 0;
function go(s, back) { if (back) stack.pop(); else stack.push(s); wipe = calm.matches ? 0 : 7; render(); }
function finish(s) {
  done[story(s).url] = 1;
  try { localStorage.setItem("chronicles-done", JSON.stringify(done)); } catch {}
  stack.pop(); go({ v: "end", r: s.r, a: s.a, i: 0 });
}
const play = (r, a) => { const s = { v: "scene", r, a, n: 0, i: 0, picked: 0 }; s.n = after(s, 0); return s; };

// Goes into the room with the chosen article, or shows its words.
function openArticle(s, asText) {
  const a = s.i, article = inRoom(s.r)[a];
  if (!article) return;
  const enter = () => go(asText ? { v: "text", r: s.r, a } : play(s.r, a)), here = () => top_() === s && s.i === a;
  if (article.steps) return enter();
  load(article).then(() => { if (here()) { enter(); sync(); } }, () => { if (here()) speak(["I can't fetch this one.", "Check your connection."]); });
}
function press(b) { act(b); sync(); }
function act(b) {
  const s = top_(), n = options(s).length;
  if (b === "b") { if (stack.length > 1) go(null, true); return; }
  if (s.v === "text") {
    if (b === "up" || b === "down") { const el = $("body"); el.scrollTop += b === "up" ? -70 : 70; s.y = el.scrollTop; }
    return;
  }
  if (b === "up" || b === "down") {
    if (n < 2) return;
    s.i = (s.i + (b === "up" ? n - 1 : 1)) % n;
    return render(false);
  }
  if (s.v === "room" && b === "right") return openArticle(s, true);
  if (s.v === "scene") {
    if (b === "left") {
      if (s.picked) { s.picked = 0; return render(false); }
      const p = before(s); if (p >= 0) { s.n = p; s.i = 0; render(false); }
      return;
    }
    if (b !== "a") return;
    if (typing && !n) return typing();
    const st = story(s).steps;
    if (n) { s.picked = s.i + 1; return render(); }
    s.picked = 0; s.i = 0;
    const next = after(s, s.n + 1);
    if (next >= st.length) return finish(s);
    s.n = next; return render();
  }
  if (b !== "a") return;
  if (s.v === "home") go({ v: HOME[s.i].opens, i: 0 });
  else if (s.v === "tools") location.href = new URL(TOOLS[s.i].url, BASE);
  else if (s.v === "rooms") go({ v: "room", r: s.i, i: 0 });
  else if (s.v === "room") openArticle(s, false);
  else if (s.v === "end") {
    if (s.i === 1) return go({ v: "text", r: s.r, a: s.a });
    stack.pop();
    if (s.i === 0) return go(play(s.r, s.a));
    while (top_().v !== "room") stack.pop();
    wipe = calm.matches ? 0 : 7; render();
  }
}
const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "a", " ": "a", Escape: "b", Backspace: "b" };
let hold = 0;
const release = () => clearTimeout(hold);
addEventListener("keydown", (e) => {
  const b = KEYS[e.key];
  if (!b || e.ctrlKey || e.metaKey || e.altKey) return;
  if (b === "a" && e.target.closest?.("button")) return;
  e.preventDefault();
  if (e.repeat && (b === "a" || b === "b")) return;
  press(b);
});
addEventListener("blur", release);
document.querySelectorAll(".pad button").forEach((el) => {
  const b = el.dataset.k;
  if (b === "a" || b === "b") { el.onclick = () => press(b); return; }
  el.onpointerdown = (e) => {
    if (e.button) return;
    release(); el.setPointerCapture(e.pointerId); press(b);
    const again = () => { press(b); hold = setTimeout(again, 110); };
    hold = setTimeout(again, 380);
  };
  el.onpointerup = el.onpointercancel = el.onlostpointercapture = release;
  el.onclick = (e) => { if (!e.detail) press(b); };
});
document.querySelector(".pad").onmousedown = (e) => e.preventDefault();
document.oncontextmenu = (e) => { if (e.target.closest(".console")) e.preventDefault(); };

/* ---------- the picture ---------- */
const cv = $("scene"), g = cv.getContext("2d");
let frame = 0, L = null, homeWorld = null, homeReady = false;
const rooms = new Map();

function layout() {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const s = top_(), fine = devicePixelRatio || 1, snap = (x) => Math.ceil(x * fine) / fine;
  if (s.v === "home" || s.v === "tools") {
    let k = Math.max(w / 460, h / Home.ROWS, Math.min(2, h / 200)); k = k >= 2 ? Math.ceil(k) : snap(k);
    const cw = Math.min(Home.W, Math.ceil(w / k)), ch = Math.min(Home.ROWS, Math.ceil(h / k));
    const left = Math.max(0, Math.min(Home.W - cw, Home.RIGHT - (cw < 220 ? 24 : 0) - cw));
    let bottom = Math.min(Home.H, Home.BASE + Math.max(0, ch - Home.BASE) * 0.45);
    if (cw < 220) bottom = Math.max(Home.LEDGE + 60, bottom);
    L = { home: true, w: cw, h: ch, left, top: Math.max(-Home.UP, Math.floor(bottom) - ch), k: w / cw };
    const say = $("say"), head = homeWorld?.head;
    if (say && head) {
      say.style.left = Math.max(10, Math.min(w - say.offsetWidth - 10, (head.x - left) * L.k - say.offsetWidth / 2)) + "px";
      say.style.top = Math.max(6, (head.y - L.top) * L.k - say.offsetHeight - 4 * L.k) + "px";
    }
  } else {
    const k = snap(Math.max(w / 420, Math.min(w / 165, h / 190)));
    const cw = Math.ceil(w / k), ch = Math.ceil(h / k), wide = w > h, F = Math.round(ch * (wide ? 0.56 : h < 480 ? 0.53 : 0.6));
    const menuView = s.v !== "scene" && s.v !== "text";
    const cx = Math.round(cw * (!wide ? 0.5 : menuView ? 0.78 : s.v === "scene" && story(s).steps.some((x) => x.t === "show") ? 0.25 : 0.5)), r = s.v === "rooms" ? s.i : s.r, art = s.v === "room" ? { id: "cave", light: 1.5 } : ROOMS[r], key = [art.id, cw, ch, cx].join();
    if (!rooms.has(key)) {
      if (rooms.size > 14) rooms.clear();
      const W = canvasWorld(cw, ch); ROOM_ART[art.id](W, F, cx); lightWorld(W, art.light); W.sets = litSets(art.light); W.motes.color = soften(W.motes.color, 170); rooms.set(key, W);
    }
    L = { world: rooms.get(key), w: cw, h: ch, F, cx, k };
    $("ui").style.setProperty("--floor", F * k + 8 * k + "px");
    $("ui").style.setProperty("--dot", k + "px");
    $("ui").style.setProperty("--air", (F - 52) * k + "px");
  }
  if (cv.width !== L.w || cv.height !== L.h) { cv.width = L.w; cv.height = L.h; }
  if (!L.out || L.out.width !== L.w) L.out = g.createImageData(L.w, L.h);
}

function cast(s) {
  if (s.v === "scene") {
    const a = story(s), moods = {};
    for (let k = 0; k <= s.n; k++) if (a.steps[k].mood) moods[a.steps[k].who] = a.steps[k].mood;
    return a.cast.map((id) => ({ id, mood: moods[id], lit: a.steps[s.n].who === id }));
  }
  if (s.v === "end") return story(s).cast.map((id) => ({ id, mood: s.v === "end" ? "1" : "0", lit: true }));
  return ROOMS[s.v === "rooms" ? s.i : s.r].keepers.map((id) => ({ id, lit: true }));
}

function draw() {
  if (!L) return;
  const { w, h, out } = L, px = out.data, s = top_();
  if (L.home) {
    for (let y = 0; y < h; y++) {
      const from = (y + L.top + Home.UP) * Home.W + L.left;
      px.set(homeWorld.img.subarray(from * 4, (from + w) * 4), y * w * 4);
      for (let x = 0; x < w; x++) { const c = homeWorld.cyc[from + x]; if (c) { const set = (c - 1) >> 3; px.set(Home.sets[set][(c - 1 + Math.floor(frame * Home.speed[set])) & 7], (y * w + x) * 4); px[(y * w + x) * 4 + 3] = 255; } }
    }
    for (let i = 0; i < w * h / 420; i++) { // rain
      const x = Math.floor(rnd(i, 200) * w), len = 5 + Math.floor(rnd(i, 202) * 7), y0 = Math.floor((rnd(i, 201) * h + frame * (7 + rnd(i, 203) * 5)) % (h + 12)) - 12;
      for (let y = Math.max(0, y0); y < Math.min(h, y0 + len); y++) if (!homeWorld.dry[(y + L.top + Home.UP) * Home.W + L.left + x]) { const o = (y * w + x) * 4; px[o] += 26; px[o + 1] += 28; px[o + 2] += 38; }
    }
  } else {
    const W = L.world, step = SPEED.map((v) => Math.floor(frame * v));
    px.set(W.img);
    for (let i = 0; i < W.cyc.length; i++) { const c = W.cyc[i]; if (c) { const set = (c - 1) >> 3, col = W.sets[set][(c - 1 + step[set]) & 7], o = i * 4; px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; } }
    const m = W.motes;
    for (let i = 0; i < m.n; i++) {
      const y = Math.floor((((rnd(i, 2) * m.floor + frame * m.dy * (0.6 + rnd(i, 4))) % m.floor) + m.floor) % m.floor), x = Math.floor((((rnd(i, 1) * w + frame * m.dx + Math.sin(frame / 9 + i) * 2) % w) + w) % w);
      if (Math.sin(frame / 6 + i * 2) > -0.3) { const o = (y * w + x) * 4; for (let k = 0; k < 3; k++) px[o + k] = px[o + k] * 0.4 + m.color[k] * 0.6; }
    }
  }
  if (wipe > 0) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (BAYER[((y >> 3) & 3) * 4 + ((x >> 3) & 3)] / 16 < wipe / 7) { const o = (y * w + x) * 4; px[o] = 8; px[o + 1] = 8; px[o + 2] = 10; }
  g.putImageData(out, 0, 0);
  if (L.home || s.v === "room" || wipe > 3) return;
  const who = cast(s).map((c) => ({ ...c, a: L.world.seats?.sage && c.id === "caveman" ? SITTING : actor(c.id, c.mood, c.lit && frame % 6 < 3 && !calm.matches) })).filter((c) => c.a);
  const hop = (c) => (s.v === "scene" && c.lit && typing && frame % 6 < 3 ? 1 : 0);
  if (L.world.seats) { // this room has its own places to sit
    const rope = who.some((c) => c.id === "monkey") && L.world.rope, sway = rope && !calm.matches ? Math.round(Math.sin(frame / 11) * 2) : 0; // the monkey goes up as the weight comes down
    if (rope) {
      const hand = L.world.seats.monkey[1] - 34 + sway, low = L.F - 30 - sway, load = actor("weight");
      g.fillStyle = "#b89d6c"; g.fillRect(rope.left, rope.top, 1, hand - rope.top); g.fillRect(rope.right, rope.top, 1, low - rope.top);
      g.drawImage(load.on, rope.right - 7, low); g.drawImage(actor("pulley").on, rope.left - 1, rope.top - 8);
    }
    let guests = 0; // anyone without a place of their own stands in the middle, or by the river
    for (const c of who) { const [sx, sy] = L.world.seats[c.id] || [L.world.seats.sage ? L.cx - 70 : L.cx + 34 * guests++, L.F + 4]; g.drawImage(c.lit ? c.a.on : c.a.off, Math.round(Math.max(1, sx - c.a.w / 2)), sy - c.a.h - hop(c) + (c.id === "monkey" ? sway : 0)); }
    return;
  }
  const total = who.reduce((t, c) => t + c.a.w, 0), room = (w - 12 - total) / Math.max(1, who.length - 1);
  // a chess board stands between the players on an upright phone
  const gap = h > w && document.querySelector(".show.board") ? room + 8 : w > h && s.v !== "scene" ? Math.max(0, Math.min(16, (w * 0.42 - total) / (who.length - 1))) : Math.min(16, room);
  let x = Math.round(L.cx - (total + gap * (who.length - 1)) / 2);
  x = Math.max(3, Math.min(w - 3 - total - gap * (who.length - 1), x));
  for (const c of who) {
    g.fillStyle = "#08080a88"; g.fillRect(x + 2, L.F + 2, c.a.w - 4, 3); g.fillRect(x + 5, L.F + 5, c.a.w - 10, 1);
    g.drawImage(c.lit ? c.a.on : c.a.off, x, L.F + 4 - c.a.h - hop(c));
    x += Math.round(c.a.w + gap);
  }
}

/* ---------- start ---------- */
homeWorld = Home.build();
const pic = new Image();
pic.onload = () => {
  // the caveman's own colours: brown skin, dark hair and beard
  const man = document.createElement("canvas"); man.width = pic.width; man.height = pic.height;
  const mq = man.getContext("2d", { willReadFrequently: true }); mq.drawImage(pic, 0, 0);
  const md = mq.getImageData(0, 0, 25, pic.height), tone = (r, g_, x, y) => (r > 220 && g_ > 190 ? "#c98f63" : r === 199 || (r === 174 && y > 45) ? "#a9724b" : r === 174 ? (y < 25 && x < 19 ? "#33211c" : "#9c3f1c") : null);
  for (let o = 0; o < md.data.length; o += 4) { const c = md.data[o + 3] > 127 && tone(md.data[o], md.data[o + 1], (o / 4) % 25, Math.floor(o / 100)); if (c) md.data.set(rgb(c), o); }
  mq.putImageData(md, 0, 0);
  homeWorld.head = { x: homeWorld.fx + 21, y: Home.LEDGE + 1 - pic.height + 8 };
  lightWorld(homeWorld, 1.6);
  // the caveman stays a little brighter than the night around him, and his rock does not
  const put = homeWorld.put, sx = homeWorld.fx + 9;
  Home.stamp({ put: (x, y, c) => put(x, y, x < sx + 25 ? soften(c.map((v) => v * 1.12), 700) : lit(c, 1)) }, man, sx, Home.LEDGE + 1 - pic.height);
  // the caveman alone, without his rock, for the rooms
  const c = document.createElement("canvas"); c.width = 25; c.height = 43;
  const q = c.getContext("2d", { willReadFrequently: true }); q.drawImage(man, 0, -12);
  const d = q.getImageData(0, 0, 25, 43).data, hex = (o) => "#" + [0, 1, 2].map((k) => d[o + k].toString(16).padStart(2, "0")).join("");
  CAVEMAN = sprite(25, 43, (p) => { for (let y = 0; y < 43; y++) for (let x = 0; x < 25; x++) { const o = (y * 25 + x) * 4; if (d[o + 3] > 127) p.dot(x, y, hex(o)); } });
  SITTING = sprite(33, 38, (p) => { // the same caveman down to the waist, with crossed legs
    for (let y = 0; y < 31; y++) for (let x = 0; x < 25; x++) { const o = (y * 25 + x) * 4; if (d[o + 3] > 127) p.dot(x + 4, y, hex(o)); }
    p.oval(16, 32, 11, 4, "#f15a24"); p.oval(6, 34, 6, 3, "#c98f63"); p.oval(26, 34, 6, 3, "#c98f63"); p.oval(12, 35, 5, 2, "#c98f63"); p.oval(20, 36, 6, 1.6, "#c98f63");
  });
  layout(); draw();
};
Home.sets = Home.sets.map((s, i) => s.map((c) => lit(c, i < 2 ? 1.4 : 1)));
pic.src = $("scene").dataset.sprite;
new ResizeObserver(() => { layout(); draw(); }).observe(cv);
document.fonts?.ready.then(() => { layout(); draw(); });
setInterval(() => { if (document.hidden) return; if (wipe > 0) wipe -= 1; else if (calm.matches) return; if (!calm.matches) frame++; draw(); if (L?.home) layout(); }, 1000 / 12);

/* ---------- addresses and the phone's own back button ---------- */
function address(s) {
  if (s.v === "home") return BASE.href;
  if (s.v === "rooms") return `${BASE.href}#explore`;
  if (s.v === "tools") return `${BASE.href}#tools`;
  if (s.v === "room") return `${BASE.href}#${ROOMS[s.r].id}`;
  return new URL(story(s).url, BASE).href;
}
// One extra step in the browser's history stands for "there is somewhere to go back to",
// so the phone's back button does what B does until the home screen is reached.
let guard = false, leaving = false;
function sync() {
  const s = top_();
  document.title = ["home", "rooms", "tools"].includes(s.v) ? TITLE : `${s.v === "room" ? ROOMS[s.r].name : story(s).title} - ${TITLE}`;
  if (stack.length > 1 && !guard) { history.pushState(null, "", address(s)); guard = true; }
  else if (stack.length === 1 && guard) { leaving = true; guard = false; history.back(); }
  else history.replaceState(null, "", address(s));
}
addEventListener("popstate", () => {
  if (leaving) { leaving = false; history.replaceState(null, "", address(top_())); if (stack.length > 1) sync(); return; }
  if (!guard) return;
  guard = false;
  press("b");
});

/* ---------- where to begin ---------- */
function begin() {
  const at = STORIES.findIndex((a) => a.url === DATA.article);
  if (at >= 0) {
    const r = ROOMS.findIndex((x) => x.id === STORIES[at].room), a = inRoom(r).indexOf(STORIES[at]);
    return [{ v: "home", i: 0 }, { v: "rooms", i: r }, { v: "room", r, i: a }, play(r, a)];
  }
  const id = location.hash.slice(1), r = ROOMS.findIndex((x) => x.id === id), find = (v) => Math.max(0, HOME.findIndex((h) => h.opens === v));
  if (id === "explore") return [{ v: "home", i: find("rooms") }, { v: "rooms", i: 0 }];
  if (id === "tools") return [{ v: "home", i: find("tools") }, { v: "tools", i: 0 }];
  if (r >= 0) return [{ v: "home", i: find("rooms") }, { v: "rooms", i: r }, { v: "room", r, i: 0 }];
  return [{ v: "home", i: 0 }];
}
stack = begin();
$("plain").remove();
document.querySelector(".console").hidden = false;
render();
