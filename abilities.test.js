import test from "node:test";
import assert from "node:assert/strict";
import {
  draft,
  move,
  companion,
  strategy,
  targets,
  loadout,
} from "./abilities.js";
import { defaults, names } from "./config.js";
import { view } from "./engine.js";
import { choose } from "./ai.js";
import { visible, play } from "./supabase/functions/tavern/match.js";

const pre = ["fortune", "sabotage", "resurrection"],
  post = ["divine", "freeze", "reinforce"];
function send(b, i, action, rng = () => 0) {
  const { phase, round, step } = b.g;
  play(b, i, { phase, round, step, ...action }, rng);
  assert.equal(
    b.g.pot + b.g.players[0].gold + b.g.players[1].gold,
    b.g.r.start * 2,
  );
}
const use = (b, i, cast, target = null, rng) =>
  send(b, i, { cast, target }, rng);
const pass = (b, i, rng) => send(b, i, { pass: true }, rng);
function start(a = pre, c = post, r = defaults) {
  const b = draft(r);
  send(b, 0, { cards: a });
  send(b, 1, { cards: c });
  return b;
}
function hands(b, d = [20], e = [6], rng) {
  for (const [i, add] of [d, e].entries())
    send(b, i, { add, pay: add.reduce((n, d) => n + b.g.r.cost[d], 0) }, rng);
  if (b.g.phase === "raise")
    for (const i of [0, 1])
      if (!b.pending[i]) send(b, i, { add: [], pay: 0 }, rng);
}
const sequence =
  (...x) =>
  () =>
    x.shift() ?? 0;

