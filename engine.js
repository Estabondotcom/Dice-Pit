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
// Frozen dice occupy the leading slots. Support earlier one-die saves.
export const held = (p) => p.held ?? (p.frozen ? [p.frozen] : []);
export const freezes = (p) => p.freezes ?? (p.freeze == null ? [] : [p.freeze]);
export const removed = (p, j) => p.removed?.includes(j) ?? false;
export function canAdd(r, p, add = []) {
  return (
    p.dice.length + add.length < r.max &&
    dice.some(
      (d) =>
        !p.cd[d] &&
        !p.dice.includes(d) &&
        !add.includes(d) &&
        r.cost[d] + price(r, add) <= p.gold + p.credit,
    )
  );
}
export function view(g, i) {
  const { r, round, phase, pot, players } = g;
  const rival = players[1 - i];
  const { gold, cd, initial } = rival;
  const publicRoll = g.phase === "post" || g.reaction?.stage === "post";
  const cards = g.cards
    ? {
        cards: g.cards,
        readyAt: g.readyAt,
        // Older clients and saved matches use an array of unavailable cards.
        spent: g.readyAt
          ? g.readyAt.map(times => Object.keys(times).filter(id => times[id] > round))
          : g.spent,
        stakes: g.stakes,
        nextStakes: g.nextStakes,
        allIn: g.allIn,
        filling: g.filling,
        nextAllIn: g.nextAllIn,
        forced: g.forced,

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
      ...(held(rival).length ? { held: held(rival) } : {}),
      ...(publicRoll
        ? {
            dice: rival.dice,
            rolls: rival.rolls,
            total: rival.total,
            bonus: rival.bonus,
            freezes: freezes(rival),
            removed: rival.removed,
            reinforcementFee: rival.reinforcementFee,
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
export function validateAction({ r, phase, allIn }, p, { add, pay }) {
  check(
    Array.isArray(add) && (phase === "raise" || add.length || p.dice.length),
    "Select at least one die.",
  );
  check(add.length + p.dice.length <= r.max, "Too many dice.");
  check(
    add.every((d) => dice.includes(d) && !p.cd[d]) &&
      new Set(add).size === add.length &&
      add.every((d) => !p.dice.includes(d)),
    "Die unavailable or already committed.",
  );
  if (allIn && phase === "raise")
    check(
      !canAdd(r, p, add),
      "All In · Add another affordable die before confirming.",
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
  players.forEach((p, i) => {
    const prior = phase === "raise" && g.earlyRaise === i;
    validateAction(prior ? { ...g, allIn: false } : g, p, actions[i]);
  });
  delete g.earlyRaise;
  players.forEach((p, i) => {
    const { add, pay } = actions[i];
    p.dice.push(...add);
    p.credit += pay - price(r, add);
    p[phase === "raise" ? "raise" : "initial"] += pay;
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
      if (held(p)[j]) return held(p)[j].value;
      const first = roll(d);
      if (p.fortune !== j) return first;
      p.favorRolls = [first, roll(d)];
      return Math.max(...p.favorRolls);
    });
  }
  g.players.forEach((p, i) => {
    if (g.players[1 - i].sabotage) {
      const eligible = p.rolls.slice(held(p).length);
      if (eligible.length) {
        const j = eligible.indexOf(Math.max(...eligible)) + held(p).length;
        p.sabotaged = { index: j, old: p.rolls[j] };
        p.rolls[j] = roll(p.dice[j]);
      }
    }
    p.total = sum(p.rolls);
  });
  g.phase = "post";
}

// Pre-summon elimination never awards the pot or ticks cooldowns.
export function setupLoss(g, blocked, rng) {
  g.phase = "over";
  const sudden = blocked.length === 2 ? duel(rng) : [];
  g.winner = sudden.length ? Number(sudden.at(-1)[0] < sudden.at(-1)[1]) : 1 - blocked[0];
  g.players.forEach((p, i) =>
    Object.assign(p, {
      rolls: held(p).map((x) => x.value),
      total: 0,
      refund: 0,
      refunds: p.dice.map(() => 0),
      net: 0,
      out: blocked.includes(i),
      blocked: blocked.includes(i) && dice.some(d => g.r.cost[d] <= p.gold),
    }),
  );
  return {
    beforeSummon: true,
    round: g.round,
    gross: g.pot,
    carry: g.pot,
    award: 0,
    events: g.events,
    players: g.players,
    winner: g.winner,
    gameWinner: g.winner,
    sudden,
    tiebreak: [],
    runoff: [],
  };
}
function duel(rng) {
  const rolls = [];
  do {
    rolls.push(pair(() => 1 + Math.floor(rng() * 20)));
  } while (rolls.at(-1)[0] === rolls.at(-1)[1]);
  return rolls;
}
export function settle(g, rng = Math.random) {
  check(g.phase === "post", "Roll before settling.");
  const { players, r, round } = g;
  const gross = g.pot;
  const base = g.baseCost || r.cost;
  const nextCost = (d) => base[d] * (g.nextStakes ? 2 : 1);
  let reserve = 0;
  for (const p of players) {
    p.paid = p.dice.map((d, j) =>
      p.bonus === j
        ? (p.reinforcementFee ?? 0)
        : (held(p)[j]?.paid ?? r.cost[d]),
    );
    p.claims = p.dice.map((d, j) => {
      if (removed(p, j)) return 0;
      const divine = j === p.divine || !!held(p)[j]?.divine;
      const bonus = j === p.bonus || !!held(p)[j]?.bonus;
      if (freezes(p).includes(j)) {
        reserve += p.paid[j];
        (p.keep ??= []).push({
          die: d,
          value: p.rolls[j],
          paid: p.paid[j],
          divine,
          bonus,
        });
        return 0;
      }
      if (divine) return p.paid[j];
      if (!p.paid[j]) return 0;
      return p.rolls[j] === d ? Math.floor((bonus ? 3 : base[d]) * r.mult) : 0;
    });
  }
  const guaranteed = (p, j) => j === p.divine || held(p)[j]?.divine;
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
  const runoff = !diff && !r.carry ? duel(rng) : [];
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
      (p === players[winner] ? award : 0) +
      p.refund -
      p.initial -
      p.raise -
      (p.reinforcementFee ?? 0);
    for (const d of dice)
      p.cd[d] = p.keep?.some((x) => x.die === d && !x.bonus)
        ? 0
        : p.dice.some(
              (die, j) => die === d && j !== p.bonus && !held(p)[j]?.bonus,
            )
          ? r.delay[d]
          : Math.max(0, (p.cd[d] || 0) - 1);
    const affordable = dice.filter((d) => nextCost(d) <= p.gold);
    p.out = !p.keep && !affordable.some((d) => !p.cd[d]);
    p.blocked = p.out && affordable.length > 0;
  }
  const sudden = players.every((p) => p.out) ? duel(rng) : [];
  if (sudden.length) g.winner = Number(sudden.at(-1)[0] < sudden.at(-1)[1]);
  else if (players.some((p) => p.out)) g.winner = Number(players[0].out);
  const atLimit =
    g.winner === null && r.roundLimit > 0 && round >= r.roundLimit;
  const tiebreak = [];
  if (atLimit) {
    const lead = players[0].gold - players[1].gold;
    if (lead === 0) tiebreak.push(...duel(rng));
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
    g.allIn = !!g.nextAllIn;
    g.nextAllIn = false;
    g.forced = [];
    g.r.cost = Object.fromEntries(
      dice.map((d) => [d, g.baseCost[d] * (g.stakes ? 2 : 1)]),
    );
    g.events = [];
  }
  g.players = g.players.map(({ gold, cd, keep }) => ({
    gold,
    cd: { ...cd },
    ...blank(),
    ...(keep ? { held: keep, dice: keep.map((x) => x.die) } : {}),
  }));
  g.round++;
  g.phase = "summon";
}
