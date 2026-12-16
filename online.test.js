import test from "node:test";
import assert from "node:assert/strict";
import { fresh, play, visible } from "./supabase/functions/tavern/match.js";
const action = (phase, add, pay) => ({ phase, add, pay, round: 1 });
test("private submissions, simultaneous raises, duplicate guards and synchronized rounds", () => {
  const board = fresh();
  const read = (seat) => visible({ seat, board, revision: 5 });
  const original = read(1);
  play(board, 0, action("summon", [4], 12));
  assert.deepEqual(read(1), { ...original, ready: true });
  assert.ok(read(0).waiting);
  assert.throws(() => play(board, 0, action("summon", [20], 10)));
  play(board, 1, action("summon", [6], 3));
  assert.equal(read(1).other.initial, 12);
  assert.equal(read(1).other.credit, undefined);
  assert.equal(read(1).other.dice, undefined);
  const raised = read(1);
  play(board, 0, action("raise", [20], 0));
  assert.deepEqual(read(1), { ...raised, ready: true });
  assert.throws(() => play(board, 1, action("raise", [6], 3)));
  play(board, 1, action("raise", [], 0), () => 0);
  assert.equal(read(1).result.winner, 0);
  assert.deepEqual(read(1).result.players[0].dice, [4, 20]);

  assert.equal(read(0).round, 2);
  assert.equal(read(0).result.round, 1);
  assert.equal(read(1).other.cd[20], 3);
  assert.throws(() => play(board, 0, action("summon", [4], 2)));
});
test("surrender does not reveal locked choices", () => {
  const board = fresh();
  play(board, 0, action("summon", [20], 10));
  play(board, 1, { op: "resign" });
  const s = visible({ seat: 1, board });
  assert.equal(s.winner, 0);
  assert.equal(s.result, null);
  assert.equal(s.other.dice, undefined);
  assert.throws(() => play(board, 0, { op: "resign" }));
});

import { computerGame } from "./supabase/functions/tavern/match.js";
import { roster } from "./supabase/functions/tavern/opponents.js";
import { view } from "./engine.js";
import { choose } from "./ai.js";
test("all computer profiles precommit privately, survive reloads and finish legal matches", () => {
  let seed = 933;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [i, profile] of roster.entries()) {
    let first = true;
    let board = computerGame(() => {
      if (first) {
        first = false;
        return (i + 0.5) / roster.length;
      }
      return rng();
    });
    assert.deepEqual(board.bot, profile);
    for (let turn = 0; turn < 200 && board.g.phase !== "over"; turn++) {
      board = JSON.parse(JSON.stringify(board));
      const s = visible({ seat: 0, board });
      assert.ok(s.ready);
      assert.equal(s.other.dice, undefined);
      assert.equal(s.pending, undefined);
      assert.equal(s.model, undefined);
      assert.deepEqual(board.bot, profile);
      const move = choose("Aggressive", view(board.g, 0), {}, rng);
      play(
        board,
        0,
        { op: "play", phase: s.phase, round: s.round, ...move },
        rng,
      );
      assert.equal(
        board.g.pot + board.g.players[0].gold + board.g.players[1].gold,
        100,
      );
    }
    assert.equal(board.g.phase, "over");
    assert.equal(board.model.n, board.g.round);
  }
});
