import { matchup, phaseBanner } from "./phase.js";
import { sound, setSound, roundSounds } from "./sound.js";
import { dieStatus, refreshRack } from "./rack.js";
import {
  defaults,
  dice,
  names,
  price,
  original,
  strategies,
} from "./config.js";
import { game, commit, view, next, minimum } from "./engine.js";
import { choose, observe } from "./ai.js";
import { die, coin, portrait, pile, netBadge } from "./art.js";
const $ = (id) => document.getElementById(id);
const html = (id, s) => ($(id).innerHTML = s);
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem("pit-" + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, v) {
  try {
    localStorage.setItem("pit-" + key, JSON.stringify(v));
  } catch {}
}
let prefs = read("prefs", {
  ai: "Tactical",
  sound: false,
  speed: 1,
  fast: false,
  r: defaults,
});
// Migrate the former official setting, preserving custom durations and statistics.
if (typeof prefs.r.delay === "number") {
  prefs.r.delay =
    prefs.r.delay === 1
      ? { ...defaults.delay }
      : Object.fromEntries(dice.map((d) => [d, prefs.r.delay]));
  save("prefs", prefs);
}
// Upgrade the old default once, so players can still choose 100 later.
if (!prefs.startMigrated) {
  if (prefs.r.start === 100 && dice.some((d) => prefs.r.cost[d] <= defaults.start))
    prefs.r.start = defaults.start;
  prefs.startMigrated = true;
  save("prefs", prefs);
}
prefs.r.roundLimit ??= defaults.roundLimit;
if (!prefs.limitMigrated) {
  if (prefs.r.roundLimit === 100) prefs.r.roundLimit = defaults.roundLimit;
  prefs.limitMigrated = true;
  save("prefs", prefs);
}
let stats = read("stats", {});
let g, history, model, selected, plan;
const active = () => ["summon", "raise"].includes(g.phase);
const me = () => g.players[0];
const min = () => minimum(g.r, me(), selected);
const last = () => history.at(-1);
function reset() {
  g = game(prefs.r);
  history = [];
  model = {};
  prepare();
}
const full = () => g.phase === "raise" && me().dice.length === g.r.max;
async function prepare() {
  selected = [];
  $("pay").value = 0;
  if (active()) plan = choose(prefs.ai, view(g, 1), model);
  render();
  const current = g;
  if (g.round === 1 && g.phase === "summon") await matchup(prefs.ai, "You", prefs);
  if (active()) await phaseBanner(g.phase, g.round, prefs);
  if (current === g && full()) {
    if (!prefs.fast) await new Promise(resolve => setTimeout(resolve, 900 / prefs.speed));
    if (current === g && full()) advance();
  }
}
function select(d) {
  const old = min(),
    p = me();
  if (selected.includes(d)) selected = selected.filter((x) => x !== d);
  else {
    if (selected.length + p.dice.length >= g.r.max)
      return hint(
        "Maximum " + g.r.max + " dice. Deselect an unlocked die first.",
      );
    if (g.r.cost[d] + price(g.r, selected) > p.gold + p.credit)
      return hint("Not enough gold or credit.");
    selected.push(d);
  }
  if (g.phase === "raise" || !g.r.extra || +$("pay").value <= old || +$("pay").value < min())
    $("pay").value = min();
  sound("pick");
  refreshRack($("human"), g.r, p, selected);
  update();
}
function hint(s) {
  $("hint").textContent = s;
}
function update() {
  const p = me(),
    pay = $("pay").valueAsNumber;
  html(
    "info",
    "<div>Dice cost <b>" +
      price(g.r, [...p.dice, ...selected]) +
      "</b></div><div>Credit <b>" +
      Math.max(0, (pay || 0) + p.credit - price(g.r, selected)) +
      "</b></div>",
  );
  const raising = g.phase === "raise";
  $("minus").hidden = $("plus").hidden = raising;
  $("minus").disabled = pay <= min() || !g.r.extra;
  $("plus").disabled = pay >= p.gold || !g.r.extra;
  $("pay-label").textContent = raising ? "Gold due" : "Commit gold";
  $("pay").readOnly = raising || !g.r.extra;
  hint(
    g.phase === "raise"
      ? full() ? "All dice committed. Waiting for your opponent…" : "Credit is used first. Pay only the difference or confirm without adding dice."
      : g.r.extra
        ? "Commit extra gold to bluff or spend it as credit during the raise."
        : "Commit the exact cost of your dice.",
  );
  if (!Number.isInteger(pay) || pay < min() || pay > p.gold)
    hint("Enter whole gold between " + min() + " and " + p.gold + ".");
}
$("pay").oninput = update;
for (const [id, n] of [
  ["minus", -1],
  ["plus", 1],
])
  $(id).onclick = () => {
    $("pay").value = Math.min(
      me().gold,
      Math.max(min(), Number($("pay").value) + n),
    );
    update();
  };
