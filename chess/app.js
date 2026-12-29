// Opens the page, moves between its parts, and keeps the private repository up to date.

import { $, ask, data, go, many, note, view } from "./page.js";
import { REPO, connect, connection, disconnect, loadAttempts, loadGames, sync } from "./store.js";
import * as game from "./game.js";
import * as training from "./training.js";
import * as writer from "./writer.js";

// ---- Moving around ----

function route() {
  const name = location.hash.slice(1);
  if (game.playing() && name !== "game") return go("game", { replace: true }); // a game is played to its end
  if (name === "game" && !game.playing() && !game.over()) return go("", { replace: true });
  if (name === "session" && !training.running()) return go("training", { replace: true });
  if (name === "article" && !writer.writing()) return go("training", { replace: true });
  if (name !== "session") training.leave();
  if (name !== "game") game.leave();
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  if (name === "game") game.render();
  else if (name === "session") training.render();
  else if (name === "article") writer.render();
  else if (name === "training") training.home();
  else view({ camp: "camp", casual: "casual" }[name] ?? "menu");
  $("foot").hidden = ["game", "session", "article"].includes(name);
  if (!["game", "session"].includes(name)) game.analyseGames();
}
addEventListener("hashchange", route);
for (const button of document.querySelectorAll("[data-go]")) button.onclick = () => go(button.dataset.go);

async function newGame(casual) {
  $("levels").hidden = !casual;
  if (casual) {
    const last = localStorage.getItem("chess-opponent.level") ?? "3";
    for (const input of document.querySelectorAll("#levels input")) input.checked = input.value === last;
  }
  const colour = await ask("colours");
  if (!colour) return;
  const level = Number(document.querySelector("#levels input:checked")?.value);
  if (casual) localStorage.setItem("chess-opponent.level", level);
  game.start(colour, casual ? level : null);
}
$("new-camp").onclick = () => newGame(false);
$("new-casual").onclick = () => newGame(true);
$("again").onclick = () => newGame(game.over().casual);
$("write-game").onclick = () => writer.start("game", "camp");
$("write-last-game").onclick = () => writer.start("game", "training");
$("write-session").onclick = $("write-last-session").onclick = () => writer.start("session", "training");
$("leave").onclick = () => go(game.over().casual ? "casual" : "camp");

// ---- The private repository ----

const PROBLEMS = {
  key: "GitHub didn't accept that key. It may be incomplete, or it may have expired.",
  repo: `Your key can't see a repository called ${REPO}. Check its name, and that the key was given access to it.`,
  public: `Your ${REPO} repository is public. Make it private first, so that only you can see your games.`,
  write: "Your key can read the repository but not save to it. Contents needs “Read and write”.",
  offline: "GitHub can't be reached right now. Everything is safe in this browser, and will be sent next time.",
};
let problem = null;

async function drawRepo() {
  const account = await connection().catch(() => null);
  document.body.classList.toggle("connected", Boolean(account)); // articles are for the blog's owner, not its visitors
  $("repo-text").textContent = !account
    ? "Your games and training are kept in this browser. Connect a private GitHub repository to back them up and share them between your devices."
    : problem ? PROBLEMS[problem] ?? "Your repository could not be updated. Everything is safe in this browser."
    : `Saved in your private repository, ${account.owner}/${REPO}.`;
  $("connect").textContent = !account ? "Connect GitHub" : problem && problem !== "offline" ? "Use a new key" : "Disconnect";
  $("connect").className = account && (!problem || problem === "offline") ? "quiet" : "main";
}

async function syncNow() {
  if (!(await connection().catch(() => null))) return;
  try {
    const added = await sync(data, (n, all) => note(`Reading your games: ${n} of ${all}.`));
    problem = null;
    if (added?.games || added?.attempts) {
      const parts = [added.games && many(added.games, "game"), added.attempts && many(added.attempts, "training answer")].filter(Boolean);
      note(`Added ${parts.join(" and ")} from your repository.`);
      if (!$("training").hidden) training.home();
    }
  } catch (error) {
    console.warn(error);
    problem = error.reason ?? "unknown";
  }
  drawRepo();
}
addEventListener("game-saved", syncNow);
addEventListener("training-saved", syncNow);
addEventListener("online", syncNow);

$("connect").onclick = async () => {
  if ((await connection()) && (!problem || problem === "offline")) {
    if (await ask("disconnecting")) await disconnect();
    return drawRepo();
  }
  $("token").value = "";
  const answer = await ask("connecting");
  const key = $("token").value.trim();
  $("token").value = "";
  if (!answer) return;
  $("repo-text").textContent = "Checking with GitHub.";
  try {
    await connect(key);
  } catch (error) {
    $("repo-text").textContent = PROBLEMS[error.reason] ?? "The key could not be kept in this browser.";
    return;
  }
  $("repo-text").textContent = "Connected. Bringing your games together.";
  await syncNow();
};

// ---- Opening the page ----

async function open() {
  try {
    [data.games, data.attempts] = await Promise.all([loadGames(), loadAttempts(), writer.loadDrafts()]);
  } catch (error) {
    console.error(error);
    note("This browser is not letting the page save anything, so your games will be lost when you leave.");
  }
  await training.loadSet();
  game.restore();
  drawRepo();
  document.body.classList.add("ready");
  route();
  syncNow(); // not waited for, so the page works at once and offline
}

// Two tabs playing the same game would undo each other, so only one runs at a time.
const waiting = setTimeout(() => note("Chess is already open in another tab. Close that one to use it here."), 700);
const begin = () => {
  clearTimeout(waiting);
  note("");
  return open();
};
if (navigator.locks) navigator.locks.request("chess-opponent", () => begin().then(() => new Promise(() => {})));
else begin();
