// The layer on top of Stockfish: how strong to play, what to aim for, and what the saved
// games say about the player. Nothing here touches the page, so it can be tested on its own.

import { Chess } from "./lib/chess.js";
import { deepest } from "./engine.js";

export const START_STRENGTH = 1850; // a guess at Lichess rapid; results correct it
const MISTAKE = 10; // points of winning chance lost
const BLUNDER = 15;
const NEAR_BEST = 3; // targeting may never give up more than this many points
const FORCING = /[x+#=]/; // captures, checks and promotions, as written in SAN

export const winChance = (score) =>
  score > 9000 ? 100 : score < -9000 ? 0 : 100 / (1 + Math.exp(-0.00368208 * score));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const asMove = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

export function replay(moves) {
  const game = new Chess();
  for (const m of moves) game.move(asMove(m));
  return game;
}

// ---- Strength ----

// The next game's strength, worked out from the saved games alone so that it survives an
// export and import. Big steps at first, small ones later.
export function nextStrength(games) {
  games = games.filter((g) => g.strength); // games brought in from elsewhere have none
  if (!games.length) return START_STRENGTH;
  const last = games.reduce((a, b) => (a.date > b.date ? a : b));
  const step = games.length <= 5 ? 160 : games.length <= 15 ? 90 : 50;
  const score = { win: 1, draw: 0.5, loss: 0 }[last.result];
  return Math.round(clamp(last.strength + step * (score - 0.5), 900, 2900));
}

// How far ahead the opponent looks, and how much its judgement wobbles. Set so that around
// 1790 it errs as often, and as badly, as 1790-rated players did in 200 Lichess rapid games.
// Away from there it is a guess.
export function sight(strength) {
  const t = clamp((strength - 900) / 2000, 0, 1);
  return { depth: Math.round(1 + 8 * t ** 1.7), wobble: 24 * (1 - t) ** 1.1 };
}

// ---- What the games say ----

export function phaseOf(game) {
  let pieces = 0;
  for (const row of game.board()) for (const p of row) if (p && !"pk".includes(p.type)) pieces++;
  return pieces <= 6 ? "endgame" : game.moveNumber() <= 10 ? "opening" : "middlegame";
}

const isForwardKnight = (move) =>
  move.piece === "n" && (move.color === "w" ? move.to[1] > move.from[1] : move.to[1] < move.from[1]);
const positionKey = (game) => game.fen().split(" ").slice(0, 4).join(" ");
const hasQueens = (game) => game.fen().split(" ")[0].toLowerCase().includes("q");

export function mistakeType(game, m) {
  // game: the position before the move; m: a saved move with its evaluations
  if (winChance(m.before) - winChance(m.after) < MISTAKE) return undefined;
  if (m.after < -9000) return "allowed_mate";
  if (m.before > 9000) return "missed_mate";
  const best = game.move(asMove(m.best));
  game.undo();
  game.move(asMove(m.move));
  const reply = m.reply && game.move(asMove(m.reply));
  if (reply) game.undo();
  game.undo();
  if (reply?.isCapture()) return "lost_material";
  return FORCING.test(best.san) ? "missed_forcing" : "missed_quiet";
}

// Fills in the evaluations of the player's moves, from the player's side of the board.
// It can stop at any point and carry on later. Resolves once every move is done.
export async function analyse(record, search, { signal, onProgress } = {}) {
  const all = record.moves.map((m) => m.move);
  const known = new Map();
  const look = async (ply) => {
    if (!known.has(ply)) {
      const [best] = deepest(await search(all.slice(0, ply), { nodes: 250000, signal }));
      known.set(ply, { score: best.score, move: best.pv[0] });
    }
    return known.get(ply);
  };
  const game = new Chess();
  for (const [i, m] of record.moves.entries()) {
    const own = game.turn() === record.colour[0];
    const before = own && !m.best && (await look(i));
    game.move(asMove(m.move));
    if (!before) continue;
    const next = game.isCheckmate() ? { score: -10000 } : game.isDraw() ? { score: 0 } : await look(i + 1);
    m.before = before.score;
    m.after = before.move === m.move ? before.score : -next.score;
    if (next.move) m.reply = next.move;
    m.best = before.move;
    game.undo();
    const mistake = mistakeType(game, m);
    if (mistake) m.mistake = mistake;
    game.move(asMove(m.move));
    onProgress?.((i + 1) / record.moves.length);
  }
  record.analysed = true;
}

// Turns an analysed game (version 1, every move with its times and evaluations) into the small
// record that is kept (version 2): counts for the profile, and each mistake in full.
// Each pair in the counts is [moves, mistakes].
export function compact(record) {
  const counts = { all: [0, 0], quiet: [0, 0], forcing: [0, 0], knight: [0, 0], hurried: [0, 0], piece: {}, phase: {}, queensOff: false };
  const mistakes = [];
  const game = new Chess();
  let queensOffAt = Infinity;
  let calm = 50; // the player's chances after their previous move
  record.moves.forEach((m, ply) => {
    const own = game.turn() === record.colour[0];
    const phase = own && phaseOf(game);
    const fen = game.fen();
    const best = own && game.move(asMove(m.best));
    if (best) game.undo();
    const move = game.move(asMove(m.move));
    if (queensOffAt === Infinity && !hasQueens(game)) queensOffAt = ply;
    if (!own) return;
    const loss = winChance(m.before) - winChance(m.after);
    const count = (pair) => { pair[0]++; if (loss >= MISTAKE) pair[1]++; };
    count(counts.all);
    count(FORCING.test(best.san) ? counts.forcing : counts.quiet);
    if (isForwardKnight(move)) count(counts.knight);
    if (m.clock < 60) count(counts.hurried);
    count(counts.piece[best.piece] ??= [0, 0]);
    count(counts.phase[phase] ??= [0, 0]);
    if (loss >= MISTAKE) {
      const type = m.mistake;
      mistakes.push({
        ply, kind: type.startsWith("missed_") && type !== "missed_quiet" ? "miss" : loss >= BLUNDER ? "blunder" : "mistake", type,
        fen, ...(ply && { lead: record.moves[ply - 1].move }), move: m.move, best: m.best, ...(m.reply && { reply: m.reply }),
        before: m.before, after: m.after,
        ...(winChance(m.before) - calm >= MISTAKE && { chance: true }), // the opponent had just gone wrong
      });
    }
    calm = winChance(m.after);
  });
  counts.queensOff = queensOffAt < record.moves.length - 10;
  const inOrder = (group, names) => Object.fromEntries(names.filter((n) => group[n]).map((n) => [n, group[n]]));
  counts.piece = inOrder(counts.piece, [..."pnbrqk"]);
  counts.phase = inOrder(counts.phase, ["opening", "middlegame", "endgame"]);
  const { id, date, source, colour, result, ending, strength } = record;
  const moves = record.moves.map((m) => m.move).join(" ");
  return { version: 2, id, date, ...(source && { source }), colour, result, ending, strength, moves, counts, mistakes, positions: positionsOf(moves, colour) };
}

// The positions the opponent reached in the opening. Worked out again when a file is read.
export function positionsOf(moves, colour) {
  const game = new Chess();
  const list = [];
  for (const [ply, move] of moves.split(" ").slice(0, 20).entries()) {
    game.move(asMove(move));
    if (ply % 2 === (colour === "white" ? 1 : 0)) list.push(positionKey(game));
  }
  return list;
}

// How often 1780-rated players went wrong in 200 Lichess games: overall, when the best move was
// or wasn't quiet, by the piece that had to move, and so on. Everyone slips more in, say, the
// middle of a game, so a habit only counts as the player's own when it goes beyond this.
const TYPICAL = {
  all: 0.119, quiet: 0.117, forcing: 0.12, knight: 0.103, hurried: 0.119,
  piece: { p: 0.092, n: 0.135, b: 0.135, r: 0.125, q: 0.151, k: 0.089 },
  phase: { opening: 0.074, middlegame: 0.162, endgame: 0.097 },
};
// The starting profile: how many times as often as that the player goes wrong, and their share
// of the points with queens off. Real games gradually outweigh it. Games brought in from Lichess
// are the ones it was drawn from, so with those the start is an ordinary player instead.
const START = { quiet: 1.1, forcing: 0.75, knight: 1.6, hurried: 1.5, queensOff: 0.71 };
const EVEN = { quiet: 1, forcing: 1, knight: 1, hurried: 1, queensOff: 0.5 };
const START_MOVES = 100; // how many moves the starting point is worth, for each habit
const IMPORTED = 40; // however many Lichess games there are, together they count as at most this many

export function buildProfile(games) {
  games = games.filter((g) => g.counts); // the rest are still waiting to be analysed
  const outside = games.filter((g) => g.source).length;
  const start = outside ? EVEN : START;
  const weight = (g) => (g.source ? Math.min(1, IMPORTED / outside) : 1);
  const points = { win: 1, draw: 0.5, loss: 0 };
  const total = (list, pick) => list.reduce(([n, bad], g) => {
    const [a, b] = pick(g) ?? [0, 0];
    return [n + a * weight(g), bad + b * weight(g)];
  }, [0, 0]);
  // how many times as often as a typical player
  const times = (pick, typical, first = 1) => {
    const [n, bad] = total(games, (g) => pick(g.counts));
    return (bad + first * typical * START_MOVES) / (n + START_MOVES) / typical;
  };
  const share = (list, first) => {
    const [n, won] = total(list, (g) => [1, points[g.result]]);
    return (won + first * 8) / (n + 8);
  };
  const all = times((f) => f.all, TYPICAL.all);
  const beyond = (value) => Math.log(value / all);

  const openings = new Map();
  for (const g of games) {
    for (const key of g.positions) {
      const seen = openings.get(key) ?? [0, 0];
      openings.set(key, [seen[0] + 1, seen[1] + points[g.result]]);
    }
  }
  const phase = (name) => times((f) => f.phase[name], TYPICAL.phase[name]);
  const habits = {
    quiet: Math.max(0, Math.log(times((f) => f.quiet, TYPICAL.quiet, start.quiet) / times((f) => f.forcing, TYPICAL.forcing, start.forcing))),
    knight: Math.max(0, beyond(times((f) => f.knight, TYPICAL.knight, start.knight))),
    hurried: Math.max(0, beyond(times((f) => f.hurried, TYPICAL.hurried, start.hurried))),
    queens: 2 * (share(games.filter((g) => g.counts.queensOff), start.queensOff) - share(games.filter((g) => !g.counts.queensOff), 0.5)),
    endgame: Math.log(phase("endgame") / phase("middlegame")),
    piece: Object.fromEntries([..."pnbrqk"].map((p) => [p, beyond(times((f) => f.piece[p], TYPICAL.piece[p]))])),
  };
  // The choice is only ever between near-equal moves, so lean hard on the clearest habit even
  // when the numbers are close, and on the others in proportion.
  const sizes = Object.values({ ...habits, ...habits.piece, piece: 0 }).map(Math.abs);
  const scale = 0.9 / Math.max(0.1, ...sizes);
  const grow = (x) => (typeof x === "number" ? x * scale : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v * scale])));
  return { ...Object.fromEntries(Object.entries(habits).map(([k, v]) => [k, grow(v)])), openings };
}