$("action").onclick = (e) => {
  if (e.detail <= 1 && !document.querySelector(".phase-veil")) advance();
};
async function advance() {
  try {
    if (g.phase === "over") return reset();
    if (g.phase === "result") next(g);
    else {
      const h = commit(g, g.phase, [
        { add: selected, pay: $("pay").valueAsNumber },
        plan,
      ]);
      if (h) {
        history.push(h);
        observe(model, h.players[0], g.r);

        if (g.winner !== null) {
          const s = (stats[prefs.ai] ??= { games: 0, wins: 0, rounds: 0 });
          s.games++;
          s.wins += Number(g.winner === 0);
          s.rounds += g.round;
          save("stats", stats);
        }
        await phaseBanner("fight", g.round, prefs);
        roundSounds(h, 0, g.winner);
      } else sound("pick");
    }
    prepare();
  } catch (e) {
    hint(e.message);
  }
}
function side(p, i) {
  const label = i ? prefs.ai : "You";
  return (
    '<div class="identity">' +
    portrait(i) +
    "<div><small>" +
    (i ? "Opponent" : "Player") +
    "</small><strong>" +
    label +
    "</strong></div></div>" +
    '<div class="bank">' +
    coin +
    p.gold +
    "<small>" +
    (i && g.phase === "summon" ? "Bet hidden" : "In pot · " + (p.initial + p.raise)) +
    "</small></div>" +
    '<div class="rack">' +
    dice
      .map((d) => {
        const locked = p.dice.includes(d) && active() && !i;
        const { css: state, status, disabled } = dieStatus(
          g.r, p, d, selected, locked, !i && active(),
        );
        return (
          '<button class="' +
          state +
          '" data-d="' +
          d +
          '" ' +
          (disabled ? "disabled" : "") +
          ' aria-label="D' +
          d +
          " " +
          g.r.cost[d] +
          " gold, cooldown " +
          g.r.delay[d] +
          ", " +
          status +
          '">' +
          die(d) +
          "<span>" +
          coin +
          g.r.cost[d] +
          (g.r.delay[d] ? " · ◷" + g.r.delay[d] : "") +
          "<small>" +
          status +
          "</small>" +
          "</span></button>"
        );
      })
      .join("") +
    "</div>"
  );
}
const who = (i) => (i === 0 ? "You" : prefs.ai);
const netGold = (p) => netBadge(p.net);
const outcome = (h) =>
  h.winner === null
    ? "Tie · " + h.carry + (h.gameWinner === null ? " carried" : " left in pot")
    : who(h.winner) + (h.winner ? " wins · " : " win · ") + netGold(h.players[h.winner]);
const duels = (h) =>
  [h.runoff, h.sudden, h.tiebreak]
    .map((a, i) =>
      a.length
        ? " · " +
          ["Pot playoff", "Sudden death", "D20 tiebreak"][i] +
          " " +
          a.map((x) => x.join(" vs ")).join(", ")
        : "",
    )
    .join("");
