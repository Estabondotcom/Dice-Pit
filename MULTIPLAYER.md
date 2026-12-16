# Dice Pit online preview

The solo game stays independent. Open [the separate tavern](https://estabondotcom.github.io/Dice-Pit/online.html). The database migration and Tavern function are deployed. Players register with a unique username and password. A recovery email is optional. Supabase password authentication requires an internal identifier, so players who skip recovery get a random address under the reserved .invalid domain. No mail can reach it. The database reserves the username during signup. Players without a recovery address cannot reset a forgotten password. The page checks the service before showing account fields.

## Supabase activation

Use the existing Dice-pit project (`rsbevtsqvvyukcbkhejz`). The browser uses the project's public publishable key. Administrative credentials belong only in the server environment.

1. Apply [the Tavern migration](supabase/migrations/202612150001_tavern.sql) and [username registration](supabase/migrations/202612150002_username_signup.sql) in order once through the project's SQL Editor or a Supabase migration. Check migration history first if GitHub integration has already applied it.
2. Deploy the `tavern` Edge Function from this checkout. With the Supabase CLI signed in, run `supabase functions deploy tavern --project-ref rsbevtsqvvyukcbkhejz --no-verify-jwt`. The public health and password endpoints have no user JWT. The function authenticates every game request with Supabase Auth before deriving the player's ID. Supabase supplies SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY on the server. The client never needs these private credentials. Redeploy the function whenever engine.js or config.js changes.
3. In Authentication → URL Configuration add `https://estabondotcom.github.io/Dice-Pit/online.html` to allowed redirect URLs. Keep email confirmation off for immediate username registration. Recovery addresses are unverified, so only use your own address. Configure custom SMTP to deliver password resets outside the organization. Supabase's built-in sender is limited to authorized team addresses. Configure rate limits and monitor abuse before a public launch.
4. Test with two accounts on separate devices or browser profiles. Register one with a recovery address and one without. Test signing out and back in by username. Test password recovery with the supplied address. Challenge the other player, accept, confirm both stages, compare results, reload mid-game and test surrender. Verify that neither player can read the other's pending selections.
5. The solo page opens the preview in a separate tab so the current game stays open.

## Scope

Casual matches use the standard rules, independent of solo preferences. The server holds pending moves and rolls. Clients poll the lobby roughly every 12 seconds and active tables every 3 seconds. Invites last 30 seconds. Refreshing rejoins a match. Matches expire after 24 hours without a move. A player can surrender. There are no ranked games, leaderboard, permanent match archive or automatic disconnect wins in this preview. Supabase usage limits apply. The public GitHub Pages origin is shared with other projects on the same hostname. Use a dedicated origin before handling a wider audience and update the function CORS and Auth redirects accordingly.

## Local verification

Run `npm test` for the engine and online move tests. For isolated integration checks with a temporary PostgreSQL database and mocked authentication, install the optional tools and run from the repo root:

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.3.14 esbuild@0.25.12 playwright
node tests/database.mjs
npx esbuild supabase/functions/tavern/index.ts --bundle --format=esm --outfile=tests/test-edge.mjs
CHROMIUM_PATH=/usr/bin/chromium node tests/browser.mjs
```

The vendored AuthClient is bundled from @supabase/auth-js 2.98.0 with esbuild 0.25.12. Its entry exports only AuthClient. Licenses are in vendor/.
