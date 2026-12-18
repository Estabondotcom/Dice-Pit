import { held, canAdd } from "./engine.js";
import { dice, price, sum, strategies } from "./config.js";
const combos = [[]];
for (const d of dice) combos.push(...combos.map((a) => [...a, d]));
const mean = (a) => sum(a.map((d) => (d + 1) / 2));
const variance = (a) => sum(a.map((d) => (d * d - 1) / 12));
const key = (a) => dice.filter((d) => a.includes(d)).join("-");
export function observe(m, p, r) {
  const n = (m.n = (m.n || 0) + 1);
  m.freq ??= {};
  const k = key(p.dice);
  m.freq[k] = (m.freq[k] || 0) + 1;
  m.recent ??= [];
  m.recent.push(k);
  if (m.recent.length > 16) m.recent.shift();
  const sample = {
    initial: p.initial,
    raises: +(p.raise > 0),
    extra: +(p.credit > 0),
    power: mean(p.dice),
    saved: +(!p.dice.includes(20) && !p.cd[20]),
    raise: p.raise,
  };
  for (const [k, v] of Object.entries(sample))
    m[k] = (m[k] || 0) + (v - (m[k] || 0)) / n;
}
export function repeating(recent = []) {
  for (let period = 1; period <= recent.length / 2; period++) {
    if (
      recent
        .slice(-period)
        .every((k, i) => k === recent[recent.length - period * 2 + i])
    )
      return recent.at(-period);
  }
}
// Expected strength lost over the next three rounds, discounted by distance.
function downtime(r, hand, cd) {
  let lost = 0;
  for (const d of dice) {
    const turns = hand.includes(d) ? r.delay[d] : Math.max(0, (cd[d] || 0) - 1);
    lost += Math.max(0, d - 7) * (1 - Math.pow(0.65, turns));
  }
  return lost;
}
function prediction({ other: o, r, phase, forced = [] }, m, adaptive) {
  const locked = [...held(o).map((x) => x.die), ...forced];
  const known = sum(held(o).map((x) => x.value)) + mean(forced);
  const pattern = repeating(m.recent);
  let lost = 0,
    bet = 0,
    refund = 0;
  // Weight feasible opposing hands by revealed spend and prior completed rounds.
  const target =
    phase === "raise"
      ? o.initial + (m.n ? m.raise : 4)
      : m.n
        ? m.initial + m.raise
        : 12;
  let mass = 0,
    total = 0,
    square = 0;
  for (const a of combos) {
    if (
      (!a.length && !locked.length) ||
      a.length + locked.length > r.max ||
      a.some((d) => o.cd[d] || locked.includes(d))
    )
      continue;
    const c = price(r, a) + price(r, forced);
    if (c > o.gold + o.initial || (!r.extra && c < o.initial)) continue;
    const power = mean(a) + known;
    let w = Math.exp(
      -Math.abs(c - target) /
        (c < target ? 3 + 7 * (m.extra || 0) : 4 + 5 * (m.raises || 0)),
    );
    if (m.n)
      w *=
        (1 + (12 * (m.freq[key(a)] || 0)) / m.n) *
        Math.exp(-Math.abs(power - m.power) / 10) *
        (a.includes(20) ? 1 - 0.65 * m.saved : 1);
    if (pattern === key(a)) w *= adaptive ? 80 : 4;
    lost += w * downtime(r, a, o.cd);
    bet += w * Math.max(0, c - o.initial);
    refund += w * sum(a.map((d) => Math.floor(r.cost[d] * r.mult) / d));
    mass += w;
    total += w * power;
    square += w * (variance(a) + variance(forced) + power ** 2);
  }
  if (!mass) return { avg: known || 1, lost: 0, bet: 0, refund: 0, v: 1 };
  const avg = total / mass;
  return {
    avg,
    lost: lost / mass,
    bet: bet / mass,
    refund: refund / mass,
    v: Math.max(1, square / mass - avg ** 2),
  };
}
function fixed(name, options, p) {
  const strongest = (pool) =>
    pool.reduce((a, b) => (mean(a.add) >= mean(b.add) ? a : b));
  const cheap = options.reduce((a, b) => (a.pay <= b.pay ? a : b));
  const small = options.filter((x) => x.add.every((d) => d <= 8));
  if (name === "Small trio") return strongest(small.length ? small : options);
  if (name === "Sacrifice" && p.cd[20]) return cheap;
  if (name === "Save trio")
    return (
      options.find((x) => key(x.add) === "10-12-20") ??
      strongest(small.length ? small : [cheap])
    );
  if (name === "Stagger") {
    const pool = options.filter(
      (x) => x.add.filter((d) => d >= 10).length <= 1,
    );
    return strongest(pool);
  }
  return strongest(options);
}
export function choose(name, v, m = {}, rand = Math.random) {
  const { r, self: p, phase, pot, other } = v;
  const opening = phase === "summon";
  const scripted = strategies.slice(0, 5).includes(name);
  if (scripted && !opening && !v.allIn) return { add: [], pay: 0 };
  const options = [];
  for (const add of combos) {
    if (
      (opening && !p.dice.length && !add.length) ||
      add.length + p.dice.length > r.max ||
      add.some((d) => p.cd[d] || p.dice.includes(d))
    )
      continue;
    const cost = price(r, add),
      pay = Math.max(0, cost - p.credit);
    if (pay <= p.gold && (opening || !v.allIn || !canAdd(r, p, add)))
      options.push({ add, pay });
  }
  if (scripted) return fixed(name, options, p);
  if (name === "Random") {
    const x = options[Math.floor(rand() * options.length)];
    if (opening && r.extra && rand() < 0.2)
      x.pay += Math.floor(rand() * (p.gold - x.pay + 1));
    return x;
  }
  const deceptive = name === "Deceiver",
    adaptive = name === "Adaptive";
  const forecast = ["Tactical", "Adaptive", "Deceiver"].includes(name)
    ? prediction(v, m, adaptive)
    : null;
  const canPlay = (id) =>
    v.cards?.[v.seat]?.includes(id) && (v.readyAt?.[v.seat][id] ?? 0) <= v.round;
  const favor = canPlay("fortune"),
    insurance = canPlay("divine");
  const sacrifice = deceptive && rand() < 0.19;
  let best,
    high = -Infinity;
  for (const x of options) {
    const hand = [...p.dice, ...x.add];
    const rolling = hand.slice(held(p).length);
    const largest = Math.max(0, ...rolling);
    // Exact expected gain from taking the better of two independent rolls.
    const boost =
      favor && largest >= (deceptive ? 10 : 12)
        ? (largest ** 2 - 1) / (6 * largest)
        : 0;
    const power = mean(rolling) + sum(held(p).map((x) => x.value)) + boost;
    let score;
    if (name === "Aggressive")
      score = power + rand() * 5 - 0.1 * downtime(r, hand, p.cd);
    else if (name === "Conservative" || sacrifice)
      score =
        -x.pay -
        0.35 * downtime(r, hand, p.cd) +
        rand() * 3 +
        power * (sacrifice ? 0 : Math.min(0.8, 0.23 + pot / 100));
    else {
      // Logistic approximation to the difference between two roll distributions.
      const win =
        1 /
        (1 +
          Math.exp(
            (1.7 * (forecast.avg - power)) /
              Math.sqrt(forecast.v + variance(rolling)),
          ));
      const refund = sum(
        rolling.map(
          (d) => Math.floor((r.cost[d] * r.mult) / (v.stakes ? 2 : 1)) / d,
        ),
      );
      const cover =
        insurance && largest >= 10
          ? Math.max(0, r.cost[largest] - refund) * 0.6
          : 0;
      const future = dice.filter(
        (d) => !(r.delay[d] && hand.includes(d)) && !(p.cd[d] > 1),
      );
      const risk = p.gold - x.pay < Math.min(...future.map((d) => r.cost[d]));
      const lost = downtime(r, hand, p.cd);
      // Penalize synchronized downtime when the opponent can still field strong dice.
      const carry = opening ? pot : pot - p.initial - other.initial;
      const reserve =
        (0.31 * lost + 0.22 * Math.max(0, lost - forecast.lost)) /
        (1 + carry / 15);
      const expectedBet = forecast.bet - forecast.refund;
      score =
        win * (pot + expectedBet + x.pay) +
        (1 - win) * (refund + cover - (risk ? 12 : 0)) -
        x.pay -
        reserve +
        rand() * (adaptive ? 2 : deceptive ? 4 : 0.5);
    }
    if (score > high) {
      high = score;
      best = x;
    }
  }
  if (opening && deceptive && r.extra) {
    // Bank the cost of a hidden follow-up while retaining the option to pivot.
    if (best.add.length > 1 && rand() < 0.8) best.add = best.add.slice(0, 1);
    if (rand() < 0.45 + 0.25 * (m.raises || 0))
      best.pay += Math.min(p.gold - best.pay, 2 + Math.floor(rand() * 8));
  }
  return best;
}
