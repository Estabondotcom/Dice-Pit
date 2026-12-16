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
