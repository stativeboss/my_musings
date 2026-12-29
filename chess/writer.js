// "Write article": asks what the player was thinking at up to three moments, then makes a file
// (article.js) to share. What it needs is kept apart from the saved games, for the last training
// camp game and the last Woodpecker session only, and it never leaves this browser by itself.

import { Chess } from "./lib/chess.js";
import { gameArticle, sessionArticle } from "./article.js";
import { describe, habits, moments } from "./brain.js";
import { $, board, data, go, note, say, view, write } from "./page.js";
import { loadDraft, saveDraft } from "./store.js";
import { timeFor } from "./trainer.js";
import { puzzles } from "./training.js";

const asMove = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const drafts = {}; // game: { id, date, moves, thoughts, about }, session: { ids, thoughts, about }
let open = null; // { kind, steps, at, back }

const store = (kind) => saveDraft(kind, drafts[kind]).catch((error) => console.error(error));

export async function loadDrafts() {
  for (const kind of ["game", "session"]) drafts[kind] = await loadDraft(kind);
}
// `moves` still has the times and evaluations that the saved game leaves out.
export function keepGame({ id, date, moves }) {
  if (drafts.game?.date > date) return;
  drafts.game = { id, date, moves, thoughts: {}, about: "" };
  return store("game");
}
export function keepSession(ids) {
  drafts.session = { ids, thoughts: {}, about: "" };
  return store("session");
}

const savedGame = () => data.games.find((g) => g.id === drafts.game?.id && g.version === 2);
const savedAnswers = () => (drafts.session?.ids ?? []).map((id) => data.attempts.find((a) => a.id === id)).filter((a) => a && puzzles().some((p) => p.id === a.position));
export const canWrite = (kind) => Boolean(kind === "game" ? savedGame() : savedAnswers().length);

function gameSteps() {
  const game = savedGame();
  return moments(game).map((m) => ({
    key: m.ply, fen: m.fen, flip: game.colour === "black", text: m.text,
    arrows: [[m.move, "yours"], ...(m.reply ? [[m.reply, "reply"]] : []), [m.best, "better"]],
  }));
}

// The misses that took longest, with the board where the answer went wrong.
function sessionSteps() {
  const missed = savedAnswers().filter((a) => a.result === "missed").sort((a, b) => b.seconds - a.seconds).slice(0, 3);
  return missed.map((a) => {
    const puzzle = puzzles().find((p) => p.id === a.position);
    const [lead, ...line] = puzzle.moves.split(" ");
    const game = new Chess(puzzle.fen);
    game.move(asMove(lead));
    const flip = game.turn() === "b";
    for (const [i, move] of line.entries()) {
      if (i % 2 === 0 && move === a.best) break;
      game.move(asMove(move));
    }
    const words = (move) => { const text = describe(game.move(asMove(move))); game.undo(); return text; };
    return {
      key: a.id, fen: game.fen(), flip, arrows: [...(a.move ? [[a.move, "yours"]] : []), [a.best, "better"]],
      text: `${a.move ? `You tried ${words(a.move)} (red arrow).` : "You ran out of time or asked for the answer."} The best move was ${words(a.best)} (green arrow).`,
    };
  });
}

// `back` is the part of the page to return to.
export function start(kind, back) {
  if (!canWrite(kind)) return;
  open = { kind, steps: kind === "game" ? gameSteps() : sessionSteps(), at: 0, back };
  for (const { key } of open.steps) drafts[kind].thoughts[key] ??= "";
  go("article");
}
export const writing = () => open;

export function render() {
  view("play");
  $("play").className = "article";
  Object.assign(board, { movable: () => false, targets: () => [] });
  say("");
  $("about").value = drafts[open.kind].about;
  $("thoughts").hidden = !open.steps.length;
  if (open.steps.length) return showStep(0);
  if (open.kind === "game") {
    const game = savedGame(), end = new Chess();
    for (const move of game.moves.split(" ")) end.move(asMove(move));
    board.show({ fen: end.fen(), flip: game.colour === "black" });
  } else {
    const [first] = savedAnswers();
    board.show({ fen: first.fen, flip: first.fen.split(" ")[1] === "b" });
  }
}

function showStep(at) {
  const { steps, kind } = open;
  const step = steps[at];
  open.at = at;
  $("thought-step").textContent = steps.length === 1 ? "One moment" : `Moment ${at + 1} of ${steps.length}`;
  $("thought-back").disabled = at === 0;
  $("thought-on").disabled = at === steps.length - 1;
  write("thought-text", step.text);
  $("thought").value = drafts[kind].thoughts[step.key];
  board.show({ fen: step.fen, flip: step.flip, arrows: step.arrows });
}
$("thought-back").onclick = () => showStep(open.at - 1);
$("thought-on").onclick = () => showStep(open.at + 1);
$("thought").oninput = () => {
  drafts[open.kind].thoughts[open.steps[open.at].key] = $("thought").value;
  store(open.kind);
};
$("about").oninput = () => {
  drafts[open.kind].about = $("about").value;
  store(open.kind);
};
$("article-leave").onclick = () => go(open.back);

function makeFile() {
  const { thoughts, about } = drafts[open.kind];
  return open.kind === "game"
    ? gameArticle({ game: savedGame(), moves: drafts.game.moves, thoughts, about, habits: habits(data.games) })
    : sessionArticle({ attempts: savedAnswers(), all: data.attempts, set: puzzles(), limits: timeFor, thoughts, about });
}

// Phones share it straight to another app. Some only allow plain text files, so the same file
// is then called .txt. Elsewhere it is downloaded.
async function hand({ name, text }) {
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare) {
    for (const file of [new File([text], name, { type: "text/markdown" }), new File([text], name.replace(/md$/, "txt"), { type: "text/plain" })]) {
      if (navigator.canShare({ files: [file] })) return navigator.share({ files: [file] });
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  note(`Saved ${name} to your downloads.`);
}
$("article-make").onclick = async () => {
  note("");
  try {
    await hand(makeFile());
  } catch (error) {
    if (error.name === "AbortError") return; // closed without sharing
    console.error(error);
    note("The file could not be made. Try again.");
  }
};