// The same habits in sentences, as plain counts, for an article. null while there is too little to go on.
export function habits(games) {
  games = games.filter((g) => g.counts);
  if (games.length < 10) return null;
  const names = { p: "a pawn", n: "a knight", b: "an elephant", r: "a rook", q: "the queen", k: "the king" };
  const percent = (x) => `${(100 * x).toFixed(1)}%`;
  const line = (what, pick, typical) => {
    const [n, bad] = games.reduce(([a, b], g) => { const [x, y] = pick(g.counts) ?? [0, 0]; return [a + x, b + y]; }, [0, 0]);
    return n < 50 ? [] : [`${what}: ${percent(bad / n)} of my ${n} moves were mistakes. Typical for players near 1780 on Lichess: ${percent(typical)}.`];
  };
  return [
    ...line(`Over ${games.length} games`, (c) => c.all, TYPICAL.all),
    ...line("When the best move was quiet (no capture, check or promotion)", (c) => c.quiet, TYPICAL.quiet),
    ...line("When the best move was a capture, check or promotion", (c) => c.forcing, TYPICAL.forcing),
    ...line("Knight moves forward", (c) => c.knight, TYPICAL.knight),
    ...line("With under a minute left", (c) => c.hurried, TYPICAL.hurried),
    ...Object.keys(TYPICAL.phase).flatMap((name) => line(`In the ${name}`, (c) => c.phase[name], TYPICAL.phase[name])),
    ...Object.keys(names).flatMap((p) => line(`When the best move was with ${names[p]}`, (c) => c.piece[p], TYPICAL.piece[p])),
  ];
}

