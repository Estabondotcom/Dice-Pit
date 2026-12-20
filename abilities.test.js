import { belt } from "./cards.js";
import { isFrozen, rackDie } from "./art.js";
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
  assert.deepEqual(draft().g.readyAt, [{}, {}]);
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
  const b = draft();
  b.g.players[0].cd[20] = 3;
  send(b, 0, { cards: pre });
  send(b, 1, { cards: post });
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
  assert.ok(isFrozen(b.g.players[1], 0));
  assert.ok(!isFrozen(b.g.players[0], 0));
  use(b, 1, "divine", 0);
  pass(b, 0);
  pass(b, 1);
  assert.ok(isFrozen(b.result.players[1], 0));
  assert.match(rackDie(b.g.players[1], 20), /class="die frozen"/);
  assert.match(rackDie({held:[{die:20,value:13}]}, 20), />13<\/text>/);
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
  assert.doesNotMatch(rackDie(b.g.players[1], 20), /frozen/);
  assert.equal(b.g.players[1].cd[20], 3);
  assert.equal(b.g.players[1].dice.length, 0);
});
test("reinforcement costs 3 outside slots, can crit and skips cooldown", () => {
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
  assert.equal(b.result.players[0].refund, 3);
  assert.equal(b.result.players[0].cd[6], 0);
  assert.equal(b.result.players[0].net, 2);
  assert.deepEqual(b.result.players[0].dice, [4, 8, 10, 6]);
});
test("high stakes doubles one round and divine returns the doubled cost", () => {
  const b = start(["stakes", "divine", "reinforce"], post);
  use(b, 0, "stakes");
  assert.equal(b.g.r.cost[20], 20);
  assert.throws(() => send(b, 0, { add: [20], pay: 10 }));
  hands(b, [20], [6]);
  use(b, 0, "divine", 0);
  pass(b, 1);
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
  assert.deepEqual(b.g.readyAt, [{fortune:12}, {nullify:12}]);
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

test("Nullify can stop pre-summon Resurrection and the card stays on cooldown", () => {
  const b = draft();
  b.g.players[0].cd[20] = 2;
  send(b, 0, { cards: pre });
  send(b, 1, { cards: ["nullify", "freeze", "divine"] });
  use(b, 0, "resurrection", 20);
  assert.equal(b.g.phase, "react");
  use(b, 1, "nullify");
  assert.equal(b.g.players[0].cd[20], 2);
  assert.equal(b.g.phase, "summon");
  assert.throws(() => use(b, 0, "resurrection", 20));
});

test("frozen D20 stays fixed through sabotage, refunds once and does not cost extra under stakes", () => {
  const b = start(["freeze", "stakes", "sabotage"], post);
  pass(b, 0);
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
test("a full refund cannot duplicate a critical or prevent a bonus D6 critical", () => {
  const b = start(post, post);
  hands(b, [20], [4], () => 0.99);
  use(b, 0, "reinforce", null, () => 0.99);
  pass(b, 1);
  assert.ok(targets(view(b.g, 0), "divine").includes(1));
  use(b, 0, "divine", 0);
  pass(b, 1);
  pass(b, 0);
  assert.deepEqual(b.result.players[0].refunds, [10, 3]);
});
test("declining Nullify releases an ability and stale responses are rejected", () => {
  const b = start(
    ["stakes", "fortune", "freeze"],
    ["nullify", "reinforce", "divine"],
  );
  pass(b, 0);
  hands(b);
  use(b, 0, "fortune", 0);
  const old = { round: 1, phase: "react", step: b.g.step, pass: true };
  move(b, 1, old);
  assert.equal(b.g.players[0].fortune, 0);
  use(b, 0, "freeze", 0);
  assert.throws(() => move(b, 1, old));
  use(b, 1, "nullify");
  assert.ok(!b.g.players[1].freezes);
});
test("High Stakes checks both balances before summoning and breaks double elimination with a D20", () => {
  const deck = ["stakes", "divine", "freeze"];
  const b = start(deck, post);
  b.g.players[1].gold = 3;
  b.g.players[0].gold = 97;
  use(b, 0, "stakes");
  assert.equal(b.g.winner, 0);
  const tie = start(deck, post, { ...defaults, start: 3 });
  use(tie, 0, "stakes", null, sequence(0.1, 0.8));
  assert.equal(tie.g.winner, 1);
  assert.deepEqual(tie.result.sudden, [[3, 17]]);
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

test("every ranked opponent plays abilities and the roster uses all twelve", () => {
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
      for (const id of Object.keys(b.g.readyAt[1])) {
        used.add(id);
        played.add(id);
      }
    }
    assert.ok(played.size >= 2, bot.name);
  }
  assert.equal(used.size, 12);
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
  const act = (input) =>
    play({ phase: g.phase, round: g.round, step: g.step, ...input });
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
  assert.deepEqual(
    g.players.map((p) => p.total),
    [5, 7],
  );
  act({ cast: "reinforce", target: null });
  assert.deepEqual(
    board.result.players.map((p) => p.total),
    [9, 7],
  );
  assert.equal(board.result.winner, 0);

  act({ pass: true });
  act({ add: [20], pay: 10 });
  act({ add: [4], pay: 2 });
  act({ cast: "fortune", target: 0 });
  act({ pass: true });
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
  assert.deepEqual(b.g.readyAt[0], {});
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
  use(b, 0, "stakes");
  hands(b, [4], [6]);
  assert.equal(b.g.r.cost[6], 6);
  const snapshot = view(b.g, 0);
  snapshot.self.gold = 5;
  assert.deepEqual(targets(snapshot, "reinforce"), []);
  snapshot.self.gold = 6;
  assert.deepEqual(targets(snapshot, "reinforce"), [null]);
  const pot = b.g.pot;
  use(b, 0, "reinforce");
  assert.equal(b.g.pot, pot + 6);
  pass(b, 1);
  pass(b, 0);
  assert.equal(b.result.players[0].reinforcementFee, 6);
});

import { powers } from "./abilities.js";

test("all 220 distinct loadouts lock, remain public and reset", () => {
  const ids = Object.keys(powers);
  const sets = new Set();
  for (const [i, a] of ids.entries())
    for (const [j, b] of ids.entries()) {
      if (j <= i) continue;
      for (const c of ids.slice(j + 1)) {
        const deck = [a, b, c];
        const game = start(deck, deck);
        assert.deepEqual(view(game.g, 1).cards, [deck, deck]);
        assert.deepEqual(game.g.readyAt, [{}, {}]);
        sets.add(deck.join(","));
      }
    }
  assert.equal(sets.size, 220);
});

test("Resurrection on a rival enables Challenger, with one debit and no secret leak", () => {
  const b = draft();
  b.g.players[1].cd[20] = 3;
  send(b, 0, { cards: ["resurrection", "challenger", "divine"] });
  send(b, 1, { cards: post });
  assert.throws(() => use(b, 0, "challenger", 20));
  use(b, 0, "resurrection", -20);
  assert.equal(b.g.pot, 0);
  use(b, 0, "challenger", 20);
  assert.equal(b.g.pot, 20);
  assert.deepEqual(
    b.g.players.map((p) => p.gold),
    [40, 40],
  );
  assert.throws(() => send(b, 0, { add: [20], pay: 10 }));
  send(b, 0, { add: [4], pay: 2 });
  assert.deepEqual(view(b.g, 1).forced, [20]);
  assert.equal(view(b.g, 1).other.dice, undefined);
  send(b, 1, { add: [], pay: 0 });
  assert.equal(b.g.pot, 22);
  assert.deepEqual(
    b.g.players.map((p) => p.initial),
    [12, 10],
  );
});

test("Banish can be nullified or resurrected, otherwise the last affordable die ends play", () => {
  const attacking = ["banish", "fortune", "divine"];
  const duel = (defender) =>
    start(attacking, defender, { ...defaults, start: 2 });
  const b = duel(post);
  use(b, 0, "banish", -4);
  assert.equal(b.g.winner, 0);
  assert.ok(b.result.beforeSummon);
  assert.equal(b.g.pot, 0);
  const n = duel(["nullify", "divine", "freeze"]);
  use(n, 0, "banish", -4);
  assert.equal(n.g.players[1].cd[4], undefined);
  use(n, 1, "nullify");
  assert.equal(n.g.phase, "summon");
  const r = duel(pre);
  use(r, 0, "banish", -4);
  assert.equal(r.g.players[1].cd[4], 3);
  assert.equal(r.g.phase, "setup");
  use(r, 1, "resurrection", 4);
  assert.equal(r.g.phase, "summon");
  assert.equal(r.g.winner, null);
  const decline = duel(pre);
  use(decline, 0, "banish", -4);
  pass(decline, 1);
  assert.equal(decline.g.winner, 0);
});

test("Banish rejects self-targeting for either seat without spending the card", () => {
  const deck = ["banish", "fortune", "freeze"];
  const b = start(deck, deck);
  for (const seat of [0, 1]) {
    assert.deepEqual(targets(view(b.g, seat), "banish"), [-4,-6,-8,-10,-12,-20]);
    const before = structuredClone(b);
    assert.throws(() => use(b, seat, "banish", 20), /Invalid ability or target/);
    assert.deepEqual(b, before);
    use(b, seat, "banish", -20);
    assert.equal(b.g.players[1-seat].cd[20], 3);
  }
});

test("Banish blocks the current and next two rounds, cannot stack", () => {
  const b = start(
    ["banish", "freeze", "reinforce"],
    ["banish", "divine", "reinforce"],
  );
  use(b, 0, "banish", -8);
  b.g.players[0].cd[12] = 1;
  assert.throws(() => use(b, 1, "banish", -12), /Invalid ability or target/);
  pass(b, 1);
  for (let remaining = 3; remaining; remaining--) {
    if (b.g.phase === "setup") pass(b, 1);
    assert.equal(b.g.players[1].cd[8], remaining);
    assert.throws(() => send(b, 1, { add: [8], pay: 4 }));
    hands(b, [4], [4]);
    while (b.g.phase === "post") pass(b, b.pending[0] ? 1 : 0);
  }
  assert.equal(b.g.players[1].cd[8], 0);
});

test("High Stakes plus All In and Challenger uses exact prices, including hidden credit", () => {
  const b = start(["challenger", "allin", "stakes"], post);
  use(b, 0, "stakes");
  use(b, 0, "allin");
  use(b, 0, "challenger", 12);
  assert.equal(b.g.pot, 24);
  assert.deepEqual(
    b.g.players.map((p) => p.initial),
    [12, 12],
  );
  send(b, 0, { add: [], pay: 12 });
  send(b, 1, { add: [4, 6], pay: 10 });
  assert.throws(() => send(b, 0, { add: [], pay: 0 }), /All In/);
  assert.throws(() => send(b, 0, { add: [4], pay: 0 }), /All In/);
  send(b, 0, { add: [4, 8], pay: 0 });
  assert.equal(b.g.players[0].credit, 0);
  pass(b, 1);
  assert.equal(b.result.gross, 46);
  assert.equal(b.g.allIn, false);
  assert.equal(b.g.stakes, false);
  assert.deepEqual(b.g.forced, []);
});

test("both Freeze cards can reserve distinct dice on the same side and hold both rolls", () => {
  const b = start(post, post);
  hands(b, [12, 20], [4], sequence(0.95, 0.05, 0));
  use(b, 0, "freeze", -1);
  assert.throws(() => use(b, 1, "freeze", 0));
  use(b, 1, "freeze", 1);
  pass(b, 0);
  pass(b, 1);
  assert.equal(b.g.pot, 16);
  assert.deepEqual(b.g.players[0].dice, [12, 20]);
  hands(b, [], [4]);
  assert.deepEqual(b.g.players[0].rolls, [12, 2]);
  pass(b, 1);
  pass(b, 0);
  assert.equal(b.result.players[0].refund, 6);
  assert.equal(b.g.players[0].cd[12], 2);
  assert.equal(b.g.players[0].cd[20], 3);
});

test("Sacrifice uses size, cancels frozen reserves and prevents refunds for removed dice", () => {
  const b = start(["sacrifice", "divine", "reinforce"], post);
  hands(b, [12, 4], [10, 20], sequence(0.1, 0.5, 0.85, 0));
  use(b, 0, "divine", 0);
  use(b, 1, "freeze", -1);
  assert.throws(() => use(b, 0, "sacrifice", "0:1"));
  use(b, 0, "sacrifice", "0:0");
  assert.deepEqual(
    b.g.players.map((p) => p.total),
    [3, 1],
  );
  assert.throws(() => use(b, 1, "divine", 0));
  pass(b, 1);
  pass(b, 0);
  assert.equal(b.result.reserve, 0);
  assert.equal(b.result.award, 23);
  assert.equal(b.result.players[0].refund, 0);
  assert.equal(b.g.players[0].cd[12], 2);
  assert.equal(b.g.players[1].cd[10], 1);
});

test("Divine refunds a doubled bonus D6 once even on a critical", () => {
  const b = start(["stakes", "divine", "reinforce"], post);
  use(b, 0, "stakes");
  hands(b, [4], [4]);
  use(b, 0, "reinforce", null, () => 0.99);
  pass(b, 1);
  use(b, 0, "divine", 1);
  pass(b, 1);
  assert.deepEqual(b.result.players[0].refunds, [0, 6]);
});

test("Nullify cancels new cards before dice, gold or future effects change", () => {
  const counters = ["nullify", "divine", "freeze"];
  const b = start(["challenger", "allin", "sacrifice"], counters);
  use(b, 0, "challenger", 20);
  assert.equal(b.g.pot, 0);
  assert.deepEqual(b.g.players[0].dice, []);
  use(b, 1, "nullify");
  assert.equal(b.g.pot, 0);
  assert.equal(b.g.phase, "setup");
  for (const id of ["allin", "sacrifice"]) {
    const duel = start(["sacrifice", "allin", "divine"], counters);
    if (id === "sacrifice") {
      pass(duel, 0);
      hands(duel, [12], [10], sequence(0.1, 0.8));
      pass(duel, 0);
    }
    const before = structuredClone(duel.g.players);
    use(duel, 0, id, id === "sacrifice" ? "0:0" : null);
    assert.equal(duel.result, null);
    assert.deepEqual(duel.g.players, before);
    use(duel, 1, "nullify");
    assert.deepEqual(duel.g.players, before);
    assert.ok(!duel.g.allIn);
    assert.throws(() => use(duel, 0, id));
  }
});

test("All In counts a free frozen slot and allows a hold when no die is affordable", () => {
  const b = start(["freeze", "allin", "divine"], post, {
    ...defaults,
    start: 10,
  });
  pass(b, 0);
  hands(b, [8], [8]);
  pass(b, 0);
  use(b, 0, "freeze", -1);
  pass(b, 1);
  pass(b, 0);
  use(b, 0, "allin");
  send(b, 0, { add: [10], pay: 5 });
  send(b, 1, { add: [12], pay: 6 });
  for (const i of [0, 1]) send(b, i, { add: [], pay: 0 });
  assert.equal(b.g.phase, "post");
  assert.deepEqual(b.g.players[0].dice, [8, 10]);
  assert.equal(b.g.players[0].gold, 1);
  assert.equal(b.g.players[1].gold, 0);
});

test("a cancelled card and Nullify return after ten complete rounds, including across reloads", () => {
  let b = start(pre, ["nullify", "resurrection", "divine"], { ...defaults, start: 200 });
  for (let round = 1; round <= 12; round++) {
    assert.equal(b.g.round, round);
    hands(b, [4], [4]);
    assert.equal(b.g.phase, "pre");
    for (const seat of [0, 1]) {
      const snapshot = visible({board: b, seat});
      for (const other of [false, true]) {
        const html = belt(snapshot, other);
        if (round === 1 || round === 12) assert.doesNotMatch(html, /rounds? left/);
        else assert.ok(html.includes(round === 11 ? "1 round left" : (12-round) + " rounds left"));
      }
    }
    if (round === 1 || round === 12) {
      use(b, 0, "fortune", 0);
      assert.equal(b.g.phase, "react");
      b = JSON.parse(JSON.stringify(b));
      use(b, 1, "nullify");
      for (const seat of [0, 1]) {
        const publicState = visible({ board: b, seat });
        assert.deepEqual(publicState.readyAt, [
          { fortune: round + 11 },
          { nullify: round + 11 },
        ]);
      }
    }
    assert.throws(() => use(b, 0, "fortune", 0));
    assert.deepEqual(targets(view(b.g, 0), "sabotage"), [null]);
    pass(b, 0);
    pass(b, 1);
  }
  assert.deepEqual(draft().g.readyAt, [{}, {}]);
});

test("a post-roll cooldown starts on cast, independently for each player", () => {
  const b = start(post, post);
  hands(b, [4], [4]);
  use(b, 0, "reinforce");
  assert.deepEqual(targets(view(b.g, 1), "reinforce"), [null]);
  pass(b, 1);
  assert.throws(() => use(b, 0, "reinforce"));
  pass(b, 0);
  hands(b, [4], [4]);
  use(b, 1, "reinforce");
  assert.deepEqual(b.g.readyAt, [{ reinforce: 12 }, { reinforce: 13 }]);
});

test("High Stakes reprices a prior Challenger once and stops after setup", () => {
  const b = start(["challenger", "stakes", "divine"], post);
  use(b, 0, "challenger", 20);
  assert.equal(b.g.pot, 20);
  use(b, 0, "stakes");
  assert.equal(b.g.pot, 40);
  assert.deepEqual(b.g.players.map(p => p.initial), [20, 20]);
  const poor = start(["challenger", "stakes", "divine"], post, { ...defaults, start: 12 });
  use(poor, 0, "challenger", 20);
  assert.equal(poor.g.phase, "summon");
  assert.throws(() => use(poor, 0, "stakes"));
  assert.equal(poor.g.pot, 20);
});

test("High Stakes can be nullified before any prices change", () => {
  const b = start(["stakes", "fortune", "divine"], ["nullify", "freeze", "divine"]);
  use(b, 0, "stakes");
  assert.equal(b.g.r.cost[12], 6);
  use(b, 1, "nullify");
  assert.equal(b.g.phase, "summon");
  assert.equal(b.g.r.cost[12], 6);
});

const flexible = ["resurrection", "allin", "stakes"];
test("All In and Resurrection work through pre-roll, never post-roll", () => {
  for (const phase of ["setup", "summon", "raise", "pre", "post"]) {
    const b = start(flexible, post, { ...defaults, roundLimit: 1 });
    b.g.players[1].cd[20] = 2;
    if (phase !== "setup") pass(b, 0);
    if (["raise","pre","post"].includes(phase))
      for (const i of [0,1]) send(b,i,{add:[4],pay:2});
    if (["pre","post"].includes(phase))
      for (const i of [0,1]) send(b,i,{add:[],pay:0});
    if (phase === "post") pass(b,0);
    assert.equal(b.g.phase, phase);
    const s = view(b.g,0);
    assert.deepEqual(targets(s,"stakes"),phase === "setup" ? [null] : []);
    assert.deepEqual(targets(s,"resurrection"),phase === "post" ? [] : [-20]);
    assert.deepEqual(targets(s,"allin"),phase === "post" ? [] : [null]);
    if (phase !== "post") {
      const pot = b.g.pot;
      use(b,0,"resurrection",-20);
      assert.equal(b.g.players[1].cd[20],0);
      assert.equal(b.g.pot,pot);
      use(b,0,"allin");
      assert.ok(b.g.allIn);
    }
  }
});

test("late All In keeps locked dice and uses credit before charging gold", () => {
  const b = start(flexible, post);
  pass(b,0);
  send(b,0,{add:[4],pay:12});
  send(b,1,{add:[4,6,8],pay:9});
  send(b,0,{add:[6],pay:0});
  assert.equal(b.g.phase,"pre");
  use(b,0,"allin");
  assert.equal(b.g.phase,"raise");
  assert.ok(b.pending[1]);
  assert.equal(b.g.players[0].rolls,undefined);
  assert.throws(()=>send(b,0,{add:[],pay:0}),/All In/);
  assert.throws(()=>send(b,0,{add:[4],pay:0}),/unavailable/);
  send(b,0,{add:[20],pay:3});
  assert.equal(b.g.phase,"post");
  assert.deepEqual(b.g.players[0].dice,[4,6,20]);
  assert.equal(b.g.pot,24);
  assert.equal(b.g.players[0].raise,3);
});

test("All In during a private raise preserves the rival's submitted dice across a reaction", () => {
  const b = start(flexible, ["nullify","divine","freeze"]);
  pass(b,0);
  for (const i of [0,1]) send(b,i,{add:[4],pay:2});
  send(b,1,{add:[6],pay:3});
  use(b,0,"allin");
  assert.equal(b.g.phase,"react");
  assert.equal(visible({board:b,seat:0}).reaction.saved,undefined);
  pass(b,1);
  assert.equal(visible({board:b,seat:0}).other.dice,undefined);
  send(b,0,{add:[6,8],pay:7});
  assert.deepEqual(b.g.players[1].dice,[4,6]);
  assert.ok(b.g.filling);
  send(b,1,{add:[8],pay:4});
  assert.equal(b.g.pot,18);
  assert.equal(b.g.phase,"post");
});

test("pre-roll Resurrection under All In reopens only newly affordable slots", () => {
  const b = start(flexible, post);
  b.g.players[0].cd[6] = 1;
  b.g.players[0].gold = 5;
  b.g.players[1].gold = 95;
  use(b,0,"allin");
  pass(b,0);
  send(b,0,{add:[4],pay:2});
  send(b,1,{add:[4,6,8],pay:9});
  send(b,0,{add:[],pay:0});
  use(b,0,"resurrection",6);
  assert.equal(b.g.phase,"raise");
  send(b,0,{add:[6],pay:3});
  assert.equal(b.g.phase,"post");
  assert.equal(b.g.players[0].gold,0);
});

test("a passed player sees the bonus roll and can respond before payout, even after reload", () => {
  const b = start(post, post);
  hands(b, [8], [6], sequence(0.6, 0.2));
  const stalePass = { phase: "post", step: b.g.step, round: 1, pass: true };
  pass(b, 0);
  use(b, 1, "reinforce", null, () => 0.7);
  const saved = JSON.parse(JSON.stringify(b));
  const s = visible({ board: saved, seat: 0 });
  assert.equal(s.phase, "post");
  assert.equal(s.waiting, false);
  assert.equal(s.result, null);
  assert.equal(s.other.rolls[s.other.bonus], 5);
  assert.equal(s.other.total, 7);
  assert.deepEqual(targets(s, "reinforce"), [null]);
  assert.deepEqual(targets(s, "divine"), [0]);
  assert.throws(() => move(saved, 0, stalePass), /window changed/);
  use(saved, 0, "reinforce", null, () => 0.5);
  assert.equal(saved.g.players[0].total, 9);
  pass(saved, 1);
  pass(saved, 0);
  assert.equal(saved.result.winner, 0);
  assert.equal(saved.result.gross, 13);
});

test("a cancelled Reinforcement does not roll or reopen an earlier pass", () => {
  const b = start(["divine","nullify","freeze"], ["reinforce","fortune","sabotage"]);
  hands(b, [6], [6]);
  pass(b, 1);
  pass(b, 0);
  use(b, 1, "reinforce");
  assert.equal(b.g.phase, "react");
  use(b, 0, "nullify");
  assert.equal(b.result.gross, 6);
  assert.equal(b.result.players[1].bonus, undefined);
  assert.equal(b.result.events.at(-2).cancelled, true);
});
