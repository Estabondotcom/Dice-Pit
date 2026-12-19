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
import { companion, powers } from "./abilities.js";
import { ladder, roster } from "./supabase/functions/tavern/opponents.js";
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

import { matchSounds, rollClip } from "./sound.js";
test("Tavern plays new results once from the local player's perspective", () => {
  const before = { room: "one", seat: 1, phase: "raise" };
  const result = {
    round: 1,
    players: [{ refund: 2 }, { refund: 0 }],
    winner: 1,
  };
  const after = { ...before, phase: "summon", result };
  const cues = (a, b, op = "poll") => {
    const heard = [];
    matchSounds(a, b, op, (type) => heard.push(type));
    return heard;
  };
  assert.deepEqual(cues(before, { ...before, waiting: true }, "play"), [
    "pick",
  ]);
  assert.deepEqual(cues(before, after), ["roll", "crit", "round-won"]);
  assert.deepEqual(cues(before, { ...after, seat: 0 }, "play"), [
    "roll",
    "crit",
    "round-lost",
  ]);
  assert.deepEqual(cues(before, { ...after, result: { ...result, winner: null } }),
    ["roll", "crit", "round-tie"]);
  assert.deepEqual(cues(before, { ...after, phase: "over", winner: 1 }),
    ["roll", "crit", "match-won"]);
  assert.deepEqual(cues(after, { ...after, ready: true }), []);
  assert.deepEqual(cues(undefined, after), []);
  assert.deepEqual(cues(before, { ...after, room: "two" }), []);
  assert.deepEqual(cues(after, { ...after, phase: "over", winner: 0 }), [
    "match-lost",
  ]);
  assert.deepEqual(cues(before, { ...after, phase: "over", winner: 0 }), [
    "roll",
    "crit",
    "match-lost",
  ]);
});


test("the four roll recordings have equal selection ranges", () => {
  for (let i = 0; i < 4; i++) {
    for (const edge of [0, 0.999999]) {
      assert.equal(rollClip(() => (i + edge) / 4), "dice-roll-" + (i + 1));
    }
  }
});

test("a full initial hand commits a pass and the rival pays exactly after credit", () => {
  const board = fresh();
  play(board, 0, action("summon", [4, 6, 8], 12));
  const hidden = visible({ seat: 1, board });
  assert.equal(hidden.other.initial, 0);
  assert.equal(hidden.other.gold, 50);
  assert.equal(hidden.pot, 0);
  play(board, 1, action("summon", [4], 8));
  assert.equal(board.g.phase, "raise");
  assert.ok(visible({ seat: 0, board }).waiting);
  assert.equal(visible({ seat: 1, board }).other.initial, 12);
  for (const invalid of [action("raise", [], 1), action("raise", [20], 5)])
    assert.throws(() => play(board, 1, invalid));
  play(board, 1, action("raise", [20], 4));
  assert.equal(board.result.gross, 24);
  assert.deepEqual(board.result.players.map(p => p.raise), [0, 4]);
});

test("two full hands resolve exactly once with no raise input", () => {
  const board = fresh();
  for (const i of [1, 0]) play(board, i, action("summon", [4, 6, 8], 9), () => 0);
  assert.equal(board.result.round, 1);
  assert.equal(board.g.round, 2);
  assert.equal(board.g.pot, 18);
  assert.throws(() => play(board, 0, action("raise", [], 0)));
});

test("new ranked matches use 50 rounds against humans and computers", () => {
  assert.equal(fresh().g.r.roundLimit, 50);
  assert.equal(computerGame(() => 0.25).g.r.roundLimit, 50);
});

test("all campaign rivals keep their own three cards while players can redraft", () => {
  const hands = [["banish", "freeze", "divine"], ["fortune", "allin", "stakes"]];
  assert.equal(ladder.length, 12);
  assert.equal(new Set(ladder.map(bot => [...bot.deck].sort().join())).size, 12);
  for (const rival of ladder) {
    assert.equal(rival.deck.length, 3);
    assert.equal(new Set(rival.deck).size, 3);
    assert.ok(rival.deck.every(id => Object.hasOwn(powers, id)));
    for (const cards of hands) {
      const board = companion(rival, undefined, () => assert.fail("Random campaign draft"));
      assert.equal(board.bot.deck, undefined);
      assert.deepEqual(visible({ board, seat: 0 }).cards, [null, null]);
      play(board, 0, { phase: "draft", round: 1, cards });
      assert.deepEqual(board.g.cards, [cards, rival.deck]);
      assert.notEqual(board.g.cards[1], rival.deck);
      play(board, 0, { op: "resign" });
    }
  }
  assert.equal(roster.find(bot => bot.name === "Sven").deck, undefined);
});
