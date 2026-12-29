// A game, from the first move to the look back afterwards. Games in the training camp are saved
// and learnt from. Casual ones are at a level the player picks, and nothing is kept.

import { analyse, buildProfile, chooseMove, compact, describe, moments, nextStrength, replay, targetSentence } from "./brain.js";
import { $, ask, askPromotion, board, data, engine, go, note, say, view, write } from "./page.js";
import { saveGame } from "./store.js";
import { keepGame } from "./writer.js";

const START = 15 * 60 * 1000;
const EXTRA = 10 * 1000;
const SAVED = "chess-opponent.current"; // localStorage, because it is written before a refresh can interrupt it
const LEVELS = [900, 1200, 1500, 1800, 2100, 2400, 2700, 2900]; // tuned near 1800; the rest are estimates

const search = (moves, options) => engine.search(moves, options);

let current = null; // the game being played, exactly as saved
let ended = null; // the last finished game, while it is on the screen
let game = replay([]); // the same game, as chess.js sees it
let thinking = null; // stops the opponent's search
let analysing = null; // stops the analysis

export const playing = () => current;
export const over = () => ended;
const mine = () => current && game.turn() === current.colour[0];
const save = () => localStorage.setItem(SAVED, JSON.stringify(current));

// ---- Board ----

const hands = {
  movable: (square) => mine() && game.get(square)?.color === current.colour[0],
  targets: (square) => (mine() ? game.moves({ square, verbose: true }) : []),
  onMove: play,
};

function showGame({ slide } = {}) {
  const last = game.history({ verbose: true }).at(-1)?.lan ?? null;
  board.show({ fen: game.fen(), flip: (current ?? ended).colour === "black", last, check: game.inCheck() ? game.turn() : null });
  if (slide && last) board.slide(last);
}

// ---- Playing a move ----

async function play(from, to, dropped) {
  const { id, colour } = current;
  let promotion = "";
  if (game.get(from).type === "p" && "18".includes(to[1])) {
    promotion = await askPromotion(colour[0]);
    if (current?.id !== id || !mine()) return;
    if (!promotion) return showGame();
  }
  commit(from + to + promotion, { slide: !dropped });
}

// Plays a move for whichever side is to move. Only the player has a clock.
function commit(move, { slide = true } = {}) {
  const now = Date.now();
  if (mine()) {
    const spent = now - current.turnStart;
    if (current.clock - spent <= 0) return outOfTime();
    current.clock += EXTRA - spent;
    current.moves.push({ move, spent: Math.round(spent / 100) / 10, clock: Math.round(current.clock / 100) / 10 });
  } else {
    current.moves.push({ move });
    current.turnStart = now;
  }
  game.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
  save();
  showGame({ slide });
  nextTurn();
}

function nextTurn() {
  tick();
  if (!current) return;
  if (game.isCheckmate()) return finish(mine() ? "loss" : "win", "checkmate");
  if (game.isStalemate()) return finish("draw", "stalemate");
  if (game.isInsufficientMaterial()) return finish("draw", "material");
  if (game.isThreefoldRepetition()) return finish("draw", "repetition");
  if (game.isDrawByFiftyMoves()) return finish("draw", "fifty_moves");
  const check = game.inCheck() ? " Check!" : "";
  if (!mine()) {
    say(`Your opponent is thinking.${check}`, { aloud: true });
    return opponentTurn();
  }
  const last = game.history({ verbose: true }).at(-1);
  if (!last) return say("Your move.", { aloud: true });
  say(`Your opponent ${describe(last, true)}. Your move.`, { aloud: true });
}

async function opponentTurn() {
  const stop = (thinking = new AbortController());
  const playing = current;
  try {
    const choice = await chooseMove({
      search, signal: stop.signal, moves: current.moves.map((m) => m.move),
      strength: current.strength, profile: current.casual ? null : buildProfile(data.games), playerClock: current.clock,
    });
    if (current !== playing) return;
    if (choice.aim) current.aims[choice.aim] = (current.aims[choice.aim] ?? 0) + choice.lean;
    commit(choice.move);
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error(error);
    say("The opponent stopped working. Refresh the page to carry on; your game is saved.");
  }
}

// ---- The player's clock ----

const left = () => current.clock - (mine() ? Date.now() - current.turnStart : 0);

function outOfTime() {
  const theirs = game.board().flat().filter((p) => p && p.color !== current.colour[0]);
  if (theirs.length === 1) return finish("draw", "time_no_material"); // a lone king can't win on time
  finish("loss", "time");
}

function tick() {
  if (!current) return;
  if (mine() && left() <= 0) return outOfTime();
  drawClock(Math.max(0, left()), mine());
}

function drawClock(ms, running) {
  const clock = $("clock");
  const tenths = Math.ceil(ms / 100);
  const seconds = Math.ceil(ms / 1000);
  clock.textContent = ms < 10000 ? `0:0${(tenths / 10).toFixed(1)}`.replace("0:010.0", "0:10")
    : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  clock.classList.toggle("running", running);
  clock.classList.toggle("low", running && ms < 60000);
}

setInterval(tick, 100);
document.addEventListener("visibilitychange", tick);

// ---- Starting and finishing ----

// `level` is 1 to 8 for a casual game, and null in the training camp.
export async function start(colour, level) {
  if (current) return;
  analysing?.abort();
  note("Getting the opponent ready.");
  try {
    await engine.start();
  } catch {
    return note("The opponent could not load. Check your connection and try again.");
  }
  if (current) return; // tapped twice
  note("");
  current = {
    id: crypto.randomUUID(), date: new Date().toISOString(), ...(level && { casual: true }),
    colour: colour === "random" ? (Math.random() < 0.5 ? "white" : "black") : colour,
    strength: level ? LEVELS[level - 1] : nextStrength(data.games), aims: {}, moves: [],
    clock: START, turnStart: Date.now(),
  };
  save();
  resume();
  go("game");
}

