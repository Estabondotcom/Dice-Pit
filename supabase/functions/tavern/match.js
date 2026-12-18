import { move, companion } from "../../../abilities.js";
import { observe } from "../../../ai.js";
import { roster, planMove } from "./opponents.js";
import {
  game,
  view,
  commit,
  next,
  minimum,
  validateAction,
} from "../../../engine.js";
import { check } from "../../../config.js";
export function fresh() {
  return { g: game(), pending: [null, null], result: null };
}
export function computerGame(rng = Math.random, abilities = false) {
  if (abilities)
    return companion(
      { ...roster[Math.floor(rng() * roster.length)] },
      undefined,
      rng,
    );
  const board = fresh();
  board.bot = { ...roster[Math.floor(rng() * roster.length)] };
  board.model = {};
  planMove(board, rng);
  return board;
}
export function play(board, i, input, rng = Math.random) {
  const { g, pending } = board;
  check(g.phase !== "over", "Match complete.");
  if (input.op === "resign") {
    g.phase = "over";
    g.winner = 1 - i;
    board.resigned = i;
    return;
  }
  if (g.cards) return move(board, i, input, rng);
  check(
    input.phase === g.phase && input.round === g.round && !pending[i],
    "Stage closed.",
  );
  if (g.phase === "result") pending[i] = true;
  else {
    const action = { add: input.add, pay: input.pay };
    validateAction(g, g.players[i], action);
    pending[i] = action;
  }
  // A saved raise from the prior rules may include a voluntary top-up.
  if (g.phase === "raise" && pending[1 - i]) {
    const prior = pending[1 - i];
    prior.pay = minimum(g.r, g.players[1 - i], prior.add);
  }
  // Resolve forced passes in the same atomic save as the initial summons.
  while (board.pending.every(Boolean)) {
    if (g.phase === "result") {
      next(g);
      board.result = null;
    } else {
      const result = commit(g, g.phase, board.pending, rng);
      if (result) {
        board.result = result;
        if (board.bot) observe(board.model, result.players[0], g.r);
        if (g.phase === "result") next(g);
      }
    }
    board.pending = g.players.map((p) =>
      g.phase === "raise" && p.dice.length === g.r.max
        ? { add: [], pay: 0 }
        : null,
    );
    if (board.bot && g.phase !== "over" && !board.pending[1])
      planMove(board, rng);
  }
}
export function visible({ board, revision, ...info }) {
  if (!board) return info;
  const { g, pending, result, resigned } = board;
  return {
    ...info,
    ...view(g, info.seat),
    ...(g.phase === "draft" ? { chosen: pending[info.seat]?.cards } : {}),
    waiting: !!pending[info.seat],
    ready: !!pending[1 - info.seat],
    receipt: pending[info.seat]?.add ? pending[info.seat] : null,
    timedOut: !!board.timedOut,
    result,
    winner: g.winner,
    resigned,
  };
}
