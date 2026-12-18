import { dice, check, sum } from "./config.js";
import {
  game,
  commit,
  next,
  rollHands,
  settle,
  validateAction,
  view,
} from "./engine.js";
import { choose, observe } from "./ai.js";

export const reinforcementCost = (state) => state.stakes ? 6 : 3;
export const powers = {
  fortune: [
    "Fortune’s Favor",
    "Pre-roll",
    "Roll one die twice and keep the higher value.",
  ],
  sabotage: [
    "Sabotage",
    "Pre-roll",
    "Force a reroll of the highest enemy roll. The new value stands. Frozen dice resist.",
  ],
  resurrection: [
    "Resurrection",
    "Pre-roll",
    "Before confirming a summon or raise, clear one cooldown. Pay the usual cost to summon that die.",
  ],
  freeze: [
    "Freeze",
    "Post-roll",
    "Hold an enemy die at its value for next round. It occupies a slot for free. Its cost stays in the pot and refunds and cooldown wait one round.",
  ],
  reinforce: [
    "Reinforcements",
    "Post-roll",
    `Pay 3 gold (6 during High Stakes) into the pot to roll a bonus D6 outside the slot limit. No refund or cooldown. Nullify cancels the fee.`,
  ],
  stakes: [
    "High Stakes",
    "Post-roll",
    "Double paid summoning costs for both sides next round only. Frozen dice stay free. Reinforcements costs 6 gold.",
  ],
  divine: [
    "Divine Intervention",
    "Post-roll",
    "Recover the full price paid for one die, even at double cost. No double refund. Freeze delays payment.",
  ],
  nullify: [
    "Nullify",
    "Reaction",
    "Cancel the opposing ability before it takes effect. Both cards are spent.",
  ],
};
const ids = Object.keys(powers);
export const available = (g, i, id) =>
  g.cards[i]?.includes(id) && !g.spent[i].includes(id);
export function targets(s, id) {
  const { self: p, other: o, phase, r, seat: i } = s;
  if (!s.cards || s.waiting || !available(s, i, id)) return [];
  if (phase === "react") return id === "nullify" ? [null] : [];
  if (id === "resurrection" && ["summon", "raise"].includes(phase))
    return dice.filter((d) => p.cd[d] > 0);
  const indices = (hand) => hand.dice.map((_, j) => j);
  if (phase === "pre") {
    if (id === "fortune") return indices(p).filter((j) => j || !p.frozen);
    if (id === "sabotage") return [null];
  }
  if (phase === "post") {
    const last = r.roundLimit && s.round >= r.roundLimit;
    if (id === "reinforce") return p.gold >= reinforcementCost(s) ? [null] : [];
    if (id === "freeze" && !last)
      return indices(o).filter((j) => j || !o.frozen);
    if (id === "stakes" && !last && !s.nextStakes) return [null];
    if (id === "divine")
      return indices(p).filter(
        (j) =>
          j !== p.bonus &&
          (j || !p.frozen || (p.frozen.paid && !p.frozen.divine)),
      );
  }
  return [];
}

export function draft(r) {
  const g = game(r);
  Object.assign(g, {
    phase: "draft",
    cards: [null, null],
    spent: [[], []],
    baseCost: { ...g.r.cost },
    events: [],
    step: 0,
  });
  return { g, pending: [null, null], result: null };
}
export function loadout(style, rng = Math.random) {
  const pool = {
    Aggressive: ["fortune", "sabotage", "reinforce"],
    Conservative: ["divine", "freeze", "nullify"],
    Tactical: ["fortune", "divine", "nullify"],
    Adaptive: ["sabotage", "resurrection", "reinforce"],
    Deceiver: ["stakes", "freeze", "sabotage"],
  }[style];
  if (pool && rng() < 0.78) return [...pool];
  const choices = [...ids];
  return [0, 1, 2].map(
    () => choices.splice(Math.floor(rng() * choices.length), 1)[0],
  );
}
export function companion(bot, r, rng = Math.random) {
  const board = draft(r);
  // Only the profile is public before both players lock their cards.
  const { deck, ...profile } = bot;
  board.bot = profile;
  board.model = {};
  board.pending[1] = { cards: deck ? [...deck] : loadout(bot.style, rng) };
  return board;
}

