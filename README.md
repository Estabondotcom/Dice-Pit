# Dice Pit

A two-player tavern dice game against a local computer opponent. All gold is fictional. No build, dependencies, accounts or application server are needed for players.

## Publish on GitHub Pages

1. Push the files including index.html and .nojekyll to the root of main.
2. Visit https://github.com/Estabondotcom/Dice-Pit/settings/pages as a repository administrator.
3. Under **Build and deployment**, choose **Deploy from a branch**, then **main** and **/(root)**. Click **Save**.
4. Wait for **Actions → pages build and deployment** to finish. Open https://estabondotcom.github.io/Dice-Pit/ on a phone or desktop. Subsequent pushes to main redeploy automatically.

For local development run `python3 -m http.server 8000` in this folder and open http://localhost:8000/. Use HTTP because ES modules and the simulation worker require it. Use a current browser with structuredClone, native dialogs and module workers (Safari 15.4+ or equivalent). Run `npm test` with Node 22+ without installing packages.

## Play

Start with 100 gold. Tap one to three different dice and confirm. Costs for D4, D6, D8, D10, D12 and D20 are 2, 3, 4, 5, 6 and 10. Commit more to disguise a small hand. After seeing both contributions, add dice, gold, both or neither once. A D4 backed by 12 gold leaves 10 credit for a D20. Locked dice stay in play. Unused credit stays in the pot.

Highest sum collects the pot after all maximum rolls refund their standard costs. Ties carry the rest. Used dice miss one round. After settlement, anyone unable to afford an available die is out. Simultaneous elimination triggers repeated free D20 pairs until one wins the game. History includes every completed round of this match. Refresh starts a fresh match. Settings and lifetime results by opponent (including experimental games) stay in local storage when available.

## Playtesting

Open Settings → Playtesting, expand Experimental rules and start a new game. Restore default rules resets the form. Starting gold is configurable independently. Refunds round down per die. If claims exceed the pot each claim receives floor(claim × pot / total claims). Remaining coins follow ordinary settlement. Disabling carry uses free D20 pairs to break pot ties. With long cooldowns even wealthy players can run out of playable dice.

Simulate runs a separate worker using the same engine. Select both seats, a batch size up to 10,000, round limit and rules. Closing the dialog stops the worker. Export CSV after completion. Win rates and lengths exclude unfinished games. Round metrics include all played rounds, even in unfinished games. Dice usage is the proportion of rounds in which that seat used the die. Overpayment measures final unused credit. Cooldown eliminations count players who could afford a die if all were ready.

## Code and assumptions

- config.js defines defaults and bounds. engine.js validates both additive actions before applying either. Rolls use an injectable uniform random source, defaulting to Math.random. Client-side secrecy applies to the interface and AI data flow. Developer tools can inspect the local process.
- ai.js receives a copied legal view and a summary learned only from settled rounds. Random samples legal hands. Aggressive favors expected total and Conservative penalizes spend. Tactical weights plausible opposing hands and estimates win probability from roll means and variances using a logistic approximation. It scores pot value, expected refunds, elimination risk and future availability. Deceiver sometimes banks credit or sacrifices a round. Adaptive weights predictions with match history. These are heuristic opponents, with no guarantee of optimal play.
- app.js controls play and settings. art.js draws SVG dice. The generated tavern background is bundled locally. simulation.js aggregates batches through worker.js. game.test.js covers deterministic scenarios and seeded AI matchups.
