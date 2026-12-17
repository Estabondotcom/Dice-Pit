import { dice, defaults, sum, price, check, validate } from "./config.js";
const pair = (fn) => [fn(0), fn(1)];
const blank = () => ({ dice: [], initial: 0, raise: 0, credit: 0 });
export function game(r = defaults) {
  validate(r);
  return {
    r: structuredClone(r),
    round: 1,
    phase: "summon",
    pot: 0,
    winner: null,
    players: pair(() => ({ gold: r.start, cd: {}, ...blank() })),
  };
}
export function view(g, i) {
  const { r, round, phase, pot, players } = g;
  const { gold, cd, initial } = players[1 - i];
  return structuredClone({
    r,
    round,
    phase,
    pot,
    self: players[i],
    other: { gold, cd, initial },
  });
}
export function minimum(r, p, a) {
  return Math.max(0, price(r, a) - p.credit);
}
export function validateAction({ r, phase }, p, { add, pay }) {
  check(
    Array.isArray(add) && (phase === "raise" || add.length),
    "Select at least one die.",
  );
  check(add.length + p.dice.length <= r.max, "Too many dice.");
  check(
    add.every((d) => dice.includes(d) && !p.cd[d]) &&
      new Set([...p.dice, ...add]).size === p.dice.length + add.length,
    "Die unavailable or already committed.",
  );
  const min = minimum(r, p, add);
  const max = phase === "summon" && r.extra ? p.gold : min;
  check(
    Number.isInteger(pay) &&
      pay >= min &&
      pay <= p.gold && pay <= max,
    phase === "raise" ? "Pay exactly the cost left after credit." :
      "Enter whole gold from " + min + " to " + max + ".",
  );
}
export function commit(g, phase, actions, rng = Math.random) {
  check(
    ["summon", "raise"].includes(phase) && g.phase === phase,
    "Stage closed.",
  );
  const { players, r } = g;
  players.forEach((p, i) => validateAction(g, p, actions[i]));
  players.forEach((p, i) => {
    const { add, pay } = actions[i];
    p.dice.push(...add);
    p.credit += pay - price(r, add);
    p[phase === "raise" ? "raise" : "initial"] = pay;
    p.gold -= pay;
    g.pot += pay;
  });
  if (phase === "summon") {
    g.phase = "raise";
    return;
  }
  return settle(g, rng);
}
function settle(g, rng) {
  const { players, r, round } = g;
  const roll = (d) => 1 + Math.floor(rng() * d);
  function duel() {
    const rolls = [];
    do {
      rolls.push(pair(() => roll(20)));
    } while (rolls.at(-1)[0] === rolls.at(-1)[1]);
    return rolls;
  }
  const gross = g.pot;
  for (const p of players) {
    p.rolls = p.dice.map(roll);
    p.total = sum(p.rolls);
    p.claims = p.dice.map((d, j) =>
      p.rolls[j] === d ? Math.floor(r.cost[d] * r.mult) : 0,
    );
  }
  // Allocate oversubscribed experimental refunds proportionally, leaving dust in pot.
  const claims = sum(players.flatMap((p) => p.claims));
  for (const p of players) {
    p.refunds = p.claims.map((x) =>
      claims > gross ? Math.floor((x * gross) / claims) : x,
    );
    p.refund = sum(p.refunds);
    p.gold += p.refund;
    g.pot -= p.refund;
  }
  const diff = players[0].total - players[1].total;
  const runoff = !diff && !r.carry ? duel() : [];
  const score =
    diff || (runoff.length ? runoff.at(-1)[0] - runoff.at(-1)[1] : 0);
  const winner = score === 0 ? null : Number(score < 0);
  const award = winner === null ? 0 : g.pot;
  if (winner !== null) {
    players[winner].gold += award;
    g.pot = 0;
  }
  for (const p of players) {
    p.net = (p === players[winner] ? award : 0) + p.refund - p.initial - p.raise;
    for (const d of dice)
      p.cd[d] = p.dice.includes(d)
        ? r.delay[d]
        : Math.max(0, (p.cd[d] || 0) - 1);
    const affordable = dice.filter((d) => r.cost[d] <= p.gold);
    p.out = !affordable.some((d) => !p.cd[d]);
    p.blocked = p.out && affordable.length > 0;
  }
  const sudden = players.every((p) => p.out) ? duel() : [];
  if (sudden.length) g.winner = Number(sudden.at(-1)[0] < sudden.at(-1)[1]);
  else if (players.some((p) => p.out)) g.winner = Number(players[0].out);
  const atLimit = g.winner === null && r.roundLimit > 0 && round >= r.roundLimit;
  const tiebreak = [];
  if (atLimit) {
    const lead = players[0].gold - players[1].gold;
    if (lead === 0) tiebreak.push(...duel());
    g.winner = lead ? Number(lead < 0) : Number(tiebreak.at(-1)[0] < tiebreak.at(-1)[1]);
  }
  g.phase = g.winner === null ? "result" : "over";
  check(
    sum(players.map((p) => p.gold)) + g.pot === 2 * r.start,
    "Gold mismatch",
  );
  return {
    round,
    gross,
    winner,
    award,
    carry: g.pot,
    runoff,
    sudden,
    players,
    atLimit,
    tiebreak,
    gameWinner: g.winner,
  };
}
export function next(g) {
  check(g.phase === "result", "Round closed.");
  g.players = g.players.map(({ gold, cd }) => ({
    gold,
    cd: { ...cd },
    ...blank(),
  }));
  g.round++;
  g.phase = "summon";
}
