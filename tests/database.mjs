import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(
  "create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key, email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);",
);
await db.exec(
  fs.readFileSync("supabase/migrations/202612150001_tavern.sql", "utf8"),
);
await db.exec(
  fs.readFileSync(
    "supabase/migrations/202612150002_username_signup.sql",
    "utf8",
  ),
);
await db.exec(
  fs.readFileSync("supabase/migrations/202612160003_async_games.sql", "utf8"),
);
await db.exec(
  fs.readFileSync(
    "supabase/migrations/202612160004_player_directory.sql",
    "utf8",
  ),
);
await db.exec(
  fs.readFileSync(
    "supabase/migrations/202612160005_ranked_computers.sql",
    "utf8",
  ),
);
await db.exec(fs.readFileSync("supabase/migrations/202612160006_decisive_timeouts.sql", "utf8"));
await db.exec(fs.readFileSync("supabase/migrations/202612160007_summoner_avatars.sql", "utf8"));
await db.exec(fs.readFileSync("supabase/migrations/202612160008_campaign.sql", "utf8"));
const [a, b, c] = (
  await db.query(
    "insert into auth.users select gen_random_uuid(),i||'@example.org',now() from generate_series(1,3)i returning id",
  )
).rows.map((x) => x.id);
const register = (handle) =>
  db.query(
    "insert into auth.users values(gen_random_uuid(), 'test@players.dicepit.invalid', now(),$1)",
    [{ pit_handle: handle }],
  );
await register("Test_handle");
await assert.rejects(register("TEST_HANDLE"), /unique/);
await assert.rejects(register("abc!"), /check constraint/);
assert.equal(
  (await db.query("select count(*) as n from auth.users")).rows[0].n,
  4,
);
await db.exec("update pit.members set seen='-infinity'");
await db.exec("set role authenticated");
await assert.rejects(
  db.query("select public.pit_email('alice')"),
  /permission denied/,
);
await assert.rejects(
  db.query("select public.pit_lobby($1,'poll')", [a]),
  /permission denied/,
);
await db.exec("set role service_role");
const rpc = async (...args) =>
  (
    await db.query(
      "select public.pit_lobby(" +
        args.map((_, i) => "$" + (i + 1)).join(",") +
        ") as r",
      args,
    )
  ).rows[0].r;
await rpc(a, "claim", "Alice");
await rpc(b, "claim", "Bob");
await rpc(c, "claim", "Chris");
assert.equal((await rpc(a, "poll")).players.length, 2);
import { fresh, play } from "../supabase/functions/tavern/match.js";
const expire = async (room) => {
  await db.exec("reset role");
  await db.query(
    "update pit.tables set expires=now()-interval '1 second' where id=$1",
    [room],
  );
  await db.exec("set role service_role");
};
const challenge = async (id, handle) =>
  (await rpc(id, "challenge", handle)).games.find(
    (x) =>
      x.phase === null && x.opponent.toLowerCase() === handle.toLowerCase(),
  ).room;
await rpc(b, "away");
await assert.rejects(rpc(c, "avatar", "Invalid"), /check constraint/);
assert.equal((await rpc(c, "avatar", "Violet")).avatar, "Violet");
assert.equal((await rpc(a, "poll")).avatar, "Teal");
const directory = (await rpc(a, "poll")).directory;
assert.deepEqual(directory, [
  { handle: "Chris", avatar: "Violet", online: true },
  { handle: "Bob", avatar: "Teal", online: false },
  { handle: "Test_handle", avatar: "Teal", online: false },
]);
const room = await challenge(a, "bOb");
assert.deepEqual((await rpc(a, "poll")).directory, directory);
await assert.rejects(rpc(b, "challenge", "Alice"), /Already playing/);
const second = await challenge(a, "Chris");
assert.equal((await rpc(a, "poll")).games.length, 2);
assert.ok(!(await rpc(c, "accept", "", room, null, fresh())).board);
assert.equal((await rpc(b, "accept", "", room, null, fresh())).seat, 1);
const unequal = fresh();
play(unequal, 0, { phase: "summon", round: 1, add: [20], pay: 10 });
play(unequal, 1, { phase: "summon", round: 1, add: [4], pay: 2 });
await rpc(c, "accept", "", second, null, unequal);
assert.ok(!(await rpc(c, "poll", "", room)).board);
assert.equal((await rpc(a, "poll", "", second)).opponentAvatar, "Violet");
const board = fresh();
const act = (i, phase, add = [], pay = 0) =>
  play(board, i, { phase, round: 1, add, pay }, () => 0);
