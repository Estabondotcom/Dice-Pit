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
const { room } = await rpc(a, "challenge", "Bob");
await assert.rejects(rpc(c, "challenge", "Bob"), /unavailable/);
assert.ok(!(await rpc(c, "accept", "", room, null, {})).board);
assert.equal(
  (await rpc(b, "accept", "", room, null, { g: { phase: "summon" } })).seat,
  1,
);
await rpc(a, "save", "", room, 0, { g: { phase: "over" } });
await assert.rejects(rpc(b, "save", "", room, 0, {}), /Retry/);
await rpc(a, "leave", "", room);
await rpc(a, "challenge", "Chris");
await rpc(b, "leave", "", room);
console.log("database tests passed");
await db.close();
