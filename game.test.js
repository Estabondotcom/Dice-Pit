import test from "node:test";
import assert from "node:assert/strict";
import { game, commit, next, view } from "./engine.js";
import { defaults, dice, price } from "./config.js";
const a = (add = [], pay = price(defaults, add)) => ({ add, pay });
const both = (x) => [x, x];
const start = (g, x, y = x) => commit(g, "summon", [x, y]);
const end = (g, seq = [], actions = both(a())) =>
  commit(g, "raise", actions, () => seq.shift() ?? 0);
test("costs and illegal choices are atomic", () => {
  const g = game();
  assert.deepEqual(
    dice.map((d) => g.r.cost[d]),
    [2, 3, 4, 5, 6, 10],
  );
  for (const x of [
    a(),
    a([4, 4]),
    a([4, 6, 8, 10]),
    a([20], 9),
    a([4], 101),
    a([4], 2.1),
    a([3], 4),
  ])
    assert.throws(() => start(g, a([4]), x));
  assert.equal(g.pot, 0);
});
test("bluff, hidden credit, locked selection and single settlement", () => {
  const g = game();
  start(g, a([4], 12), a([20, 4]));
  assert.deepEqual(view(g, 1).other, { gold: defaults.start - 12, initial: 12, cd: {} });
  assert.equal(g.players[0].credit, 10);
  for (const x of [a([4]), a([], -1), a([6, 8, 10])])
    assert.throws(() => end(g, [], [x, a()]));
  const h = end(g, [0, 0.9, 0, 0], [a([20], 0), a([], 4)]);
  assert.deepEqual(h.players[0].dice, [4, 20]);
  assert.equal(h.players[1].credit, 4);
  assert.equal(h.winner, 0);
  assert.equal(h.players[0].gold, defaults.start + 16);
  assert.throws(() => end(g));
});
test("all maxima pay standard costs before award", () => {
  const g = game();
  start(g, a([4, 6, 8], 20), a([10, 12, 20]));
  const h = end(g, Array(6).fill(0.999));
  assert.deepEqual(
    h.players.map((p) => p.refund),
    [9, 21],
  );
  assert.equal(h.award, 11);
  assert.equal(h.players[1].gold, defaults.start + 11);
});
test("consecutive ties and cooldown expiry", () => {
  const g = game({ ...defaults, delay: original });
  start(g, a([4]));
  end(g);
  next(g);
  assert.throws(() => start(g, a([4])));
  start(g, a([6]));
  end(g);
  next(g);
  assert.equal(g.pot, 10);
  start(g, a([4]));
  assert.equal(end(g, [0.5, 0]).award, 14);
});
test("all in survives until resolution, simultaneous bankruptcy and repeated sudden death", () => {
  const g = game({ ...defaults, start: 2 });
  start(g, a([4]));
  assert.equal(g.winner, null);
  const h = end(g, [0, 0, 0.2, 0.2, 0, 0.999]);
  assert.equal(h.sudden.length, 2);
  assert.equal(g.winner, 1);
  assert.equal(g.pot, 4);
});
test("eliminated with four gold", () => {
  const g = game({ ...defaults, delay: original, start: 13 });
  start(g, a([4, 6, 8]), a([20]));
  assert.ok(end(g, [0, 0, 0, 0.8]).players[0].blocked);
  assert.equal(g.winner, 1);
});
test("experimental pot cap and free runoff", () => {
  const g = game({ ...defaults, mult: 20, carry: false, extra: false });
  assert.throws(() => start(g, a([4], 3)));
  start(g, a([4]));
  const h = end(g, [0.99, 0.99, 0, 0.9]);
  assert.equal(h.winner, 1);
  assert.equal(h.players[0].gold, defaults.start);
});
import { choose, observe } from "./ai.js";
import { names } from "./config.js";
test("public view identical for different hidden hands and credit", () => {
  const x = game(),
    y = game();
  start(x, a([4], 12), a([6]));
  start(y, a([20, 4]), a([6]));
  assert.deepEqual(view(x, 1), view(y, 1));
  for (const n of names)
    assert.deepEqual(
      choose(n, view(x, 1), {}, () => 0.3),
      choose(n, view(y, 1), {}, () => 0.3),
    );
});
test("all AI pairings conserve gold and obey validation", () => {
  let seed = 41;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of names)
    for (const b of names) {
      const g = game(),
        models = [{}, {}];
      while (g.round <= 80) {
        for (const stage of ["summon", "raise"]) {
          commit(
            g,
            stage,
            [n, b].map((x, i) => choose(x, view(g, i), models[i], rng)),
            rng,
          );
          assert.equal(g.pot + g.players[0].gold + g.players[1].gold, 2 * defaults.start);
        }
        models.forEach((m, i) => observe(m, g.players[1 - i], g.r));
        if (g.winner !== null) break;
        next(g);
      }
    }
});
import { simulate } from "./simulation.js";
test("roll limits never invent a winner", () => {
  const rows = Object.fromEntries(
    simulate({
      ais: ["Tactical", "Adaptive"],
      r: defaults,
      count: 100,
      limit: 1,
    }),
  );
  assert.equal(rows.Unfinished, 100);
  assert.equal(rows["P1 Tactical wins"], 0);
});
test("critical tie refunds before carrying excess, resets credit", () => {
  const g = game();
  start(g, a([4], 9), a([4]));
  const h = end(g, [0.99, 0.99]);
  assert.equal(h.carry, 7);
  next(g);
  assert.equal(g.players[0].credit, 0);
  assert.throws(() => start(g, a([6], 0)));
});
test("normal bankruptcy and elimination with no emergency die", () => {
  const g = game({ ...defaults, start: 10 });
  start(g, a([20]), a([6]));
  end(g, [0, 0.5]);
  assert.equal(g.players[0].gold, 0);
  assert.equal(g.winner, 1);
  assert.throws(() => next(g));
});
test("multi-round cooldowns with custom prices", () => {
  const g = game({
    ...defaults,
    delay: { ...defaults.delay, 4: 2 },
    cost: { ...defaults.cost, 4: 7 },
  });
  assert.throws(() => start(g, a([4])));
  start(g, a([4], 7));
  end(g);
  next(g);
  for (const d of [6, 8]) {
    assert.throws(() => start(g, a([4], 7)));
    start(g, a([d]));
    end(g);
    next(g);
  }
  start(g, a([4], 7));
});
import { original, strategies } from "./config.js";
test("graduated recovery after critical ties and consecutive small hands", () => {
  const g = game();
  start(g, a([10, 12, 20]));
  end(g, Array(6).fill(0.999));
  for (let round = 2; round <= 5; round++) {
    next(g);
    for (const [i, d] of dice.entries()) {
      const remaining = Math.max(0, [2, 2, 2, 3, 4, 5][i] - round);
      assert.equal(view(g, 1).other.cd[d], remaining);
      if (remaining) assert.throws(() => start(g, a([d])));
      else start(structuredClone(g), a([d]));
    }
    start(g, a([4, 6, 8]));
    end(g);
  }
});
test("both sides cool down after decisive round and two gold survives", () => {
  const g = game({ ...defaults, start: 12 });
  start(g, a([20]), a([12]));
  end(g, [0, 0.6]);
  assert.equal(g.winner, null);
  next(g);
  assert.equal(g.players[1].cd[12], 2);
  assert.equal(g.players[0].cd[20], 3);
  start(g, a([4]));
  assert.throws(() => end(g, [], [a(), a([12])]));
});
test("invalid cooldown rejected", () => {
  for (const v of [-1, 1.2, undefined, 101])
    assert.throws(() =>
      game({ ...defaults, delay: { ...defaults.delay, 4: v } }),
    );
});
import { repeating } from "./ai.js";
test("detect alternating and repeated public hands", () => {
  assert.equal(repeating(["10-12-20", "4", "10-12-20", "4"]), "10-12-20");
  assert.equal(repeating(["4", "4"]), "4");
  assert.equal(repeating(["4", "6", "8"]), undefined);
});
test("simulation uses same recovery as play for both presets", () => {
  for (const delay of [original, defaults.delay]) {
    const r = { ...defaults, delay, start: 500 };
    const g = game(r);
    const uses = Object.fromEntries(dice.map((d) => [d, 0]));
    for (let i = 0; i < 12; i++) {
      const hand = choose("Strongest", view(g, 0));
      for (const d of hand.add) uses[d]++;
      start(g, hand);
      end(g);
      next(g);
    }
    const rows = Object.fromEntries(
      simulate({
        r,
        count: 1,
        ais: ["Strongest", "Strongest"],
        limit: 12,
        rng: () => 0,
      }),
    );
    assert.equal(rows.Unfinished, 1);
    for (const d of dice)
      assert.equal(
        rows["P1 Strongest D" + d + " / rounds"],
        ((100 * uses[d]) / 12).toFixed(2) + "%",
      );
    assert.equal(uses[20], delay === original ? 6 : 3);
  }
});
test("all benchmark strategies handle small bankroll and only one available die", () => {
  const g = game({ ...defaults, start: 2 });
  for (const strategy of strategies)
    assert.deepEqual(choose(strategy, view(g, 1)), a([4]));
});
test("net gold matches balance changes after raises, refunds and carryover", () => {
  const g = game();
  start(g, a([4]));
  const tie = end(g);
  assert.deepEqual(tie.players.map(p => p.net), [-2, -2]);
  next(g);
  start(g, a([6], 5), a([4], 7));
  const result = end(g, [.99, .99], [a([], 3), a([], 1)]);
  assert.equal(result.award, 15);
  assert.deepEqual(result.players.map(p => p.net), [10, -6]);
  for (const p of result.players) assert.equal(p.net, p.gold - (defaults.start - 2));
});
test("new games start with 50 gold each and allow custom balances", () => {
  assert.deepEqual(game().players.map((p) => p.gold), [50, 50]);
  assert.deepEqual(game({ ...defaults, start: 100 }).players.map((p) => p.gold), [100, 100]);
});
test("default limit resolves after round 100 with repeated free D20 tiebreaks", () => {
  const g = game();
  for (let round = 1; round < 100; round++) {
    start(g, a([4]));
    end(g, [.99, .99]);
    next(g);
  }
  start(g, a([4]));
  const h = end(g, [0, 0, .2, .2, 0, .99]);
  assert.equal(h.atLimit, true);
  assert.deepEqual(h.tiebreak, [[5,5],[1,20]]);
  assert.equal(g.winner, 1);
  assert.equal(g.pot, 4);
  assert.deepEqual(g.players.map(p => p.gold), [48,48]);
  assert.throws(() => next(g));
});
test("final gold decides after refunds even if the last round ties", () => {
  const g = game({...defaults, roundLimit: 1});
  start(g, a([4]), a([6]));
  const h = end(g, [.99, .6]);
  assert.equal(h.winner, null);
  assert.equal(h.gameWinner, 0);
  assert.equal(g.pot, 3);
});
test("limit can be disabled and invalid settings are rejected", () => {
  for (const roundLimit of [-1, 1.5, 10001]) assert.throws(() => game({...defaults, roundLimit}));
  const g = game({...defaults, roundLimit: 0});
  for (let i=0;i<101;i++) {
    start(g, a([4]));
    end(g,[.99,.99]);
    next(g);
  }
  assert.equal(g.round,102);
});
test("match limit takes precedence over simultaneous simulation cutoff", () => {
  const rows = Object.fromEntries(simulate({r:{...defaults,roundLimit:1},count:5,limit:1,ais:["Strongest","Adaptive"]}));
  assert.equal(rows.Unfinished,0);
  assert.equal(rows["Rounds played"],5);
});

