import { held, freezes, removed, canAdd } from "./engine.js?v=23";
import { dice } from "./config.js";
import { abilityCooldown, powers, targets, reinforcementCost } from "./abilities.js?v=25";
import { die, rackDie, isFrozen } from "./art.js?v=20";

const cube =
  '<path d="M32 7 53 18V43L32 56 11 43V18ZM11 18 32 30 53 18M32 30V56"/><circle cx="32" cy="18" r="2"/><circle cx="21" cy="34" r="2"/><circle cx="42" cy="35" r="2"/>';
const art = {
  challenger: [
    "#a6dbff",
    '<path fill="#233753" d="M9 4 18 8 51 47 47 51 8 15ZM55 4 46 8 13 47 17 51 56 15Z"/><path stroke-width="4" d="M6 38 25 56M39 56 58 38M14 49 6 57M50 49 58 57"/><g transform="translate(17 32) scale(.47)">' +
      cube +
      "</g>",
  ],
  banish: [
    "#ce81ff",
    '<ellipse cx="32" cy="43" rx="28" ry="13"/><ellipse cx="32" cy="43" rx="21" ry="8"/><path d="M8 17 13 29M55 12 50 31M33 3V9"/><g transform="translate(19 6) rotate(14) scale(.59)">' +
      cube +
      '</g><path stroke-width="4" d="M12 45Q32 56 52 45"/>',
  ],
  allin: [
    "#fd9d52",
    '<path fill="#5c361b" d="M7 8 25 4 35 15 50 12 54 21 47 33 28 39 13 28Z"/><path d="M15 29 35 15M21 34 40 16M29 36 46 16M12 13 27 9M5 39Q31 51 59 39L49 57H15Z"/><ellipse cx="45" cy="37" rx="9" ry="4"/><ellipse cx="19" cy="40" rx="8" ry="3"/><path d="M26 49 32 55 38 49"/>',
  ],
  sacrifice: [
    "#ff597e",
    '<path fill="#581322" d="M5 37H59V43H5ZM14 44H50L55 59H9Z"/><path d="M28 33 10 24 13 9 28 4 23 15 30 18 21 24ZM37 33 52 25 54 10 37 5 32 14 39 17 31 25ZM13 9 23 15M54 10 39 17M7 30 3 25M58 30 62 23"/><path fill="currentColor" d="M32 43Q20 56 32 56Q44 56 32 43Z"/>',
  ],
  fortune: [
    "#ffd666",
    cube +
      '<path d="M3 10 9 14M53 10 59 4M2 33H7M57 33H62M9 56 14 51M48 51 54 57"/>',
  ],
  sabotage: [
    "#ff756a",
    cube +
      '<path fill="currentColor" stroke="#391417" d="M39 0 16 32 30 29 22 63 47 22 34 26Z"/>',
  ],
  resurrection: [
    "#88e6ae",
    '<g transform="translate(18 -2) scale(.46)">' +
      cube +
      '</g><path d="M20 61 19 50 9 38 7 24 12 26 16 36 25 40 21 27 26 27 32 36 40 31 48 18 54 19 48 36 39 48 37 61M18 49 39 48M22 55 36 55M14 34 9 36M44 25 50 28"/>',
  ],
  freeze: [
    "#91e8ff",
    '<path d="M32 2 55 14 60 39 43 60 16 55 4 32 14 9ZM32 2V62M6 17 58 47M6 47 58 17M23 9 32 17 41 9M23 55 32 47 41 55M10 29 19 24 19 14M45 50V40L55 35M10 35 19 40V50M45 14V24L55 29"/>',
  ],
  reinforce: [
    "#ffc083",
    '<path d="M8 14C7 45 35 54 57 33L43 10C44 32 19 45 13 13ZM8 13H14M41 9 46 6 61 32 56 35ZM17 42V60L27 54 38 61V45M28 46V54M17 31 12 38M34 29 38 44"/>',
  ],
  stakes: [
    "#f4ae44",
    '<ellipse cx="22" cy="34" rx="16" ry="6"/><path d="M6 34V53Q22 64 38 53V34M6 41Q22 52 38 41M6 47Q22 58 38 47M41 53Q53 55 59 49V36Q52 31 42 34M42 40Q54 41 59 36M42 47Q53 48 59 43"/><circle cx="40" cy="17" r="12"/><path d="M40 10 45 17 40 24 35 17Z"/>',
  ],
  divine: [
    "#fff2b3",
    '<path d="M3 42 17 36 33 39 44 38Q48 42 42 45L28 46M44 41 57 31Q64 32 57 40L37 55 18 50 6 55ZM32 4 36 17 49 21 36 25 32 37 28 25 15 21 28 17ZM12 5 19 12M52 5 45 12M9 31 15 28M55 31 49 28"/>',
  ],
  nullify: [
    "#d49aff",
    '<circle cx="32" cy="32" r="6"/>' +
      [0, 90, 180, 270]
        .map(
          (a) =>
            `<path transform="rotate(${a} 32 32)" d="M30 22Q44 5 61 30Q57 7 35 7Q22 7 15 19"/>`,
        )
        .join(""),
  ],
};
function face(id, small = false) {
  const [name, stage, desc] = powers[id];
  return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${art[id][1]}</svg><b>${name}</b>${small ? "" : `<small>${stage}</small><span>${desc}</span>`}`;
}
export function card(id, attrs, small = false) {
  return `<button type="button" class="spell" style="--ink:${art[id][0]}" title="${powers[id].join(" · ")}" ${attrs}>${face(id, small)}</button>`;
}
export function draftHTML(chosen, waiting) {
  return `<div class="draft"><h2>Choose three abilities</h2><p>Pick 3 of 12. Each card has a 10-round cooldown. Both sets become public when locked.</p><div class="deck">${Object.keys(
    powers,
  )
    .map((id) =>
      card(
        id,
        `data-pick="${id}" aria-pressed="${chosen.includes(id)}" ${waiting ? "disabled" : ""}`,
      ),
    )
    .join("")}</div>
 <div class="seal"><button type="button" class="primary" data-lock ${chosen.length === 3 && !waiting ? "" : "disabled"}>${waiting ? "Waiting for opponent" : "Lock abilities · " + chosen.length + " / 3"}</button></div></div>`;
}
// The casting round is partial. Count only complete rounds the card must sit out.
function countdown(s, side, id) {
  const remaining = Math.min(abilityCooldown, (s.readyAt?.[side]?.[id] ?? 0) - s.round);
  return remaining > 0 ? remaining + (remaining === 1 ? " round left" : " rounds left") : "";
}

export function belt(s, other = false) {
  if (!s.cards?.[s.seat] || !s.cards[1 - s.seat]) return "";
  const i = other ? 1 - s.seat : s.seat;
  return (
    '<div class="belt">' +
    s.cards[i]
      .map((id) => {
        const cooldown = countdown(s, i, id);
        const ready = !other && targets(s, id).length;
        const short =
          !other &&
          id === "reinforce" &&
          s.phase === "post" &&
          s.self.gold < reinforcementCost(s);
        return card(
          id,
          `data-spell="${id}" data-side="${i}" data-state="${cooldown ? cooldown : short ? `Need ${reinforcementCost(s)}g` : ready ? "Ready" : "Held"}"`,
          true,
        );
      })
      .join("") +
    "</div>"
  );
}
export function notes(events, seat) {
  return events?.length
    ? '<p class="spell-log">' +
        events
          .map(
            (e) =>
              (e.actor === seat ? "You" : "Rival") +
              " · " +
              powers[e.id][0] +
              (e.target != null ? " D" + Math.abs(e.target) : "") +
              (e.cancelled ? " (cancelled)" : ""),
          )
          .join(" → ") +
        "</p>"
    : "";
}
export function details(p) {
  const lines = [];
  if (p.favorRolls) lines.push("Favor " + p.favorRolls.join(" / "));
  if (p.sabotaged)
    lines.push(
      "Sabotage " + p.sabotaged.old + " → " + p.rolls[p.sabotaged.index],
    );
  if (p.bonus != null)
    lines.push(
      "Bonus D6 · " +
        p.rolls[p.bonus] +
        (p.reinforcementFee ? " · " + p.reinforcementFee + "g paid" : ""),
    );
  for (const j of freezes(p))
    lines.push("Frozen D" + p.dice[j] + " · " + p.rolls[j]);
  for (const j of p.removed ?? [])
    lines.push("Removed D" + p.dice[j] + " · " + p.rolls[j]);
  if (p.divine != null && !removed(p, p.divine))
    lines.push("Divine D" + p.dice[p.divine]);
  return lines.length
    ? '<div class="spell-log">' + lines.join(" · ") + "</div>"
    : "";
}
export function status(s) {
  const frozen = [s.self, s.other].flatMap((p, i) =>
    held(p).map(
      (x) => (i ? "Rival" : "You") + " · Frozen D" + x.die + " = " + x.value,
    ),
  );
  for (const d of s.forced ?? [])
    frozen.push(
      "Challenger · D" + d + " locked · " + s.r.cost[d] + "g paid each",
    );
  if (s.allIn)
    frozen.push("All In · Fill affordable slots before rolling");
  if (s.nextAllIn) frozen.push("All In next round");
  if (s.phase === "summon" || s.phase === "raise")
    for (const e of s.events ?? []) {
      if (e.id === "banish" && !e.cancelled) {
        const mine = (e.actor === s.seat) === e.target > 0;
        const d = Math.abs(e.target);
        if ((mine ? s.self : s.other).cd[d])
          frozen.push(
            (mine ? "Your" : "Rival") + " D" + d + " banished · 3 rounds",
          );
      }
    }
  if (s.stakes) frozen.push("High Stakes · Double costs this round");
  if (s.nextStakes) frozen.push("Double costs next round");
  return frozen.length
    ? '<p class="spell-log">' + frozen.join(" · ") + "</p>"
    : "";
}
export const special = (phase) =>
  ["draft", "setup", "pre", "post", "react"].includes(phase);
export const afterRoll = (s) =>
  s.phase === "post" || s.reaction?.stage === "post";
function targetLabel(s, id, j, reacting = false) {
  if (j == null)
    return id === "reinforce"
      ? "Activate · " + reinforcementCost(s) + "g"
      : "Activate";
  const own = reacting ? s.other : s.self,
    rival = reacting ? s.self : s.other;
  const label = (mine) => (mine !== reacting ? "You" : "Rival");
  const icon = (d, value) => reacting ? "" : die(d, value);
  const roll = (hand, k) =>
    (reacting ? "" : die(hand.dice[k], hand.rolls?.[k] ?? held(hand)[k]?.value ?? hand.dice[k], isFrozen(hand, k))) +
    "D" +
    hand.dice[k] +
    (hand.rolls ? " · " + hand.rolls[k] : "") +
    (hand.bonus === k ? " (bonus)" : "");
  if (id === "challenger")
    return icon(j) + "Both · D" + j + " · " + s.r.cost[j] + "g each";
  if (id === "banish" || id === "resurrection")
    return icon(Math.abs(j)) + label(j > 0) + " · D" + Math.abs(j);
  if (id === "freeze")
    return label(j < 0) + " · " + roll(j < 0 ? own : rival, j < 0 ? -1 - j : j);
  if (id === "sacrifice") {
    const [a, b] = j.split(":").map(Number);
    return (
      label(true) +
      " " +
      roll(own, a) +
      " ↔ " +
      label(false) +
      " " +
      roll(rival, b)
    );
  }
  return roll(own, j);
}
function roster(p, r, label) {
  return (
    "<small>" +
    label +
    '</small><div class="public-rack">' +
    dice
      .map((d) => {
        const remaining = p.cd[d];
        const info = remaining ? "◷ " + remaining : r.cost[d] + "g";
        return `<span class="${remaining ? "resting" : ""}" role="img" aria-label="D${d}, ${remaining ? remaining + " rounds left" : r.cost[d] + " gold"}">${rackDie(p, d)}${info}</span>`;
      })
      .join("") +
    "</div>"
  );
}
export function windowHTML(s, label) {
  const reaction = s.phase === "react",
    post = afterRoll(s),
    setup = (s.reaction?.stage ?? s.phase) === "setup";
  const title = reaction
    ? "Reaction"
    : post
      ? "After the roll"
      : setup
        ? "Before summoning"
        : "Before the roll";
  const hand = (p, name) =>
    `<div class="rolls"><div>${name}${p.dice.map((d, j) => `<div class="${post ? "roll" : "unrolled"}${removed(p, j) ? " removed" : ""}">${die(d, p.rolls?.[j] ?? held(p)[j]?.value ?? d, isFrozen(p, j))}D${d}</div>`).join("")}${post ? " = " + p.total : ""}</div></div>${details(p)}`;
  const target = s.reaction;
  const dieTarget =
    target && !target.counter && target.target != null && !s.waiting
      ? " · " + targetLabel(s, target.id, target.target, true)
      : "";
  const rescue = setup && !s.self.dice.length && !canAdd(s.r, s.self);
  const prompt = reaction
    ? (target.counter ? "Nullify" : powers[target.id][0]) +
      dieTarget +
      " · " +
      (s.waiting ? "Reaction pending" : "Cancel with Nullify or allow it.")
    : rescue
      ? "No affordable die remains. Use Resurrection now or lose the match."
      : post
        ? "Play a card or pass. If your rival’s card takes effect, you can respond again with any eligible card."
        : "Use a highlighted card or pass for this window.";
  return `<div class="ability-window">
 <strong>${label} · ${s.other.gold} gold</strong>${belt(s, true)}
 <div id="arena"><h3>${title} · ${s.pot} gold</h3>${status(s)}
 ${setup ? roster(s.other, s.r, "Rival") : post ? hand(s.other, label) : "Opponent dice hidden"}
 ${setup ? roster(s.self, s.r, "You") : hand(s.self, "You")}${notes(s.events, s.seat)}</div>
 <strong>You · ${s.self.gold} gold</strong>${belt(s)}
 <p>${s.waiting ? "Waiting for " + label : prompt}</p>
 ${s.waiting ? "" : `<button type="button" data-pass class="primary">${reaction ? "Allow ability" : rescue ? "Pass and lose" : "Pass · " + title}</button>`}</div>`;
}
let popup;
export function closeCard() {
  popup?.close();
}
export function cardClick(event, s, chosen, send) {
  const b = event.target.closest(
    "[data-pick],[data-lock],[data-spell],[data-pass]",
  );
  if (!b || b.disabled) return;
  if (b.hasAttribute("data-pick")) {
    const id = b.dataset.pick;
    if (chosen.includes(id)) chosen.splice(chosen.indexOf(id), 1);
    else if (chosen.length < 3) chosen.push(id);
    else {
      b.closest(".draft").querySelector("p").textContent =
        "Three selected. Tap a selected card to replace it.";
      return;
    }
    const deck = b.closest(".draft");
    deck.querySelector("p").textContent =
      "Pick 3 of 12. Each card has a 10-round cooldown. Both sets become public when locked.";
    b.setAttribute("aria-pressed", chosen.includes(id));
    const lock = deck.querySelector("[data-lock]");
    lock.disabled = chosen.length !== 3;
    lock.textContent = "Lock abilities · " + chosen.length + " / 3";
  } else if (b.hasAttribute("data-lock")) send({ cards: [...chosen] });
  else if (b.hasAttribute("data-pass")) send({ pass: true });
  else {
    const id = b.dataset.spell,
      own = +b.dataset.side === s.seat;
    const options = own ? targets(s, id) : [];
    if (!popup) {
      popup = document.createElement("dialog");
      popup.className = "spell-detail";
      document.body.append(popup);
    }
    const cooldown = countdown(s, +b.dataset.side, id);
    const status = cooldown
      ? "On cooldown · " + cooldown
      : b.dataset.state + " · 10-round cooldown after use";
    popup.innerHTML =
      `<div class="spell" style="--ink:${art[id][0]}">${face(id)}</div><p>${status}</p>` +
      options
        .map((j, k) => {
          const text = targetLabel(s, id, j);
          return `<button data-target="${k}">${text}</button>`;
        })
        .join("") +
      "<button>Close</button>";
    popup.onclick = (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      popup.close();
      if (btn.dataset.target != null)
        send({ cast: id, target: options[+btn.dataset.target] });
    };
    popup.showModal();
  }
  return true;
}
export function flash(events) {
  if (!events?.length || document.hidden) return;
  const id = events.at(-1).id;
  const el = document.createElement("div");
  el.className = "spell-flash";
  el.style.setProperty("--ink", art[id][0]);
  el.innerHTML = face(id, true);
  document.body.append(el);
  setTimeout(() => el.remove(), 1250);
}
