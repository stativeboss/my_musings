// Makes the file that "Write article" saves: the prompt, then everything known about one game or
// one Woodpecker session. Shiva shares it in the project, and Claude writes the article from it.
// Nothing here touches the page, so it can be tested on its own.

import { Chess } from "./lib/chess.js";
import { winChance } from "./brain.js";

const asMove = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const chance = (score) => Math.round(winChance(score));
const text = (words) => words?.trim() || null; // null marks something Shiva was asked and left empty

export const PROMPT = `# Write a chess article for my blog

Please write one article for my blog, Caveman Chronicles, from the data at the end of this file. It goes in the Chaturanga room. The blog is in the GitHub repository stativeboss/My_blogsite.

## Read first, in that repository

- WRITING.md: how an article file is written.
- docs/articles/in-good-faith.md: the tone I like.
- apps/chess-article/README.md: how to make the GIFs and board pictures.

If something there disagrees with this file about how articles or pictures are made, follow the repository, because it is newer.

## The article

- Build it around one idea: a chance I missed, a mistake I repeated, or a pattern I am starting to see. If I wrote something under "about", use that. Leave out what doesn't serve the idea.
- It is a conversation. The caveman is me, and speaks as "I". The king knows chess and explains.
- Use short sentences and common words. Explain a chess term the first time it is used. Write moves in words, such as "queen takes d8".
- Let the reader try at least one position before the answer is shown.
- Show the board whenever the talk is about a position. Use a GIF when a move matters, and a still picture when a square or a line matters.
- End with one or two "keep:" lines that I could use in my next game.
- Call the piece that moves diagonally an elephant, never a bishop, in the picture descriptions too. The data's usual notation writes it as B. Kings have no cross or plus sign.

## Being right

- Every fact about the game or the session must come from the data. Check each position, legal move, check and checkmate with a chess library, not by eye. Check the wrong answers in a question too.
- "thought" and "about" are my own words. You may tidy them, but keep the meaning.
- Never make up what I thought or felt. Where the article needs it and the data has null, write a line such as "caveman thinks: [SHIVA, FILL IN: What were you looking at here?]", and ask me the same question in your reply.
- The blog is public. Don't name or describe my opponent, don't mention the opponent's strength setting, and don't put this file in the repository.

## Before publishing

1. Show me a preview I can open on my phone, with the GIFs in it. Tell me what I need to fill in or decide.
2. Change it until I say it is good.
3. Only then open a pull request. Never open one before I have seen the preview.
`;

const GAME_KEY = {
  colour: "The side I played.",
  about: "What I want the article to be about. null if I left it empty.",
  moves: "Every move. number and side as in a scoresheet, san is the usual notation, uci is from-square then to-square.",
  seconds: "Time spent on the move. left is the time on my clock after it. Missing if not known.",
  chance: "My chance of winning in percent, from Stockfish: [before my move, if I had played the best move; after the move I played].",
  best: "The best move, given only where it is not the move I played.",
  mistakes: "My moves that lost 10 points of chance or more. fen is the position before the move, lead is the opponent's move just before it, reply is the opponent's best answer. opponentHadJustErred means they had given me the chance.",
  thought: "What I was thinking. null if I left it empty. Missing if I was not asked.",
  habits: "What the app has measured over all my saved games, in sentences. null if there are too few games.",
};

// `game` is a saved game (version 2). `moves` is the full list with times and evaluations, from
// before it was made small, or null. `thoughts` goes from a move's index in the game to words,
// with "" for a question left empty. `habits` is a list of sentences.
export function gameArticle({ game, moves = null, thoughts = {}, about = "", habits = null }) {
  const board = new Chess();
  const own = (ply) => (ply % 2 === 0) === (game.colour === "white");
  const san = (move) => { const played = board.move(asMove(move)).san; board.undo(); return played; };
  const list = [], mistakes = [];
  game.moves.split(" ").forEach((uci, ply) => {
    const m = moves?.[ply], wrong = game.mistakes.find((x) => x.ply === ply);
    const best = own(ply) ? m?.best ?? wrong?.best : null;
    const number = Math.floor(ply / 2) + 1, side = ply % 2 ? "black" : "white";
    const row = { number, side, san: san(uci), uci };
    if (Number.isFinite(m?.spent)) Object.assign(row, { seconds: m.spent, left: m.clock });
    if (own(ply) && Number.isFinite(m?.before)) row.chance = [chance(m.before), chance(m.after)];
    if (best && best !== uci) row.best = san(best);
    if (wrong) {
      const after = new Chess(board.fen());
      after.move(asMove(uci));
      mistakes.push({
        number, side, fen: board.fen(), lead: wrong.lead ?? null, kind: wrong.kind, type: wrong.type,
        played: { san: row.san, uci }, best: { san: san(wrong.best), uci: wrong.best },
        reply: wrong.reply ? { san: after.move(asMove(wrong.reply)).san, uci: wrong.reply } : null,
        chance: [chance(wrong.before), chance(wrong.after)], opponentHadJustErred: Boolean(wrong.chance),
        ...(ply in thoughts && { thought: text(thoughts[ply]) }),
      });
    } else if (ply in thoughts) row.thought = text(thoughts[ply]);
    list.push(row);
    board.move(asMove(uci));
  });
  const data = {
    kind: "game", id: game.id, date: game.date, colour: game.colour, result: game.result, ending: game.ending,
    about: text(about), habits, mistakes, moves: list, lastPosition: board.fen(),
  };
  return file(data, GAME_KEY);
}

