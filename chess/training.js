// The training room: its first page, one position at a time against the clock, and the summary.

import { Chess } from "./lib/chess.js";
import { deepest } from "./engine.js";
import { describe, replay, winChance } from "./brain.js";
import { $, askPromotion, board, data, engine, go, many, note, say, view, write } from "./page.js";
import { saveAttempt } from "./store.js";
import { pauseAnalysis } from "./game.js";
import { canWrite, keepSession } from "./writer.js";
import {
  ALSO_GOOD, OWN, ROUNDS, SESSION, grade, mistakesState, pickSession, positionsFrom, tally, timeFor, woodpeckerState,
} from "./trainer.js";

const asMove = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percent = (part, all) => (all ? `${Math.round((100 * part) / all)}%` : "-");

let positions = [], set = [];

export const puzzles = () => set;

export async function loadSet() {
  try {
    const answer = await fetch("woodpecker.jsonl");
    if (!answer.ok) throw new Error(`woodpecker.jsonl: ${answer.status}`);
    set = (await answer.text()).split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } catch (error) {
    console.error(error);
  }
}

async function record(attempt) {
  data.attempts.push(attempt);
  try {
    await saveAttempt(attempt);
  } catch (error) {
    console.error(error);
    note("This browser is not letting the page save your progress.");
  }
}

// ---- Home ----

function rows(table, list) {
  $(table).querySelector("tbody").replaceChildren(...list.map((cells) => {
    const row = document.createElement("tr");
    row.append(...cells.map((text) => Object.assign(document.createElement("td"), { textContent: text })));
    return row;
  }));
}

export function home() {
  view("training");
  const { attempts } = data;
  positions = positionsFrom(data.games);
  const own = mistakesState(positions, attempts);
  $("own").disabled = !own.due.length && !own.fresh.length;
  $("own-text").textContent = !positions.length
    ? "Positions you got wrong, from your own games. Play a game in the training camp to begin."
    : `${many(positions.length, "position")} from your games. ${own.due.length ? `${own.due.length} due again today, ` : ""}${own.fresh.length} not tried yet.`
      + ($("own").disabled && own.next ? ` The next one comes back on ${own.next.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}.` : "")
      + ` ${OWN.limit} seconds each.`;

  const wood = woodpeckerState(set, attempts);
  $("wood").disabled = !set.length || wood.finished;
  $("wood-bar").hidden = !set.length || wood.finished;
  if (!set.length) $("wood-text").textContent = "The set could not be loaded. Check your connection and refresh.";
  else if (wood.finished) $("wood-text").textContent = `You finished all ${ROUNDS.length} rounds.`;
  else {
    const now = wood.rounds[wood.round - 1];
    const speed = ROUNDS[wood.round - 1].target;
    $("wood-text").textContent = !attempts.some((a) => a.room === "woodpecker")
      ? `The same ${set.length} positions in ${ROUNDS.length} rounds, each round faster than the last. You have ${wood.days} days for the first, about ${wood.perDay} a day. A fast answer is ${speed} seconds or less.`
      : `Round ${wood.round} of ${ROUNDS.length}: ${now.done} of ${set.length} done. ${wood.daysLeft > 0
        ? `${many(wood.daysLeft, "day")} left, so about ${wood.perDay} a day.`
        : now.done ? `The ${many(wood.days, "day")} for this round are up. You can still finish it.` : ""} A fast answer is ${speed} seconds or less.`;
    $("wood-bar").firstElementChild.style.width = `${(100 * now.done) / set.length}%`;
    $("wood").textContent = attempts.some((a) => a.room === "woodpecker") ? `Carry on: next ${Math.min(SESSION.woodpecker, wood.left.length)}` : `Start the first ${SESSION.woodpecker}`;
  }
  const tried = wood.rounds.filter((r) => r.done);
  $("rounds").hidden = !tried.length;
  rows("rounds", tried.map((r, i) => [i + 1, r.done, percent(r.right, r.done), `${Math.round(r.seconds)}s`]));

  const kinds = [["Quiet", "quiet"], ["A capture or check", "forcing"]].map(([name, needs]) => [name, tally(attempts.filter((a) => a.needs === needs))]);
  $("write-last-game").hidden = !canWrite("game");
  $("write-last-session").hidden = !canWrite("session");
  $("articles").hidden = !canWrite("game") && !canWrite("session");
  $("kinds").hidden = !attempts.length;
  rows("kinds", kinds.map(([name, t]) => [name, t.all, percent(t.right, t.all), percent(t.fast, t.all)]));
}

