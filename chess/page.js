// What the game and the training room share: the screen, the board, the engine and the saved data.

import { Board, NAMES } from "./board.js";
import { Engine } from "./engine.js";

export const $ = (id) => document.getElementById(id);
export const engine = new Engine();
export const board = new Board();
export const data = { games: [], attempts: [] }; // finished games, and answers in the training room

const VIEWS = ["menu", "camp", "casual", "play", "training", "summary"];
export function view(name) {
  if (!$(name).hidden) return;
  for (const id of VIEWS) $(id).hidden = id !== name;
  scrollTo(0, 0);
}

// The parts of a page are "#camp", "#game" and so on, so that the phone's back button works.
export function go(name, { replace = false } = {}) {
  if (location.hash.slice(1) === name) return dispatchEvent(new Event("hashchange"));
  if (!replace) return void (location.hash = name);
  history.replaceState(null, "", `${location.href.split("#")[0]}#${name}`);
  dispatchEvent(new Event("hashchange"));
}

// Writes a sentence, with each piece in it as a small picture: "{wn}" is the white n, and "{n}"
// the one in `colour`.
export function write(id, text, colour = "w") {
  $(id).replaceChildren(...text.split(/\{(.+?)\}/).map((part, i) => {
    if (i % 2 === 0) return part;
    const key = part.length === 1 ? colour + part : part;
    const img = new Image();
    img.src = `pieces/${key}.svg`;
    img.alt = `${key[0] === "w" ? "white" : "black"} ${NAMES[key[1]]}`;
    img.className = "piece";
    return img;
  }));
}

export function say(text, { aloud = false } = {}) {
  write("status", text);
  $("status").classList.toggle("aloud", aloud); // only for screen readers
}
export const note = (text) => ($("note").textContent = text);
export const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Opens a dialog and waits for the button that closes it.
export function ask(id) {
  const dialog = $(id);
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true }));
}

export function askPromotion(colour) {
  $("promotions").innerHTML = ["q", "r", "b", "n"].map((p) =>
    `<button value="${p}" aria-label="${NAMES[p]}"><img src="pieces/${colour}${p}.svg" alt=""></button>`).join("");
  return ask("promotion");
}