const SESSION_KEY = {
  about: "What I want the article to be about. null if I left it empty.",
  round: "The Woodpecker method solves the same set again and again, faster each round. This is the round, out of 6.",
  positions: "In the order I met them. fen is the position I had to solve, lead is the opponent's move just before it, side is mine.",
  answer: "The whole right line, my moves and the opponent's.",
  result: "fast, slow (right, but over the target) or missed. seconds is my time, target and limit are for this round.",
  wrongMove: "The move I got wrong, and rightMove what it should have been. null with a miss means I ran out of time or asked for the answer.",
  earlier: "How I did on the same position in earlier rounds.",
  themes: "Lichess's labels for the position. rating is its Lichess rating. The positions are from the Lichess puzzle database (CC0).",
  thought: "What I was thinking. null if I left it empty. Missing if I was not asked.",
  overall: "All my Woodpecker answers so far by theme, first try in each round: [tried, right].",
};

// `attempts` are the session's, in order, and `all` is the whole log. `set` is woodpecker.jsonl.
// `limits(round, ownMoves)` is timeFor from trainer.js. `thoughts` goes from an attempt's id to words.
export function sessionArticle({ attempts, all, set, limits, thoughts = {}, about = "" }) {
  const puzzles = new Map(set.map((p) => [p.id, p]));
  const first = new Map(); // the first try at each position in each round
  for (const a of [...all].sort((x, y) => (x.date < y.date ? -1 : 1))) {
    const key = `${a.round} ${a.position}`;
    if (a.room === "woodpecker" && puzzles.has(a.position) && !first.has(key)) first.set(key, a);
  }
  const overall = {};
  for (const a of first.values()) for (const theme of puzzles.get(a.position).themes) {
    const pair = (overall[theme] ??= [0, 0]);
    pair[0]++;
    if (a.result !== "missed") pair[1]++;
  }
  const positions = attempts.map((a) => {
    const puzzle = puzzles.get(a.position), [lead, ...line] = puzzle.moves.split(" ");
    const board = new Chess(puzzle.fen);
    board.move(asMove(lead));
    const fen = board.fen(), side = board.turn() === "w" ? "white" : "black";
    let wrongMove = null, rightMove = null;
    const answer = line.map((uci, i) => {
      // where the answer went wrong: the first of my moves whose right move is the one saved
      if (a.result === "missed" && !rightMove && i % 2 === 0 && uci === a.best) {
        const say = (m) => { const { san } = board.move(asMove(m)); const after = board.fen(); board.undo(); return { san, uci: m, fen: board.fen(), after }; };
        rightMove = say(uci);
        if (a.move) wrongMove = say(a.move);
      }
      return { san: board.move(asMove(uci)).san, uci };
    });
    const earlier = [...first.values()].filter((x) => x.position === a.position && x.round < a.round)
      .map(({ round, result, seconds }) => ({ round, result, seconds }));
    return {
      id: a.position, fen, lead, side, answer, result: a.result, seconds: a.seconds, ...limits(a.round, Math.ceil(line.length / 2)),
      ...(a.result === "missed" && { wrongMove, rightMove }), earlier, rating: puzzle.rating, themes: puzzle.themes, needs: puzzle.needs,
      ...(a.id in thoughts && { thought: text(thoughts[a.id]) }),
    };
  });
  const count = (result) => attempts.filter((a) => a.result === result).length;
  return file({
    kind: "woodpecker", id: `round-${attempts[0].round}-${attempts[0].id.slice(0, 8)}`, date: attempts[0].date, round: attempts[0].round,
    about: text(about), score: { fast: count("fast"), slow: count("slow"), missed: count("missed") }, positions, overall,
  }, SESSION_KEY);
}

function file(data, key) {
  const words = Object.entries(key).map(([name, meaning]) => `- ${name}: ${meaning}`).join("\n");
  // one line for each move or position, so that the file can be read and searched
  const json = JSON.stringify(data, (name, value) => (["moves", "positions", "mistakes"].includes(name) ? value.map((x) => `\u0001${JSON.stringify(x)}\u0002`) : value), 1)
    .replace(/"\\u0001(.*?)\\u0002"/g, (_, row) => JSON.parse(`"${row}"`));
  const id = data.id.replace(/^lichess-/, "").replace(/[^\w-]/g, "");
  return { name: `chess-article-${data.date.slice(0, 10)}-${id}.md`, text: `${PROMPT}\n## What the data means\n\n${words}\n\n## Data\n\n\`\`\`json\n${json}\n\`\`\`\n` };
}