// ---- Choosing a move ----

// What a move leads to, as numbers from 0 to 1 that match the weights in the profile.
function features(game, line, answers, profile, hurried) {
  const x = {};
  const queensBefore = hasQueens(game);
  let made = 0, taken = 0;
  for (const m of line.pv.slice(0, 4)) {
    if (game.move(asMove(m)).isCapture()) taken++;
    made++;
  }
  if (queensBefore) x.queens = hasQueens(game) ? 1 : 0;
  x.endgame = taken / 4;
  while (made-- > 1) game.undo();
  // now just after the candidate move, with the player to answer
  if (game.moveNumber() <= 11) {
    const [n, points] = profile.openings.get(positionKey(game)) ?? [0, 0];
    x.opening = n ? (0.5 - (points + 1) / (n + 2)) * Math.min(1, n / 4) : 0;
    x.repeat = Math.min(1, n / 4);
  }
  if (answers.length) {
    const best = game.move(asMove(answers[0].pv[0]));
    game.undo();
    // how much the player loses by missing the best answer
    const gap = answers[1] ? clamp((winChance(answers[0].score) - winChance(answers.at(-1).score)) / 15, 0, 1) : 0;
    x.quiet = FORCING.test(best.san) ? 0 : 0.2 + 0.8 * gap;
    x.piece = gap;
    x.pieceType = best.piece;
    x.hurried = hurried ? gap : 0;
    const good = answers.map((a) => a.pv[0]);
    const jumps = game.moves({ verbose: true, piece: "n" }).filter((m) => isForwardKnight(m) && !good.includes(m.lan));
    x.knight = Math.min(1, jumps.length / 4);
  }
  game.undo();
  return x;
}

