export const dice = [4, 6, 8, 10, 12, 20];
export const original = Object.fromEntries(dice.map((d) => [d, 1]));
export const strategies = [
  "Strongest",
  "Small trio",
  "Sacrifice",
  "Save trio",
  "Stagger",
  "Tactical",
  "Adaptive",
];
export const defaults = {
  start: 50,
  max: 3,
  delay: { 4: 0, 6: 0, 8: 0, 10: 1, 12: 2, 20: 3 },
  mult: 1,
  extra: true,
  carry: true,
  cost: Object.fromEntries(dice.map((d) => [d, d / 2])),
  roundLimit: 100,
};
export const names = [
  "Random",
  "Aggressive",
  "Conservative",
  "Tactical",
  "Deceiver",
  "Adaptive",
];
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const price = (r, a) => sum(a.map((d) => r.cost[d]));
export function check(ok, message) {
  if (!ok) throw Error(message);
}
export function validate(r) {
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  check(
    integer(r.start, 1, 1000000) &&
      integer(r.roundLimit, 0, 10000) &&
      integer(r.max, 1, 6) &&
      dice.every((d) => integer(r.delay?.[d], 0, 100)) &&
      Number.isFinite(r.mult) &&
      r.mult >= 0 &&
      r.mult <= 100 &&
      [r.extra, r.carry].every((x) => typeof x === "boolean") &&
      dice.every((d) => integer(r.cost[d], 1, 1000000)) &&
      dice.some((d) => r.cost[d] <= r.start),
    "Check rule ranges and make at least one die affordable.",
  );
}