import { die } from "./art.js";
test("each die shows its size before rolling and one actual value after rolling", () => {
  for (const d of dice) {
    assert.match(die(d), new RegExp(">" + d + "</text>"));
    for (let value = 1; value <= d; value++) {
      const labels = [...die(d, value).matchAll(/<text[^>]*>(.*?)<\/text>/g)];
      assert.deepEqual(
        labels.map((m) => Number(m[1])),
        [value],
      );
    }
  }
});

import { dieStatus } from "./rack.js";
test("affordability includes selections and raise credit without disabling deselection", () => {
  const p = game({ ...defaults, start: 10 }).players[0];
  const status = (d, selected = []) => dieStatus(defaults, p, d, selected, false, true);
  assert.equal(status(20).disabled, false);
  assert.equal(status(20, [4]).css, "costly");
  assert.equal(status(20, [4]).disabled, true);
  assert.equal(status(4, [4, 12]).disabled, false);
  p.gold = 0;
  p.credit = 10;
  assert.equal(status(20).disabled, false);
  assert.equal(status(20, [6]).disabled, true);
  p.cd[20] = 1;
  assert.equal(status(20, [6]).css, "cool");
  assert.equal(dieStatus(defaults, p, 4, [], true, true).css, "locked");
  assert.equal(dieStatus(defaults, { cd: {} }, 4, [4], false, false).css, "");
});