const save = (id, rev) => rpc(id, "save", "", room, rev, board);
act(0, "summon", [20], 15);
const saved = await save(a, 0);
assert.ok(saved.board.pending[0]);
await assert.rejects(save(b, 0), /Retry/);
const games = (await rpc(a, "poll")).games;
assert.ok(games.find((x) => x.room === room).waiting);
assert.equal(games.find((x) => x.room === second).waiting, false);
assert.equal((await rpc(b, "poll")).games[0].ready, true);
assert.equal((await rpc(a, "poll", "", room)).deadline, saved.deadline);
assert.ok(!JSON.stringify(games).includes('"pay"'));
act(1, "summon", [4], 2);
await save(b, 1);
act(1, "raise");
await save(b, 2);
act(0, "raise");
await save(a, 3);
assert.equal((await rpc(b, "history", "", room)).history[0].round, 1);
play(board, 1, { phase: "summon", round: 2, add: [4], pay: 2 });
await save(b, 4);
await expire(room);
const finished = await rpc(a, "history", "", room);
assert.equal(finished.board.g.winner, 1);
assert.ok(finished.board.timedOut);
assert.equal(finished.history.length, 1);
await assert.rejects(save(a, 5), /Retry/);
await expire(second);
const decision = await rpc(c, "poll", "", second);
assert.equal(decision.board.g.winner, 1);
assert.deepEqual(decision.timeoutRolls, []);
const invite = await challenge(a, "Bob");
await expire(invite);
assert.ok(!(await rpc(b, "poll")).games.some((x) => x.room === invite));
assert.equal((await rpc(a, "leave")).games.length, 2);
import { computerGame } from "../supabase/functions/tavern/match.js";
const stats = async (id) => (await rpc(id, "poll")).record;
assert.deepEqual(await stats(a), {
  elo: 969,
  wins: 0,
  losses: 2,
  place: 3,
});
assert.equal((await stats(b)).wins, 1);
const startBot = () =>
  rpc(
    a,
    "computer",
    "",
    null,
    null,
    computerGame(() => 0),
  );