// A game that was on when the page was last closed.
export function restore() {
  try {
    current = JSON.parse(localStorage.getItem(SAVED));
  } catch { /* a damaged save counts as no game */ }
  if (data.games.some((g) => g.id === current?.id)) current = null; // it had already finished
  if (current) resume();
}

function resume() {
  ended = null;
  game = replay(current.moves.map((m) => m.move));
  Object.assign(board, hands);
  render();
  showGame();
  nextTurn();
}

export function render() {
  view("play");
  $("play").className = current ? "game on" : "game";
  $("resign").hidden = !current;
  $("after").hidden = $("ended").hidden = !ended;
}

// Once the player goes elsewhere the finished game is off the screen for good.
export function leave() {
  if (ended?.casual) pauseAnalysis();
  ended = null;
}

const ENDINGS = {
  checkmate: { win: "You won by checkmate.", loss: "You were checkmated." },
  time: { loss: "You ran out of time." },
  resignation: { loss: "You resigned." },
  stalemate: { draw: "A draw. The side to move had no legal move." },
  material: { draw: "A draw. Neither side has enough left to checkmate." },
  repetition: { draw: "A draw. The same position came up three times." },
  fifty_moves: { draw: "A draw. Fifty moves each without a capture or a {p} move." },
  time_no_material: { draw: "A draw. Time ran out, but your opponent had only a king." },
};

async function finish(result, ending) {
  thinking?.abort();
  const { id, date, casual, colour, strength, aims, moves } = current;
  const record = { version: 1, id, date, colour, result, ending, strength, analysed: false, moves }; // kept small once analysed
  drawClock(Math.max(0, left()), false);
  current = null;
  ended = { id, casual, colour };
  showGame();
  $("resigning").close();
  $("promotion").close();
  say("");
  $("review").hidden = $("write-game").hidden = true;
  write("result", ENDINGS[ending][result], colour[0]);
  $("target").textContent = $("progress").textContent = "";
  render();
  if (casual || moves.length < 4) localStorage.removeItem(SAVED);
  if (moves.length < 4) {
    $("target").textContent = casual ? "That game was too short to look back at." : "That game was too short to save or learn from.";
    return;
  }
  if (casual) {
    $("target").textContent = "Casual games aren't saved.";
    return analyseGames(record, [record]);
  }
  write("target", targetSentence(aims, data.games.length), colour[0]);
  try {
    await saveGame(record);
    data.games.push(record);
    localStorage.removeItem(SAVED);
  } catch (error) {
    console.error(error);
    note("This game could not be saved in the browser.");
    return;
  }
  analyseGames(record);
}

// Analyses any game that still needs it, newest first, and only while nothing else needs the engine.
// `shown` is the game on the screen. A casual game is looked at on its own and not saved.
export async function analyseGames(shown, casual) {
  if (current || (analysing && !shown)) return;
  analysing?.abort();
  const stop = (analysing = new AbortController());
  const waiting = casual ?? data.games.filter((g) => g.version === 1).sort((a, b) => (a.date < b.date ? 1 : -1));
  const progress = (record, text) => {
    if (record.id === ended?.id) $("progress").textContent = text;
  };
  try {
    for (const record of waiting) {
      progress(record, "Looking over your moves.");
      try {
        await analyse(record, search, {
          signal: stop.signal,
          onProgress: (part) => progress(record, `Looking over your moves: ${Math.round(part * 100)}%`),
        });
      } catch (error) {
        if (!casual) await saveGame(record); // keep what is done so far
        if (error.name === "AbortError") return;
        console.error(error);
        progress(record, `Your moves could not be checked now.${casual ? "" : " This will be tried again next time."}`);
        return;
      }
      const small = compact(record);
      if (!casual) {
        const at = data.games.indexOf(record);
        if (at < 0) continue;
        await saveGame((data.games[at] = small));
        await keepGame(record);
        dispatchEvent(new Event("game-saved"));
      }
      if (record.id === ended?.id) {
        startReview(small);
        $("write-game").hidden = Boolean(casual);
      }
    }
  } finally {
    if (analysing === stop) analysing = null;
  }
}
export function pauseAnalysis() {
  analysing?.abort();
  analysing = null;
}

// ---- Looking back at mistakes ----

let review = { list: [], at: 0, flip: false };

function startReview(record) {
  review = { list: moments(record), at: 0, flip: record.colour === "black" };
  $("progress").textContent = review.list.length ? "" : "No clear mistakes in your moves this time.";
  $("review").hidden = !review.list.length;
  if (review.list.length) showMoment(0);
}

function showMoment(at) {
  const { list, flip } = review;
  const moment = list[at];
  review.at = at;
  $("step").textContent = list.length === 1 ? "Your costliest moment" : `Costly moment ${at + 1} of ${list.length}`;
  write("moment", moment.text);
  $("previous-moment").disabled = at === 0;
  $("next-moment").disabled = at === list.length - 1;
  document.querySelector("#review .reply").hidden = !moment.reply;
  board.show({ fen: moment.fen, flip, arrows: [[moment.move, "yours"], ...(moment.reply ? [[moment.reply, "reply"]] : []), [moment.best, "better"]] });
}

$("resign").onclick = async () => {
  if ((await ask("resigning")) && current) finish("loss", "resignation");
};
$("previous-moment").onclick = () => showMoment(review.at - 1);
$("next-moment").onclick = () => showMoment(review.at + 1);
