import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(
  "create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key, email text,email_confirmed_at timestamptz);",
);
await db.exec(
  fs.readFileSync("supabase/migrations/202612150001_tavern.sql", "utf8"),
);
const [a, b, c] = (
  await db.query(
    "insert into auth.users select gen_random_uuid(),i||'@example.org',now() from generate_series(1,3)i returning id",
  )
).rows.map((x) => x.id);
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
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
let handler;
globalThis.Deno = {
  env: { get: () => "https://mock" },
  serve: (fn) => (handler = fn),
};
await import("./test-edge.mjs");
globalThis.fetch = async (url, opt) => {
  if (url.endsWith("user"))
    return Response.json({
      id: opt.headers.Authorization.split(" ")[1],
      email_confirmed_at: "yes",
    });
  const {
    actor,
    op,
    arg = "",
    table_id = null,
    expected = null,
    payload = null,
  } = JSON.parse(opt.body);
  if (!actor) return Response.json(null);
  const data = await db.query(
    "select public.pit_lobby($1,$2,$3,$4,$5,$6) as r",
    [actor, op, arg, table_id, expected, payload],
  );
  return Response.json(data.rows[0].r);
};
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--no-sandbox"],
});
try {
  async function player(id, handle) {
    const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
    p.setDefaultTimeout(12500);
    p.on("pageerror", console.error);
    await p.route("**/*", async (route) => {
      const r = route.request(),
        url = new URL(r.url());
      if (url.hostname === "localhost")
        return route.fulfill({ path: process.cwd() + url.pathname });
      if (r.method() === "OPTIONS")
        return route.fulfill({
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
          },
        });
      if (url.pathname.includes("/auth/"))
        return route.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: {
            user: { id },
            access_token: id,
            refresh_token: "test",
            expires_in: 3600,
          },
        });
      const result = await handler(
        new Request(url, {
          method: "POST",
          headers: r.headers(),
          body: r.postData(),
        }),
      );
      await route.fulfill({
        status: result.status,
        headers: { "access-control-allow-origin": "*" },
        json: await result.json(),
      });
    });
    await p.goto("http://localhost/online.html");
    await p.fill("[name=identity]", handle + "@example.org");
    await p.fill("[name=password]", "local-test-only");
    await p.click("form button");
    await p.waitForSelector("text=Choose username");
    await p.fill("[name=identity]", handle);
    await p.click("form button");
    await p.waitForSelector("text=Welcome");
    return p;
  }
  const alice = await player(a, "Alice"),
    bob = await player(b, "Bob");
  await bob.click("[data-op=challenge]");
  await alice.click("[data-op=accept]");
  for (const p of [alice, bob]) {
    await p.click('[data-d="4"]:enabled');
    await p.click("[data-op=play]");
    await p
      .waitForSelector("text=Waiting for", { timeout: 800 })
      .catch(() => {});
  }
  for (const p of [bob, alice]) {
    await p.waitForSelector("text=Confirm raise");
    await p.click("[data-op=play]");
  }
  await alice.waitForSelector("text=Next round");
  await bob.waitForSelector("text=Next round");
  console.log("local two-player browser test passed");
} finally {
  await browser.close();
  await db.close();
}