function render() {
  const playing = active(),
    h = last();
  html(
    "phase",
    "Round " +
      g.round +
      (g.r.roundLimit ? " / " + g.r.roundLimit : "") +
      " <em>◆</em> " +
      {
        summon: "Initial summon",
        raise: "Raise",
        result: "Results",
        over: "Game over",
      }[g.phase] +
      (experimental() ? " · Experimental" : ""),
  );
  html("opponent", side(g.players[1], 1));
  html("human", side(me(), 0));
  $("human")
    .querySelectorAll("[data-d]")
    .forEach((b) => (b.onclick = () => select(+b.dataset.d)));
  html(
    "arena",
    playing
      ? '<div class="pot">' +
          pile +
          "<div><small>Shared pot</small>" +
          g.pot +
          ' <i>gold</i></div></div><div class="prompt">' +
          (g.phase === "summon"
            ? "Select " +
              (g.r.max === 1 ? "one die" : "1–" + g.r.max + " dice") +
              " to summon"
            : "Raise or hold") +
          "</div>"
      : '<div class="rolls">' +
          [1, 0]
            .map((i) => {
              const p = h.players[i];
              return (
                "<div>" +
                who(i) +
                p.dice
                  .map(
                    (d, j) =>
                      '<div class="roll ' +
                      (p.rolls[j] === d ? "crit" : "") +
                      '">' +
                      die(d, p.rolls[j]) +
                      "D" +
                      d +
                      (p.refunds[j] ? " +" + p.refunds[j] : "") +
                      "</div>",
                  )
                  .join("") +
                "<strong>= " +
                p.total +
                "</strong></div>" +
                netBadge(p.net)
              );
            })
            .join("") +
          "</div><div>" +
          (h.winner === null ? "Round tied" : "Round won by " + who(h.winner)) +
          duels(h) +
          "</div>",
  );
  $("payment").hidden = !playing || full();
  $("info").hidden = !playing;
  $("action").disabled = full();
  $("action").classList.toggle("committed", full());
  $("action").textContent = {
    summon: "Summon dice",
    raise: full() ? "Committed" : "Confirm raise",
    result: "Next Round",
    over: "New game",
  }[g.phase];
  if (playing) {
    refreshRack($("human"), g.r, me(), selected);
    update();
  }
  else
    hint(
      h.atLimit
        ? (g.winner ? "Defeat" : "Victory") + " · Round limit · " +
          (h.tiebreak.length ? "D20 tiebreak" : "Most gold") +
          " · " + h.players.map(p => p.gold).join(" vs ")
        : g.winner === null
        ? "Cooldowns shown for next round."
        : (g.winner ? "Defeat" : "Victory") +
            " · " +
            g.players
              .map((p, i) =>
                p.out
                  ? who(i) + " eliminated" + (p.blocked ? " by cooldown" : "")
                  : "",
              )
              .filter(Boolean)
              .join(" · "),
    );
  html(
    "last",
    h
      ? '<button data-open="history">Round ' +
          h.round +
          " · " +
          h.players.map((p) => p.total).join(" vs ") +
          " · " +
          outcome(h) +
          " ›</button>"
      : "",
  );
}
import { validate } from "./config.js";
const dialog = document.querySelector("dialog");
const experimental = (r = prefs.r) =>
  JSON.stringify({ ...r, start: defaults.start, roundLimit: defaults.roundLimit }) !== JSON.stringify(defaults);
const field = (key, title, value, min = 1, max = 1000000, step = 1) =>
  "<label>" +
  title +
  '<input name="' +
  key +
  '" ' +
  (typeof value === "boolean"
    ? 'type="checkbox" ' + (value ? "checked" : "")
    : 'type="number" required min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      value +
      '"') +
  "></label>";
const selectAI = (k, t, v) =>
  "<label>" +
  t +
  '<select name="' +
  k +
  '">' +
  (k === "ai" ? names : [...new Set([...names, ...strategies])])
    .map(
      (n) => "<option " + (v === n ? "selected" : "") + ">" + n + "</option>",
    )
    .join("") +
  "</select></label>";
