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
  const rival = players[1 - i];
  const { gold, cd, initial } = rival;
  const publicRoll = g.phase === "post" || g.reaction?.stage === "post";
  const cards = g.cards
    ? {
        cards: g.cards,
        spent: g.spent,
        stakes: g.stakes,
        nextStakes: g.nextStakes,
        events: g.events,
        step: g.step,
        seat: i,
        reaction: g.reaction && {
          actor: g.reaction.actor,
          stage: g.reaction.stage,
          id: g.reaction.id,
          counter: g.reaction.counter,
          target:
            g.reaction.id === "fortune" && g.reaction.actor !== i
              ? undefined
              : g.reaction.target,
        },
      }
    : {};
  return structuredClone({
    r,
    round,
    phase,
    pot,
    self: players[i],
    other: {
      gold,
      cd,
      initial,
      ...(rival.frozen ? { frozen: rival.frozen } : {}),
      ...(publicRoll
        ? {
            dice: rival.dice,
            rolls: rival.rolls,
            total: rival.total,
            bonus: rival.bonus,
            freeze: rival.freeze,
            divine: rival.divine,
          }
        : {}),
    },
    ...cards,
  });
}
export function minimum(r, p, a) {
  return Math.max(0, price(r, a) - p.credit);
}
export function validateAction({ r, phase }, p, { add, pay }) {
  check(
    Array.isArray(add) && (phase === "raise" || add.length || p.frozen),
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
    Number.isInteger(pay) && pay >= min && pay <= p.gold && pay <= max,
    phase === "raise"
      ? "Pay exactly the cost left after credit."
      : "Enter whole gold from " + min + " to " + max + ".",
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
  if (g.cards) {
    g.phase = "pre";
    return;
  }
  rollHands(g, rng);
  return settle(g, rng);
}
export function rollHands(g, rng) {
  check(g.phase === (g.cards ? "pre" : "raise"), "Already rolled.");
  const roll = (d) => 1 + Math.floor(rng() * d);
  for (const p of g.players) {
    p.rolls = p.dice.map((d, j) => {
      if (!j && p.frozen) return p.frozen.value;
      const first = roll(d);
      if (p.fortune !== j) return first;
      p.favorRolls = [first, roll(d)];
      return Math.max(...p.favorRolls);
    });
  }
  g.players.forEach((p, i) => {
    if (g.players[1 - i].sabotage) {
      const eligible = p.rolls.slice(p.frozen ? 1 : 0);
      if (eligible.length) {
        const j = eligible.indexOf(Math.max(...eligible)) + (p.frozen ? 1 : 0);
        p.sabotaged = { index: j, old: p.rolls[j] };
        p.rolls[j] = roll(p.dice[j]);
      }
    }
    p.total = sum(p.rolls);
  });
  g.phase = "post";
}

export function settle(g, rng = Math.random) {
  check(g.phase === "post", "Roll before settling.");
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
  const base = g.baseCost || r.cost;
  const nextCost = (d) => base[d] * (g.nextStakes ? 2 : 1);
  let reserve = 0;
  for (const p of players) {
    p.paid = p.dice.map((d, j) =>
      p.bonus === j ? 0 : j === 0 && p.frozen ? p.frozen.paid : r.cost[d],
    );
    p.claims = p.dice.map((d, j) => {
      if (j === p.freeze) {
        reserve += p.paid[j];
        p.keep = {
          die: d,
          value: p.rolls[j],
          paid: p.paid[j],
          divine: j === p.divine,
        };
        return 0;
      }
      if (!p.paid[j]) return 0;
      if (j === p.divine || (!j && p.frozen?.divine)) return p.paid[j];
      return p.rolls[j] === d ? Math.floor(base[d] * r.mult) : 0;
    });
  }
  // Full-cost refunds have priority over experimental critical multipliers.
  const guaranteed = (p, j) => j === p.divine || (!j && p.frozen?.divine);
  const fixed = sum(
    players.flatMap((p) => p.claims.filter((_, j) => guaranteed(p, j))),
  );
  const claims = sum(players.flatMap((p) => p.claims)) - fixed;
  const budget = gross - reserve - fixed;
  check(budget >= 0, "Unfunded refund.");
  for (const p of players) {
    p.refunds = p.claims.map((x, j) =>
      !guaranteed(p, j) && claims > budget
        ? Math.floor((x * budget) / claims)
        : x,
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
  const award = winner === null ? 0 : g.pot - reserve;
  if (winner !== null) {
    players[winner].gold += award;
    g.pot = reserve;
  }
  for (const p of players) {
    p.net =
      (p === players[winner] ? award : 0) + p.refund - p.initial - p.raise - (p.reinforcementFee ?? 0);
    for (const d of dice)
      p.cd[d] =
        p.keep?.die === d
          ? 0
          : p.dice.some((die, j) => die === d && j !== p.bonus)
            ? r.delay[d]
            : Math.max(0, (p.cd[d] || 0) - 1);
    const affordable = dice.filter((d) => nextCost(d) <= p.gold);
    p.out = !p.keep && !affordable.some((d) => !p.cd[d]);
    p.blocked = p.out && affordable.length > 0;
  }
  const sudden = players.every((p) => p.out) ? duel() : [];
  if (sudden.length) g.winner = Number(sudden.at(-1)[0] < sudden.at(-1)[1]);
  else if (players.some((p) => p.out)) g.winner = Number(players[0].out);
  const atLimit =
    g.winner === null && r.roundLimit > 0 && round >= r.roundLimit;
  const tiebreak = [];
  if (atLimit) {
    const lead = players[0].gold - players[1].gold;
    if (lead === 0) tiebreak.push(...duel());
    g.winner = lead
      ? Number(lead < 0)
      : Number(tiebreak.at(-1)[0] < tiebreak.at(-1)[1]);
  }
  g.phase = g.winner === null ? "result" : "over";
  check(
    sum(players.map((p) => p.gold)) + g.pot === 2 * r.start,
    "Gold mismatch",
  );
  return {
    round,
    gross,
    ...(g.cards ? { events: g.events, stakes: g.stakes, reserve } : {}),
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
  if (g.cards) {
    g.stakes = !!g.nextStakes;
    g.nextStakes = false;
    g.r.cost = Object.fromEntries(
      dice.map((d) => [d, g.baseCost[d] * (g.stakes ? 2 : 1)]),
    );
    g.events = [];
  }
  g.players = g.players.map(({ gold, cd, keep }) => ({
    gold,
    cd: { ...cd },
    ...blank(),
    ...(keep ? { frozen: keep, dice: [keep.die] } : {}),
  }));
  g.round++;
  g.phase = "summon";
}
