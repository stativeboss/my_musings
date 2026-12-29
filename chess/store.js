// Where everything lives: IndexedDB in this browser, and JSONL files in the player's private
// repository on GitHub, if there is one.

import { Chess } from "./lib/chess.js";
import { compact, positionsOf } from "./brain.js";
import { readAttempts, toLines } from "./trainer.js";

const RESULTS = ["win", "loss", "draw"];
const KINDS = ["mistake", "blunder", "miss"];
const MISTAKES = ["allowed_mate", "missed_mate", "lost_material", "missed_forcing", "missed_quiet"];

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

// Training has a database of its own.
const DATABASES = {
  "chess-opponent": (db) => { db.createObjectStore("games", { keyPath: "id" }); db.createObjectStore("settings"); },
  "chess-training": (db) => db.createObjectStore("attempts", { keyPath: "id" }),
};
const opened = {};
async function table(name, mode = "readonly") {
  const database = name === "attempts" ? "chess-training" : "chess-opponent";
  opened[database] ??= new Promise((resolve, reject) => {
    const open = indexedDB.open(database, 1);
    open.onupgradeneeded = () => DATABASES[database](open.result);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return (await opened[database]).transaction(name, mode).objectStore(name);
}

// A finished game is kept small (version 2). Until its moves have been analysed it is kept
// in full (version 1), and older saved games in that form are made small when they are met.
export async function loadGames() {
  const games = await done((await table("games")).getAll());
  for (const [i, game] of games.entries()) {
    if (game.version === 1 && game.analysed) await saveGame((games[i] = compact(game)));
  }
  return games;
}
export async function saveGame(game) {
  await done((await table("games", "readwrite")).put(game));
}

export const loadAttempts = async () => done((await table("attempts")).getAll());
export async function saveAttempt(attempt) {
  await done((await table("attempts", "readwrite")).put(attempt));
}

// What an article about the last game or session needs (writer.js).
export const loadDraft = async (kind) => done((await table("settings")).get(`article-${kind}`));
export async function saveDraft(kind, draft) {
  await done((await table("settings", "readwrite")).put(draft, `article-${kind}`));
}

// ---- JSONL: one game per line ----

export const toText = (games) =>
  [...games].sort((a, b) => (`${a.date} ${a.id}` < `${b.date} ${b.id}` ? -1 : 1))
    .map(({ positions, ...game }) => JSON.stringify(game) + "\n").join("");

const check = (ok) => { if (!ok) throw new Error("Not a saved game"); };
const isMove = (x) => /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(x);
const play = (game, m) => game.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); // throws if impossible

// Reads one line and rebuilds it from known fields only. Throws if anything doesn't add up.
export function readLine(line) {
  const raw = JSON.parse(line);
  check([1, 2].includes(raw.version) && typeof raw.id === "string" && raw.id.length < 100);
  check(["white", "black"].includes(raw.colour) && RESULTS.includes(raw.result) && /^[a-z_]{1,30}$/.test(raw.ending));
  check(raw.strength === null || (raw.strength > 500 && raw.strength < 3500));
  const head = {
    version: raw.version, id: raw.id, date: new Date(raw.date).toISOString(), ...(raw.source === "lichess" && { source: "lichess" }),
    colour: raw.colour, result: raw.result, ending: raw.ending, strength: raw.strength,
  };
  return raw.version === 1 ? readFull(raw, head) : readSmall(raw, head);
}

function readFull(raw, head) {
  check(Array.isArray(raw.moves) && raw.moves.length > 1 && raw.moves.length < 1200);
  const game = { ...head, analysed: true, moves: [] };
  raw.moves.forEach((m, i) => {
    check([m.move, m.best ?? "a1a2", m.reply ?? "a1a2"].every(isMove));
    const own = i % 2 === (raw.colour === "white" ? 0 : 1);
    const timed = Number.isFinite(m.spent) && Number.isFinite(m.clock);
    check(timed || !own); // the opponent on this page has no clock
    const move = { move: m.move, ...(timed && { spent: m.spent, clock: m.clock }) };
    if (own) {
      if (m.best && Number.isFinite(m.before) && Number.isFinite(m.after)) {
        Object.assign(move, { before: m.before, after: m.after, best: m.best }, m.reply && { reply: m.reply },
          MISTAKES.includes(m.mistake) && { mistake: m.mistake });
      } else game.analysed = false;
    }
    game.moves.push(move);
  });
  const small = game.analysed && compact(game); // this and what follows fail on an impossible move
  const lines = small ? small.mistakes.map((m) => [m.fen, m.move, m.reply]) : [[undefined, ...game.moves.map((m) => m.move)]];
  for (const [fen, ...moves] of lines) {
    const board = new Chess(fen);
    for (const m of moves) if (m) play(board, m);
  }
  return small || game;
}

function readSmall(raw, head) {
  check(typeof raw.moves === "string" && Array.isArray(raw.mistakes));
  const moves = raw.moves.split(" ");
  check(moves.length > 1 && moves.length < 1200 && moves.every(isMove));
  const pair = (p) => { check(Array.isArray(p) && p.length === 2 && p.every(Number.isInteger) && p[1] >= 0 && p[1] <= p[0]); return p; };
  const pairs = (group, names) => Object.fromEntries(names.filter((n) => group?.[n]).map((n) => [n, pair(group[n])]));
  const counts = {
    ...Object.fromEntries(["all", "quiet", "forcing", "knight", "hurried"].map((n) => [n, pair(raw.counts[n])])),
    piece: pairs(raw.counts.piece, [..."pnbrqk"]), phase: pairs(raw.counts.phase, ["opening", "middlegame", "endgame"]),
    queensOff: raw.counts.queensOff === true,
  };
  const at = new Map(raw.mistakes.map((m) => [m.ply, m]));
  const mistakes = [];
  const board = new Chess();
  moves.forEach((move, ply) => {
    const m = at.get(ply);
    if (m) {
      check(board.turn() === raw.colour[0] && KINDS.includes(m.kind) && MISTAKES.includes(m.type) && isMove(m.best));
      check(Number.isFinite(m.before) && Number.isFinite(m.after));
      const fen = board.fen();
      play(board, m.best);
      board.undo();
      mistakes.push({ ply, kind: m.kind, type: m.type, fen, ...(ply && { lead: moves[ply - 1] }), move, best: m.best,
        ...(m.reply && { reply: m.reply }), before: m.before, after: m.after, ...(m.chance === true && { chance: true }) });
    }
    play(board, move);
    if (m?.reply) {
      check(isMove(m.reply));
      play(board, m.reply);
      board.undo();
    }
  });
  check(mistakes.length === at.size);
  return { ...head, moves: raw.moves, counts, mistakes, positions: positionsOf(raw.moves, raw.colour) };
}

export async function readText(text, onProgress) {
  const games = [], bad = [];
  const lines = text.split("\n").filter((line) => line.trim());
  for (const [i, line] of lines.entries()) {
    if (i % 10 === 9) {
      onProgress?.(i + 1, lines.length);
      await new Promise((resolve) => setTimeout(resolve)); // let the page breathe
    }
    try { games.push(readLine(line)); } catch { bad.push(line); }
  }
  return { games, bad };
}

// ---- The player's private repository on GitHub ----
// It is how devices share games and training. A sync adds what each side is missing to the other,
// so nothing is ever dropped. The key stays in this browser and goes only to GitHub.

export const REPO = "chaturanga";
const API = "https://api.github.com";
const FILES = {
  games: {
    name: "chess-games.jsonl", save: saveGame, read: async (text, onProgress) => (await readText(text, onProgress)).games,
    // a game goes up once it has been looked over
    ready: (games) => games.filter((g) => g.version === 2), text: toText,
  },
  attempts: { name: "chess-training.jsonl", save: saveAttempt, read: readAttempts, ready: (attempts) => attempts, text: toLines },
};
let account; // { owner, key }, or null

export async function connection() {
  if (account === undefined) account = (await done((await table("settings")).get("github"))) ?? null;
  return account;
}
export async function disconnect() {
  account = null;
  await done((await table("settings", "readwrite")).delete("github"));
}

// `reason` is "key" (refused or expired), "repo" (not there, or the key can't see it),
// "public", "write" (the key may not change it) or "offline"
class SyncError extends Error {
  constructor(reason, status) {
    super(`GitHub sync: ${reason} ${status ?? ""}`);
    this.reason = reason;
  }
}

async function call(path, { key, accept = "application/vnd.github+json", body } = {}) {
  let answer;
  try {
    answer = await fetch(API + path, {
      cache: "no-store", method: body ? "PUT" : "GET", body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${key}`, Accept: accept, ...(body && { "Content-Type": "application/json" }) },
    });
  } catch {
    throw new SyncError("offline");
  }
  if (answer.status === 401) throw new SyncError("key", 401);
  if (answer.status === 429 || answer.status >= 500 || answer.headers.get("x-ratelimit-remaining") === "0") throw new SyncError("offline", answer.status);
  return answer;
}

// Checks a new key before keeping it. The repository belongs to whoever made the key.
export async function connect(key) {
  if (!/^[\w-]{20,300}$/.test(key)) throw new SyncError("key");
  const user = await call("/user", { key });
  if (!user.ok) throw new SyncError("key", user.status);
  const { login: owner } = await user.json();
  const repo = await call(`/repos/${owner}/${REPO}`, { key });
  if (!repo.ok) throw new SyncError("repo", repo.status);
  if (!(await repo.json()).private) throw new SyncError("public");
  account = { owner, key };
  await done((await table("settings", "readwrite")).put(account, "github"));
}

const toBase64 = (text) => {
  let bytes = "";
  for (const byte of new TextEncoder().encode(text)) bytes += String.fromCharCode(byte);
  return btoa(bytes);
};

async function readRemote({ owner, key }, name) {
  const at = `/repos/${owner}/${REPO}`;
  const answer = await call(`${at}/contents/${name}`, { key });
  if (answer.status === 404) return { text: "" }; // not made yet
  if (!answer.ok) throw new SyncError("repo", answer.status);
  const { sha } = await answer.json();
  const blob = await call(`${at}/git/blobs/${sha}`, { key, accept: "application/vnd.github.raw+json" }); // works for files of any size
  if (!blob.ok) throw new SyncError("repo", blob.status);
  return { text: await blob.text(), sha };
}

// Returns how many games or answers were new to this browser.
async function syncFile(which, data, onProgress) {
  const { name, save, read, ready, text } = FILES[which];
  let added = 0;
  for (let tries = 0; ; tries++) {
    const using = account;
    const before = await readRemote(using, name);
    const have = new Set(ready(data[which]).map((item) => item.id));
    const idOf = (line) => { try { return JSON.parse(line).id; } catch { return undefined; } };
    const lines = before.text.split("\n").filter((line) => line.trim() && !have.has(idOf(line)));
    const found = new Map((await read(lines.join("\n"), onProgress)).map((item) => [item.id, item]));
    for (const item of ready([...found.values()])) {
      const at = data[which].findIndex((x) => x.id === item.id);
      if (at < 0) {
        data[which].push(item);
        added++;
      } else data[which][at] = item; // looked over on another device
      await save(item);
    }
    const unread = lines.filter((line) => !found.has(idOf(line))); // never drop a line this page can't read
    const after = text(ready(data[which])) + unread.map((line) => line + "\n").join("");
    if (after === before.text) return added;
    const put = await call(`/repos/${using.owner}/${REPO}/contents/${name}`, {
      key: using.key, body: { message: which === "games" ? "Update games" : "Update training", content: toBase64(after), ...(before.sha && { sha: before.sha }) },
    });
    if (put.ok) return added;
    if (put.status === 409 || put.status === 422) { // another device got in between: read again
      if (tries < 4) continue;
      throw new SyncError("offline", put.status);
    }
    throw new SyncError(put.status === 404 ? "repo" : "write", put.status);
  }
}

// One sync at a time, and one that is still waiting its turn will carry later changes too.
let queue = Promise.resolve();
let next = null;
export function sync(data, onProgress) {
  if (next) return next;
  const run = queue.then(async () => {
    next = null;
    if (!(await connection())) return null;
    return { games: await syncFile("games", data, onProgress), attempts: await syncFile("attempts", data) };
  });
  next = run;
  queue = run.catch(() => {});
  return run;
}
