// The board on its own: drawing, arrows, tapping, dragging and arrow keys.
// The page says what may move, and is told what the player did.

export const NAMES = { p: "pawn", n: "knight", b: "elephant", r: "rook", q: "queen", k: "king" }; // for screen readers

const $ = (id) => document.getElementById(id);

export class Board {
  // The game and the training room each set these when they take over the board.
  // movable(square): may the player pick this up? targets(square): chess.js moves from there.
  // onMove(from, to, dropped): the player's move.
  movable = () => false;
  targets = () => [];
  onMove = () => {};

  constructor() {
    this.squares = new Map();
    this.selected = null;
    this.drag = null;
    this.view = { fen: "8/8/8/8/8/8/8/8 w - - 0 1", flip: false, last: null, check: null, arrows: [] };
    for (let i = 0; i < 64; i++) {
      const button = document.createElement("button");
      button.type = "button";
      $("squares").append(button);
    }
    this.listen();
  }

  show(view) {
    this.view = { arrows: [], last: null, check: null, ...view };
    this.selected = null;
    this.draw();
  }

  draw() {
    const { fen, flip, last, check } = this.view;
    const rows = fen.split(" ")[0].replace(/\d/g, (n) => " ".repeat(n)).split("/");
    const targets = this.selected ? this.targets(this.selected) : [];
    const focused = document.activeElement?.dataset?.square;
    this.squares.clear();
    [...$("squares").children].forEach((button, i) => {
      const at = flip ? 63 - i : i;
      const file = at % 8, row = at >> 3;
      const name = "abcdefgh"[file] + (8 - row);
      const piece = rows[row][file];
      const type = piece.toLowerCase();
      const colour = piece === type ? "b" : "w";
      const target = targets.find((m) => m.to === name);
      this.squares.set(name, button);
      button.dataset.square = name;
      button.className = [
        (file + row) % 2 ? "" : "light",
        last && (last.slice(0, 2) === name || last.slice(2, 4) === name) ? "moved" : "",
        this.selected === name ? "selected" : "",
        target ? "target" : "", target?.captured ? "taken" : "",
        check && type === "k" && colour === check ? "check" : "",
      ].join(" ").trim();
      button.setAttribute("aria-label", `${name}${piece === " " ? "" : `, ${colour === "w" ? "white" : "black"} ${NAMES[type]}`}${target ? ", can move here" : ""}`);
      button.tabIndex = name === (focused ?? (flip ? "e7" : "e2")) ? 0 : -1;
      const key = piece === " " ? "" : colour + type;
      if ((button.dataset.piece ?? "") !== key) {
        button.dataset.piece = key;
        button.replaceChildren();
        if (key) {
          const img = new Image();
          img.src = `pieces/${key}.svg`;
          img.alt = "";
          img.draggable = false;
          button.append(img);
        }
      }
    });
    if (focused) this.squares.get(focused)?.focus();
    this.drawArrows();
  }

  drawArrows() {
    const spot = (name) => {
      const x = name.charCodeAt(0) - 97, y = 8 - name[1];
      return this.view.flip ? [7.5 - x, 7.5 - y] : [x + 0.5, y + 0.5];
    };
    $("arrows").innerHTML = this.view.arrows.map(([move, kind]) => {
      const [x1, y1] = spot(move.slice(0, 2)), [x2, y2] = spot(move.slice(2, 4));
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const at = (x, y, turn, far) => `${(x + far * Math.cos(angle + turn)).toFixed(3)} ${(y + far * Math.sin(angle + turn)).toFixed(3)}`;
      const tip = at(x2, y2, Math.PI, 0.12);
      const [tx, ty] = tip.split(" ").map(Number);
      const line = `M${at(x1, y1, 0, 0.3)}L${tip}`;
      const head = `M${at(tx, ty, 2.55, 0.34)}L${tip}L${at(tx, ty, -2.55, 0.34)}`;
      return `<path class="edge" d="${line}${head}"/><path class="${kind}" d="${line}"/><path class="${kind}" style="stroke-dasharray:none" d="${head}"/>`;
    }).join("");
  }

  // Slides the piece that has just moved, once the new position is showing.
  slide(move) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = this.squares.get(move.slice(2, 4));
    const from = this.squares.get(move.slice(0, 2)).getBoundingClientRect(), end = to.getBoundingClientRect();
    to.style.zIndex = 2;
    const run = to.firstChild?.animate([{ transform: `translate(${from.x - end.x}px, ${from.y - end.y}px)` }, { transform: "none" }], { duration: 170, easing: "ease-out" });
    if (run) run.onfinish = run.oncancel = () => (to.style.zIndex = "");
  }

  choose(square) {
    const from = this.selected;
    if (from && this.targets(from).some((m) => m.to === square)) {
      this.selected = null;
      return this.onMove(from, square, false);
    }
    this.selected = this.movable(square) && square !== from ? square : null;
    this.draw();
  }

  endDrag() {
    this.drag?.ghost?.remove();
    document.querySelector(".drag")?.classList.remove("drag");
    this.drag = null;
  }

  listen() {
    const squareOf = (target) => target?.closest?.("#squares button")?.dataset.square;
    $("squares").addEventListener("click", ({ target }) => {
      const square = squareOf(target);
      if (square) this.choose(square);
    });
    $("squares").addEventListener("pointerdown", (event) => {
      const square = squareOf(event.target);
      if (event.pointerType !== "mouse" || event.button || !square || !this.movable(square)) return;
      this.drag = { square, x: event.clientX, y: event.clientY };
    });
    addEventListener("pointermove", ({ clientX, clientY, buttons }) => {
      const { drag } = this;
      if (!drag) return;
      if (!buttons || !this.movable(drag.square)) return this.endDrag();
      if (!drag.ghost) {
        if (Math.hypot(clientX - drag.x, clientY - drag.y) < 5) return;
        this.selected = drag.square;
        this.draw();
        const button = this.squares.get(drag.square);
        drag.ghost = button.firstChild.cloneNode();
        drag.ghost.id = "ghost";
        drag.ghost.style.width = `${button.offsetWidth}px`;
        button.firstChild.classList.add("drag");
        document.body.append(drag.ghost);
      }
      drag.ghost.style.left = `${clientX}px`;
      drag.ghost.style.top = `${clientY}px`;
    });
    addEventListener("pointerup", ({ clientX, clientY }) => {
      const { drag } = this;
      this.endDrag();
      if (!drag?.ghost) return;
      const to = squareOf(document.elementFromPoint(clientX, clientY));
      if (!to || to === drag.square || !this.movable(drag.square) || !this.targets(drag.square).some((m) => m.to === to)) return;
      this.selected = null;
      this.onMove(drag.square, to, true);
    });
    addEventListener("pointercancel", () => this.endDrag());
    $("squares").addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[event.key];
      const all = [...$("squares").children];
      const at = all.indexOf(event.target);
      if (!step || at < 0) return;
      event.preventDefault();
      const to = at + step;
      if (to < 0 || to > 63 || (Math.abs(step) === 1 && to >> 3 !== at >> 3)) return;
      all[at].tabIndex = -1;
      all[to].tabIndex = 0;
      all[to].focus();
    });
  }
}
