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
    "Add a free D6 to your total, outside the slot limit. No refund or cooldown.",
  ],
  stakes: [
    "High Stakes",
    "Post-roll",
    "Double paid summoning costs for both sides next round only. Frozen and free dice stay free.",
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
    if (id === "reinforce") return [null];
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
  board.bot = bot;
  board.model = {};
  board.pending[1] = { cards: loadout(bot.style, rng) };
  return board;
}

// Only public information and this seat's own hand reach ability decisions.
export function strategy(s) {
  const { self: p, other: o, phase } = s;
  if (phase === "react") return { cast: "nullify", target: null };
  const scores = [];
  for (const id of s.cards[s.seat]) {
    for (const j of targets(s, id)) {
      const d = p.dice[j],
        diff = o.total - p.total;
      const score = {
        resurrection:
          j >= 10 && s.r.cost[j] <= p.gold + p.credit && p.dice.length < s.r.max
            ? j
            : 0,
        fortune: d >= 10 || s.pot >= 24 || p.gold < 6 ? d : 0,
        sabotage: o.initial >= 8 || s.pot >= 24 ? 10 : 0,
        reinforce: diff >= 0 && diff <= 6 ? 12 : 0,
        divine:
          p.rolls?.[j] !== d && (diff >= 0 || p.gold < 6) ? s.r.cost[d] : 0,
        freeze: (o.dice?.[j] || 0) / 2 - (o.rolls?.[j] || 0),
        stakes: p.gold > o.gold && o.gold < 15 ? 5 : 0,
      }[id];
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
    const move = strategy(v);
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
      card(b, 1, { ...strategy(view(g, 1)), step: g.step }, rng);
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