test("private draft, exact selection, private pre-roll target and stage enforcement", () => {
  const b = draft();
  for (const cards of [
    [],
    pre.slice(1),
    [...pre, "freeze"],
    ["x", ...pre.slice(1)],
    ["fortune", "fortune", "freeze"],
  ])
    assert.throws(() => send(b, 0, { cards }));
  send(b, 0, { cards: pre });
  assert.deepEqual(visible({ board: b, seat: 1 }).cards, [null, null]);
  assert.throws(() => send(b, 0, { cards: post }));
  send(b, 1, { cards: post });
  assert.throws(() => use(b, 0, "fortune", 0));
  hands(b);
  assert.throws(() => use(b, 1, "freeze", 0));
  use(b, 0, "fortune", 0);
  assert.equal(visible({ board: b, seat: 1 }).other.dice, undefined);
  assert.throws(() => use(b, 0, "fortune", 0));
  assert.throws(() => use(b, 0, "sabotage", 1));
  assert.deepEqual(draft().g.spent, [[], []]);
});
test("favor keeps best, sabotage rerolls only the highest after favor", () => {
  const b = start(pre, pre);
  hands(b, [20], [4, 12]);
  use(b, 0, "fortune", 0);
  use(b, 1, "fortune", 1);
  use(b, 0, "sabotage");
  pass(b, 1, sequence(0.1, 0.75, 0.5, 0.9, 0.3, 0));
  const [p, q] = b.result.players;
  assert.deepEqual(p.rolls, [16]);
  assert.deepEqual(q.rolls, [3, 1]);
  assert.equal(q.sabotaged.old, 11);
});
test("resurrection clears cooldown before summon without free payment", () => {
  const b = start();
  b.g.players[0].cd[20] = 3;
  assert.throws(() => use(b, 0, "resurrection", 4));
  use(b, 0, "resurrection", 20);
  assert.equal(b.g.players[0].cd[20], 0);
  assert.throws(() => send(b, 0, { add: [20], pay: 0 }));
  send(b, 0, { add: [20], pay: 10 });
  assert.throws(() => use(b, 0, "resurrection", 20));
});
test("freeze reserves payment and delays a critical and divine refund, then starts cooldown", () => {
  const b = start(post, post);
  hands(b, [6], [20], sequence(0.1, 0.99));
  assert.equal(b.g.phase, "post");
  assert.equal(b.result, null);
  use(b, 0, "freeze", 0);
  use(b, 1, "divine", 0);
  pass(b, 0);
  pass(b, 1);
  assert.equal(b.result.reserve, 10);
  assert.equal(b.result.players[1].refund, 0);
  assert.equal(b.g.players[1].cd[20], 0);
  assert.equal(b.g.pot, 10);
  assert.throws(() => send(b, 1, { add: [20], pay: 10 }));
  assert.throws(() => send(b, 1, { add: [4, 6, 8], pay: 9 }));
  hands(b, [4], []);
  assert.equal(b.g.players[1].rolls[0], 20);
  pass(b, 1);
  pass(b, 0);
  assert.equal(b.result.players[1].refund, 10);
  assert.equal(b.g.players[1].cd[20], 3);
  assert.equal(b.g.players[1].dice.length, 0);
});
test("reinforcement costs 3 outside slots and never refunds or starts cooldown", () => {
  const b = start(post, post, {
    ...defaults,
    delay: { ...defaults.delay, 6: 2 },
  });
  hands(b, [4, 8, 10], [4]);
  use(b, 0, "reinforce", null, () => 0.99);
  assert.equal(b.g.players[0].total, 9);
  assert.equal(b.g.players[0].gold, 36);
  assert.equal(b.g.pot, 16);
  pass(b, 1);
  pass(b, 0);
  assert.equal(b.result.players[0].refund, 0);
  assert.equal(b.result.players[0].cd[6], 0);
  assert.equal(b.result.players[0].net, 2);
  assert.deepEqual(b.result.players[0].dice, [4, 8, 10, 6]);
});
test("high stakes doubles one round and divine returns the doubled cost", () => {
  const b = start(["stakes", "divine", "reinforce"], post);
  hands(b, [4], [4]);
  use(b, 0, "stakes");
  pass(b, 1);
  pass(b, 0);
  assert.equal(b.g.r.cost[20], 20);
  assert.throws(() => send(b, 0, { add: [20], pay: 10 }));
  hands(b, [20], [6]);
  pass(b, 1);
  use(b, 0, "divine", 0);
  pass(b, 0);
  assert.equal(b.result.players[0].refund, 20);
  assert.equal(b.g.r.cost[20], 10);
});
test("reaction pauses and consumes both cards without leaking target", () => {
  const b = start(pre, ["nullify", "freeze", "reinforce"]);
  hands(b);
  use(b, 0, "fortune", 0);
  assert.equal(b.g.phase, "react");
  assert.equal(visible({ board: b, seat: 1 }).reaction.target, undefined);
  assert.equal(b.g.players[0].fortune, undefined);
  assert.throws(() => pass(b, 0));
  use(b, 1, "nullify");
  assert.deepEqual(b.g.spent, [["fortune"], ["nullify"]]);
  assert.equal(b.g.players[0].fortune, undefined);
  pass(b, 0);
  assert.equal(b.g.phase, "post");
  assert.equal(b.result, null);
});
test("counter-nullify restores original spell and prevents replay", () => {
  const b = start(
    ["nullify", "reinforce", "freeze"],
    ["nullify", "divine", "freeze"],
  );
  hands(b);
  use(b, 0, "reinforce");
  use(b, 1, "nullify");
  assert.equal(b.g.players[0].dice.length, 1);
  use(b, 0, "nullify");
  assert.equal(b.g.players[0].dice.length, 2);
  assert.throws(() => use(b, 1, "nullify"));
});
test("bots using all personalities complete matches without stalled decisions", () => {
  let seed = 17;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 60; n++) {
    const b = companion({ style: names[n % 6], mistake: 0.15 }, defaults, rng);
    send(b, 0, { cards: loadout(names[(n + 1) % 6], rng) }, rng);
    for (let j = 0; j < 700 && b.g.phase !== "over"; j++) {
      const s = view(b.g, 0);
      assert.ok(!b.pending[0]);
      const action = strategy(s);
      send(
        b,
        0,
        action.cast || !["summon", "raise"].includes(s.phase)
          ? action
          : choose("Tactical", s, {}, rng),
        rng,
      );
    }
    assert.equal(b.g.phase, "over");
  }
});

test("a resisted Resurrection restores a private pending summon exactly", () => {
  const b = start(pre, ["nullify", "freeze", "divine"]);
  b.g.players[0].cd[20] = 2;
  send(b, 1, { add: [4], pay: 12 });
  use(b, 0, "resurrection", 20);
  assert.equal(b.g.phase, "react");
  assert.equal(visible({ board: b, seat: 0 }).other.initial, 0);
  assert.ok(!JSON.stringify(visible({ board: b, seat: 0 })).includes('"pay"'));
  use(b, 1, "nullify");
  assert.equal(b.g.players[0].cd[20], 2);
  assert.deepEqual(b.pending[1], { add: [4], pay: 12 });
  send(b, 0, { add: [6], pay: 3 });
  assert.equal(b.g.players[1].credit, 10);
});

