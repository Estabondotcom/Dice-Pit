# Dice Pit 1.1

Dice Pit opens in the multiplayer lobby after sign-in. Choose [Solo game](https://estabondotcom.github.io/Dice-Pit/solo.html) to play against a local computer without an account. All gold is fictional.

[Play ranked matches against people or named computer opponents](https://estabondotcom.github.io/Dice-Pit/) with a username and password. Email is optional for password recovery. See [multiplayer setup](MULTIPLAYER.md) for email requirements and test instructions.

## Publish on GitHub Pages

1. Push the files including index.html and .nojekyll to the root of main.
2. Visit https://github.com/Estabondotcom/Dice-Pit/settings/pages as a repository administrator.
3. Under **Build and deployment**, choose **Deploy from a branch**, then **main** and **/(root)**. Click **Save**.
4. Wait for **Actions → pages build and deployment** to finish. Open https://estabondotcom.github.io/Dice-Pit/ on a phone or desktop. Subsequent pushes to main redeploy automatically.

For local development run `python3 -m http.server 8000` in this folder and open http://localhost:8000/. Use HTTP because ES modules and the simulation worker require it. Use a current browser with structuredClone, native dialogs and module workers (Safari 15.4+ or equivalent). Run `npm test` with Node 22+ without installing packages.

## Special abilities

Every new match starts with a private choice of three distinct cards from twelve (220 combinations). Both sets become public when locked. Tap a card for its text and available targets. Each ability has an independent 10-round cooldown. A card used in round 1 is unavailable through round 11 and returns in round 12. Both sides see the return round. Starting a new match clears all timers. Pre-summon decisions happen before either secret choice. Only public effects are visible to the opponent.

- **Resurrection** clears one cooldown on either side before summoning. It does not pay for or summon a die.
- **Challenger** locks a die available to both sides into a normal slot for each. Each player pays immediately. These public payments count toward the initial contributions.
- **Banish** blocks one unlocked die on either side for the current round and the next two. Nullify can cancel it. If it removes the last affordable die, Resurrection can save that player. Otherwise the match ends before summoning.
- **All In** requires both sides to add dice through the end of Raise next round while space and funds remain. Locked and frozen dice occupy slots. Players choose the dice.
- **Sacrifice** removes a friendly roll and an enemy roll of equal or smaller die size. Their payments remain in the pot. Removal cancels pending refunds and Freeze on those dice. Both take normal cooldowns.
- **Fortune’s Favor** keeps the better of two rolls on a locked die. **Sabotage** then rerolls the highest eligible opposing roll, taking the first in hand order on ties. The new roll stands.
- **Freeze** keeps either player’s die in a normal slot next round at the same value, immune to rerolls. Its full paid cost stays in the pot and its refund waits until the next payout. That die can satisfy the initial summon by itself. Its cooldown starts after its second round.
- **Reinforcements** costs 3 gold from your balance, paid into the pot only when the ability resolves. High Stakes doubles the fee to 6 gold. It adds a bonus D6 outside the slot limit. It can coexist with a normal D6 and has no separate cooldown. A maximum roll refunds 3 gold. Divine Intervention can refund the full price instead.
- **High Stakes** doubles paid summons next round only. It cannot stack. Freeze, All In and High Stakes require another scheduled round.
- **Divine Intervention** refunds the targeted die’s full price, including any doubling. Critical refunds use the normal base cost. A die receives at most one refund. Guaranteed refunds and frozen reserves take priority over experimental critical multipliers.
- **Nullify** pauses an opposing activation. Cancel the card or let it resolve. A second Nullify can counter the first, restoring the original effect. Every card played, including a cancelled card and Nullify itself, enters cooldown.

Pre-roll decisions follow the raise. Post-roll decisions happen before payouts. The opening seat alternates each round. Players take turns until both have passed or run out of eligible cards. Passing closes that window for you, but you may still respond with Nullify. Simulations let you toggle abilities to compare against the original benchmarks.

## Play

Start with 50 gold per player. Tap one to three different dice and confirm. Costs for D4, D6, D8, D10, D12 and D20 are 2, 3, 4, 5, 6 and 10. Bluff with extra gold only during Initial Summon. Both bets stay secret until Raise, and dice stay hidden until Fight. During Raise, add dice or pass. Credit is applied first and only the exact difference is charged. A full hand automatically passes. A D4 backed by 12 gold leaves 10 credit for a D20. Locked dice stay in play. Unused credit stays in the pot.

Highest sum collects the pot after all maximum rolls refund their standard costs. Ties carry the rest. After settlement, anyone unable to afford a die available next round is out. A D4 normally costs 2 gold. Banish can block it, High Stakes can double its price and a frozen die can keep a player in the game.

New ranked games use **50 rounds**. Solo games default to the same limit. In solo play, change **Settings → Round limit** or enter **0** to play until elimination. Changing the limit starts a new game. The last round resolves normally, including elimination. If both players survive, the larger gold balance wins. Neither player gets credit for an unclaimed pot. Equal balances trigger free D20 rolls until one player wins, without refunds.

### Version 1.1 cooldowns

D4, D6 and D8 can be summoned every round, once each per round. A D20 summoned in round 1 sits out rounds 2, 3 and 4 and returns in round 5.

| Die | Gold | Complete rounds off | Next use after round 1 |
|---|---:|---:|---:|
| D4 | 2 | 0 | 2 |
| D6 | 3 | 0 | 2 |
| D8 | 4 | 0 | 2 |
| D10 | 5 | 1 | 3 |
| D12 | 6 | 2 | 4 |
| D20 | 10 | 3 | 5 |

Both racks show the price and full cooldown (◷). The countdown includes the current unplayable round, or the next round at reveal. Wins, losses, critical refunds and ties all start the same cooldown. Unused dice only tick down existing timers. Simultaneous elimination triggers repeated free D20 pairs until one wins the game. History includes every completed round of this match. Refresh starts a fresh match. Settings and lifetime results by opponent (including experimental games) stay in local storage when available.

## Playtesting

Open Settings → Playtesting or Simulate. Pick 1.0 Original (one round for every die) or 1.1 Graduated (default). Presets change only cooldowns. Expand Experimental rules to edit individual timers from 0 to 3 rounds. Apply playtesting changes by starting a new game. Existing standard saves migrate to 1.1 while custom universal delays other than one are copied to each die. Statistics are retained. Restore default rules resets the form. Starting gold is configurable independently. Refunds round down per die. If claims exceed the pot each claim receives floor(claim × pot / total claims). Remaining coins follow ordinary settlement. Disabling carry uses free D20 pairs to break pot ties. With long cooldowns even wealthy players can run out of playable dice.

Simulate runs a separate worker using the same engine. Select both seats, a batch size up to 10,000, round limit and rules. The separate simulation cutoff (default 500 rounds) marks games still running as unfinished. Closing the dialog stops the worker. Export CSV after completion. Win rates and lengths exclude unfinished games. Round metrics include all played rounds, even in unfinished games. Dice usage is the proportion of rounds in which that seat used the die. Overpayment measures final unused credit. Cooldown eliminations count players who could afford a die if all were ready.

## Historical strategy comparison (100 gold)

Run `node balance.js > balance.csv` to reproduce the [matchup report](balance.csv). The same simulation module powers the browser worker and this seeded run. Each pair plays 100 games per preset with 100 starting gold with the match limit off and a 500-round simulation cutoff. The two rows per pair show opposite perspectives on the same games. Results below pool finished games against the other six strategies. Lengths are mean rounds per finished game.

| Strategy | 1.0 wins | 1.1 wins | 1.0 length | 1.1 length |
|---|---:|---:|---:|---:|
| Strongest | 55.3% | 71.5% | 59.1 | 53.9 |
| Small trio | 31.1% | 1.7% | 94.0 | 66.9 |
| Sacrifice | 49.5% | 46.9% | 45.3 | 136.1 |
| Save trio | 58.8% | 47.6% | 51.1 | 66.5 |
| Stagger | 12.0% | 51.6% | 44.1 | 65.1 |
| Tactical | 68.5% | 62.3% | 47.0 | 70.6 |
| Adaptive | 74.8% | 67.1% | 55.3 | 78.0 |

Strongest maximizes expected roll among affordable legal hands. Small trio uses D4/D6/D8, falling back to the strongest legal hand when none are playable. Sacrifice uses the cheapest single die while D20 rests and otherwise plays Strongest. Save trio waits for all three large dice together, filling other rounds with small dice or the cheapest legal fallback. Stagger uses at most one large die per round. These five commit up front and pass the raise. Tactical and Adaptive use both stages, estimating expected gold and discounted future availability for both sides. They look for repeated sequences in the last 16 revealed hands. Adaptive puts more weight on a repeating pattern.

Of 2,100 games per preset, 1 went unfinished under 1.0 and 39 under 1.1. The CSV reports die usage by seat as a percentage of all rounds, including unfinished games. Strongest led the 1.1 sample but won only 46 of 100 against Adaptive and 49 against Tactical. Sacrifice games often ran long. Small trio can now keep playing low dice indefinitely, losing the forced high-die fallback it used in 1.0. Differences of a few wins per matchup are inconclusive at this sample size.

## Code and assumptions

- config.js defines defaults and bounds. engine.js validates both additive actions before applying either. Rolls use an injectable uniform random source, defaulting to Math.random. Client-side secrecy applies to the interface and AI data flow. Developer tools can inspect the local process.
- ai.js receives a copied legal view and a summary learned only from settled rounds. Random samples legal hands. Aggressive favors expected total and Conservative penalizes spend. Tactical weights plausible opposing hands and estimates win probability from roll means and variances using a logistic approximation. It scores pot value, expected refunds, elimination risk and future availability. Deceiver sometimes banks credit or sacrifices a round. Adaptive weights predictions with match history. These are heuristic opponents, with no guarantee of optimal play.
- app.js controls play and settings. art.js draws SVG dice. The generated tavern background is bundled locally. simulation.js aggregates batches through worker.js. game.test.js covers deterministic scenarios and seeded AI matchups.

### Music

Use ♫ in solo or online play to turn music on and adjust its volume independently of sound effects. Music starts off with volume set to 25%. Both pages remember your preferences in this browser. After reloading, interact with the page to resume music. The six tracks shuffle with a five-second crossfade and pause while the page is hidden. Playback starts a fresh shuffle when switching pages.
