import { game, commit, next, view } from "./engine.js?v=23";
import { draft, loadout, move, strategy } from "./abilities.js?v=25";
import { dice } from "./config.js";
import { choose, observe } from "./ai.js";
export function simulate(
  { r, count, limit, ais, abilities = false, rng = Math.random },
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
    const board = abilities ? draft(r) : null;
    const g = board?.g ?? game(r),
      models = [{}, {}];
    if (board)
      ais.forEach((name, i) =>
        move(
          board,
          i,
          { phase: "draft", round: 1, cards: loadout(name, rng) },
          rng,
        ),
      );
    while (true) {
      let h;
      if (board) {
        const previous = board.result;
        while (board.result === previous) {
          const i = board.pending[0] ? 1 : 0;
          const s = view(g, i);
          const card = strategy(s, ais[i]);
          const action =
            card.cast || !["summon", "raise"].includes(s.phase)
              ? card
              : choose(ais[i], s, models[i], rng);
          move(
            board,
            i,
            { ...action, phase: g.phase, round: g.round, step: g.step },
            rng,
          );
        }
        h = board.result;
      } else {
        const actions = () =>
          ais.map((name, i) => choose(name, view(g, i), models[i], rng));
        commit(g, "summon", actions(), rng);
        h = commit(g, "raise", actions(), rng);
      }
      rounds++;
      ties += Number(!h.beforeSummon && h.players[0].total === h.players[1].total);
      carries += Number(h.carry > 0 && h.gameWinner === null);
      peak = Math.max(peak, h.gross);
      sudden += Number(h.sudden.length > 0);
      h.players.forEach((p, i) => {
        observe(models[1 - i], p, r);
        paid += p.initial + p.raise + (p.reinforcementFee ?? 0);
        extra += p.credit;
        refund += p.refund;
        blocked += Number(p.blocked);
        for (const d of new Set(p.dice)) usage[i][d]++;
      });
      if (g.winner !== null) {
        wins[g.winner]++;
        lengths.push(g.round);
        break;
      }
      if (h.round === limit) break;
      if (!board) next(g);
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
    ["Abilities", abilities ? "On" : "Off"],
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