// A habit that points the other way (fewer mistakes in endgames, say) gets the opposite aim.
const pull = (x, profile) => ({
  quiet: (x.quiet ?? 0) * profile.quiet,
  knight: (x.knight ?? 0) * profile.knight,
  hurried: (x.hurried ?? 0) * profile.hurried,
  ...(x.queens !== undefined && (profile.queens > 0 ? { queens: x.queens * profile.queens } : { trade: (x.queens - 1) * profile.queens })),
  ...(profile.endgame > 0 ? { endgame: x.endgame * profile.endgame } : { middlegame: (x.endgame - 1) * profile.endgame }),
  opening: (x.opening ?? 0) * 3,
  ...(x.pieceType && { [`piece_${x.pieceType}`]: x.piece * Math.max(0, profile.piece[x.pieceType]) }),
});

// Picks the opponent's move. `search(moves, options)` is Engine.search.
// Without a profile it plays at the given strength and aims at nothing.
// Returns { move, aim }, where aim says what the choice leaned towards, if anything.
export async function chooseMove({ search, moves, strength, profile, playerClock = Infinity, rng = Math.random, signal }) {
  const depths = await search(moves, { lines: 10, nodes: 160000, signal });
  const deep = deepest(depths);
  if (deep.length === 1) return { move: deep[0].pv[0] };
  const game = replay(moves);

  // 1. An ordinary move for this strength: what looks best at a short look ahead, plus a wobble.
  let { depth, wobble } = sight(strength);
  if (game.moveNumber() <= 5) wobble /= 3; // openings are remembered, not worked out
  while (depth > 1 && !depths[depth]) depth--;
  const looks = ({ score }) => winChance(score) + clamp(score, -1500, 1500) / 100 + (score > 9000 ? score - 9980 : 0);
  let ordinary = null, most = -Infinity;
  for (const line of (depths[depth] ?? deep).filter(Boolean)) {
    const value = looks(line) + wobble * gauss(rng);
    if (value > most) [ordinary, most] = [line.pv[0], value];
  }
  const loss = (line) => winChance(deep[0].score) - winChance(line.score);
  const picked = deep.find((line) => line.pv[0] === ordinary);
  // A slip stays a slip, and a won or forced game is simply played out.
  if (!profile || !picked || loss(picked) > NEAR_BEST || Math.abs(deep[0].score) > 700) return { move: ordinary };

  // 2. Among moves about as good as the best, lean towards the player's weak spots.
  const close = deep.filter((line) => loss(line) <= NEAR_BEST).slice(0, 5);
  if (close.length === 1) return { move: ordinary };
  const options = [];
  for (const line of close) {
    const answers = deepest(await search([...moves, line.pv[0]], { lines: 3, nodes: 30000, signal }));
    const x = features(game, line, answers, profile, playerClock < 90000);
    options.push({ line, repeat: x.repeat ?? 0, pulls: pull(x, profile) });
  }
  const total = (o) => Object.values(o.pulls).reduce((a, b) => a + b, 0);
  const weights = options.map((o) => Math.exp((total(o) - 0.15 * loss(o.line) - 0.4 * o.repeat) / 0.3));
  let at = rng() * weights.reduce((a, b) => a + b, 0);
  const chosen = options[Math.max(0, weights.findIndex((w) => (at -= w) <= 0))];

  let aim, lean = 0.08;
  for (const name of Object.keys(chosen.pulls)) {
    const mean = options.reduce((s, o) => s + (o.pulls[name] ?? 0), 0) / options.length;
    if (chosen.pulls[name] - mean > lean) [aim, lean] = [name, chosen.pulls[name] - mean];
  }
  return { move: chosen.line.pv[0], ...(aim && { aim, lean }) };
}

