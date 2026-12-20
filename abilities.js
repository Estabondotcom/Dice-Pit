import { dice, check, sum } from "./config.js";
import {
  game,
  held,
  freezes,
  removed,
  setupLoss,
  canAdd,
  commit,
  next,
  rollHands,
  settle,
  validateAction,
  view,
} from "./engine.js?v=23";
import { choose, observe } from "./ai.js";

export const abilityCooldown = 10;
export const reinforcementCost = (state) => (state.stakes ? 6 : 3);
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
    "Before rolling",
    "Any time before rolling, clear one die cooldown on either side, including Banish. Summoning still costs gold.",
  ],
  challenger: [
    "Challenger",
    "Pre-summon",
    "Choose a die both sides can summon. Each player pays its current cost and locks it into a normal slot.",
  ],
  banish: [
    "Banish",
    "Pre-summon",
    "Block one of your opponent’s available dice for three rounds, starting now. Resurrection can restore it.",
  ],
  freeze: [
    "Freeze",
    "Post-roll",
    "Keep either player’s die and its roll in a normal slot next round for free. Reserve its paid cost in the pot. Refunds and cooldown wait until then.",
  ],
  allin: [
    "All In",
    "Before rolling",
    "Play any time before rolling. Both sides must fill affordable slots this round. After Raise, locked dice stay and credit applies first.",
  ],
  sacrifice: [
    "Sacrifice",
    "Post-roll",
    "Remove your die and a rival die of equal or smaller size. Both lose their rolls and refunds. Normal die cooldowns apply.",
  ],
  reinforce: [
    "Reinforcements",
    "Post-roll",
    `Pay 3g (6g during High Stakes) into the pot for a bonus D6. It takes no slot and starts no die cooldown. A 6 refunds 3g, or Divine refunds the full cost.`,
  ],
  stakes: [
    "High Stakes",
    "Pre-summon",
    "Before initial summons, double both sides’ costs this round, including Challenger. Frozen dice stay free. Reinforcements costs 6 gold.",
  ],
  divine: [
    "Divine Intervention",
    "Post-roll",
    "Recover the full price paid for one die, even at double cost. No double refund. Freeze delays payment.",
  ],
  nullify: [
    "Nullify",
    "Reaction",
    "Cancel the opposing ability before it takes effect. Both cards enter cooldown.",
  ],
};
const ids = Object.keys(powers);
export const available = (g, i, id) =>
  g.cards[i]?.includes(id) && (g.readyAt?.[i][id] ?? 0) <= g.round;
export function targets(s, id) {
  const { self: p, other: o, phase, r, seat: i } = s;
  if (!s.cards || s.waiting || !available(s, i, id)) return [];
  if (phase === "react") return id === "nullify" ? [null] : [];
  // A signed die type identifies the owner. Freeze keeps the legacy
  // opponent index and encodes own indices as -(index + 1).
  if (phase === "setup") {
    // Only the threatened player can save a blocked hand before elimination.
    if (!p.dice.length && !canAdd(r, p)) {
      return id === "resurrection"
        ? dice.filter((d) => p.cd[d] && r.cost[d] <= p.gold)
        : [];
    }
    if (id === "stakes" && !s.stakes) {
      // Challenger can already have charged both players during this window.
      const surcharge = sum((s.forced ?? []).map(d => r.cost[d]));
      return Math.min(p.gold, o.gold) >= surcharge ? [null] : [];
    }
    const locked = (hand) => [
      ...held(hand).map((x) => x.die),
      ...(s.forced ?? []),
    ];
    if (id === "challenger")
      return dice.filter((d) =>
        [p, o].every(
          (hand) =>
            !hand.cd[d] &&
            !locked(hand).includes(d) &&
            locked(hand).length < r.max &&
            hand.gold >= r.cost[d],
        ),
      );
    // Negative targets belong to the opponent. Only Resurrection can target either side.
    if (id === "banish")
      return dice.filter(d => !o.cd[d] && !locked(o).includes(d)).map(d => -d);
  }
  if (["setup", "summon", "raise", "pre"].includes(phase)) {
    if (id === "allin" && !s.allIn) return [null];
    if (id === "resurrection")
      return [p, o].flatMap((hand, k) =>
        dice.filter(d => hand.cd[d] > 0).map(d => k ? -d : d),
      );
  }
  const indices = (hand) =>
    hand.dice.map((_, j) => j).filter((j) => !removed(hand, j));
  if (phase === "pre") {
    if (id === "fortune") return indices(p).filter((j) => !held(p)[j]);
    if (id === "sabotage") return [null];
  }
  if (phase === "post") {
    const last = r.roundLimit && s.round >= r.roundLimit;
    if (id === "reinforce") return p.gold >= reinforcementCost(s) ? [null] : [];
    if (id === "freeze" && !last) {
      const legal = (h) =>
        freezes(h).length < r.max
          ? indices(h).filter((j) => !freezes(h).includes(j))
          : [];
      return [...legal(o), ...legal(p).map((j) => -1 - j)];
    }
    if (id === "sacrifice")
      return indices(p).flatMap((a) =>
        indices(o)
          .filter((b) => o.dice[b] <= p.dice[a])
          .map((b) => a + ":" + b),
      );
    if (id === "divine")
      return indices(p).filter((j) => {
        const carry = held(p)[j];
        return carry
          ? carry.paid > 0 && !carry.divine
          : j !== p.bonus || p.reinforcementFee > 0;
      });
  }
  return [];
}

