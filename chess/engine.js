// Talks to Stockfish, which runs in its own worker and is only ever sent text commands.

const URL_ENGINE = new URL("engine/stockfish-19-lite-single.js", import.meta.url);

// One "info" line as { depth, line, score, pv }. Scores are centipawns for the side to move;
// a mate in n is 10000 - n, and being mated in n is -(10000 - n).
export function parseInfo(text) {
  const m = /^info depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+)( lowerbound| upperbound)?.* pv (.+)$/.exec(text);
  if (!m || m[5]) return null;
  const n = Number(m[4]);
  const score = m[3] === "cp" ? n : n > 0 ? 10000 - n : -10000 - n;
  return { depth: Number(m[1]), line: Number(m[2]), score, pv: m[6].trim().split(" ") };
}

export class Engine {
  constructor(makeWorker = () => new Worker(URL_ENGINE)) {
    this.makeWorker = makeWorker;
    this.queue = Promise.resolve();
  }

  start() {
    this.ready ??= new Promise((resolve, reject) => {
      this.worker = this.makeWorker();
      this.fail = (error) => {
        this.ready = null;
        this.worker.terminate();
        this.reject?.(error);
        reject(error);
      };
      this.worker.onerror = () => this.fail(new Error("The engine could not start."));
      this.worker.onmessage = ({ data }) => {
        if (data === "uciok") resolve();
        else this.onLine?.(String(data));
      };
      this.worker.postMessage("uci");
    });
    return this.ready;
  }

  // Resolves to a list by depth; each depth is a list of { score, pv }, best first.
  // Moves are from the start of a game, or from the position in `fen`.
  // An aborted search rejects with an AbortError.
  search(moves, { fen, lines = 1, nodes = 200000, signal } = {}) {
    const run = this.queue.then(async () => {
      signal?.throwIfAborted();
      await this.start();
      signal?.throwIfAborted();
      const depths = [];
      const stop = () => this.worker.postMessage("stop");
      signal?.addEventListener("abort", stop);
      try {
        await new Promise((resolve, reject) => {
          this.reject = reject;
          this.onLine = (text) => {
            if (text.startsWith("bestmove")) return resolve();
            const info = parseInfo(text);
            if (info) (depths[info.depth] ??= [])[info.line - 1] = { score: info.score, pv: info.pv };
          };
          this.worker.postMessage(`setoption name MultiPV value ${lines}`);
          this.worker.postMessage(`position ${fen ? `fen ${fen}` : "startpos"}${moves.length ? ` moves ${moves.join(" ")}` : ""}`);
          this.worker.postMessage(`go nodes ${nodes}`);
        });
      } finally {
        this.onLine = this.reject = null;
        signal?.removeEventListener("abort", stop);
      }
      signal?.throwIfAborted();
      return depths;
    });
    this.queue = run.catch(() => {});
    return run;
  }
}

// The deepest list that was finished: a search can stop part way through its last depth.
export function deepest(depths) {
  let found = [];
  for (const lines of depths) {
    const done = lines?.filter(Boolean) ?? [];
    if (done.length && done.length >= found.length) found = done;
  }
  return found;
}
