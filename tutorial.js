import { draft, move } from "./abilities.js?v=23";
import { defaults } from "./config.js";

export function tutorial(invited = false) {
  const start = () => location.assign("./solo.html?tutorial");
  if (!invited) return start();
  const dialog = document.createElement("dialog");
  dialog.className = "lesson";
  dialog.setAttribute("aria-labelledby", "lesson-title");
  dialog.innerHTML = `<h2 id="lesson-title">Welcome to Dice Pit</h2>
    <p>Play three guided rounds against Sven. Learn to summon dice, turn a loss into a win and use Fortune’s Favor. Scripted rolls won’t affect your record.</p>
    <button data-exit>Skip</button><button class="primary" data-next>Start tutorial</button>`;
  dialog.querySelector("[data-exit]").onclick = () => dialog.close();
  dialog.querySelector("[data-next]").onclick = start;
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

// Only the isolated training board uses scripted opponents and rolls.
// The regular engine still checks payments, ability timing and payouts.
const rounds = [
  {
    die: 8,
    rolls: [
      [4, 4],
      [6, 5],
      [8, 6],
    ],
  },
  {
    die: 8,
    rolls: [
      [10, 5],
      [8, 7],
      [6, 4],
    ],
  },
  {
    die: 12,
    rolls: [
      [20, 4],
      [20, 17],
      [4, 2],
      [12, 10],
    ],
  },
];

export function practiceBoard() {
  const board = draft({ ...defaults, roundLimit: rounds.length });
  const rolls = rounds.flatMap((r) => r.rolls);
  const rng = () => {
    const [sides, value] = rolls.shift();
    return (value - 0.5) / sides;
  };
  const { g } = board;
  function rival() {
    while (g.phase !== "over" && !board.pending[1]) {
      const d = rounds[g.round - 1].die;
      const action = {
        draft: { cards: ["fortune", "sabotage", "resurrection"] },
        summon: { add: [d], pay: g.r.cost[d] },
        raise: { add: [], pay: 0 },
      }[g.phase] || { pass: true };
      move(
        board,
        1,
        { phase: g.phase, round: g.round, step: g.step, ...action },
        rng,
      );
    }
  }
  rival();
  return {
    board,
    play(action) {
      move(board, 0, action, rng);
      rival();
    },
  };
}

function instruction({ phase, round, players }, chosen, selected, pay) {
  const die = (d) => '#human [data-d="' + d + '"]';
  const action = (text) => ["#action", text];
  if (phase === "draft")
    return [
      [
        '[data-pick="fortune"]',
        `In Dice Pit, you and a rival spend gold to summon dice. The higher roll total wins the pot. Win the match by leaving your rival unable to afford a die or by having more gold at the round limit.\n\nFirst, pick Fortune’s Favor to roll a die twice and keep the higher result.`,
      ],
      [
        '[data-pick="reinforce"]',
        "Pick Reinforcements. Pay 3 gold to add a D6 after you see the rolls.",
      ],
      [
        '[data-pick="resurrection"]',
        "Pick Resurrection to fill your last slot. It clears a die cooldown on either side. Card cooldowns are separate.",
      ],
      [
        "[data-lock]",
        "Lock your three cards. Both players can see them. Each card rests for 10 full rounds after use.",
      ],
    ][chosen.length];
  if (phase === "setup")
    return [
      "[data-pass]",
      "Resurrection could clear your D10 cooldown before summoning. Pass to save it and use the D20.",
    ];
  if (phase === "summon") {
    if (!selected.length)
      return [
        [
          die(4),
          "Tap the D4. It costs 2 gold. Your dice stay hidden until Fight.",
        ],
        [
          die(10),
          "Tap the D10. A bigger die can roll higher, but this one will sit out next round.",
        ],
        [
          die(20),
          "The D10 is cooling down. Tap the D20 to give Fortune’s Favor a big range.",
        ],
      ][round - 1];
    if (round === 1 && pay === 2)
      return [
        "#plus",
        "Tap + once to bank 1 gold of credit. Only the initial summon allows extra gold.",
      ];
    return action(
      round === 1
        ? "Commit 3 gold. Your D4 locks in and the extra gold helps pay for your raise."
        : "Summon your die. Both bets will appear during Raise.",
    );
  }
  if (phase === "raise") {
    if (!selected.length && round === 1)
      return [
        die(6),
        "Sven paid 4 gold. Add a D6. Your credit covers 1 of its 3 gold.",
      ];
    if (!selected.length && round === 3)
      return [
        die(4),
        "Add a D4 for 2 gold. You’ll choose which die gets Fortune’s Favor next.",
      ];
    return action(
      round === 2
        ? "Hold with the D10 alone. Confirm without adding dice or paying more."
        : "Confirm your raise. You pay only the remaining cost.",
    );
  }
  if (phase === "pre" && round === 3 && players[0].fortune != null)
    return ["[data-pass]", "Fortune’s Favor is ready. Pass on Resurrection to roll your dice."];
  if (phase === "pre" && round === 3)
    return [
      '[data-side="0"][data-spell="fortune"]',
      "Tap Fortune’s Favor before rolling, then choose your D20.",
    ];
  if (phase === "post" && round === 2)
    return [
      '[data-side="0"][data-spell="reinforce"]',
      "You’re losing 5 to 7. Tap Reinforcements, then Activate. A 3 or higher wins.",
    ];
  if (phase === "pre")
    return [
      "[data-pass]",
      "Pass before the roll. Save Fortune’s Favor for round three.",
    ];
  if (phase === "post")
    return [
      "[data-pass]",
      "You lead 9 to 6. Pass to keep Reinforcements for later. Your D4 rolled its maximum and refunds 2 gold.",
    ];
  return action(
    [
      "You won 9 to 6 without cards. After your payments and refund, you gained 4 gold. Start round two.",
      "The bonus D6 rolled 4, turning 5–7 into a 9–7 win. The countdown on Reinforcements shows how many full rounds it must sit out. Start the final round.",
      "Fortune’s Favor kept 17 instead of 4. You won 19–10 instead of losing 6–10. Training complete! Ranked games last up to 50 rounds.",
    ][round - 1],
  );
}

export function coach() {
  document.body.classList.add("training");
  const tip = document.createElement("aside");
  tip.id = "coach";
  tip.innerHTML =
    '<a href="./index.html">Exit tutorial</a><b></b><div id="guidance" role="status"></div>';
  tip.querySelector("#guidance").style.whiteSpace = "pre-line";
  document.querySelector("main").before(tip);
  return function guide(g, chosen, selected) {
    const [selector, message] = instruction(
      g,
      chosen,
      selected,
      Number(document.getElementById("pay").value),
    );
    const target = document.querySelector(selector);
    for (const control of document.querySelectorAll(
      "main button, main input",
    )) {
      control.disabled = control !== target;
      control.classList.toggle("guided", control === target);
      control.removeAttribute("aria-describedby");
    }
    if (g.phase === "over") target.textContent = "Finish tutorial";
    tip.querySelector("b").textContent =
      g.phase === "draft"
        ? "Guided practice · Scripted rolls"
        : "Practice · Round " + g.round + " of 3";
    tip.querySelector("div").textContent = message;
    target.setAttribute("aria-describedby", "guidance");
    const popup = document.querySelector(".spell-detail[open]");
    if (popup) {
      const options = popup.querySelectorAll("[data-target]");
      options.forEach((button, i) => {
        button.disabled = i !== 0;
        button.classList.toggle("guided", i === 0);
      });
      popup.querySelector("p").textContent =
        g.phase === "pre"
          ? "Choose D20 to roll it twice."
          : "Pay 3 gold into the pot to roll a bonus D6.";
      return;
    }
    const result = ["result", "over"].includes(g.phase);
    document.body.classList.toggle("lesson-result", result);
    if (result) {
      document.getElementById("arena").style.scrollMarginTop =
        tip.offsetHeight + 6 + "px";
      document.getElementById("arena").scrollIntoView({ block: "start" });
      return;
    }
    const bounds = target.getBoundingClientRect();
    target.style.scrollMarginTop = tip.offsetHeight + "px";
    if (
      bounds.top < tip.getBoundingClientRect().bottom + 10 ||
      bounds.bottom > innerHeight - 16
    )
      target.scrollIntoView({ block: "center" });
  };
}