function preset(delay) {
  if (dice.every((d) => delay[d] === defaults.delay[d])) return "1.1";
  if (dice.every((d) => delay[d] === 1)) return "1.0";
  return "custom";
}
const limitField = r => field("roundLimit", "Round limit (0 = off)", r.roundLimit, 0, 10000);
function rulesForm(r) {
  return (
    field("start", "Starting gold", r.start) +
    limitField(r) +
    '<label>Cooldowns<select id="preset"><option value="1.1">1.1 — Graduated</option><option value="1.0">1.0 — Original</option><option value="custom" disabled>Custom</option></select></label>' +
    "<details><summary>Experimental rules</summary>" +
    dice.map((d) => field("d" + d, "D" + d + " cost", r.cost[d])).join("") +
    field("max", "Dice limit", r.max, 1, 6) +
    dice
      .map((d) => field("cd" + d, "D" + d + " cooldown", r.delay[d], 0, 100))
      .join("") +
    field("mult", "Refund multiplier", r.mult, 0, 100, 0.01) +
    field("extra", "Allow initial overpayment", r.extra) +
    field("carry", "Carry ties", r.carry) +
    '<p>Fractional refunds round down. If claims exceed the pot, each gets a proportional share rounded down. With carry off, a free D20 playoff awards tied pots.</p></details><button type="button" id="restore">Restore default rules</button>'
  );
}
function getRules(f, base) {
  const r = structuredClone(base);
  for (const k of Object.keys(r))
    if (f[k]) r[k] = typeof r[k] === "boolean" ? f[k].checked : +f[k].value;
  for (const d of dice) if (f["d" + d]) r.cost[d] = +f["d" + d].value;
  for (const d of dice) if (f["cd" + d]) r.delay[d] = +f["cd" + d].value;
  validate(r);
  return r;
}
function record(h) {
  return (
    "<details><summary>Round " +
    h.round +
    " · " +
    outcome(h) +
    "</summary><p>Pot before refunds " +
    h.gross +
    duels(h) +
    "</p>" +
    h.players
      .map(
        (p, i) =>
          "<p><b>" +
          who(i) +
          " · " +
          p.total +
          " rolled</b><br>" +
          p.dice
            .map(
              (d, j) =>
                "D" +
                d +
                " → " +
                p.rolls[j] +
                (p.rolls[j] === d ? " ★ +" + p.refunds[j] : ""),
            )
            .join(" · ") +
          "<br>Initial " +
          p.initial +
          " · Raise " +
          p.raise +
          " · Unused " +
          p.credit +
          "<br>Refund " +
          p.refund +
          " · " +
          netGold(p) +
          " · Balance " +
          p.gold +
          "<br>Cooldown " +
          (dice
            .filter((d) => p.cd[d])
            .map((d) => "D" + d + " (" + p.cd[d] + ")")
            .join(", ") || "none") +
          (p.out ? " · Eliminated" : "") +
          "</p>",
      )
      .join("") +
    (h.gameWinner === null ? "<p>Carryover " : "<p>Remaining pot ") +
    h.carry +
    (h.atLimit ? " · Round limit" : "") +
    (h.gameWinner !== null ? " · Game won by " + who(h.gameWinner) : "") +
    "</p></details>"
  );
}
function cooldownTable(rules) {
  const rows = dice.map((d) => {
    const rounds = rules.delay[d];
    const wait = rounds === 0 ? "None" : rounds + (rounds === 1 ? " round" : " rounds");
    return `<tr><th scope="row">D${d}</th><td>${rules.cost[d]}g</td><td>${wait}</td><td>Round ${2 + rounds}</td></tr>`;
  });
  return `<table class="cooldowns"><caption>If summoned in round 1</caption>
    <thead><tr><th>Die</th><th>Cost</th><th>Cooldown</th><th>Ready</th></tr></thead>
    <tbody>${rows.join("")}</tbody></table>`;
}
const rulesText = `<h2>Official rules · 1.1</h2>
<p>Each side starts with ${defaults.start} fictional gold. Win by leaving your rival unable to afford any available die next round.</p>
<h3>1 · Summon in secret</h3><p>Pick one to three different dice. Each costs half its sides. Tap again to deselect before confirming. Only the initial summon allows extra gold for bluffing. Your opponent’s payment stays hidden until Raise begins. The dice and their count stay secret until Fight.</p>
<h3>2 · Raise once</h3><p>Add dice up to three total or pass. Credit is spent first and you pay exactly the remaining cost. No extra gold or bluffing is allowed during Raise. A full hand automatically passes. For example, commit 12 for a D4 and add a D20 for zero. Unused credit stays in the pot.</p>
<h3>3 · Reveal</h3><p>Maximum rolls refund the die cost from the pot first. Highest sum takes the rest. Ties carry the remainder forward.</p>
<h3>4 · Dice cooldowns</h3>
<p>Each summoned die sits out the number of full rounds shown beside ◷. You can use D4, D6 and D8 every round, once each per round.</p>
${cooldownTable(defaults)}
<p>For example, summon a D20 in round 1 and it sits out rounds 2, 3 and 4. It returns in round 5.</p>
<p>Both racks show how many rounds are left. At reveal, the count starts with the next round. Wins, losses, ties and critical refunds all follow the same schedule. Unused dice never start a new cooldown.</p>
<h3>5 · Elimination</h3>
<p>After payouts, you lose if you cannot afford any die available next round. The D4 is always ready next round, so 2 gold keeps you in the game. If neither side can play, free D20 rolls decide the game, repeating ties without refunds.</p>
<h3>6 · Round limit</h3>
<p>Games last up to ${defaults.roundLimit} rounds by default. If both sides survive the final payout, the player with more gold wins. Gold left in a tied pot counts for neither side. Equal balances trigger free D20 rolls until one player rolls higher, with no refunds. Change the limit in Settings or enter 0 to play until elimination.</p>`;
function show(page, r = prefs.r) {
  let body = "";
  if (page === "rules") {
    const custom = dice.some((d) => r.delay[d] !== defaults.delay[d] || r.cost[d] !== defaults.cost[d]);
    body = (custom ? "<h3>Current match · Custom dice</h3>" + cooldownTable(r) : "") + rulesText;
  }
  if (page === "history")
    body =
      "<h2>History</h2>" +
      ([...history].reverse().map(record).join("") ||
        "<p>No completed rounds yet.</p>");
  if (page === "settings")
    body =
      "<h2>Settings</h2><form>" +
      selectAI("ai", "Opponent", prefs.ai) +
      field("start", "Starting gold", prefs.r.start) +
      limitField(prefs.r) +
      field("speed", "Animation speed ×", prefs.speed, 0.25, 4, 0.25) +
      field("sound", "Sound", prefs.sound) +
      field("fast", "Fast play", prefs.fast) +
      '<p>Changing gold, round limit or opponent starts a new game.</p><button type="submit">Save settings</button><button name="fresh">New game</button></form><button data-open="playtest">Playtesting</button><button data-open="rules">Rules</button><h3>Lifetime statistics</h3>' +
      names
        .map((n) =>
          stats[n]
            ? "<p>" +
              n +
              " · " +
              stats[n].wins +
              " wins / " +
              stats[n].games +
              " games · " +
              stats[n].rounds +
              " rounds</p>"
            : "",
        )
        .join("") +
      '<button id="clear">Reset statistics</button>';
  if (page === "playtest")
    body =
      "<h2>Playtesting</h2><p>Experimental changes start a new game.</p><form>" +
      rulesForm(r) +
      '<button type="submit">Start new game</button></form>';
  if (page === "simulation") body = simulationForm(r);
  html("panel", body + '<p role="alert" id="error"></p>');
  if (!dialog.open) dialog.showModal();
  if ($("clear"))
    $("clear").onclick = () => {
      if (confirm("Erase lifetime statistics?")) {
        stats = {};
        save("stats", stats);
        show(page);
      }
    };
  if ($("preset")) {
    const menu = $("preset"),
      fields = menu.form.elements;
    menu.value = preset(r.delay);
    menu.onchange = () => {
      const values = menu.value === "1.0" ? original : defaults.delay;
      for (const d of dice) fields["cd" + d].value = values[d];
    };
    for (const d of dice)
      fields["cd" + d].oninput = () =>
        (menu.value = preset(
          Object.fromEntries(
            dice.map((x) => [x, fields["cd" + x].valueAsNumber]),
          ),
        ));
  }
  if ($("restore"))
    $("restore").onclick = () => {
      $("preset").value = "1.1";
      const form = dialog.querySelector("form");
      const fields = new DOMParser().parseFromString(
        rulesForm(defaults),
        "text/html",
      );
      for (const x of fields.querySelectorAll("input")) {
        const y = form.elements[x.name];
        y.value = x.value;
        y.checked = x.checked;
      }
    };
  const form = dialog.querySelector("form");
  if (form)
    form.onsubmit = (e) => {
      e.preventDefault();
      try {
        const f = form.elements,
          rules = getRules(f, prefs.r);
        if (page === "simulation") return runSim(f, rules);
        const restart =
          page === "playtest" ||
          e.submitter?.name === "fresh" ||
          rules.start !== prefs.r.start ||
          rules.roundLimit !== prefs.r.roundLimit ||
          f.ai.value !== prefs.ai;
        prefs.r = rules;
        if (page === "settings")
          Object.assign(prefs, {
            ai: f.ai.value,
            speed: +f.speed.value,
            sound: f.sound.checked,
            fast: f.fast.checked,
          });
        save("prefs", prefs);
        effects();
        if (restart) reset();
        dialog.close();
      } catch (err) {
        $("error").textContent = err.message;
      }
    };
}
$("close").onclick = () => dialog.close();
document.addEventListener("click", (e) => {
  const page = e.target.closest("[data-open]")?.dataset.open;
  if (page) show(page);
});
let worker;
function simulationForm(r) {
  return (
    "<h2>Simulation</h2><p>Runs independently of your match. Close to stop.</p><form>" +
    '<p><a href="./balance.csv" download>Download comparison of both presets (CSV)</a></p>' +
    selectAI("one", "Player 1", "Tactical") +
    selectAI("two", "Player 2", "Aggressive") +
    field("count", "Games · 100 / 1,000 / 10,000", 100, 1, 10000) +
    field("limit", "Simulation cutoff", 500, 1, 10000) +
    "<p>Games still running at the simulation cutoff count as unfinished.</p>" +
    rulesForm(r) +
    '<button type="submit">Run batch</button></form><div id="results"></div>'
  );
}
dialog.onclose = () => worker?.terminate();
function runSim(f, r) {
  worker?.terminate();
  worker = new Worker(new URL("./worker.js", import.meta.url), {
    type: "module",
  });
  const count = +f.count.value;
  html("results", "Running…");
  worker.onmessage = ({ data: { rows, done } }) => {
    if (!rows) return html("results", done + " / " + count);
    html(
      "results",
      '<button id="csv">Export CSV</button><table>' +
        rows
          .map(([k, v]) => "<tr><td>" + k + "</td><td>" + v + "</td></tr>")
          .join("") +
        "</table>",
    );
    $("csv").onclick = () => {
      const a = document.createElement("a");
      a.download = "dice-pit.csv";
      a.href = URL.createObjectURL(
        new Blob(
          [["Metric,Value", ...rows.map((x) => x.join(","))].join("\r\n")],
          { type: "text/csv" },
        ),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
  };
  worker.onerror = (e) =>
    ($("results").textContent = e.message || "Worker failed to load.");
  worker.postMessage({
    r,
    count,
    limit: +f.limit.value,
    ais: [f.one.value, f.two.value],
  });
}
function effects() {
  document.body.style.setProperty(
    "--duration",
    prefs.fast ? "0s" : 0.5 / prefs.speed + "s",
  );
  setSound($("mute"), prefs.sound);
}
$("mute").onclick = () => {
  prefs.sound = !prefs.sound;
  save("prefs", prefs);
  effects();
  sound("pick");
};
effects();
reset();

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !document.querySelector("dialog[open], .phase-veil"))
    phaseBanner(active() ? g.phase : "result", g.round, prefs);
});