// ---- One position ----

let session = null; // { room, list, at, results }
let task = null; // the position on the board
let game = new Chess();

const hands = {
  movable: (square) => task?.open && game.get(square)?.color === task.side,
  targets: (square) => (task?.open ? game.moves({ square, verbose: true }) : []),
  onMove: play,
};
const show = (extra = {}) => board.show({
  fen: game.fen(), flip: task.side === "b", last: task.last, check: game.inCheck() ? game.turn() : null, ...extra,
});

function begin(room) {
  const { attempts } = data;
  const wood = room === "woodpecker" && woodpeckerState(set, attempts);
  const list = wood ? wood.left.slice(0, SESSION.woodpecker) : pickSession(positions, attempts);
  if (!list.length) return go("training");
  pauseAnalysis();
  if (!wood) engine.start().catch(() => {}); // ready by the first answer
  session = { room, round: wood?.round, list, at: 0, results: [], ids: [] };
  Object.assign(board, hands);
  go("session");
  load();
}

export const running = () => session;
export function render() {
  if (!task) return view("summary");
  view("play");
  $("play").className = "session";
}
export function leave() {
  if (session?.results.length) finished();
  session = task = null;
}

// A position starts one move early, so the opponent's last move is seen being played.
async function load() {
  const item = session.list[session.at];
  const own = session.room === "mistakes";
  const line = own ? [item.best] : item.moves.split(" ").slice(1);
  const lead = own ? item.moves.at(-1) : item.moves.split(" ")[0];
  game = own ? replay(item.moves.slice(0, -1)) : new Chess(item.fen);
  const { target, limit } = own ? OWN : timeFor(session.round, Math.ceil(line.length / 2));
  const mine = (task = { item, own, line, step: 0, target, limit, side: own ? item.colour[0] : game.turn() === "w" ? "b" : "w", last: null, open: false });
  render();
  $("count").textContent = `${session.at + 1} of ${session.list.length}`;
  $("answer").hidden = $("next").hidden = $("rest").hidden = true;
  $("give").hidden = false;
  $("give").disabled = true;
  drawClock(limit, false);
  say("");
  show();
  await pause(450);
  if (task !== mine) return;
  if (lead) {
    game.move(asMove(lead));
    task.last = lead;
    show();
    board.slide(lead);
  }
  task.fen = game.fen();
  const best = game.move(asMove(line[0]));
  game.undo();
  Object.assign(task, { needs: /[x+#=]/.test(best.san) ? "forcing" : "quiet", piece: best.piece, start: Date.now(), open: true });
  $("give").disabled = false;
  say(`Your move, as ${task.side === "w" ? "White" : "Black"}.`);
}

async function play(from, to, dropped) {
  const mine = task;
  let promotion = "";
  if (game.get(from).type === "p" && "18".includes(to[1])) {
    promotion = await askPromotion(task.side);
    if (task !== mine || !task.open) return;
    if (!promotion) return show();
  }
  const move = from + to + promotion;
  const seconds = elapsed();
  if (task.own) return judgeOwn(move, seconds);
  const right = task.line[task.step];
  game.move(asMove(move));
  const mate = game.isCheckmate();
  if (move !== right && !mate) {
    game.undo();
    return finish({ right: false, move, seconds });
  }
  task.last = move;
  task.step++;
  show();
  if (!dropped) board.slide(move);
  if (mate || task.step >= task.line.length) return finish({ right: true, move, seconds });
  task.open = false; // their answer; the clock keeps running
  await pause(350);
  if (task !== mine || task.over) return;
  const reply = task.line[task.step++];
  game.move(asMove(reply));
  task.last = reply;
  show();
  board.slide(reply);
  task.open = true;
  say("Right so far. Keep going.");
}

// A move that isn't the stored best may still be about as good, so Stockfish has a look.
async function judgeOwn(move, seconds) {
  const { item } = task;
  if (move === item.best) return finish({ right: true, move, seconds });
  if (move === item.played) return finish({ right: false, move, seconds, reply: item.reply });
  const mine = task;
  task.open = false;
  task.checking = true;
  $("give").disabled = true;
  drawClock(Math.max(0, task.limit - seconds), false);
  game.move(asMove(move));
  const mate = game.isCheckmate(), draw = game.isDraw();
  show({ last: move });
  say("Checking your move.");
  let score = mate ? 10000 : 0, reply;
  if (!mate && !draw) {
    try {
      const [best] = deepest(await engine.search([...item.moves, move], { nodes: 250000 }));
      score = -best.score;
      reply = best.pv[0];
    } catch (error) {
      console.error(error);
      if (task !== mine) return;
      // no grade is better than a wrong one
      game.undo();
      task.over = true;
      reveal("Not graded", "", `Stockfish could not check that move, so this one isn't counted. The best move is ${describeIn(item.best)} (green arrow).`, [[move, "yours"], [item.best, "better"]]);
      return;
    }
  }
  if (task !== mine) return;
  game.undo();
  const right = winChance(item.before) - winChance(score) < ALSO_GOOD;
  finish({ right, move, seconds, reply: right ? undefined : reply, other: right });
}

function describeIn(move, played) {
  const text = describe(game.move(asMove(move)), played);
  game.undo();
  return text;
}

const HEADS = { fast: "Fast", slow: "Right, but slow", missed: "Missed" };
const KINDS = {
  chance: "Your opponent had just gone wrong here, and you let the chance go.",
  miss: "A capture, check or checkmate was there to be found.",
  blunder: "In the game this was a blunder.",
  mistake: "In the game this was a mistake.",
};

// move is null when time ran out or the answer was asked for.
function finish({ right, move, seconds, reply, other = false }) {
  if (task.over) return;
  Object.assign(task, { over: true, open: false });
  if ($("promotion").open) $("promotion").close();
  const { item, own, line } = task;
  const result = grade(right, seconds, task.target);
  session.results.push(result);
  const id = crypto.randomUUID();
  session.ids.push(id);
  record({
    version: 1, id, date: new Date().toISOString(), room: session.room, ...(session.round && { round: session.round }),
    position: item.id, fen: task.fen, result, seconds: Math.round(seconds * 10) / 10, move, best: right ? line[0] : line[task.step] ?? line[0],
    needs: task.needs, piece: task.piece,
  });
  drawClock(Math.max(0, task.limit - seconds), false);
  const time = move ? `${Math.max(1, Math.round(seconds))} seconds` : seconds >= task.limit ? "time ran out" : "you asked to see it";
  const head = `${HEADS[result]}: ${time}`;

  if (!own) {
    if (right) return reveal(head, result, `That's the whole answer.${result === "slow" ? ` Fast is ${task.target} seconds or less here.` : ""}`, []);
    const best = line[task.step];
    const text = `${move ? `You tried ${describeIn(move)} (red arrow). ` : ""}The best move is ${describeIn(best)} (green arrow).`;
    reveal(head, result, text, [...(move ? [[move, "yours"]] : []), [best, "better"]]);
    $("rest").hidden = false;
    return;
  }
  const best = describeIn(item.best);
  const played = describeIn(item.played, true);
  let text, arrows;
  if (right) {
    text = other ? `You chose ${describeIn(move)}, which is about as good as the best move, ${best} (green arrow).` : `The best move is ${best} (green arrow).`;
    text += ` In the game you ${played} (red arrow).`;
    arrows = [[item.played, "yours"], ...(item.reply ? [[item.reply, "reply"]] : []), [item.best, "better"]];
  } else {
    const same = move === item.played || !move;
    const shown = move ?? item.played;
    const against = reply ?? (same ? item.reply : null);
    text = `The best move is ${best} (green arrow). `;
    text += move === item.played ? `You ${played}, the same as in the game (red arrow).`
      : move ? `You tried ${describeIn(move)} (red arrow). In the game you ${played}.` : `In the game you ${played} (red arrow).`;
    arrows = [[shown, "yours"], ...(against ? [[against, "reply"]] : []), [item.best, "better"]];
  }
  reveal(head, result, `${text} ${KINDS[item.kind]}`, arrows);
}

function reveal(head, className, text, arrows) {
  say("");
  show({ arrows });
  $("grade").textContent = head;
  $("grade").className = className;
  write("why", text);
  const kinds = arrows.map(([, kind]) => kind);
  $("key").hidden = !arrows.length;
  for (const span of $("key").children) span.hidden = !kinds.includes(span.className);
  $("answer").hidden = $("next").hidden = false;
  $("give").hidden = true;
  $("next").textContent = session.at + 1 < session.list.length ? "Next" : "Finish";
  $("grade").focus({ preventScroll: true });
}

// Plays the rest of the answer on the board.
$("rest").onclick = async () => {
  const mine = task;
  $("rest").hidden = $("key").hidden = true;
  while (task === mine && task.step < task.line.length) {
    const move = task.line[task.step++];
    game.move(asMove(move));
    task.last = move;
    show();
    board.slide(move);
    await pause(1100);
  }
};

$("give").onclick = () => task?.open && finish({ right: false, move: null, seconds: elapsed() });
$("next").onclick = () => {
  if (++session.at < session.list.length) return load();
  summary();
};
$("stop").onclick = () => {
  task = null;
  if (session.results.length) summary();
  else go("training");
};

// ---- The clock ----

const elapsed = () => Math.min(task.limit, (Date.now() - task.start) / 1000);
function drawClock(left, running) {
  const seconds = Math.ceil(left);
  $("clock").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  $("clock").classList.toggle("running", running);
  $("clock").classList.toggle("low", running && left < 10);
}
function tick() {
  if (!task?.start || task.over || task.checking) return;
  const seconds = elapsed();
  drawClock(task.limit - seconds, true);
  if (seconds >= task.limit && task.open) finish({ right: false, move: null, seconds: task.limit });
}
setInterval(tick, 100);
document.addEventListener("visibilitychange", tick);

// ---- After a session ----

// Once for each session, whether it ends here or by going elsewhere.
function finished() {
  if (session.finished) return;
  session.finished = true;
  if (session.room === "woodpecker") keepSession(session.ids);
  dispatchEvent(new Event("training-saved"));
}

function summary() {
  task = null;
  finished();
  const { room, results } = session;
  const { attempts } = data;
  const right = results.filter((r) => r !== "missed").length, fast = results.filter((r) => r === "fast").length;
  $("score").textContent = `${right} of ${results.length} right`;
  const missed = results.length - right;
  const parts = [`${fast} fast, ${right - fast} slow, ${missed} missed.`];
  if (room === "mistakes" && missed) parts.push(missed === 1 ? "The one you missed comes back tomorrow." : `The ${missed} you missed come back tomorrow.`);
  if (room === "woodpecker") {
    const wood = woodpeckerState(set, attempts);
    if (wood.finished) parts.push("That was the last round. You finished the whole set.");
    else if (wood.round > session.round) parts.push(`Round ${session.round} is done. Round ${wood.round} is the same set in ${many(wood.days, "day")}.`);
    else parts.push(`${wood.left.length} left in round ${wood.round}.`);
  }
  $("score-text").textContent = parts.join(" ");
  const open = room === "mistakes" ? mistakesState(positions, attempts) : woodpeckerState(set, attempts);
  $("more").hidden = room === "mistakes" ? !open.due.length && !open.fresh.length : open.finished;
  $("more").textContent = room === "mistakes" ? "10 more" : `Next ${Math.min(SESSION.woodpecker, open.left.length)}`;
  $("write-session").hidden = room !== "woodpecker";
  render();
}
$("more").onclick = () => begin(session.room);
$("back").onclick = () => go("training");
$("own").onclick = () => begin("mistakes");
$("wood").onclick = () => begin("woodpecker");

// A game that has just been looked over may bring new positions.
addEventListener("game-saved", () => {
  if (!$("training").hidden) home();
});
