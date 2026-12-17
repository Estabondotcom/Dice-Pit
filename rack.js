import { minimum } from "./engine.js";

// Only the local, editable rack can use private selections and credit.
export function dieStatus(rules, player, d, selected, locked, editable) {
  const remaining = player.cd[d];
  if (remaining) return { css: "cool", status: remaining + " left", disabled: true };
  if (locked) return { css: "locked", status: "Locked", disabled: true };
  if (editable && selected.includes(d))
    return { css: "selected", status: "Picked", disabled: false };
  if (editable && player.dice.length >= rules.max)
    return { css: "", status: "Full", disabled: true };
  if (editable && minimum(rules, player, [...selected, d]) > player.gold)
    return { css: "costly", status: "Too costly", disabled: true };
  return { css: "", status: "Ready", disabled: !editable };
}

// Keep touch targets and keyboard focus stable while editing a hand.
export function refreshRack(rack, rules, player, selected) {
  for (const button of rack.querySelectorAll("[data-d]")) {
    const d = Number(button.dataset.d);
    const locked = player.dice.includes(d);
    const { css, status, disabled } = dieStatus(
      rules, player, d, selected, locked, true,
    );
    button.className = css;
    button.disabled = disabled;
    button.setAttribute("aria-pressed", locked || selected.includes(d));
    button.setAttribute("aria-label",
      `D${d} ${rules.cost[d]} gold, cooldown ${rules.delay[d]}, ${status}`);
    button.querySelector("small").textContent = status;
  }
}