export function draft(r) {
  const g = game(r);
  Object.assign(g, {
    phase: "draft",
    cards: [null, null],
    readyAt: [{}, {}],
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
  const combos = {
    Aggressive: ["stakes", "allin", "challenger"],
    Tactical: ["resurrection", "challenger", "sacrifice"],
    Adaptive: ["banish", "sacrifice", "freeze"],
    Deceiver: ["banish", "allin", "stakes"],
    Conservative: ["sacrifice", "divine", "resurrection"],
  };
  if (pool) {
    const roll = rng();
    if (roll < 0.45) return [...pool];
    if (roll < 0.85) return [...combos[style]];
  }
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
// Estimate the next bankroll from public rolls before freezing an enemy die.
function projectedGold(s, seat) {
  const hands = [s.self, s.other];
  let pot = s.pot;
  const balances = hands.map((hand) => {
    let gold = hand.gold;
    hand.dice.forEach((d, j) => {
      if (removed(hand, j)) return;
      const carry = held(hand)[j];
      const cost =
        j === hand.bonus
          ? hand.reinforcementFee
          : carry
            ? carry.paid
            : s.r.cost[d];
      const critical =
        hand.rolls[j] === d && cost
          ? Math.floor((s.r.cost[d] * s.r.mult) / (s.stakes ? 2 : 1))
          : 0;
      const refund =
        j === hand.divine || carry?.divine ? cost : Math.min(cost, critical);
      if (freezes(hand).includes(j)) pot -= cost;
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
      if (
        a.id === "resurrection" &&
        a.target < 10 &&
        dice.some((d) => !o.cd[d] && r.cost[d] <= o.gold)
      )
        return { pass: true };
      if (a.id === "divine" && o.total > p.total && !freezes(o).length)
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
        case "resurrection": {
          const type = Math.abs(j);
          const combo =
            phase === "setup" && available(s, s.seat, "challenger") &&
            r.cost[type] <= Math.min(p.gold, o.gold);
          if (!p.dice.length && !canAdd(r, p)) score = 100;
          else if (combo && type >= 10 && !(j > 0 ? o : p).cd[type])
            score = type + 15;
          else if (
            j > 0 &&
            r.cost[j] <= p.gold &&
            (last || j >= 10 || p.gold < 8)
          )
            score = j * p.cd[j];
          break;
        }
        case "challenger":
          if (
            s.stakes ||
            s.allIn ||
            last ||
            p.gold > o.gold ||
            (j === 20 && s.round > 1) ||
            s.events.some(
              (e) =>
                e.id === "resurrection" &&
                !e.cancelled &&
                Math.abs(e.target) === j,
            )
          )
            score = j;
          break;
        case "banish":
          if (j < 0 && r.cost[-j] <= o.gold) score = o.gold < 8 ? 30 + j : -j;
          break;
        case "sacrifice": {
          const [a, b] = j.split(":").map(Number);
          const swing = o.rolls[b] - p.rolls[a];
          if (swing > 0 && diff >= 0 && swing >= diff) score = 35 + swing;
          break;
        }
        case "allin":
          if (s.stakes || p.gold >= o.gold || s.round > 3) score = 6;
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
          const paid =
            held(p)[j]?.paid ??
            (j === p.bonus ? p.reinforcementFee : r.cost[d]);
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
          if (j < 0) {
            const k = -1 - j;
            score = p.rolls[k] - (p.dice[k] + 1) / 2 + (p.gold < 4 ? 10 : 0);
            break;
          }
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
          const ours = p.gold, theirs = o.gold;
          if (available(s, s.seat, "allin") && ours >= theirs && ours >= 20)
            score = 9;
          else if (
            ours >= 12 &&
            ours >= theirs + 10 &&
            theirs < 25 &&
            !freezes(o).length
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
    case "banish":
      (j < 0 ? o : p).cd[Math.abs(j)] = id === "banish" ? 3 : 0;
      if (
        id === "banish" &&
        !(j < 0 ? o : p).dice.length &&
        !canAdd(g.r, j < 0 ? o : p)
      )
        g.passed[j < 0 ? 1 - i : i] = false;
      break;
    case "challenger":
      (g.forced ??= []).push(j);
      for (const hand of g.players) {
        hand.dice.push(j);
        hand.gold -= g.r.cost[j];
        hand.initial += g.r.cost[j];
        g.pot += g.r.cost[j];
      }
      break;
    case "freeze": {
      const hand = j < 0 ? p : o;
      hand.freezes = [...freezes(hand), j < 0 ? -1 - j : j];
      break;
    }
    case "allin":
      // Preserve already declared post-roll cards in older saved matches.
      if (action.stage === "post") g.nextAllIn = true;
      else g.allIn = true;
      break;
    case "sacrifice":
      j.split(":")
        .map(Number)
        .forEach((slot, k) => {
          const hand = k ? o : p;
          (hand.removed ??= []).push(slot);
          hand.total -= hand.rolls[slot];
          hand.freezes = freezes(hand).filter((x) => x !== slot);
        });
      break;
    case "stakes": {
      if (action.stage === "post") {
        g.nextStakes = true;
        break;
      }
      g.stakes = true;
      const surcharge = sum((g.forced ?? []).map(d => g.baseCost[d]));
      g.r.cost = Object.fromEntries(dice.map(d => [d, 2 * g.baseCost[d]]));
      g.players.forEach((hand, seat) => {
        hand.gold -= surcharge;
        hand.initial += surcharge;
        g.pot += surcharge;
        if (!hand.dice.length && !canAdd(g.r, hand)) g.passed[seat] = false;
      });
      break;
    }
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
  if (!a.counter || a.reversed) {
    apply(g, a, rng);
    // A post-roll pass accepts only the current board. Let the rival see
    // the resolved effect before deciding again, even after an earlier pass.
    if (g.phase === "post") g.passed[1 - a.actor] = false;
    // A submitted raise stays locked if All In or Resurrection opens more choices.
    if (g.allIn && g.phase === "raise" && b.pending[1 - a.actor])
      g.earlyRaise = 1 - a.actor;
  } else {
    const event = g.events.find((e) => e.actor === a.actor && e.id === a.id);
    if (event) event.cancelled = true;
  }
  if (["setup", "pre", "post"].includes(g.phase)) priority(b, 1 - a.actor);
}
function card(b, i, input, rng) {
  const { g } = b;
  const { cast: id, target: j } = input;
  check(input.step === g.step, "Ability window changed.");
  if (input.pass === true) {
    check(
      ["react", "setup", "pre", "post"].includes(g.phase),
      "Cannot pass now.",
    );
    if (g.phase === "react") resolve(b, rng);
    else {
      g.passed[i] = true;
      priority(b, 1 - i);
    }
  } else {
    check(targets(view(g, i), id).includes(j), "Invalid ability or target.");
    // Start on declaration, even if a reaction later cancels the effect.
    g.readyAt ??= [{}, {}];
    g.readyAt[i][id] = g.round + abilityCooldown + 1;
    g.events.push({
      actor: i,
      id,
      ...(g.phase === "setup" || id === "resurrection" ? { target: j } : {}),
    });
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
    g.phase === "raise" && (p.dice.length === g.r.max || (g.filling && !canAdd(g.r, p)))
      ? { add: [], pay: 0 }
      : null,
  );
}
function decide(b, rng) {
  const { g, bot } = b,
    v = view(g, 1);
  if (g.phase === "summon")
    b.handLimit =
      !g.allIn && rng() < bot.mistake
        ? Math.max(v.self.dice.length, Math.min(2, v.r.max))
        : v.r.max;
  if (!g.allIn) v.r.max = b.handLimit ?? v.r.max;
  b.pending[1] = choose(bot.style, v, b.model, rng);
}

// Advance through forced passes and AI moves. Stop at every human decision.
function advance(b, rng) {
  const { g } = b;
  while (g.phase !== "over") {
    // A late All In adds a compulsory top-up, never a replacement hand.
    if (g.phase === "pre" && g.allIn && g.players.some(p => canAdd(g.r, p))) {
      g.phase = "raise";
      g.filling = true;
      newStage(b);
      continue;
    }
    if (["setup", "pre", "post", "react"].includes(g.phase)) {
      const i = b.pending[0] ? 1 : 0;
      if (g.phase !== "react") {
        // A player without targets may gain one after an opposing cast.
        const blocked = g.phase === "setup"
          ? [0, 1].filter(seat => {
              const p = g.players[seat];
              return !p.dice.length && !canAdd(g.r, p);
            })
          : [];
        const eligible = (seat) => {
          if (blocked.length && !blocked.includes(seat)) return false;
          if (g.passed[seat]) return false;
          const s = view(g, seat);
          return g.cards[seat].some((id) => targets(s, id).length);
        };
        if (!eligible(i)) {
          if (eligible(1 - i)) {
            priority(b, 1 - i);
            continue;
          }
          if (blocked.length) {
            b.result = setupLoss(g, blocked, rng);
            continue;
          }
          if (g.phase === "setup") {
            g.phase = "summon";
            newStage(b);
            continue;
          }
          if (g.phase === "pre") {
            rollHands(g, rng);
            windowStart(b, "post");
            continue;
          }
          b.result = settle(g, rng);
          if (b.bot) observe(b.model, b.result.players[0], g.r);
          if (g.phase === "result") {
            next(g);
            windowStart(b, "setup");
          }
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
      windowStart(b, "setup");
      continue;
    } else commit(g, g.phase, b.pending, rng);
    if (g.phase === "pre") {
      delete g.filling;
      windowStart(b, "pre");
    } else newStage(b);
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