const match = await startBot();
assert.equal(match.bot.name, "Sven");
assert.equal(match.bot.rating, 800);
assert.equal((await startBot()).room, match.room);
assert.ok(!(await rpc(b, "poll", "", match.room)).board);
assert.equal(
  (await rpc(a, "poll")).games.find((x) => x.room === match.room).opponent,
  "Sven",
);
play(match.board, 0, { op: "resign" });
const lost = await rpc(a, "save", "", match.room, 0, match.board);
assert.equal(lost.record.losses, 3);
assert.ok(lost.delta < 0);
assert.equal(lost.bot.rating, 800);
await assert.rejects(rpc(a, "save", "", match.room, 0, match.board), /Retry/);
assert.deepEqual(await stats(a), lost.record);
const timeout = await startBot();
await expire(timeout.room);
assert.equal((await stats(a)).losses, 4);
const won = await startBot();
won.board.g.phase = "over";
won.board.g.winner = 0;
const settled = await rpc(a, "save", "", won.room, 0, won.board);
assert.equal(settled.record.wins, 1);
assert.ok(settled.delta > 0);
assert.equal(settled.bot.rating, 800);
assert.equal((await startBot()).bot.rating, 800);
assert.equal((await rpc(a, "poll")).leaders.length, 3);
assert.ok(!(await rpc(a, "poll")).leaders.some((r) => r.player));
const equal = await challenge(a, "Bob");
await rpc(b, "accept", "", equal, null, fresh());
await expire(equal);
const resolved = await rpc(a, "poll", "", equal);
const rolls = resolved.timeoutRolls;
for (const pair of rolls) assert.ok(pair.every(d => Number.isInteger(d) && d >= 1 && d <= 20));
for (const [x,y] of rolls.slice(0,-1)) assert.equal(x,y);
const [x,y] = rolls.at(-1);
assert.notEqual(x,y);
assert.equal(resolved.board.g.winner, x > y ? 0 : 1);
assert.deepEqual((await rpc(b, "poll", "", equal)).timeoutRolls, rolls);
assert.deepEqual(await stats(a), resolved.record);
assert.ok((await rpc(a, "poll")).leaders.every(r => !("draws" in r)));
import { ladder } from "../supabase/functions/tavern/opponents.js";
import { companion } from "../abilities.js";
assert.equal(new Set(ladder.map(bot => bot.name)).size, 12);
assert.ok(ladder.every((bot,i) => !i || ladder[i-1].rating < bot.rating));
const startStage = stage => rpc(a,"campaign","",null,null,{
  ...companion(ladder[stage-1]), stage,
});
async function finishStage(stage, winner) {
  const duel = await startStage(stage);
  assert.equal(duel.stage,stage);
  assert.equal(duel.bot.name,ladder[stage-1].name);
  assert.deepEqual(duel.board.pending[1].cards,ladder[stage-1].deck);
  assert.equal(duel.bot.deck,undefined);
  assert.equal((await startStage(stage)).room,duel.room);
  duel.board.g.phase="over";
  duel.board.g.winner=winner;
  const save = () => rpc(a,"save","",duel.room,0,duel.board);
  const result = await save();
  await assert.rejects(save(), /Retry/);
  assert.equal(result.campaign.wins,stage-winner);
  return result.campaign;
}
await assert.rejects(startStage(2),/Retry/);
await assert.rejects(rpc(a,"avatar","Golden"),/members_avatar_check/);
const randomRoom = (await startBot()).room;
const rankedBefore = await stats(a);
await finishStage(1,0);
assert.equal((await stats(a)).wins,rankedBefore.wins+1);
await db.exec("reset role");
await db.exec(fs.readFileSync("supabase/migrations/202612160009_unranked_campaign.sql", "utf8"));
await db.exec("set role service_role");
assert.deepEqual(await stats(a),rankedBefore);
assert.equal((await rpc(a,"poll")).games.find(g=>g.stage).delta,null);
assert.equal((await finishStage(2,1)).losses,1);
for(let stage=2;stage<=12;stage++) {
  const run=await finishStage(stage,0);
  assert.equal(run.golden,stage===12);
  assert.equal(run.celestial,false);
}
assert.equal((await rpc(a,"avatar","Golden")).avatar,"Golden");
await assert.rejects(rpc(a,"avatar","Celestial"),/members_avatar_check/);
assert.equal((await rpc(a,"resetCampaign")).campaign.losses,0);
for(let stage=1;stage<=12;stage++)
  assert.equal((await finishStage(stage,0)).celestial,stage===12);
await rpc(a,"avatar","Celestial");
await rpc(a,"resetCampaign");
await startStage(1);
const beforeReset=await stats(a);
const reset=await rpc(a,"resetCampaign");
assert.deepEqual(reset.record,beforeReset);
assert.deepEqual(reset.record,rankedBefore);
assert.equal(reset.avatar,"Celestial");
assert.deepEqual(reset.campaign,{wins:0,losses:0,golden:true,celestial:true});
assert.equal((await startBot()).room,randomRoom);
assert.equal((await rpc(b,"poll")).campaign.golden,false);
console.log("database and campaign tests passed");await db.close();