test("frozen D20 stays fixed through sabotage, refunds once and does not cost extra under stakes", () => {
  const b = start(["freeze", "stakes", "sabotage"], post);
  hands(b, [4], [20], sequence(0, 0.99));
  pass(b, 0, sequence(0, 0.99));
  use(b, 0, "freeze", 0);
  pass(b, 1);
  use(b, 0, "stakes");
  assert.equal(b.g.round, 2);
  assert.equal(b.g.pot, 10);
  hands(b, [6], [4]);
  use(b, 0, "sabotage", null, sequence(0.1, 0.9, 0));
  assert.deepEqual(b.g.players[1].rolls, [20, 1]);
  assert.equal(b.g.players[1].initial, 4);
  pass(b, 1);
  assert.equal(b.result.players[1].refund, 10);
  assert.equal(b.result.players[1].cd[20], 3);
  assert.equal(b.g.pot, 0);
});
test("a full refund cannot duplicate a critical and a bonus D6 has no refund", () => {
  const b = start(post, post);
  hands(b, [20], [4], () => 0.99);
  use(b, 0, "reinforce", null, () => 0.99);
  pass(b, 1);
  assert.throws(() => use(b, 0, "divine", 1));
  use(b, 0, "divine", 0);
  pass(b, 0);
  assert.deepEqual(b.result.players[0].refunds, [10, 0]);
});
test("declining Nullify releases an ability and stale responses are rejected", () => {
  const b = start(
    ["stakes", "fortune", "freeze"],
    ["nullify", "reinforce", "divine"],
  );
  hands(b);
  use(b, 0, "fortune", 0);
  const old = { round: 1, phase: "react", step: b.g.step, pass: true };
  move(b, 1, old);
  assert.equal(b.g.players[0].fortune, 0);
  use(b, 0, "stakes");
  assert.throws(() => move(b, 1, old));
  use(b, 1, "nullify");
  assert.ok(!b.g.nextStakes);
});
test("doubled prices count for elimination", () => {
  const b = start(["stakes", "divine", "freeze"], post, {
    ...defaults,
    start: 5,
  });
  hands(b, [4], [4]);
  use(b, 0, "stakes");
  pass(b, 1);
  pass(b, 0, sequence(0.9, 0));
  assert.equal(b.g.phase, "over");
  assert.equal(b.g.winner, 0);
});
import { simulate } from "./simulation.js";
test("ability simulation observes the configured cutoff", () => {
  const metrics = Object.fromEntries(
    simulate({
      r: defaults,
      ais: ["Tactical", "Adaptive"],
      abilities: true,
      count: 4,
      limit: 1,
    }),
  );
  assert.equal(metrics.Unfinished, 4);
  assert.equal(metrics.Abilities, "On");
});

import { roster } from "./supabase/functions/tavern/opponents.js";
import { computerGame } from "./supabase/functions/tavern/match.js";

test("every ranked opponent plays abilities and the roster uses all eight", () => {
  let seed = 402;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const used = new Set();
  for (const [i, bot] of roster.entries()) {
    const played = new Set();
    for (let n = 0; n < 12; n++) {
      let first = true;
      const b = computerGame(() => {
        if (!first) return rng();
        first = false;
        return (i + 0.5) / roster.length;
      }, true);
      assert.equal(b.bot.name, bot.name);
      assert.equal(b.bot.deck, undefined);
      send(b, 0, { cards: loadout("Aggressive", rng) }, rng);
      if (bot.deck) assert.deepEqual(b.g.cards[1], bot.deck);
      for (let j = 0; j < 700 && b.g.phase !== "over"; j++) {
        const s = view(b.g, 0);
        const action = strategy(s, "Aggressive");
        send(
          b,
          0,
          action.cast || !["summon", "raise"].includes(s.phase)
            ? action
            : choose("Aggressive", s, {}, rng),
          rng,
        );
      }
      assert.equal(b.g.phase, "over");
      for (const id of b.g.spent[1]) {
        used.add(id);
        played.add(id);
      }
    }
    assert.ok(played.size >= 2, bot.name);
  }
  assert.equal(used.size, 8);
});

