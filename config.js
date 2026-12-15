export const dice = [4, 6, 8, 10, 12, 20];
export const defaults = {
  start: 100,
  max: 3,
  delay: 1,
  mult: 1,
  extra: true,
  carry: true,
  cost: Object.fromEntries(dice.map((d) => [d, d / 2])),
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
      integer(r.max, 1, 6) &&
      integer(r.delay, 0, 100) &&
      Number.isFinite(r.mult) &&
      r.mult >= 0 &&
      r.mult <= 100 &&
      [r.extra, r.carry].every((x) => typeof x === "boolean") &&
      dice.every((d) => integer(r.cost[d], 1, 1000000)) &&
      dice.some((d) => r.cost[d] <= r.start),
    "Check rule ranges and make at least one die affordable.",
  );
}