// Only public information and this seat's own hand reach ability decisions.
// Estimate the next bankroll from public rolls before deciding on High Stakes.
function projectedGold(s, seat) {
  const hands = [s.self, s.other];
  let pot = s.pot;
  const balances = hands.map((hand) => {
    let gold = hand.gold;
    hand.dice.forEach((d, j) => {
      const held = !j && hand.frozen;
      const cost = j === hand.bonus ? 0 : held ? held.paid : s.r.cost[d];
      const critical =
        hand.rolls[j] === d && cost
          ? Math.floor((s.r.cost[d] * s.r.mult) / (s.stakes ? 2 : 1))
          : 0;
      const refund =
        j === hand.divine || held?.divine ? cost : Math.min(cost, critical);
      if (hand.freeze === j) pot -= cost;
      else {
        pot -= refund;
        gold += refund;
      }
    });
    return gold;
  });
  return balances[seat] + (hands[seat].total > hands[1 - seat].total ? pot : 0);
}

export function strategy(s, style = "Tactical") {
  const { self: p, other: o, phase, r } = s;
  const last = r.roundLimit > 0 && s.round === r.roundLimit;
  const bold = style === "Aggressive" || style === "Deceiver";
  if (phase === "react") {
    const a = s.reaction;
    // Save the counter for threats that could change a payout.
    if (!a.counter && !last && !bold) {
      if (a.id === "reinforce" && p.total - o.total > 6) return { pass: true };
      if (a.id === "resurrection" && a.target < 10) return { pass: true };
      if (a.id === "divine" && o.total > p.total && o.freeze == null)
        return { pass: true };
    }
    return { cast: "nullify", target: null };
  }
  const scores = [];
  for (const id of s.cards[s.seat]) {
    for (const j of targets(s, id)) {
      const d = p.dice[j],
        diff = o.total - p.total;
      let score = 0;
      switch (id) {
        case "resurrection":
          if (
            r.cost[j] <= p.gold + p.credit &&
            p.dice.length < r.max &&
            (last || j === 20 || s.pot >= 16 || p.gold < 10)
          )
            score = j * p.cd[j];
          break;
        case "fortune":
          if (last || d >= (bold ? 10 : 12) || s.pot >= 24 || p.gold < 6)
            score = d;
          break;
        case "sabotage":
          if (last || o.initial >= (bold ? 6 : 10) || s.pot >= 26 || p.gold < 6)
            score = 11;
          break;
        case "reinforce":
          if (diff >= 0 && diff <= 6) score = 30 - diff;
          break;
        case "divine": {
          const paid = !j && p.frozen ? p.frozen.paid : r.cost[d];
          const critical =
            p.rolls[j] === d
              ? Math.floor((r.cost[d] * r.mult) / (s.stakes ? 2 : 1))
              : 0;
          // A refund on a winning hand just moves gold out of our own award.
          if (
            diff >= 0 &&
            (last || paid >= 5 || p.gold < 6 || style === "Conservative")
          )
            score = paid - critical;
          break;
        }
        case "freeze":
          // A low locked roll consumes a slot. Avoid keeping a broke rival alive.
          if (
            projectedGold(s, 1) >=
            Math.min(...Object.values(r.cost)) / (s.stakes ? 2 : 1)
          )
            score =
              (o.dice[j] + 1) / 2 -
              o.rolls[j] -
              (diff < 0 ? r.cost[o.dice[j]] / 4 : 0);
          break;
        case "stakes": {
          const ours = projectedGold(s, 0),
            theirs = projectedGold(s, 1);
          if (
            ours >= 12 &&
            ours >= theirs + 10 &&
            theirs < 25 &&
            o.freeze == null
          )
            score = 8;
          break;
        }
      }
      if (score > 0) scores.push({ cast: id, target: j, score });
    }
  }
  return scores.sort((a, b) => b.score - a.score)[0] || { pass: true };
}