test("save Nullify against a hopeless bonus roll and counter a close one", () => {
  const b = start(["nullify", "freeze", "stakes"], post);
  const s = view(b.g, 0);
  s.phase = "react";
  s.reaction = { id: "reinforce", actor: 1 };
  s.other.total = 7;
  s.self.total = 14;
  assert.equal(strategy(s).pass, true);
  s.self.total = 12;
  assert.equal(strategy(s).cast, "nullify");
});

import { practiceBoard } from "./tutorial.js";

test("guided practice wins cleanly, then reverses two losing hands", () => {
  const { board, play } = practiceBoard();
  const { g } = board;
  const act = input => play({ phase: g.phase, round: g.round, step: g.step, ...input });
  act({ cards: ["fortune", "reinforce", "resurrection"] });
  act({ add: [4], pay: 3 });
  assert.equal(g.players[0].credit, 1);
  act({ add: [6], pay: 2 });
  act({ pass: true });
  act({ pass: true });
  assert.deepEqual(board.result.events, []);
  assert.equal(board.result.winner, 0);
  assert.equal(board.result.players[0].net, 4);

  act({ add: [10], pay: 5 });
  act({ add: [], pay: 0 });
  act({ pass: true });
  assert.deepEqual(g.players.map(p => p.total), [5, 7]);
  act({ cast: "reinforce", target: null });
  assert.deepEqual(board.result.players.map(p => p.total), [9, 7]);
  assert.equal(board.result.winner, 0);

  act({ add: [20], pay: 10 });
  act({ add: [4], pay: 2 });
  act({ cast: "fortune", target: 0 });
  const [you, rival] = board.result.players;
  assert.deepEqual(you.favorRolls, [4, 17]);
  assert.ok(you.favorRolls[0] + you.rolls[1] < rival.total);
  assert.deepEqual([you.total, rival.total], [19, 10]);
  assert.equal(board.result.winner, 0);
  assert.equal(g.winner, 0);
  assert.equal(g.phase, "over");
  assert.equal(practiceBoard().board.g.phase, "draft");
  assert.equal(defaults.roundLimit, 50);
});

test("Reinforcements requires three remaining gold even with unused credit", () => {
  const b = start(post, post);
  send(b, 0, { add: [4], pay: 48 });
  send(b, 1, { add: [4], pay: 2 });
  for (const i of [0, 1]) send(b, i, { add: [], pay: 0 });
  assert.deepEqual(targets(view(b.g, 0), "reinforce"), []);
  assert.throws(() => use(b, 0, "reinforce"));
  assert.deepEqual(b.g.spent[0], []);
});

test("Reinforcements can spend the last 3g and a loss includes the fee", () => {
  const b = start(post, post, { ...defaults, start: 5 });
  hands(b, [4], [8], sequence(0, 0.8));
  use(b, 0, "reinforce");
  assert.equal(b.g.players[0].gold, 0);
  pass(b, 1);
  pass(b, 0);
  assert.equal(b.result.players[0].net, -5);
  assert.equal(b.result.players[1].net, 5);
});

test("Nullify cancels the Reinforcements fee before payment", () => {
  const b = start(post, ["nullify", "freeze", "divine"]);
  hands(b);
  const pot = b.g.pot;
  use(b, 0, "reinforce");
  assert.equal(b.g.pot, pot);
  use(b, 1, "nullify");
  assert.equal(b.g.pot, pot);
  assert.equal(b.g.players[0].gold, 40);
});

test("High Stakes doubles Reinforcements to 6g and checks affordability", () => {
  const b = start(["stakes", "divine", "reinforce"], post);
  hands(b, [4], [4]);
  use(b, 0, "stakes");
  pass(b, 1);
  pass(b, 0);
  hands(b, [4], [6]);
  assert.equal(b.g.r.cost[6], 6);
  const snapshot = view(b.g, 0);
  snapshot.self.gold = 5;
  assert.deepEqual(targets(snapshot, "reinforce"), []);
  snapshot.self.gold = 6;
  assert.deepEqual(targets(snapshot, "reinforce"), [null]);
  pass(b, 1);
  const pot = b.g.pot;
  use(b, 0, "reinforce");
  assert.equal(b.g.pot, pot + 6);
  pass(b, 0);
  assert.equal(b.result.players[0].reinforcementFee, 6);
});
