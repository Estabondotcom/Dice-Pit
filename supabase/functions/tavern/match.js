import { game, view, commit, next, validateAction } from "../../../engine.js";
import { check } from "../../../config.js";
export function fresh() {
  return { g: game(), pending: [null, null], result: null };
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
  if (!pending.every(Boolean)) return;
  if (g.phase === "result") {
    next(g);
    board.result = null;
  } else {
    const result = commit(g, g.phase, pending, rng);
    if (result) {
      board.result = result;
      // Preserve the last reveal while either player starts the next round.
      if (g.phase === "result") next(g);
    }
  }
  board.pending = [null, null];
}
export function visible({ board, revision, ...info }) {
  if (!board) return info;
  const { g, pending, result, resigned } = board;
  return {
    ...info,
    ...view(g, info.seat),
    waiting: !!pending[info.seat],
    ready: !!pending[1 - info.seat],
    receipt: pending[info.seat]?.add ? pending[info.seat] : null,
    timedOut: !!board.timedOut,
    result,
    winner: g.winner,
    resigned,
  };
}