// ---- Words ----
// The page shows a small picture of a piece in place of its name. In these sentences "{wn}" is
// the white piece n, and "{n}" is the player's own.

export function targetSentence(aims, games) {
  const [name] = Object.entries(aims).sort((a, b) => b[1] - a[1])[0] ?? [];
  const early = games < 10 ? " This still leans on your starting profile." : "";
  if (!name) return "Your opponent found no good chance to aim at a weak spot this time, so it just played.";
  if (name.startsWith("piece_")) return `Your opponent steered towards positions where the best move was with {${name.at(-1)}}, because you miss those more often than most players.${early}`;
  return {
    quiet: "Your opponent steered towards positions where your best move was a quiet one, because those are the ones you miss most.",
    knight: "Your opponent left tempting forward squares for {n}, because its jumps forward often go wrong for you.",
    hurried: "Your opponent set you hard choices while your clock was low, because that is when you slip.",
    queens: "Your opponent kept {wq} and {bq} on the board, because you do better once they are gone.",
    trade: "Your opponent tried to trade {wq} for {bq}, because you do worse once they are gone.",
    middlegame: "Your opponent kept pieces on the board, because the middle of the game is where you slip more than most players.",
    endgame: "Your opponent traded pieces to reach an endgame, because you slip there more than most players.",
    opening: "Your opponent headed for an opening where your results have been poor.",
  }[name] + early;
}

// "taking {bq} with {wn}", or "took ..." for a move that was played
export function describe(move, played) {
  const piece = `{${move.color}${move.piece}}`;
  const act = move.isKingsideCastle() || move.isQueensideCastle() ? (played ? "castled" : "castling")
    : move.captured ? `${played ? "took" : "taking"} {${move.color === "w" ? "b" : "w"}${move.captured}} with ${piece}`
    : `${played ? "moved" : "moving"} ${piece}`;
  return act + (move.promotion ? `, which became {${move.color}${move.promotion}}` : "")
    + (move.san.includes("#") ? ", checkmate" : move.san.includes("+") ? ", check" : "");
}

// The costliest mistakes, at most three, in the order they were played.
export function moments({ mistakes }) {
  const cost = (m) => winChance(m.before) - winChance(m.after);
  return [...mistakes].sort((a, b) => cost(b) - cost(a)).slice(0, 3).sort((a, b) => a.ply - b.ply)
    .map((m) => {
      const game = new Chess(m.fen);
      const better = describe(game.move(asMove(m.best)));
      game.undo();
      const played = describe(game.move(asMove(m.move)), true);
      const reply = m.reply && game.move(asMove(m.reply));
      const answer = reply ? ` Their best answer was ${describe(reply)}.` : "";
      const why = {
        allowed_mate: "This let your opponent force checkmate.",
        missed_mate: "You could have forced checkmate.",
        lost_material: "It allowed a capture that hurt.",
        missed_forcing: "There was a capture or check that worked.",
        missed_quiet: "The better move was a quiet one, with no capture or check.",
      }[m.type];
      return { ply: m.ply, fen: m.fen, move: m.move, best: m.best, reply: m.reply, text: `You ${played} (red arrow). Better was ${better} (green arrow). ${why}${answer}` };
    });
}
