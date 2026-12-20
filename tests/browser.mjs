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
await db.exec(fs.readFileSync("supabase/migrations/202612160009_unranked_campaign.sql", "utf8"));
const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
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
  if (url.endsWith("pit_email")) {
    const { handle_in } = JSON.parse(opt.body);
    return Response.json(
      (await db.query("select public.pit_email($1) as address", [handle_in]))
        .rows[0].address,
    );
  }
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
  async function draftCards(p, cards=["fortune","sabotage","resurrection"]){
    await p.waitForSelector(".deck");
    assert.equal(await p.locator("[data-pick]").count(),12);
    assert.ok(await p.isDisabled("[data-lock]"));
    for(const id of cards)await p.tap('[data-pick="'+id+'"]');
    await p.tap("[data-lock]");
  }
  const solo = await browser.newPage({
    hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 },
  });
  // Keep the existing solo animation test independent of random rival decks.
  await solo.addInitScript(()=>{Math.random=()=>0.21;});
  await solo.route("http://localhost/**", route =>
    route.fulfill({ path: process.cwd() + new URL(route.request().url()).pathname }));
  await solo.addInitScript(() => { if (!localStorage.getItem("pit-season-2")) localStorage.setItem("pit-stats", "{\"Tactical\":{\"wins\":9}}"); });
  await solo.goto("http://localhost/solo.html");
  assert.equal(await solo.evaluate(() => localStorage.getItem("pit-stats")), "{}");
  await solo.evaluate(() => localStorage.setItem("pit-stats", JSON.stringify({ Tactical: { wins: 1 } })));
  await solo.reload();
  assert.equal(await solo.evaluate(() => JSON.parse(localStorage.getItem("pit-stats")).Tactical.wins), 1);
  await draftCards(solo);
  await solo.waitForSelector(".versus");
  assert.deepEqual(await solo.locator(".combatant div").allTextContents(), ["Tactical", "You"]);
  await solo.waitForSelector('[data-phase="summon"]');
  for (const d of [4, 6, 8, 6]) await solo.tap(`#human [data-d="${d}"]`);
  assert.equal(await solo.inputValue("#pay"), "6");
  await solo.tap("#action");
  await solo.waitForSelector('[data-phase="raise"]');
  await solo.tap('#human [data-d="10"]');
  assert.deepEqual(await solo.locator("#human .locked:disabled").evaluateAll(
    buttons => buttons.map(b => b.dataset.d)), ["4", "8"]);
  assert.equal(await solo.inputValue("#pay"), "5");
  assert.equal(await solo.isEditable("#pay"), false);
  assert.equal(await solo.isVisible("#plus"), false);
  await solo.tap("#action");
  await solo.tap("[data-pass]");
  await solo.waitForSelector('[data-phase="fight"]');
  assert.equal(await solo.locator("#arena .roll").count(), 0);
  await solo.waitForSelector("#arena .roll");
  assert.equal(await solo.locator(".phase-veil").count(), 0);
  await solo.tap("#action");
  await solo.tap("[data-pass]");
  await solo.waitForSelector('[data-phase="summon"]');
  for (const d of [4, 6, 8]) await solo.tap(`#human [data-d="${d}"]`);
  await solo.tap("#action");
  await solo.waitForSelector("#action.committed:disabled");
  await solo.tap("[data-pass]");
  await solo.waitForSelector('[data-phase="fight"]');
  await solo.waitForSelector("#arena .roll");
  const colors = await solo.evaluate(async () => {
    const { netBadge } = await import("./art.js");
    const arena = document.querySelector("#arena");
    arena.innerHTML = [3, -3, 0].map(netBadge).join("");
    return [...arena.querySelectorAll(".net-change")].map(el => getComputedStyle(el).color);
  });
  assert.deepEqual(colors, ["rgb(104, 239, 146)", "rgb(255, 121, 121)", "rgb(255, 255, 255)"]);
  // Exercise both sides of the new setup window and a paired removal
  // using the real solo controls. The tactical deck counters Banish.
  await solo.emulateMedia({reducedMotion:"reduce"});
  await solo.reload();
  await draftCards(solo,["banish","challenger","sacrifice"]);
  await solo.tap('[data-spell=banish][data-state=Ready]');
  await solo.waitForSelector("[data-target]");
  assert.equal(await solo.locator("[data-target]").count(), 6);
  assert.equal(await solo.locator("[data-target]", {hasText:"You"}).count(), 0);
  await solo.getByRole("button",{name:"Rival · D20",exact:true}).tap();
  await solo.waitForSelector('[data-spell=banish][data-state="10 rounds left"]');
  await solo.waitForSelector('[data-spell=nullify][data-state="10 rounds left"]');
  await solo.tap('[data-spell=banish][data-state="10 rounds left"]');
  assert.equal(await solo.innerText(".spell-detail p"), "On cooldown · 10 rounds left");
  await solo.tap(".spell-detail button");
  await solo.tap('[data-spell=challenger][data-state=Ready]');
  await solo.getByRole("button",{name:"Both · D12 · 6g each",exact:true}).tap();
  await solo.waitForSelector('#human [data-d="12"].locked:disabled');
  assert.match(await solo.innerText("#arena"),/D12 locked/);
  await solo.tap('#human [data-d="20"]');
  await solo.tap("#action");
  await solo.waitForSelector("text=Confirm raise");
  await solo.waitForTimeout(600); // Reduced motion removes the normal interval between taps.
  await solo.tap("#action");
  await solo.tap('[data-spell=sacrifice][data-state=Ready]');
  await solo.locator("[data-target]").first().tap();
  await solo.waitForSelector(".roll.removed");
  assert.equal(await solo.locator(".roll.removed").count(),2);
  // High Stakes is offered before summoning. The tactical rival counters it.
  await solo.reload();
  await draftCards(solo,["stakes","allin","resurrection"]);
  await solo.tap('[data-spell=stakes][data-state=Ready]');
  await solo.tap("[data-target]");
  await solo.tap("[data-pass]");
  await solo.waitForSelector('#human [data-spell=allin][data-state=Ready]');
  await solo.tap('#human [data-d="4"]');
  await solo.tap("#action");
  await solo.waitForSelector("text=Confirm raise");
  await solo.waitForTimeout(600);
  await solo.tap("#action");
  await solo.tap('.ability-window [data-spell=allin][data-state=Ready]');
  await solo.tap("[data-target]");
  await solo.waitForSelector('#human [data-d="4"].locked');
  assert.ok(await solo.isDisabled("#action"));
  for (const d of [6,8]) await solo.tap('#human [data-d="'+d+'"]');
  assert.equal(await solo.textContent("#action"),"Confirm All In");
  assert.equal(await solo.inputValue("#pay"),"7");
  await solo.tap("#action");
  await solo.waitForSelector("#arena .roll");
  await solo.close();

  let holdPoll;
  async function player(id, handle) {
    const p = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });
    p.setDefaultTimeout(12500);
    await p.addInitScript(() => {
      window.effects = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.effects.push(this.buffer.duration);
        return start.apply(this, args);
      };
    });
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
      if (url.pathname.endsWith("/signup")) {
        const { email, data } = r.postDataJSON();
        assert.equal(data.pit_handle, handle);
        if (id === a) assert.match(email, /@players\.dicepit\.invalid$/);
        else assert.equal(email, "bob@example.org");
        await db.exec("reset role");
        await db.query("insert into auth.users values($1,$2,now(),$3)", [
          id,
          email,
          data,
        ]);
        await db.exec("set role service_role");
      }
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
      if (holdPoll && id === a && r.postDataJSON().op === "poll") {
        await holdPoll();
      }
      await route.fulfill({
        status: result.status,
        headers: { "access-control-allow-origin": "*" },
        json: await result.json(),
      });
    });
    await p.goto("http://localhost/" + (id === a ? "index.html" : "online.html"));
    assert.equal(await p.locator("[name=email]").count(), 0);
    await p.click('[data-op="register"]');
    await p.fill("[name=identity]", handle);
    if (id === b) await p.fill("[name=email]", "bob@example.org");
    await p.fill("[name=password]", "local-test-only");
    await p.fill("[name=confirmation]", "local-test-only");
    await p.click("form button");
    await p.waitForSelector(".lesson");
    assert.equal(await p.innerText(".lesson [data-next]"), "Start tutorial");
    if (id === a) {
      await p.tap(".lesson [data-exit]");
    } else {
      await p.tap(".lesson [data-next]");
      const tap = async selector => {
        const target = p.locator(selector + ".guided");
        await target.waitFor();
        await target.tap();
      };
      for (const id of ["fortune", "reinforce", "resurrection"])
        await tap('[data-pick="' + id + '"]');
      await tap("[data-lock]");
      await p.waitForSelector(".versus");
      await tap('#human [data-d="4"]');
      assert.ok(await p.isDisabled('#human [data-d="20"]'));
      await tap("#plus");
      await tap("#action");
      await tap('#human [data-d="6"]');
      assert.equal(await p.inputValue("#pay"), "2");
      await tap("#action");
      await tap("[data-pass]");
      await p.waitForSelector('[data-phase="fight"]');
      await tap("[data-pass]");
      await p.waitForSelector("#action.guided");
      assert.match(await p.innerText("#arena"), /[+]4 gold net/i);
      await tap("#action");
      await tap('#human [data-d="10"]');
      await tap("#action");
      await tap("#action");
      await tap("[data-pass]");
      await p.waitForSelector('[data-spell="reinforce"].guided');
      assert.match(await p.innerText("#arena"), /= 7[\s\S]*= 5/);
      assert.ok(await p.isDisabled("[data-pass]"));
      await tap('[data-spell="reinforce"]');
      assert.equal(await p.innerText("[data-target]"), "Activate · 3g");
      await tap("[data-target]");
      await p.waitForSelector("#action.guided");
      assert.match(await p.innerText("#arena"), /= 9/);
      await tap("#action");
      await tap("[data-pass]");
      await tap('#human [data-d="20"]');
      await tap("#action");
      await tap('#human [data-d="4"]');
      await tap("#action");
      await tap('[data-spell="fortune"]');
      assert.ok(await p.isDisabled('[data-target="1"]'));
      await tap("[data-target]");
      await tap("[data-pass]");
      await p.waitForSelector("#action.guided");
      assert.match(await p.innerText("#arena"), /= 19/);
      assert.equal(await p.evaluate(() => localStorage.getItem("pit-stats")), null);
      await tap("#action");
    }
    await p.waitForSelector("#find");
    await p.reload();
    await p.waitForSelector("text=Welcome");
    assert.equal(await p.locator(".lesson").count(), 0);
    await p.tap("#tutorial");
    await p.tap("#coach a");
    await p.waitForSelector("#find");
    return p;
  }
  const alice = await player(a, "Alice"),
    bob = await player(b, "Bob");
  assert.doesNotMatch(await bob.innerText(".record"), /\d+ D/);
  await bob.tap("[data-op=rules]");
  const rules = bob.locator(".rulebook");
  await rules.waitFor();
  assert.match(await rules.innerText(), /50 gold/);
  assert.match(await rules.innerText(), /50 rounds/);
  await rules.locator("summary", { hasText: "Dice costs" }).tap();
  assert.equal(await rules.locator("tbody tr").count(), 6);
  assert.match(await rules.locator("tbody tr").last().innerText(), /3 rounds.*Round 5/);
  await rules.locator("#abilities summary").tap();
  assert.equal(await rules.locator("#abilities b").count(), 12);
  assert.match(await rules.innerText(), /10 rounds left/);
  assert.deepEqual(await rules.locator("#abilities h3").allTextContents(),
    ["Pre-summon", "Before rolling", "Pre-roll", "Post-roll", "Reaction"]);
  await rules.locator("summary", { hasText: "Card combinations" }).tap();
  assert.match(await rules.innerText(), /a D10 showing 9/);
  await rules.locator("#ranked summary").tap();
  assert.match(await rules.innerText(), /seven days/);
  await bob.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await bob.waitForTimeout(500);
  assert.ok(await rules.locator("#abilities").evaluate(el => el.open));
  assert.ok(await rules.evaluate(el => el.scrollWidth <= el.clientWidth));
  await bob.tap("[data-op=summoner]");
  await bob.waitForSelector(".profile");
  assert.equal(await bob.locator(".palette button").count(), 10);
  await bob.tap('[data-color="Indigo"]');
  await bob.waitForSelector('[data-color="Indigo"][aria-pressed="true"]');
  await bob.tap("[data-op=lobby]");
  await bob.click("#mute");
  await bob.evaluate(() => { window.effects = []; });
  assert.equal(await bob.getAttribute("#mute", "aria-label"), "Enable sound");
  await bob.waitForSelector("#find");
  await bob.click("[data-op=challenge]");
  await bob.waitForSelector("text=Invite sent");
  await bob.click("[data-op=leave]");
  await alice.click("[data-op=accept]");
  await draftCards(alice,["fortune","nullify","reinforce"]);
  await bob.click("[data-op=open]");
  await draftCards(bob,["nullify","reinforce","divine"]);
  await alice.waitForSelector(".versus");
  assert.deepEqual(await alice.locator(".combatant div").allTextContents(), ["Bob", "Alice"]);
  // Hold a stale snapshot until Alice submits her move by touch.
  let resume;
  const delayed = new Promise(resolve => { resume = resolve; });
  await alice.waitForSelector("#my-rack");
  await alice.waitForSelector(".phase-veil", {state: "detached"});
  const started = new Promise(resolve => {
    holdPoll = () => { resolve(); return delayed; };
  });
  await alice.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await started;
  for (const p of [alice, bob]) {
    await p.tap('#my-rack [data-d="4"]');
    await p.tap('#my-rack [data-d="8"]');
    await p.tap('#my-rack [data-d="8"]');
    assert.equal(await p.inputValue("#amount"), "2");
    await p.tap("[data-op=play]");
    if (p === alice) {
      await alice.waitForSelector("text=Move saved");
      holdPoll = null;
      resume();
      await alice.waitForSelector('#my-rack [data-d="4"].locked:disabled');
      await alice.click("[data-op=lobby]");
      await alice.waitForSelector("text=Open game");
      await alice.click("[data-op=leave]");
      await alice.waitForSelector("text=Waiting for opponent");
    }
  }
  await alice.waitForSelector("text=Your move");
  await alice.click("[data-op=open]");
  for (const p of [bob, alice]) {
    await p.waitForSelector("text=Confirm raise");
    assert.equal(await p.isEditable("#amount"), false);
    assert.equal(await p.locator('#my-rack [data-d="4"].locked:disabled').count(), 1);
    assert.equal(await p.innerText("#dice-cost"), "2");
    await p.click("[data-op=play]");
  }
  await alice.tap('[data-spell="fortune"][data-state="Ready"]');
  await alice.tap("[data-target]");
  await bob.tap('[data-spell="nullify"][data-state="Ready"]');
  await bob.tap("[data-target]");
  await alice.tap("[data-pass]");
  // Bob issued the challenge, so he has first post-roll priority.
  await bob.waitForSelector('[data-spell=divine][data-state=Ready]');
  await bob.tap("[data-pass]");
  await alice.tap('[data-spell=reinforce][data-state=Ready]');
  await alice.tap("[data-target]");
  await bob.waitForSelector('[data-spell=divine][data-state=Ready]');
  assert.match(await bob.innerText("#arena"), /Bonus D6 · [1-6]/);
  await bob.tap('[data-spell=divine][data-state=Ready]');
  await bob.tap("[data-target]");
  await alice.tap("text=Allow ability");
  await bob.waitForSelector("text=Divine D4");
  await bob.tap("[data-pass]");
  await alice.waitForSelector("text=Round 1 · Results");
  await bob.waitForSelector("text=Round 1 · Results");
  for (const p of [alice,bob]) {
    assert.equal(await p.locator("#arena .net-change").count(),2);
    assert.doesNotMatch(await p.innerText("#online"), /current pot|summon dice/i);
    assert.equal(await p.locator("[data-d]").count(),0);
  }
  const played = await alice.evaluate(() => window.effects);
  assert.equal(await alice.evaluate(() => performance.getEntriesByType("resource").some(r => r.name.includes("/sfx/say-"))), false);
  // Click, VS, summon, raise and clash.
  for (const duration of [.48, 2.08, 1.28, .68])
    assert.ok(played.some(t => Math.abs(t - duration) < .01), JSON.stringify(played));
  assert.ok(played.filter(t => Math.abs(t - 1.28) < .01).length >= 2);
  assert.deepEqual(await bob.evaluate(() => window.effects), []);
  await bob.click("#mute");
  assert.ok(await bob.evaluate(() => window.effects.some(seconds => seconds < 0.15)));
  const faces = (page) =>
    page.locator("#arena .roll svg.die text").allTextContents();
  const values = await faces(alice);
  assert.equal(values.length, 3);
  assert.match(values[0]+values[1]+values[2], /^[1-4][1-4][1-6]$/);
  assert.deepEqual(await faces(bob), [values[1],values[2],values[0]]);
  await alice.click("[data-op=next]");
  for (const d of [4, 6, 8]) await alice.tap(`#my-rack [data-d="${d}"]`);
  await alice.click("[data-op=play]");
  await alice.waitForSelector("text=Move saved");
  await bob.waitForSelector("text=Next Round");
  await bob.click("[data-op=history]");
  await bob.click("summary");
  await bob.waitForSelector("details .roll svg.die");
  assert.deepEqual(
    await bob.locator("details .roll svg.die text").allTextContents(),
    values,
  );
  await bob.click("[data-op=closeHistory]");
  await bob.click("[data-op=next]");
  await bob.waitForSelector("text=Summon dice");
  await alice.waitForSelector(".committed:disabled");
  for (const d of [4, 6, 8]) await bob.tap(`#my-rack [data-d="${d}"]`);
  await bob.tap("[data-op=play]");
  await bob.waitForSelector('[data-phase="raise"]');
  await bob.waitForSelector(".committed:disabled");
  await bob.waitForSelector('[data-phase="fight"]');
  await bob.tap("[data-pass]");
  await bob.waitForSelector("text=Round 2 · Results");
  bob.on("dialog", (d) => d.accept());
  await bob.click("[data-op=resign]");
  await bob.waitForSelector("text=Defeat");
  await bob.click("[data-op=leave]");
  await bob.click("#past summary");
  await bob.click("text=Review");
  await bob.waitForSelector("text=By surrender");
  await bob.tap("text=Return to lobby");
  await bob.waitForSelector("#find");
  // Select Sven's original deck for the ranked resume path.
  const random = crypto.getRandomValues;
  crypto.getRandomValues = array => array.fill(0);
  await bob.click("[data-op=computer]");
  await draftCards(bob);
  crypto.getRandomValues = random;
  await bob.waitForSelector(".versus");
  assert.equal(await bob.locator(".combatant div").last().textContent(), "Bob");
  await bob.waitForSelector(".bot-label");
  const identity = await bob.innerText(".bot-label");
  assert.match(identity, /^[0-9,]+ Elo$/);
  await bob.click('[data-d="6"]:enabled');
  await bob.click("[data-op=play]");
  await bob.waitForSelector("text=Confirm raise");
  await bob.click("[data-op=leave]");
  await bob.click("[data-op=computer]");
  await bob.waitForSelector('[data-phase="raise"]');
  assert.equal(await bob.innerText(".bot-label"), identity);
  await bob.click("text=Confirm raise");
  await bob.tap("[data-pass]");
  await bob.waitForSelector('[data-phase="fight"]');
  assert.equal(await bob.locator("#arena .roll").count(), 0);
  await bob.waitForSelector("text=Round 1 · Results");
  await bob.click("[data-op=next]");
  await bob.waitForSelector("#amount, [data-pass]");
  if(await bob.locator("[data-pass]").count()) await bob.tap("[data-pass]");
  await bob.waitForSelector("text=Summon dice");
  await bob.click("[data-op=resign]");
  await bob.waitForSelector("text=Defeat");
  assert.match(await bob.innerText(".record"), /2 L/);
  assert.ok(await bob.evaluate(() => window.effects.some(seconds => seconds > 0.5) && window.effects.some(seconds => seconds > 1.9)));
  await bob.tap("text=Return to lobby");
  await bob.waitForSelector("#find");
  assert.equal(await bob.textContent("#leaders th:nth-child(3)"), "W/L");
  await bob.tap("[data-op=summoner]");
  await bob.waitForSelector(".profile");
  assert.equal(await bob.locator(".summoner .member").count(), 2);
  assert.equal(await bob.locator(".stats dd").nth(1).textContent(), "2");
  assert.equal(await bob.getAttribute('[aria-pressed="true"]', "data-color"), "Indigo");
  assert.ok(await bob.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("local human and ranked computer browser tests passed");
  await bob.tap("[data-op=journey]");
  await bob.waitForSelector(".campaign");
  assert.equal(await bob.locator(".campaign li").count(),12);
  assert.match(await bob.innerText(".campaign h3"),/Nell/);
  assert.ok(await bob.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await bob.tap("[data-op=campaign]");
  await bob.waitForSelector(".deck");
  await bob.tap("[data-op=lobby]");
  await bob.tap("[data-op=journey]");
  await bob.tap("text=Return to campaign");
  await bob.waitForSelector(".deck");
  await draftCards(bob, ["banish","fortune","reinforce"]);
  await bob.waitForSelector(".public-rack .die");
  assert.deepEqual(await bob.locator(".public-rack svg.die text").allTextContents(),
    ["4","6","8","10","12","20","4","6","8","10","12","20"]);
  assert.ok(await bob.locator(".public-rack .die").evaluateAll(nodes =>
    nodes.every(node => node.getBoundingClientRect().width >= 24 && node.querySelector("path"))));
  assert.ok(await bob.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await bob.tap('[data-spell=banish][data-state=Ready]');
  await bob.waitForSelector("[data-target]");
  assert.equal(await bob.locator("[data-target]").count(), 6);
  assert.equal(await bob.locator("[data-target]", {hasText:"You"}).count(), 0);
  await bob.waitForSelector('[data-target] svg.die');
  await bob.getByRole("button",{name:"Rival · D20",exact:true}).tap();
  await bob.waitForSelector('[data-d="20"].cool .die');
  await bob.tap("[data-op=resign]");
  await bob.tap("text=Return to campaign");
  await bob.waitForSelector("text=0 / 12 defeated · 1 loss");
  await bob.tap("[data-op=resetCampaign]");
  await bob.waitForSelector("text=0 / 12 defeated · 0 losses");
  await bob.tap("[data-op=summoner]");
  await bob.waitForSelector(".profile");
  assert.equal(await bob.locator(".stats dd").nth(1).textContent(), "2");
  console.log("campaign touchscreen tests passed");
} finally {
  await browser.close();
  await db.close();
}