function apply(g, action, rng) {
  const { actor: i, id, target: j } = action,
    p = g.players[i],
    o = g.players[1 - i];
  switch (id) {
    case "fortune":
      p.fortune = j;
      break;
    case "sabotage":
      p.sabotage = true;
      break;
    case "resurrection":
      p.cd[j] = 0;
      break;
    case "freeze":
      o.freeze = j;
      break;
    case "stakes":
      g.nextStakes = true;
      break;
    case "divine":
      p.divine = j;
      break;
    case "reinforce":
      // Honor free casts already awaiting a reaction before the price change.
      p.reinforcementFee = action.fee ?? 0;
      p.gold -= p.reinforcementFee;
      g.pot += p.reinforcementFee;
      p.bonus = p.dice.length;
      p.dice.push(6);
      p.rolls.push(1 + Math.floor(rng() * 6));
      p.total = sum(p.rolls);
      break;
  }
}
function priority(b, i) {
  b.pending = [i === 1 ? true : null, i === 0 ? true : null];
}
function resolve(b, rng) {
  const { g } = b,
    a = g.reaction;
  g.phase = a.stage;
  b.pending = a.saved;
  delete g.reaction;
  if (!a.counter || a.reversed) apply(g, a, rng);
  if (["pre", "post"].includes(g.phase)) priority(b, 1 - a.actor);
}
function card(b, i, input, rng) {
  const { g } = b;
  const { cast: id, target: j } = input;
  check(input.step === g.step, "Ability window changed.");
  if (input.pass === true) {
    check(["react", "pre", "post"].includes(g.phase), "Cannot pass now.");
    if (g.phase === "react") resolve(b, rng);
    else {
      g.passed[i] = true;
      priority(b, 1 - i);
    }
  } else {
    check(targets(view(g, i), id).includes(j), "Invalid ability or target.");
    g.spent[i].push(id);
    g.events.push({ actor: i, id });
    if (g.phase === "react") {
      if (g.reaction.counter) {
        g.reaction.reversed = true;
        resolve(b, rng);
      } else {
        g.reaction.counter = true;
        if (available(g, 1 - i, "nullify")) priority(b, 1 - i);
        else resolve(b, rng);
      }
    } else {
      g.reaction = {
        actor: i,
        id,
        target: j,
        ...(id === "reinforce" ? { fee: reinforcementCost(g) } : {}),
        stage: g.phase,
        saved: b.pending,
      };
      g.phase = "react";
      if (available(g, 1 - i, "nullify")) priority(b, 1 - i);
      else resolve(b, rng);
    }
  }
  g.step++;
}
function windowStart(b, phase) {
  b.g.phase = phase;
  b.g.passed = [false, false];
  priority(b, (b.g.round - 1) % 2);
}
function newStage(b) {
  const { g } = b;
  b.pending = g.players.map((p) =>
    g.phase === "raise" && p.dice.length === g.r.max
      ? { add: [], pay: 0 }
      : null,
  );
  b.botChecked = false;
}
function decide(b, rng) {
  const { g, bot } = b,
    v = view(g, 1);
  if (!b.botChecked) {
    b.botChecked = true;
    const move = strategy(v, bot.style);
    if (move.cast) {
      card(b, 1, { ...move, step: g.step }, rng);
      return;
    }
  }
  if (g.phase === "summon")
    b.handLimit = rng() < bot.mistake ? Math.min(2, v.r.max) : v.r.max;
  v.r.max = b.handLimit;
  b.pending[1] = choose(bot.style, v, b.model, rng);
}

// Advance through forced passes and AI moves. Stop at every human decision.
function advance(b, rng) {
  const { g } = b;
  while (g.phase !== "over") {
    if (["pre", "post", "react"].includes(g.phase)) {
      const i = b.pending[0] ? 1 : 0;
      if (g.phase !== "react") {
        const s = view(g, i);
        if (!g.cards[i].some((id) => targets(s, id).length)) g.passed[i] = true;
        if (g.passed.every(Boolean)) {
          if (g.phase === "pre") {
            rollHands(g, rng);
            windowStart(b, "post");
            continue;
          }
          b.result = settle(g, rng);
          if (b.bot) observe(b.model, b.result.players[0], g.r);
          if (g.phase === "result") next(g);
          newStage(b);
          continue;
        }
        if (g.passed[i]) {
          priority(b, 1 - i);
          continue;
        }
      }
      if (!b.bot || i !== 1) return;
      card(b, 1, { ...strategy(view(g, 1), b.bot.style), step: g.step }, rng);
      continue;
    }
    if (b.bot && !b.pending[1]) {
      decide(b, rng);
      continue;
    }
    if (!b.pending.every(Boolean)) return;
    if (g.phase === "draft") {
      g.cards = b.pending.map((x) => x.cards);
      g.phase = "summon";
    } else commit(g, g.phase, b.pending, rng);
    if (g.phase === "pre") windowStart(b, "pre");
    else newStage(b);
  }
  b.pending = [null, null];
}

export function move(b, i, input, rng = Math.random) {
  const { g, pending } = b;
  check(
    g.phase !== "over" &&
      !pending[i] &&
      input.phase === g.phase &&
      input.round === g.round,
    "Stage closed.",
  );
  if (g.phase === "draft") {
    const cards = input.cards;
    check(
      Array.isArray(cards) &&
        cards.length === 3 &&
        new Set(cards).size === 3 &&
        cards.every((x) => ids.includes(x)),
      "Choose three abilities.",
    );
    pending[i] = { cards: [...cards] };
  } else if (input.cast || input.pass) card(b, i, input, rng);
  else {
    check(["summon", "raise"].includes(g.phase), "Resolve abilities first.");
    const action = { add: input.add, pay: input.pay };
    validateAction(g, g.players[i], action);
    pending[i] = action;
  }
  advance(b, rng);
}
