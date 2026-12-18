# Dice Pit online preview

Open [the multiplayer lobby](https://estabondotcom.github.io/Dice-Pit/). The original online.html address remains available for bookmarks and password recovery. The database migration and Tavern function are deployed. Players register with a unique username and password. A recovery email is optional. Supabase password authentication requires an internal identifier, so players who skip recovery get a random address under the reserved .invalid domain. No mail can reach it. The database reserves the username during signup. Players without a recovery address cannot reset a forgotten password. The page checks the service before showing account fields.

## Supabase activation

Use the existing Dice-pit project (`rsbevtsqvvyukcbkhejz`). The browser uses the project's public publishable key. Administrative credentials belong only in the server environment.

1. Apply [the Tavern migration](supabase/migrations/202612150001_tavern.sql), [username registration](supabase/migrations/202612150002_username_signup.sql), [asynchronous games](supabase/migrations/202612160003_async_games.sql), [player directory](supabase/migrations/202612160004_player_directory.sql), [ranked games](supabase/migrations/202612160005_ranked_computers.sql), [timeout decisions](supabase/migrations/202612160006_decisive_timeouts.sql) and [Summoner avatars](supabase/migrations/202612160007_summoner_avatars.sql) in order once through the project's SQL Editor or a Supabase migration. Check migration history first if GitHub integration has already applied it.
2. Deploy the `tavern` Edge Function from this checkout. With the Supabase CLI signed in, run `supabase functions deploy tavern --project-ref rsbevtsqvvyukcbkhejz --no-verify-jwt`. The public health and password endpoints have no user JWT. The function authenticates every game request with Supabase Auth before deriving the player's ID. Supabase supplies SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY on the server. The client never needs these private credentials. Redeploy the function whenever abilities.js, engine.js, ai.js or config.js changes.
3. In Authentication → URL Configuration add `https://estabondotcom.github.io/Dice-Pit/online.html` to allowed redirect URLs. Keep email confirmation off for immediate username registration. Recovery addresses are unverified, so only use your own address. Configure custom SMTP to deliver password resets outside the organization. Supabase's built-in sender is limited to authorized team addresses. Configure rate limits and monitor abuse before a public launch.
4. Test with two accounts on separate devices or browser profiles. Register one with a recovery address and one without. Test signing out and back in by username. Test password recovery with the supplied address. Challenge the other player, accept, confirm both stages, compare results, reload mid-game and test surrender. Verify that neither player can read the other's pending selections.
5. The solo page opens the preview in a separate tab so the current game stays open.

## Summoner

Open **Summoner** for your Elo, rank, lifetime wins, losses, win/loss ratio and win percentage. Review up to ten completed online matches, newest first. Tap a cloak color to save it to your account. Other players see it in the directory, match introduction and game.

## Ability matches

New human and ranked computer matches start in card selection. The Edge Function validates each move and stores the pending turn, private targets, cards, and rolls with the board. No database migration is required. Existing matches without a deck use the earlier rules until completion. Deploy the shared abilities.js module alongside the engine, AI and configuration. A pending reaction uses the normal seven-day decision deadline.

## My games

New ranked matches against humans and computers have a 50-round limit. Matches already in progress keep their original limit.

Select **Lobby** from My games or an open match to browse all other players. Online players appear first. Online status reflects activity in the last 35 seconds. Tap **Challenge** beside any available username, including offline players, or enter an exact username (case insensitive). Each pair can have one open invitation or active game at a time. You can have simultaneous games with different people. Invitations last seven days.

Initial bets stay hidden until Raise. Only the initial bet can include extra gold. During Raise, credit is spent first and any remaining cost is charged automatically. Three initial dice lock in a pass for Raise. If both hands are full, the server resolves the round immediately while the client briefly displays Raise before Fight.

Both players can act in either order. Confirm your move and wait for “Move saved” or the next stage before closing the page. Unconfirmed edits stay on your device only until you leave. Select **My games** or reopen the Tavern to resume a game. The list sorts your turns first. “Rival ready” means the other player has submitted a move. Only the owner can see their pending dice and payment. Results stay visible until you tap **Next Round**. Each player can continue independently. The server starts the next round and its deadline immediately after the roll. Use **Round history** to review earlier rolls, contributions, refunds and balances.

Each accepted challenge or confirmed move starts a fresh seven-day deadline. Reading or leaving a game does not change it. Expiration is resolved on the first visit by either player at or after the deadline. If one player submitted, the missing player forfeits. If neither submitted in the current stage, the higher remaining gold balance wins. Equal balances trigger free D20 rolls until one player rolls higher. The server saves the rolls and scores the match once. Surrender ends a game immediately. Completed games remain under **Match history** while both accounts exist.

The lobby refreshes about every nine seconds and open matches every three seconds while visible. There are no external notifications. Supabase usage limits apply. The public GitHub Pages origin is shared with other projects on the same hostname. Use a dedicated origin before handling a wider audience and update the function CORS and Auth redirects accordingly.

## Ranked games

Choose **Play Computer** from Lobby or My games. A random opponent commits privately before your move each stage. Each player has one open computer match. Returning resumes that match. Each opponent keeps a fixed profile, but learns about your prior hands only within the current match.

| Opponent | Difficulty | Style | Elo benchmark |
|---|---|---|---:|
| Sven | Easy | Aggressive | 800 |
| Pip | Easy | Conservative | 750 |
| Mara | Medium | Deceiver | 1000 |
| Borin | Medium | Aggressive | 1050 |
| Astrid | Hard | Tactical | 1200 |
| Vesper | Hard | Adaptive | 1250 |
| Rowan | Easy | Deceiver | 850 |
| Iona | Medium | Tactical | 1100 |
| Rook | Hard | Adaptive | 1300 |

Rowan pairs Freeze with Fortune’s Favor and Reinforcements. Iona uses Divine Intervention, Resurrection and High Stakes. Rook picks Freeze, Sabotage and Nullify. Other profiles vary their cards between matches.

Easy and Medium opponents sometimes overlook a third die for a round. Hard opponents consider the full set of legal hands. These ratings are initial design estimates. All rolls and costs follow the same official rules.

Tavern games against human and computer opponents share one record. Solo practice is separate. Ratings start at 1,000. Each game updates the human player's rating by 32 times the difference between the actual and expected result, rounded to the nearest point. Wins score 1 and losses score 0. Human opponents receive opposite changes. Computer ratings stay fixed. Players appear on the leaderboard after their first result. Surrenders and forfeits count, including the seven-day timeout when the computer has already submitted. The database records each result once alongside the final move.

## Local verification

Run `npm test` for the engine and online move tests. For isolated integration checks with a temporary PostgreSQL database and mocked authentication, install the optional tools and run from the repo root:

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.3.14 esbuild@0.25.12 playwright
node tests/database.mjs
npx esbuild supabase/functions/tavern/index.ts --bundle --format=esm --outfile=tests/test-edge.mjs
CHROMIUM_PATH=/usr/bin/chromium node tests/browser.mjs
```

The vendored AuthClient is bundled from @supabase/auth-js 2.98.0 with esbuild 0.25.12. Its entry exports only AuthClient. Licenses are in vendor/.
