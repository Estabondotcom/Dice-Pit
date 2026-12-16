import { minimum } from "./engine.js";

// Only the local, editable rack can use private selections and credit.
export function dieStatus(rules, player, d, selected, locked, editable) {
  const remaining = player.cd[d];
  if (remaining) return { css: "cool", status: remaining + " left", disabled: true };
  if (locked) return { css: "locked", status: "Locked", disabled: true };
  if (editable && selected.includes(d))
    return { css: "selected", status: "Picked", disabled: false };
  if (editable && minimum(rules, player, [...selected, d]) > player.gold)
    return { css: "costly", status: "Too costly", disabled: true };
  return { css: "", status: "Ready", disabled: !editable };
}
