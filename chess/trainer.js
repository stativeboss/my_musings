// What to train on and when. Everything is worked out from two lists: the saved games, and the
// log of attempts. Nothing here touches the page, so it can be tested on its own.

import { winChance } from "./brain.js";

export const SESSION = { mistakes: 10, woodpecker: 20 };
export const OWN = { target: 30, limit: 90 }; // seconds for a position from the player's games
export const ALSO_GOOD = 5; // a move this close to the best, in points of winning chance, counts as right

// The usual shape of the method: the same set again and again, in about half the time.
export const ROUNDS = [
  { days: 28, target: 60 }, { days: 14, target: 45 }, { days: 7, target: 30 },
  { days: 4, target: 20 }, { days: 2, target: 15 }, { days: 1, target: 10 },
];
const GAPS = [1, 3, 7, 16, 35, 90]; // days until a position comes back

// ---- Positions from the player's own games ----

// Every mistake worth another look. Left out: games already lost, and slips that changed nothing
// because the game was still easily won. If one position came up twice, the costliest stays.
// Games that haven't been analysed yet are still version 1 and have no list of mistakes.
export function positionsFrom(games) {
  const found = new Map();
  for (const game of games) {
    if (game.version !== 2) continue;
    const moves = game.moves.split(" ");
    for (const m of game.mistakes) {
      const before = winChance(m.before), left = winChance(m.after);
      const cost = before - left;
      if (m.best === m.move || before < 15 || left >= 85) continue;
      const key = m.fen.split(" ").slice(0, 4).join(" ");
      if (found.get(key)?.cost >= cost) continue;
      found.set(key, {
        id: `${game.id}:${m.ply}`, game: game.id, date: game.date, colour: game.colour, moves: moves.slice(0, m.ply), cost,
        before: m.before, played: m.move, best: m.best, reply: m.reply, kind: m.chance ? "chance" : m.kind,
      });
    }
  }
  return [...found.values()];
}

// ---- When a position comes back ----

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
export function dayAfter(date, days) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + days);
  return day;
}

// When each position tried so far is due again. A miss starts it over, a slow answer holds it
// where it is, and a fast one moves it on.
export function schedule(attempts) {
  const steps = new Map();
  for (const a of attempts.filter((x) => x.room === "mistakes").sort(byDate)) {
    const step = steps.get(a.position)?.step;
    const next = a.result === "missed" ? 0
      : a.result === "slow" ? Math.max(1, step ?? 0)
      : Math.min(GAPS.length - 1, (step ?? 1) + 1);
    steps.set(a.position, { step: next, due: dayAfter(a.date, GAPS[next]) });
  }
  return steps;
}

export function mistakesState(positions, attempts, now = new Date()) {
  const steps = schedule(attempts);
  const seen = positions.filter((p) => steps.has(p.id));
  const due = seen.filter((p) => steps.get(p.id).due <= now).sort((a, b) => steps.get(a.id).due - steps.get(b.id).due);
  const next = seen.map((p) => steps.get(p.id).due).filter((d) => d > now).sort((a, b) => a - b)[0] ?? null;
  return { due, fresh: positions.filter((p) => !steps.has(p.id)), seen: seen.length, next };
}

export function shuffle(list, rng = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Up to seven that are due, then new ones, the costly mistakes tending to come first.
export function pickSession(positions, attempts, { now = new Date(), size = SESSION.mistakes, rng = Math.random } = {}) {
  const { due, fresh } = mistakesState(positions, attempts, now);
  const picked = due.slice(0, Math.ceil(size * 0.7));
  const games = new Set(picked.map((p) => p.game));
  const ranked = fresh.map((p) => [p, p.cost + 30 * rng()]).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  for (const p of ranked) { // one from each game, so that one bad game doesn't fill a session
    if (picked.length >= size) break;
    if (games.has(p.game)) continue;
    games.add(p.game);
    picked.push(p);
  }
  for (const p of [...due, ...ranked]) if (picked.length < size && !picked.includes(p)) picked.push(p);
  return shuffle(picked, rng);
}

// ---- Woodpecker ----

export function woodpeckerState(set, attempts, now = new Date()) {
  const known = new Set(set.map((p) => p.id));
  const rounds = ROUNDS.map(() => new Map());
  for (const a of attempts.filter((x) => x.room === "woodpecker" && known.has(x.position)).sort(byDate)) {
    const round = rounds[a.round - 1];
    if (round && !round.has(a.position)) round.set(a.position, a); // the first try counts
  }
  const summary = rounds.map((tries) => {
    const all = [...tries.values()];
    return {
      done: all.length,
      right: all.filter((a) => a.result !== "missed").length,
      seconds: all.length ? all.reduce((s, a) => s + a.seconds, 0) / all.length : 0,
      started: all[0]?.date ?? null,
    };
  });
  const at = summary.findIndex((r) => r.done < set.length);
  if (at < 0) return { finished: true, rounds: summary, left: [] };
  const left = set.filter((p) => !rounds[at].has(p.id));
  const { days } = ROUNDS[at];
  const daysLeft = summary[at].started ? Math.round((dayAfter(summary[at].started, days) - dayAfter(now, 0)) / 864e5) : days;
  return { finished: false, round: at + 1, rounds: summary, left, days, daysLeft, perDay: Math.ceil(left.length / Math.max(1, daysLeft)) };
}

// Seconds that count as fast, and seconds until time is up. Longer answers get a little more.
export function timeFor(round, ownMoves) {
  const target = ROUNDS[round - 1].target + 5 * (ownMoves - 1);
  return { target, limit: Math.max(30, target * 3) };
}

// ---- Grades ----

export const grade = (right, seconds, target) => (!right ? "missed" : seconds <= target ? "fast" : "slow");

export function tally(attempts) {
  const right = attempts.filter((a) => a.result !== "missed").length;
  return { all: attempts.length, right, fast: attempts.filter((a) => a.result === "fast").length };
}

// ---- The progress file: one attempt per line ----

export const toLines = (attempts) => [...attempts].sort((a, b) => byDate(a, b) || (a.id < b.id ? -1 : 1)).map((a) => JSON.stringify(a) + "\n").join("");

const MOVE = /^[a-h][1-8][a-h][1-8][nbrq]?$/;
// Rebuilds one line from known fields only. Throws if anything doesn't add up.
export function readAttempt(line) {
  const a = JSON.parse(line);
  const check = (ok) => { if (!ok) throw new Error("Not a training attempt"); };
  const short = (s) => typeof s === "string" && s.length > 0 && s.length < 120;
  check(a.version === 1 && short(a.id) && short(a.position) && short(a.fen));
  check(["mistakes", "woodpecker"].includes(a.room) && ["fast", "slow", "missed"].includes(a.result));
  check(Number.isFinite(a.seconds) && a.seconds >= 0 && a.seconds < 1000 && MOVE.test(a.best));
  check(a.move === null || MOVE.test(a.move));
  check(["quiet", "forcing"].includes(a.needs) && /^[pnbrqk]$/.test(a.piece));
  check(a.room === "mistakes" || (Number.isInteger(a.round) && a.round >= 1 && a.round <= ROUNDS.length));
  return {
    version: 1, id: a.id, date: new Date(a.date).toISOString(), room: a.room, ...(a.room === "woodpecker" && { round: a.round }),
    position: a.position, fen: a.fen, result: a.result, seconds: a.seconds, move: a.move, best: a.best, needs: a.needs, piece: a.piece,
  };
}

export const readAttempts = (text) => text.split("\n").flatMap((line) => {
  try { return [readAttempt(line)]; } catch { return []; }
});
