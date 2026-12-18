import { defaults, dice } from "./config.js";
import { powers } from "./abilities.js?v=16";

export function cooldownTable(rules) {
  const rows = dice.map((d) => {
    const rounds = rules.delay[d];
    const wait =
      rounds === 0 ? "None" : rounds + (rounds === 1 ? " round" : " rounds");
    return `<tr><th scope="row">D${d}</th><td>${rules.cost[d]}g</td><td>${wait}</td><td>Round ${2 + rounds}</td></tr>`;
  });
  return `<table class="cooldowns"><caption>If summoned in round 1</caption>
    <thead><tr><th>Die</th><th>Cost</th><th>Cooldown</th><th>Ready</th></tr></thead>
    <tbody>${rows.join("")}</tbody></table>`;
}

const rankedRules = `
  <details id="ranked"><summary>Rankings, leaving and timeouts</summary>
    <p>All online games count toward your rating and win/loss record, including Play Computer. You start at 1,000. Beating a higher-rated rival earns more points. Computer ratings stay fixed. Solo practice is unranked.</p>
    <p>Challenge anyone, even offline. Invitations expire after seven days. Leave and resume from My games without forfeiting. Resigning gives your opponent the win.</p>
    <p>After seven days without a move, the player waiting for the other to act wins. If neither has submitted, the higher gold balance wins. Equal balances go to a D20 roll-off.</p>
  </details>`;

export function rulebook({ ranked = false } = {}) {
  return `<section class="rulebook">
    <h2>${ranked ? "Ranked" : "Official"} rules</h2>
    <p><b>${defaults.start} gold each · ${defaults.roundLimit} rounds${ranked ? " maximum" : " by default"}</b></p>
    <p>Win by leaving your rival unable to summon next round, or finish with more gold at the round limit.</p>
    <details open><summary>How to play</summary>
      <p><b>Choose your cards.</b> Pick three different abilities in secret from twelve cards. There are 220 combinations. Both sets become public once locked. Each card rests for 10 full rounds after use. Play it in round 1 and it returns in round 12. Both sides can see when each card returns.</p>
      <p><b>Before summoning.</b> You can restore a die, banish one, or force a shared summon. Challenger charges both sides immediately. Locked and frozen dice count toward your one to three slots.</p>
      <p><b>Initial Summon.</b> Choose one to three different available dice you can afford. Tap again to deselect before confirming. Confirmed dice and payments are locked. Voluntary payments stay secret until Raise.</p>
      <p><b>Raise.</b> See both initial bets, then add dice once or pass. During All In you must fill open slots while you can afford another die, counting credit. A full hand passes automatically. The three-die limit still applies. Your secret selections, credit and raise stay secret until Fight.</p>
      <p><b>Bluffing.</b> Only the initial bet can exceed the cost of your dice. For example, commit 12g for a D4 and use the 10g credit to add a D20 during Raise. Credit applies first, then you pay exactly the difference. All payments go into the pot. Unused credit stays there.</p>
      <p><b>Fight.</b> Play pre-roll cards, reveal and roll together, then play post-roll cards before payouts. The higher total wins the remaining pot.</p>
    </details>
    <details><summary>Dice costs and cooldowns</summary>
      ${cooldownTable(defaults)}
      <p>Cooldowns count complete rounds after use. D4, D6 and D8 are ready every round. A D20 used in round 1 sits out rounds 2–4 and returns in round 5.</p>
      <p>Both racks show remaining cooldowns. Banish blocks a die for this round and two more. Normal cooldowns start after use, even on wins, ties or refunds. Die cooldowns last at most three rounds. Resurrection only restores dice.</p>
    </details>
    <details id="abilities"><summary>Special abilities and reactions</summary>
      <p>Use pre-summon cards before choosing dice. Pre-roll cards follow Raise. You can combine multiple abilities in one round. The starting player alternates each round. Take turns until both players pass or run out of eligible cards. Passing ends your actions for that window, but you can still react.</p>
      ${Object.values(powers)
        .map(
          ([name, phase, desc]) =>
            `<p><b>${name} · ${phase}</b><br>${desc}</p>`,
        )
        .join("")}
      <p>Nullify interrupts before an effect resolves. A second Nullify cancels the first and restores the original effect. Every card played, including a cancelled card and Nullify itself, enters cooldown.</p>
      <p>Fortune’s Favor resolves before Sabotage. Sabotage breaks ties by hand order. A frozen die cannot be rerolled and can satisfy the next initial summon by itself. A bonus D6 can join a regular D6.</p>
      <p>Sacrifice removes both rolls and cancels pending freezes and refunds on those dice. Their costs stay in the pot. Freeze, All In and High Stakes require another scheduled round. High Stakes cannot stack.</p>
    </details>
    <details><summary>Refunds, ties and net gold</summary>
      <p>Each maximum roll refunds that die’s base cost from the pot before payout, even on a loss or tie. The roll still counts in full. Bluffing and High Stakes do not increase critical refunds. A die with Divine Intervention gets one full paid refund instead.</p>
      <p>Freeze reserves the full paid cost in the pot and delays any refund and cooldown until the following round ends. The winner takes only the unreserved gold. On a tie, the pot carries over after refunds. New summons still cost gold.</p>
      <p>Net gold is your payout plus refunds minus your initial bet, raise and any Reinforcements fee. Win a 20g pot after paying 8g with no refunds and your net gain is 12g.</p>
    </details>
    <details><summary>Winning the match</summary>
      <p>If Banish blocks your last affordable die, use Nullify to stop it or Resurrection to restore an affordable die. Otherwise you lose before summoning. After payout, you lose if you cannot afford an available die next round. A D4 normally costs 2g, or 4g under High Stakes. A frozen die lets you play for free.</p>
      <p>If both survive the last round, most gold wins. Gold left in the pot belongs to neither side. Equal balances at the limit or simultaneous elimination trigger free D20 rolls until one player rolls higher, without refunds.</p>
      ${ranked ? "" : "<p>In solo Settings, change the limit or enter 0 to play until elimination.</p>"}
    </details>
    ${ranked ? rankedRules : ""}
  </section>`;
}
