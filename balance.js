import { simulate } from "./simulation.js";
import { defaults, original, strategies, dice } from "./config.js";
// Reproducible non-cryptographic random stream for offline analysis only.
let seed = 1101;
const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
console.log(
  [
    "Version",
    "Strategy",
    "Opponent",
    "Games",
    "Wins",
    "Win rate (finished)",
    "Mean rounds (finished)",
    "Unfinished",
    "Rounds",
    ...dice.map((d) => "D" + d + " usage"),
  ].join(","),
);
for (const [version, delay] of [
  ["1.0", original],
  ["1.1", defaults.delay],
]) {
  for (const [i, a] of strategies.entries())
    for (const b of strategies.slice(i + 1)) {
      const ais = [a, b],
        count = 100;
      const rows = Object.fromEntries(
        simulate({ r: { ...defaults, delay, start: 100, roundLimit: 0 }, ais, count, limit: 500, rng }),
      );
      ais.forEach((name, j) => {
        const prefix = "P" + (j + 1) + " " + name;
        console.log(
          [
            version,
            name,
            ais[1 - j],
            count,
            rows[prefix + " wins"],
            rows[prefix + " win rate (finished)"],
            rows["Mean rounds (finished)"],
            rows.Unfinished,
            rows["Rounds played"],
            ...dice.map((d) => rows[prefix + " D" + d + " / rounds"]),
          ].join(","),
        );
      });
    }
}
