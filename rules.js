import { defaults, dice } from "./config.js";
import { powers, abilityCooldown } from "./abilities.js?v=25";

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
    <p>Human matches and random Play Computer duels count toward your rating and win/loss record. You start at 1,000. Computer ratings stay fixed. Open Summoner to see your record and last ten matches. Solo play and the tutorial are unranked.</p>
    <p><b>Campaign</b> pairs you with all 12 rivals in unranked duels in ascending Elo order. Return to campaign resumes your duel or retries the rival you lost to. Each rival always brings the same three cards. You can choose a different set on every retry. Defeat all 12 for the Golden robe. An undefeated run unlocks both Golden and Celestial robes in Summoner. Only campaign losses break that streak. Reset starts a new run and surrenders any open campaign duel. You keep your robes and ranked record.</p>
    <p>Challenge anyone in the Lobby, even offline. Invitations expire after seven days. Wait for your move to save, then leave and resume from My games. Surrender gives your rival the win.</p>
    <p>Each accepted challenge or confirmed move starts a seven-day timer. Viewing results or tapping Next Round does not reset it. If only one player owes a move or reaction when time runs out, that player loses. If neither has submitted, the higher gold balance wins. Equal balances go to a D20 roll-off.</p>
  </details>`;

function abilityGuide() {
  return ["Pre-summon", "Before rolling", "Pre-roll", "Post-roll", "Reaction"].map(phase => {
    const entries = Object.values(powers)
      .filter(([, timing]) => timing === phase)
      .map(([name, , desc]) => `<p><b>${name}</b> · ${desc}</p>`);
    return `<h3>${phase}</h3>${entries.join("")}`;
  }).join("");
}

export function rulebook({ ranked = false } = {}) {
  const count = Object.keys(powers).length;
  const combinations = count * (count - 1) * (count - 2) / 6;
  const ready = abilityCooldown + 2;
  return `<section class="rulebook">
    <h2>${ranked ? "Ranked" : "Official"} rules</h2>
    <p><b>${defaults.start} gold each · ${defaults.roundLimit} rounds${ranked ? " maximum" : " by default"}</b></p>
    <p>Spend gold to summon dice. The higher total wins the round. Win the match by leaving your rival unable to summon or by holding more gold at the round limit.</p>
    <details open><summary>How to play</summary>
      <p><b>Choose your cards.</b> Secretly pick three different abilities from ${count} cards. That gives you ${combinations} combinations. Both sets become public once locked. Keep your cards for the match. Each rests for ${abilityCooldown} full rounds after use.</p>
      <p><b>Before summoning.</b> Restore a die, banish an opponent’s die or force a shared summon. Challenger costs both players gold immediately. Frozen dice return for free. Both occupy normal slots and count toward the minimum of one die.</p>
      <p><b>Initial Summon.</b> Build a hand of one to three different dice. Tap again to deselect before confirming. Confirmed dice and payments are locked. Your voluntary payment stays hidden until Raise.</p>
      <p><b>Bluffing.</b> Only the initial bet can exceed the cost of your dice. Commit 12g for a 2g D4 and you have 10g credit to add a D20 during Raise. All payments enter the pot. Unused credit stays there and expires this round.</p>
      <p><b>Raise.</b> See both bets, then add dice once or hold. Credit applies first. Pay exactly the difference. All In requires you to fill any slots you can afford. A full hand passes Raise automatically. Voluntary dice choices and credit stay secret until Fight.</p>
      <p><b>Fight.</b> Play pre-roll cards, then reveal and roll together. Use post-roll cards before payouts. The higher total takes the remaining pot. A tie carries it forward.</p>
    </details>
    <details><summary>Dice costs and cooldowns</summary>
      ${cooldownTable(defaults)}
      <p>These are normal prices and recovery times. High Stakes doubles prices for one round. D4, D6 and D8 have no natural cooldown. A D20 used in round 1 sits out rounds 2–4 and returns in round 5.</p>
      <p>Both racks show remaining cooldowns. Ordinary die cooldowns begin after use, even on losses, ties or refunds. Freeze delays that start. Banish blocks one of your opponent’s available, unlocked dice immediately for this round and the next two. Die cooldowns never exceed three rounds.</p>
    </details>
    <details id="abilities"><summary>Special abilities and reactions</summary>
      <p>Tap a card for its effect and legal targets. You can play multiple cards in a round. The starting player alternates each round. Within each phase, take turns until both players pass or have no legal cards. After the roll, a pass lasts until your rival’s next card takes effect. You can see the updated dice and totals, then play any eligible card or pass again before payout. Nullify still happens before the effect.</p>
      <p>Each card has its own ${abilityCooldown}-round timer. Use a card in round 1 and it sits out rounds 2–${ready - 1}. Both players see “${abilityCooldown} rounds left” when you play it. The countdown drops after each full round, reaching “1 round left” in round ${ready - 1}. The card returns in round ${ready}. A new match clears all timers. Resurrection only restores dice.</p>
      ${abilityGuide()}
      <p>When your rival plays a card, use Nullify or allow the effect. A second Nullify cancels the first and restores the original effect. Every card played enters cooldown, even if cancelled. Cancelled summons cost nothing.</p>
    </details>
    <details><summary>Card combinations and exceptions</summary>
      <p><b>Resurrection + Challenger.</b> Restore either player’s D20 before forcing it. Both players need a free slot, an available D20 and enough gold. The public payment counts toward each initial bet.</p>
      <p><b>Any time before rolling.</b> Play Resurrection or All In during pre-summon, while choosing your initial summon or raise, or in the final pre-roll window. Resurrection alone does not reopen a locked hand. With All In active, any affordable open slots must be filled before rolling, even after Raise. Credit applies first.</p>
      <p><b>High Stakes + All In.</b> Play High Stakes during pre-summon. At double prices a Challenger D12 costs 12g each. With two slots and 10g left, you could add a D4 and D6, or spend all 10g on a D10. Choose your dice, but keep adding while space and funds remain. Credit counts.</p>
      <p><b>Fortune’s Favor + Sabotage.</b> Keep the better roll first. Sabotage then rerolls the highest eligible enemy die, breaking ties by hand order. Frozen rolls are immune to both effects.</p>
      <p><b>Freeze + Sacrifice.</b> Sacrifice compares die sizes. A D12 showing 2 can remove a D10 showing 9. Both rolls disappear from the total and lose any pending freezes or refunds. Their payments stay in the pot.</p>
      <p><b>Reinforcements + Divine Intervention.</b> The bonus D6 can join a normal D6. Pay from your balance, never unused credit. Under High Stakes a 6 refunds 3g, or Divine returns the full 6g. You cannot collect both. The bonus die has no die cooldown.</p>
      <p>Only Freeze requires another scheduled round. High Stakes cannot stack. If Challenger has already charged gold, both players must be able to pay the difference. A frozen roll occupies a normal slot next round, even if it began as a bonus D6.</p>
    </details>
    <details><summary>Refunds, ties and net gold</summary>
      <p>Each remaining maximum roll refunds that die’s base cost before payout, even on a loss or tie. The full roll still counts. Extra gold and High Stakes do not increase critical refunds. Divine Intervention replaces the critical refund with the price paid.</p>
      <p>Freeze reserves the full paid cost in the pot and delays any refund until the die leaves play. The winner takes only the unreserved gold. On a tie, the pot carries over after refunds. New summons still cost gold.</p>
      <p>Net gold is your payout plus refunds minus your initial bet, raise and any Reinforcements payment. If you collect 20g after paying 8g with no refunds, you gain 12g.</p>
    </details>
    <details><summary>Winning the match</summary>
      <p>If Banish would block your last affordable die, use Nullify to stop it. If it resolves, use Resurrection to restore an affordable die or lose before summoning.</p>
      <p>You may spend your last gold. After payout, you lose if you cannot afford any available die next round. A D4 normally costs 2g, or 4g under High Stakes. If doubled prices leave you unable to summon, restore an affordable die or lose before summoning. If neither player can summon, both roll a free D20 for sudden death. A frozen die lets you play for free.</p>
      <p>If both survive the last round, most gold wins. Gold left in the pot belongs to neither side. Equal balances at the limit or simultaneous elimination trigger free D20 rolls until one player rolls higher, without refunds.</p>
      ${ranked ? "" : "<p>In solo Settings, change the limit or enter 0 to play until elimination. Playtesting changes apply only to solo games.</p>"}
    </details>
    ${ranked ? rankedRules : ""}
  </section>`;
}
