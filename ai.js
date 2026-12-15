import { dice, price, sum } from "./config.js";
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
function prediction({ other: o, r, phase }, m) {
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
    if (!a.length || a.length > r.max || a.some((d) => o.cd[d])) continue;
    const c = price(r, a);
    if (c > o.gold + o.initial || (!r.extra && c < o.initial)) continue;
    const power = mean(a);
    let w = Math.exp(
      -Math.abs(c - target) /
        (c < target ? 3 + 7 * (m.extra || 0) : 4 + 5 * (m.raises || 0)),
    );
    if (m.n)
      w *=
        (1 + (12 * (m.freq[key(a)] || 0)) / m.n) *
        Math.exp(-Math.abs(power - m.power) / 10) *
        (a.includes(20) ? 1 - 0.65 * m.saved : 1);
    mass += w;
    total += w * power;
    square += w * (variance(a) + power ** 2);
  }
  const avg = total / mass;
  return { avg, v: Math.max(1, square / mass - avg ** 2) };
}
export function choose(name, v, m = {}, rand = Math.random) {
  const { r, self: p, phase, pot, other } = v;
  const opening = phase === "summon";
  const options = [];
  for (const add of combos) {
    if (
      (opening && !add.length) ||
      add.length + p.dice.length > r.max ||
      add.some((d) => p.cd[d] || p.dice.includes(d))
    )
      continue;
    const cost = price(r, add),
      pay = Math.max(0, cost - p.credit);
    if (pay <= p.gold) options.push({ add, pay });
  }
  if (name === "Random") {
    const x = options[Math.floor(rand() * options.length)];
    if (r.extra && rand() < 0.2)
      x.pay += Math.floor(rand() * (p.gold - x.pay + 1));
    return x;
  }
  const deceptive = name === "Deceiver",
    adaptive = name === "Adaptive";
  const forecast = ["Tactical", "Adaptive", "Deceiver"].includes(name)
    ? prediction(v, adaptive || deceptive ? m : {})
    : null;
  const sacrifice = deceptive && rand() < 0.19;
  let best,
    high = -Infinity;
  for (const x of options) {
    const hand = [...p.dice, ...x.add],
      power = mean(hand);
    let score;
    if (name === "Aggressive") score = power + rand() * 5;
    else if (name === "Conservative" || sacrifice)
      score =
        -x.pay +
        rand() * 3 +
        power * (sacrifice ? 0 : Math.min(0.8, 0.23 + pot / 100));
    else {
      // Logistic approximation to the difference between two roll distributions.
      const win =
        1 /
        (1 +
          Math.exp(
            (1.7 * (forecast.avg - power)) /
              Math.sqrt(forecast.v + variance(hand)),
          ));
      const refund = sum(hand.map((d) => Math.floor(r.cost[d] * r.mult) / d));
      const future = dice.filter(
        (d) => !(r.delay && hand.includes(d)) && !(p.cd[d] > 1),
      );
      const risk = p.gold - x.pay < Math.min(...future.map((d) => r.cost[d]));
      const reserve = r.delay ? sum(hand.map((d) => d * d)) / 145 : 0;
      const expectedBet = opening
        ? Math.min(other.gold, forecast.avg)
        : Math.min(other.gold, Math.max(0, forecast.avg - other.initial));
      score =
        win * (pot + expectedBet + x.pay) +
        (1 - win) * (refund - (risk ? 12 : 0)) -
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
