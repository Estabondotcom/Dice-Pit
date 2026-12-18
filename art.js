import { held, freezes, removed } from "./engine.js";
export const coin = '<i class="coin"></i>';
export const pile =
  '<div class="pile">' +
  [3, 6, 4]
    .map((n, j) =>
      Array.from(
        { length: n },
        (_, i) =>
          '<i style="left:' + j * 23 + "px;bottom:" + i * 5 + 'px"></i>',
      ).join(""),
    )
    .join("") +
  "</div>";
export const cloaks = {
  Golden: "#e6a126", Celestial: "#47359a",
  Red: "#df433c", Orange: "#f6872b", Yellow: "#ffda40", Green: "#3bb665",
  Blue: "#418def", Indigo: "#5649ca", Violet: "#bd65ed",
  White: "#fffaf0", Grey: "#999da6", Teal: "#539fa0",
};
export function portrait(i, color) {
  const trim = color === "Golden" ? `
    <path fill="#fff09a" stroke="#9c5416" d="M16 13l10 5 6-14 6 14 10-5-5 13-11-7-11 7Z"/>
    <path fill="#a23220" d="M32 9l3 6-3 3-3-3Z"/>
    <path stroke="#fff2aa" stroke-width="3" fill="none" d="M15 44l12 13M49 44L37 57M16 34l5-10M48 34l-5-10"/>`
    : color === "Celestial" ? `
    <ellipse cx="32" cy="14" rx="20" ry="7" fill="none" stroke="#90f7ff" stroke-width="2"/>
    <path fill="#ecffff" d="M32 2l2 7 6 2-6 2-2 7-2-7-6-2 6-2Z"/>
    <path fill="none" stroke="#7adfff" d="M16 48l7-2 3 9M48 48l-7-2-3 9"/>
    <g fill="#fff">${[[16,48],[23,46],[26,55],[48,48],[41,46],[38,55],[19,31],[45,31]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.6"/>`).join("")}</g>` : "";
  return (
    '<svg class="avatar" viewBox="0 0 64 64" style="color:' +
    (Object.hasOwn(cloaks, color) ? cloaks[color] : i ? "#bc543e" : cloaks.Teal) +
    '"><circle cx="32" cy="32" r="30" fill="#171414" stroke="#ae8956" stroke-width="2"/><path fill="currentColor" d="M9 49L17 41 14 36Q20 10 32 7Q46 11 50 36L47 41 55 49Q32 73 9 49"/><path fill="#101315" d="M18 36Q22 23 32 18Q43 24 46 36L32 51Z"/><path fill="#ffe5a6" d="M23 31l7 2-3 1ZM41 31l-7 2 3 1Z"/><path stroke="#edc988" fill="none" d="M15 37L32 52 49 37M20 32L32 18 44 32"/><path fill="#e4ba73" d="M32 47l4 5-4 6-4-6Z"/>' + trim + '</svg>'
  );
}
// Each die has one numbered face. The remaining paths shade its visible sides.
const shapes = {
  4: {
    edge: "#a0ec9d",
    label: [45, 73, 46],
    faces: [
      ["#196b24", "M52 7 97 76 87 92Z"],
      ["#20972e", "M52 7 87 92 3 92Z"],
    ],
  },
  6: {
    edge: "#abd6ff",
    label: [42, 72, 51],
    faces: [
      ["#518ff1", "M7 23 24 6 94 6 77 23Z"],
      ["#063784", "M77 23 94 6 94 76 77 93Z"],
      ["#104dbb", "M7 23H77V93H7Z"],
    ],
  },
  8: {
    edge: "#e0afff",
    label: [50, 54, 37],
    faces: [
      ["#a554dc", "M50 3 4 52 15 62Z"],
      ["#9243ce", "M50 3 96 52 85 62Z"],
      ["#48156c", "M4 52 15 62 85 62 96 52 50 97Z"],
      ["#7322a1", "M50 3 85 62 15 62Z"],
    ],
  },
  10: {
    edge: "#ffa0a6",
    label: [50, 59, 34],
    faces: [
      ["#da5363", "M50 3 19 30 6 54 20 49Z"],
      ["#bd394c", "M50 3 81 30 94 54 80 49Z"],
      ["#881328", "M6 54 20 49 50 97 19 69Z"],
      ["#741121", "M94 54 80 49 50 97 81 69Z"],
      ["#a52232", "M50 3 80 49 50 97 20 49Z"],
    ],
  },
  12: {
    edge: "#ffe1a2",
    label: [50, 61, 35],
    faces: [
      ["#f6ae40", "M50 3 76 11 67 25 33 25 24 11Z"],
      ["#e38c1c", "M24 11 33 25 20 58 6 63 7 34Z"],
      ["#e28b18", "M76 11 93 34 94 63 80 58 67 25Z"],
      ["#bb5b05", "M6 63 20 58 50 80 50 96 22 87Z"],
      ["#ad5004", "M94 63 78 87 50 96 50 80 80 58Z"],
      ["#c86b06", "M33 25 67 25 80 58 50 80 20 58Z"],
    ],
  },
  20: {
    edge: "#94f6ef",
    label: [50, 59, 27],
    faces: [
      ["#36d3c7", "M50 3 50 19 9 27Z M50 3 91 27 50 19Z"],
      ["#10afa8", "M9 27 50 19 22 66Z M91 27 78 66 50 19Z"],
      ["#059a97", "M9 27 22 66 9 74Z M91 27 91 74 78 66Z"],
      ["#006b70", "M9 74 22 66 50 97Z M91 74 50 97 78 66Z"],
      ["#00837f", "M22 66 78 66 50 97Z"],
      ["#008f8c", "M50 19 78 66 22 66Z"],
    ],
  },
};
// A translucent faceted shell leaves the numbered face unobstructed.
function iceBlock(face) {
  return `<svg class="die frozen" viewBox="0 0 100 100" aria-hidden="true">
    <path fill="#135395" stroke="#91edff" stroke-width="2" d="M4 18 20 3 84 6 97 18 95 83 80 97 15 94 3 81Z"/>
    <path fill="#65ccff" d="M4 18 20 3 84 6 97 18 84 23 16 21Z"/>
    <path fill="#b7f6ff" opacity=".55" d="M4 18 16 21 15 83 3 81ZM15 83 84 84 95 83 80 97 15 94Z"/>
    <path fill="#48aaff" d="M84 23 97 18 95 83 84 84Z"/>
    <g transform="translate(12 12) scale(.76)">${face}</g>
    <path fill="#a2f5ff" fill-opacity=".13" stroke="#a5efff" d="M11 22 18 15 83 16 90 22 88 83 81 89 16 87 10 80Z"/>
    <path fill="#ebffff" opacity=".5" d="M12 22 19 16 44 16 11 49ZM50 16H59L11 64V56ZM88 55 59 88 76 88 88 74Z"/>
    <path fill="none" stroke="white" stroke-linecap="round" stroke-width="2" d="M5 38 6 18 20 5 60 6M13 27V22L19 17 36 17M94 65 93 82 80 95 53 93M73 88H81L87 82"/>
    <path fill="#fff" d="M82 1 85 12 96 15 85 18 82 29 79 18 68 15 79 12ZM14 66 17 76 26 79 17 81 14 91 12 81 2 79 12 76Z"/>
  </svg>`;
}

export function rackDie(player, d) {
  const frozen = held(player).find(item => item.die === d);
  return frozen ? die(d, frozen.value, true) : die(d);
}

export function isFrozen(player, slot) {
  return !removed(player, slot) && (!!held(player)[slot] || freezes(player).includes(slot));
}

export function die(d, value = d, frozen = false) {
  const {
    edge,
    label: [x, y, size],
    faces,
  } = shapes[d];
  const facets = faces
    .map(([fill, path]) => `<path fill="${fill}" d="${path}"/>`)
    .join("");
  const face = `<g stroke="${edge}" stroke-width="1.25" stroke-linejoin="round">${facets}</g>
    <text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="bold" fill="white">${value}</text>`;
  return frozen ? iceBlock(face) : `<svg class="die" viewBox="0 0 100 100" aria-hidden="true">${face}</svg>`;
}

export function netBadge(net) {
  const tone = net > 0 ? "gain" : net < 0 ? "loss" : "even";
  const amount = net > 0 ? "+" + net : String(net);
  return `<span class="net-change ${tone}">${amount} gold net</span>`;
}
