# Dice Pit multiplayer

Open [the multiplayer lobby](https://estabondotcom.github.io/Dice-Pit/). The original online.html address remains available for bookmarks and password recovery. The database migration and Tavern function are deployed. Players register with a unique username and password. A recovery email is optional. Supabase password authentication requires an internal identifier, so players who skip recovery get a random address under the reserved .invalid domain. No mail can reach it. The database reserves the username during signup. Players without a recovery address cannot reset a forgotten password. The page checks the service before showing account fields.

## Supabase activation

Use the existing Dice-pit project (`rsbevtsqvvyukcbkhejz`). The browser uses the project's public publishable key. Administrative credentials belong only in the server environment.

1. Apply [the Tavern migration](supabase/migrations/202612150001_tavern.sql), [username registration](supabase/migrations/202612150002_username_signup.sql), [asynchronous games](supabase/migrations/202612160003_async_games.sql), [player directory](supabase/migrations/202612160004_player_directory.sql), [ranked games](supabase/migrations/202612160005_ranked_computers.sql), [timeout decisions](supabase/migrations/202612160006_decisive_timeouts.sql), [Summoner avatars](supabase/migrations/202612160007_summoner_avatars.sql) and [campaign](supabase/migrations/202612160008_campaign.sql), then [unranked campaigns](supabase/migrations/202612160009_unranked_campaign.sql) in order once through the project's SQL Editor or a Supabase migration. Check migration history first if GitHub integration has already applied it.
2. Deploy the `tavern` Edge Function from this checkout. With the Supabase CLI signed in, run `supabase functions deploy tavern --project-ref rsbevtsqvvyukcbkhejz --no-verify-jwt`. The public health and password endpoints have no user JWT. The function authenticates every game request with Supabase Auth before deriving the player's ID. Supabase supplies SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY on the server. The client never needs these private credentials. Redeploy the function whenever abilities.js, engine.js, ai.js or config.js changes.
3. In Authentication → URL Configuration add `https://estabondotcom.github.io/Dice-Pit/online.html` to allowed redirect URLs. Keep email confirmation off for immediate username registration. Recovery addresses are unverified, so only use your own address. Configure custom SMTP to deliver password resets outside the organization. Supabase's built-in sender is limited to authorized team addresses. Configure rate limits and monitor abuse before a public launch.
4. Test with two accounts on separate devices or browser profiles. Register one with a recovery address and one without. Test signing out and back in by username. Test password recovery with the supplied address. Challenge the other player, accept, lock three cards each, confirm both summoning stages, test Nullify, compare payouts, reload during a cooldown and test surrender. Verify that neither player can read the other's pending selections.

## Getting started

New accounts can start or skip a three-round [guided tutorial](https://estabondotcom.github.io/Dice-Pit/solo.html?tutorial). Replay it with **Tutorial** beside **Solo game**. Neither practice mode affects ranked results. Leaving a solo match for the lobby ends that local match. Open **Rules** in the lobby for the ranked rulebook and all twelve cards.

## Summoner

Open **Summoner** for your Elo, rank, lifetime wins, losses, win/loss ratio and win percentage. Review up to ten completed online matches, newest first. Tap a cloak color to save it to your account. Other players see it in the directory, match introduction and game.

## Ability matches

New human and ranked computer matches start with 50 gold per player. Each side secretly picks three of twelve cards. Both sets become public once locked. See the [full card reference](README.md#special-abilities).

Before either side submits a secret summon, play pre-summon cards. High Stakes is exclusive to pre-summon and doubles this round’s costs. Play Resurrection or All In during pre-summon, while choosing your initial summon or raise, or after Raise before the roll. A late All In keeps earlier commitments locked and requires affordable additions using credit first. Resurrection alone does not reopen Raise. After Fight, play post-roll cards before payout. The first seat alternates by round. Players take turns in each ability phase and can combine cards. After the roll, a pass lasts until your rival’s next card takes effect. You can see the updated dice and totals, then play any eligible card or pass again before payout. Nullify still happens before the effect. Banish can target only an opponent’s available, unlocked die. It gives a player facing elimination a final opportunity to restore an affordable die.

Every card played starts its own ten-round cooldown, including cancelled cards and Nullify. Both sides see the rounds remaining. A card used in round 1 shows **10 rounds left** through round 2, **1 round left** in round 11 and becomes available in round 12. Leaving and rejoining preserves card timers and pending reactions. Only advancing rounds counts toward recovery.

The Edge Function validates each move and stores the pending turn, private targets, cards, and rolls with the board. No database migration is required. Existing matches without a deck use the earlier rules until completion. Deploy the shared abilities.js module alongside the engine, AI and configuration. A pending reaction uses the normal seven-day decision deadline.

## My games

New ranked matches against humans and computers have a 50-round limit. Matches already in progress keep their original limit.

Select **Lobby** from My games or an open match to browse all other players. Online players appear first. Online status reflects activity in the last 35 seconds. Tap **Challenge** beside any available username, including offline players, or enter an exact username (case insensitive). Each pair can have one open invitation or active game at a time. You can have simultaneous games with different people. Invitations last seven days.

Voluntary initial payments stay hidden until Raise. Challenger’s required die and both payments are public. Challenger and frozen dice occupy normal slots. Only Initial Summon allows extra gold. Raise uses credit first and charges exactly the remaining cost. During All In, keep adding dice until no slot or affordable die remains. If both hands are full, Raise passes automatically. Pre-roll decisions, post-roll decisions and reactions still apply.

Either player can submit first during simultaneous selections. Wait for “Move saved” or the next stage before closing the page. Unconfirmed edits are local. Open **My games** to resume. Your turns appear first. Only you can see your pending secret selections and payment.

Tap **Next Round** to dismiss results independently. The next deadline begins when the server settles the round, even if you are still viewing results. **Round history** shows earlier rolls, ability plays, contributions, refunds, net gold and balances.

Each accepted challenge or confirmed move starts a fresh seven-day deadline. Reading or leaving a game does not change it. Expiration is resolved on the first visit by either player at or after the deadline. If one player has submitted, the other forfeits. During an ability turn or reaction, the player who owes the decision forfeits. If neither submitted in the current stage, the higher remaining gold balance wins. Equal balances trigger free D20 rolls until one player rolls higher. The server saves the rolls and scores the match once. Surrender ends a game immediately. Completed games remain under **Match history** while both accounts exist.

The lobby refreshes about every nine seconds and open matches every three seconds while visible. There are no external notifications. Supabase usage limits apply. The public GitHub Pages origin is shared with other projects on the same hostname. Use a dedicated origin before handling a wider audience and update the function CORS and Auth redirects accordingly.

## Ranked games

Choose **Play Computer** from Lobby or My games. A randomly chosen opponent commits privately before your initial summon and raise. It uses public game information and its own hand to choose card plays. Each player can have one random match and one campaign match open at the same time. Returning resumes that match. Each opponent keeps a fixed profile, but learns about your prior hands only within the current match.

| Opponent | Difficulty | Style | Elo benchmark |
|---|---|---|---:|
| Nell | Easy | Random | 700 |
| Pip | Easy | Conservative | 750 |
| Sven | Easy | Aggressive | 800 |
| Rowan | Easy | Deceiver | 850 |
| Mara | Medium | Deceiver | 1000 |
| Borin | Medium | Aggressive | 1050 |
| Iona | Medium | Tactical | 1100 |
| Garrick | Medium | Aggressive | 1150 |
| Astrid | Hard | Tactical | 1200 |
| Vesper | Hard | Adaptive | 1250 |
| Rook | Hard | Adaptive | 1300 |
| Nyx | Hard | Adaptive | 1350 |

Rowan pairs Freeze with Fortune’s Favor and Reinforcements. Iona uses Divine Intervention, Resurrection and High Stakes. Rook picks Freeze, Sabotage and Nullify. Nell uses Fortune’s Favor, Reinforcements and Divine Intervention. Garrick combines High Stakes, All In and Challenger. Nyx uses Banish, Sacrifice and Nullify. The remaining six vary their cards in ranked matches only.

In Campaign, every rival keeps a fixed set across retries and resets. You choose your own three cards anew for each duel. The six campaign-specific sets are listed below.

| Rival | Campaign abilities |
|---|---|
| Pip | Divine Intervention, Freeze, Nullify |
| Sven | Fortune’s Favor, Sabotage, Reinforcements |
| Mara | Banish, Freeze, Sabotage |
| Borin | All In, Fortune’s Favor, Challenger |
| Astrid | Resurrection, Challenger, Sacrifice |
| Vesper | Resurrection, Reinforcements, Nullify |

Easy and Medium opponents sometimes overlook a third die for a round. Hard opponents consider the full set of legal hands. These ratings are initial design estimates. All rolls and costs follow the same official rules.

Human challenges and random Play Computer games share one ranked record. Campaign duels and solo practice do not change Elo or ranked wins and losses. Ratings start at 1,000. Each game updates the human player's rating by 32 times the difference between the actual and expected result, rounded to the nearest point. Wins score 1 and losses score 0. Human opponents receive opposite changes. Computer ratings stay fixed. Players appear on the leaderboard after their first result. Surrenders and forfeits count, including the seven-day timeout when the computer has already submitted. The database records each result once alongside the final move.

## Local verification

Run `npm test` for the engine and online move tests. For isolated integration checks with a temporary PostgreSQL database and mocked authentication, install the optional tools and run from the repo root:

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.3.14 esbuild@0.25.12 playwright
node tests/database.mjs
npx esbuild supabase/functions/tavern/index.ts --bundle --format=esm --outfile=tests/test-edge.mjs
CHROMIUM_PATH=/usr/bin/chromium node tests/browser.mjs
```

The vendored AuthClient is bundled from @supabase/auth-js 2.98.0 with esbuild 0.25.12. Its entry exports only AuthClient. Licenses are in vendor/.
