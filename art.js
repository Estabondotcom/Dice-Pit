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
export function portrait(i) {
  return (
    '<svg class="avatar" viewBox="0 0 64 64" style="color:' +
    (i ? "#bc543e" : "#539fa0") +
    '"><circle cx="32" cy="32" r="30" fill="#171414" stroke="#ae8956" stroke-width="2"/><path fill="currentColor" d="M9 49L17 41 14 36Q20 10 32 7Q46 11 50 36L47 41 55 49Q32 73 9 49"/><path fill="#101315" d="M18 36Q22 23 32 18Q43 24 46 36L32 51Z"/><path fill="#ffe5a6" d="M23 31l7 2-3 1ZM41 31l-7 2 3 1Z"/><path stroke="#edc988" fill="none" d="M15 37L32 52 49 37M20 32L32 18 44 32"/><path fill="#e4ba73" d="M32 47l4 5-4 6-4-6Z"/></svg>'
  );
}
// Outer silhouette, central face and edge connections
const shapes = {
  4: [160, "50,4 97,88 3,88", "50,29 76,76 24,76", [0, 1, 2]],
  6: [
    209,
    "50,3 93,21 93,77 50,97 7,77 7,21",
    "18,26 82,26 82,76 18,76",
    [0, 1, 2, 2, 3, 0],
  ],
  8: [274, "50,2 93,59 50,98 7,59", "50,16 85,65 15,65", [0, 1, 2, 2]],
  10: [
    350,
    "50,2 95,40 80,73 50,98 20,73 5,40",
    "50,15 89,47 50,77 11,47",
    [0, 1, 1, 2, 3, 3],
  ],
  12: [
    32,
    "50,2 78,11 96,35 94,65 77,88 50,98 23,88 6,65 4,35 22,11",
    "50,17 84,42 71,78 29,78 16,42",
    [0, 0, 1, 1, 2, 2, 3, 3, 4, 4],
  ],
  20: [
    188,
    "50,2 92,25 92,75 50,98 8,75 8,25",
    "50,15 84,69 16,69",
    [0, 0, 1, 1, 2, 2],
  ],
};
let serial = 0;
export function die(d, label) {
  const id = serial++;
  const [h, outer, inner, map] = shapes[d],
    a = outer.split(" "),
    b = inner.split(" ");
  const face = (points, l) =>
    '<polygon points="' + points + '" fill="hsl(' + h + ",49%," + l + '%)"/>';
  const facets = a
    .map((pt, i) => {
      const j = (i + 1) % a.length;
      return (
        face(
          [pt, a[j], b[map[i]]].join(" "),
          [58, 36, 22, 28, 45, 64, 40, 52, 61, 70][i],
        ) +
        (map[i] !== map[j]
          ? face([a[j], b[map[i]], b[map[j]]].join(" "), i % 2 ? 31 : 48)
          : "")
      );
    })
    .join("");
  return (
    '<svg class="die" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="g' +
    id +
    '" x2=".45" y2="1"><stop stop-color="hsl(' +
    h +
    ',64%,53%)"/><stop offset="1" stop-color="hsl(' +
    h +
    ',65%,20%)"/></linearGradient></defs><g stroke="hsl(' +
    h +
    ',70%,79%)" stroke-width="1.25" stroke-linejoin="round">' +
    facets +
    '<polygon points="' +
    inner +
    '" fill="url(#g' +
    id +
    ')"/><polygon points="' +
    outer +
    '" fill="none" stroke-width="2"/></g><text x="50" y="' +
    (d === 4 ? 69 : d === 8 || d === 20 ? 60 : 57) +
    '" text-anchor="middle" font-size="' +
    (String(label).length > 2 ? 22 : 26) +
    '" font-weight="bold" fill="white">' +
    label +
    "</text></svg>"
  );
}
