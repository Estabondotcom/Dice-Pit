import { draft, move } from "./abilities.js";
import { die, pile } from "./art.js";
import { card } from "./cards.js?v=11";

// This board is never sent to the server or counted in practice statistics.
export function tutorial(invited = false) {
  const dialog = document.createElement("dialog");
  dialog.className = "lesson";
  dialog.setAttribute("aria-labelledby", "lesson-title");
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);

  const board = draft();
  const { g } = board;
  // D4, two Fortune rolls, rival D12 and D10, then the bonus D6.
  const rolls = [0.85, 0.12, 0.42, 0.86, 0.45, 0.72];
  function play(seat, action) {
    move(
      board,
      seat,
      { phase: g.phase, step: g.step, round: g.round, ...action },
      () => rolls.shift(),
    );
  }
  const cast = (id) => card(id, "data-next", true);
  const pick = (d, label) =>
    `<button class="lesson-pick" data-next>${die(d)}${label}</button>`;
  const faces = (p) =>
    p.dice
      .map((d, i) => `<span>${die(d, p.rolls[i])}D${d} · ${p.rolls[i]}</span>`)
      .join("");
  const table = ([you, rival]) => `
    <div class="lesson-hand">Sven · ${rival.total}${faces(rival)}</div>
    <div class="lesson-hand">You · ${you.total}${faces(you)}</div>`;
  const steps = [
    () => [
      "Welcome to Dice Pit",
      "Try one guided round against Sven. The rolls are scripted, and your rating and record are safe.",
      pile,
      "Start tutorial",
    ],
    () => [
      "Choose your cards",
      "This scripted practice does not affect your record. Start with 50 gold. Win by leaving your rival unable to summon, or lead in gold after 50 rounds. Pick three cards before each match. Both players see them once locked. Each works once.",
      '<div class="lesson-cards">' +
        ["fortune", "reinforce", "resurrection"]
          .map((id) => card(id, "disabled", true))
          .join("") +
        "</div>",
      "Lock these three",
    ],
    () => {
      play(0, { cards: ["fortune", "reinforce", "resurrection"] });
      play(1, { cards: ["fortune", "sabotage", "resurrection"] });
      return [
        "Initial summon",
        "Pick one to three different dice. Your payment stays hidden until Raise. Dice stay secret until Fight. Tap the D4 to start small.",
        pick(4, "Select D4 · 2g"),
      ];
    },
    () => [
      "Bank a surprise",
      "The D4 costs 2g. Commit 12g now to bank 10g of summoning credit. You can bluff only on the initial summon. Once confirmed, your dice and payment are locked.",
      '<div class="lesson-ledger">2g cost + 10g credit</div>',
      "Commit 12g",
    ],
    () => {
      play(0, { add: [4], pay: 12 });
      play(1, { add: [12, 10], pay: 11 });
      return [
        "Raise",
        "Sven committed 11g. His dice stay hidden until Fight. You may add dice once, up to three total. Credit pays first, then you pay the exact difference. Unused credit stays in the pot.",
        `<p>Pot · ${g.pot}g &nbsp; Your gold · ${g.players[0].gold}g</p>` +
          pick(20, "Add D20 · 0g extra"),
      ];
    },
    () => {
      play(0, { add: [20], pay: 0 });
      play(1, { add: [], pay: 0 });
      return [
        "Before the roll",
        "Tap Fortune’s Favor to use it on your D20. It rolls twice and keeps the higher value. An opponent with Nullify could cancel your card, but Sven doesn’t have it.",
        cast("fortune"),
      ];
    },
    () => {
      play(0, { cast: "fortune", target: 1 });
      play(1, { pass: true });
      return [
        "Fight",
        "Your D20 rolled 3 and 9, so you kept 9. Your D4 rolled its maximum, earning a 2g refund at payout. You’re three points behind. Tap Reinforcements to add a free D6 before the round ends.",
        table(g.players) + cast("reinforce"),
      ];
    },
    () => {
      play(0, { cast: "reinforce", target: null });
      const { players, award } = board.result;
      const [you] = players;
      return [
        "You win the round",
        `The extra D6 rolled 5. You get ${you.refund}g back and win the remaining ${award}g. Subtract your 12g payment to find your net gain. A tied roll would carry the remaining pot forward.`,
        table(players) +
          `<div class="lesson-ledger">+${you.net}g net · ${you.gold}g balance</div>`,
        "Next round",
      ];
    },
    () => [
      "Bring back your D20",
      "The D4, D6 and D8 are ready every round. D10 rests for one round, D12 for two and D20 for three. Tap Resurrection to clear your D20’s cooldown now.",
      cast("resurrection"),
    ],
    () => {
      play(0, { cast: "resurrection", target: 20 });
      return [
        "Ready to duel",
        "Your D20 is available again at its normal cost. You’ve spent all three cards. A new match gives you a fresh choice. Practice in Solo game or play a ranked match in the lobby.",
        pick(20, "Finish tutorial"),
      ];
    },
  ];
  let index = invited ? 0 : 1;
  function render() {
    const [title, copy, visual, action] = steps[index]();
    dialog.innerHTML = `
      <div class="lesson-top"><small>${index ? "Practice · " + index + " / " + (steps.length - 1) : "Guided practice"}</small>
      <button data-exit>${index ? "Exit" : "Skip"}</button></div>
      <h2 tabindex="-1" id="lesson-title">${title}</h2>
      <p>${copy}</p>${visual}
      ${action ? '<button class="primary" data-next>' + action + "</button>" : ""}`;
    dialog.querySelector("h2").focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }
  dialog.onclick = (e) => {
    if (e.target.closest("[data-exit]")) dialog.close();
    else if (e.target.closest("[data-next]")) {
      if (++index === steps.length) dialog.close();
      else render();
    }
  };
  render();
  dialog.showModal();
}
