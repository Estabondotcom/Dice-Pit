# Dice Pit online preview

The solo game stays independent. Open [the separate tavern](https://estabondotcom.github.io/Dice-Pit/online.html). The database migration and Tavern function are deployed. Players register with a unique username and password. A recovery email is optional. Supabase password authentication requires an internal identifier, so players who skip recovery get a random address under the reserved .invalid domain. No mail can reach it. The database reserves the username during signup. Players without a recovery address cannot reset a forgotten password. The page checks the service before showing account fields.

## Supabase activation

Use the existing Dice-pit project (`rsbevtsqvvyukcbkhejz`). The browser uses the project's public publishable key. Administrative credentials belong only in the server environment.

1. Apply [the Tavern migration](supabase/migrations/202612150001_tavern.sql), [username registration](supabase/migrations/202612150002_username_signup.sql), [asynchronous games](supabase/migrations/202612160003_async_games.sql) and [player directory](supabase/migrations/202612160004_player_directory.sql) in order once through the project's SQL Editor or a Supabase migration. Check migration history first if GitHub integration has already applied it.
2. Deploy the `tavern` Edge Function from this checkout. With the Supabase CLI signed in, run `supabase functions deploy tavern --project-ref rsbevtsqvvyukcbkhejz --no-verify-jwt`. The public health and password endpoints have no user JWT. The function authenticates every game request with Supabase Auth before deriving the player's ID. Supabase supplies SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY on the server. The client never needs these private credentials. Redeploy the function whenever engine.js or config.js changes.
3. In Authentication → URL Configuration add `https://estabondotcom.github.io/Dice-Pit/online.html` to allowed redirect URLs. Keep email confirmation off for immediate username registration. Recovery addresses are unverified, so only use your own address. Configure custom SMTP to deliver password resets outside the organization. Supabase's built-in sender is limited to authorized team addresses. Configure rate limits and monitor abuse before a public launch.
4. Test with two accounts on separate devices or browser profiles. Register one with a recovery address and one without. Test signing out and back in by username. Test password recovery with the supplied address. Challenge the other player, accept, confirm both stages, compare results, reload mid-game and test surrender. Verify that neither player can read the other's pending selections.
5. The solo page opens the preview in a separate tab so the current game stays open.

## My games

Select **Lobby** from My games or an open match to browse all other players. Online players appear first. Online status reflects activity in the last 35 seconds. Tap **Challenge** beside any available username, including offline players, or enter an exact username (case insensitive). Each pair can have one open invitation or active game at a time. You can have simultaneous games with different people. Invitations last seven days.

Both players can act in either order. Confirm your move and wait for “Move saved” or the next stage before closing the page. Unconfirmed edits stay on your device only until you leave. Select **My games** or reopen the Tavern to resume a game. The list sorts your turns first. “Rival ready” means the other player has submitted a move. Only the owner can see their pending dice and payment. The last reveal stays available while the next round starts automatically. Use **Round history** to review earlier rolls, contributions, refunds and balances.

Each accepted challenge or confirmed move starts a fresh seven-day deadline. Reading or leaving a game does not change it. Expiration is resolved on the first visit by either player at or after the deadline. If one player submitted, the missing player forfeits. If neither submitted in the current stage, the game ends in a draw. Surrender ends a game immediately. Completed games remain under **Match history** while both accounts exist.

The lobby refreshes about every nine seconds and open matches every three seconds while visible. There are no external notifications or rankings. Supabase usage limits apply. The public GitHub Pages origin is shared with other projects on the same hostname. Use a dedicated origin before handling a wider audience and update the function CORS and Auth redirects accordingly.

## Local verification

Run `npm test` for the engine and online move tests. For isolated integration checks with a temporary PostgreSQL database and mocked authentication, install the optional tools and run from the repo root:

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.3.14 esbuild@0.25.12 playwright
node tests/database.mjs
npx esbuild supabase/functions/tavern/index.ts --bundle --format=esm --outfile=tests/test-edge.mjs
CHROMIUM_PATH=/usr/bin/chromium node tests/browser.mjs
```

The vendored AuthClient is bundled from @supabase/auth-js 2.98.0 with esbuild 0.25.12. Its entry exports only AuthClient. Licenses are in vendor/.
