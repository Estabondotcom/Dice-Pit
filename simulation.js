import { game, commit, next, view } from "./engine.js";
import { dice } from "./config.js";
import { choose, observe } from "./ai.js";
export function simulate(
  { r, count, limit, ais, rng = Math.random },
  progress = () => {},
) {
  const wins = [0, 0],
    lengths = [],
    usage = ais.map(() => Object.fromEntries(dice.map((d) => [d, 0])));
  let rounds = 0,
    ties = 0,
    carries = 0,
    peak = 0,
    paid = 0,
    extra = 0,
    refund = 0,
    blocked = 0,
    sudden = 0;
  for (let k = 0; k < count; k++) {
    const g = game(r),
      models = [{}, {}];
    while (true) {
      const actions = () =>
        ais.map((name, i) => choose(name, view(g, i), models[i], rng));
      commit(g, "summon", actions(), rng);
      const h = commit(g, "raise", actions(), rng);
      rounds++;
      ties += Number(h.players[0].total === h.players[1].total);
      carries += Number(h.carry > 0 && h.gameWinner === null);
      peak = Math.max(peak, h.gross);
      sudden += Number(h.sudden.length > 0);
      h.players.forEach((p, i) => {
        observe(models[1 - i], p, r);
        paid += p.initial + p.raise;
        extra += p.credit;
        refund += p.refund;
        blocked += Number(p.blocked);
        for (const d of p.dice) usage[i][d]++;
      });
      if (g.winner !== null) {
        wins[g.winner]++;
        lengths.push(g.round);
        break;
      }
      if (g.round === limit) break;
      next(g);
    }
    if (k % Math.max(1, Math.floor(count / 100)) === 0) progress(k + 1);
  }
  lengths.sort((a, b) => a - b);
  const n = lengths.length,
    mid = Math.floor(n / 2);
  const fmt = (x) => x.toFixed(2),
    pct = (x, y) => (y ? fmt((100 * x) / y) + "%" : "—");
  const rows = [
    ["Games", count],
    ["Unfinished", count - n],
    ["Simulation cutoff", limit],
    ["Round limit", r.roundLimit || "Off"],
    ["Rounds played", rounds],
  ];
  ais.forEach((a, i) => {
    const title = "P" + (i + 1) + " " + a;
    rows.push(
      [title + " wins", wins[i]],
      [title + " win rate (finished)", pct(wins[i], n)],
    );
    for (const d of dice)
      rows.push([title + " D" + d + " / rounds", pct(usage[i][d], rounds)]);
  });
  return rows.concat([
    [
      "Mean rounds (finished)",
      n ? fmt(lengths.reduce((a, b) => a + b, 0) / n) : "—",
    ],
    [
      "Median rounds (finished)",
      n ? (lengths[mid] + lengths[Math.floor((n - 1) / 2)]) / 2 : "—",
    ],
    ["Total committed / round", fmt(paid / rounds)],
    ["Refunds / player-round", fmt(refund / rounds)],
    ["Unused overpay / player-round", fmt(extra / rounds)],
    ["Tied rolls", pct(ties, rounds)],
    ["Carryovers", pct(carries, rounds)],
    ["Largest pot", peak],
    ["Cooldown eliminations", blocked],
    ["Sudden death / games", pct(sudden, count)],
    ["Starting gold", r.start],
    ["Costs D4–D20", dice.map((d) => r.cost[d]).join(" / ")],
    ["Dice limit", r.max],
    ["Cooldown D4–D20", dice.map((d) => r.delay[d]).join(" / ")],
    ["Refund multiplier", r.mult],
    ["Overpay allowed", r.extra],
    ["Carry allowed", r.carry],
  ]);
}
