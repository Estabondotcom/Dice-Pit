import { computerGame, play, visible } from "./match.js";
import { ladder } from "./opponents.js";
import { companion, draft } from "../../../abilities.js";
const url = Deno.env.get("SUPABASE_URL")!;
const admin = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const headers = {
  "Access-Control-Allow-Origin": "https://estabondotcom.github.io",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Cache-Control": "no-store",
};
const respond = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });
async function rpc(name: string, data: object) {
  const res = await fetch(url + "/rest/v1/rpc/pit_" + name, {
    method: "POST",
    headers: {
      apikey: admin,
      Authorization: "Bearer " + admin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json();
    if (err.message === "Retry") throw new Error("Retry");
    if (err.code === "23505") throw new Error("Username taken.");
    if (err.message === "Player unavailable")
      throw new Error("Player unavailable");
    throw new Error("Database unavailable.");
  }
  const result = await res.json();
  if (result?.games && result.campaign)
    result.campaign.rivals = ladder.map(({ name, rating }) => ({ name, rating }));
  return result;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return respond({}, 405);
  try {
    const input = await req.json();
    const { op, handle, room } = input;
    if (op === "health") {
      await rpc("email", { handle_in: "" });
      return respond({ ready: true });
    }
    if (op === "available") {
      if (typeof handle !== "string" || !/^[A-Za-z0-9_]{3,20}$/.test(handle))
        return respond(
          { error: "Use 3–20 letters, digits or underscores." },
          400,
        );
      return respond({
        available: !(await rpc("email", { handle_in: handle })),
      });
    }
    if (op === "login") {
      if (typeof handle !== "string" || typeof input.password !== "string")
        return respond({}, 400);
      const email = await rpc("email", { handle_in: handle });
      const res = await fetch(url + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: { apikey: anon, "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email || "unavailable@example.invalid",
          password: input.password,
        }),
      });
      if (!res.ok || !email)
        return respond(
          { error: "Check username and password or try again later." },
          401,
        );
      const { access_token, refresh_token } = await res.json();
      return respond({ access_token, refresh_token });
    }
    const auth = await fetch(url + "/auth/v1/user", {
      headers: {
        apikey: anon,
        Authorization: req.headers.get("Authorization") || "",
      },
    });
    if (!auth.ok) return respond({ error: "Sign in again." }, 401);
    const user = await auth.json();
    if (!user.email_confirmed_at)
      return respond({ error: "Confirm your email first." }, 403);
    const actor = user.id;
    if (op === "avatar") {
      if (typeof input.color !== "string") return respond({}, 400);
      return respond(await rpc("lobby", { actor, op, arg: input.color }));
    }
    if (
      ["claim", "challenge"].includes(op) &&
      !(typeof handle === "string" && /^[A-Za-z0-9_]{3,20}$/.test(handle))
    )
      return respond(
        { error: "Use 3–20 letters, digits or underscores." },
        400,
      );
    const random = () =>
      crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    if (op === "campaign") {
      const state = await rpc("lobby", { actor, op: "poll" });
      const step = state.campaign?.wins;
      if (!ladder[step]) return respond(visible(state));
      const payload = { ...companion(ladder[step], undefined, random), stage: step + 1 };
      return respond(visible(await rpc("lobby", { actor, op, payload })));
    }
    if (op === "resetCampaign")
      return respond(visible(await rpc("lobby", { actor, op })));
    if (op === "computer") {
      return respond(
        visible(
          await rpc("lobby", { actor, op, payload: computerGame(random, true) }),
        ),
      );
    }
    if (["play", "resign"].includes(op)) {
      for (let tries = 0; tries < 3; tries++) {
        const data = await rpc("lobby", { actor, op: "poll", table_id: room });
        if (!data.board || data.room !== room || data.board.g.phase === "over")
          return respond(visible(data));
        try {
          play(data.board, data.seat, input, random);
        } catch {
          return respond(
            {
              error: "Invalid move or stage closed. Check your dice and gold.",
            },
            400,
          );
        }
        try {
          return respond(
            visible(
              await rpc("lobby", {
                actor,
                op: "save",
                table_id: room,
                expected: data.revision,
                payload: data.board,
              }),
            ),
          );
        } catch (e) {
          if (!(e instanceof Error) || e.message !== "Retry") throw e;
        }
      }
      return respond({ error: "Refresh and retry." }, 409);
    }
    if (
      ![
        "claim",
        "challenge",
        "accept",
        "decline",
        "poll",
        "history",
        "leave",
        "away",
      ].includes(op)
    )
      return respond({}, 400);
    return respond(
      visible(
        await rpc("lobby", {
          actor,
          op,
          arg: handle || "",
          table_id: room || null,
          payload: op === "accept" ? draft() : null,
        }),
      ),
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    return respond(
      {
        error:
          message === "Already playing"
            ? "You already have a match or invitation with this player."
            : ["Username taken.", "Player unavailable"].includes(message)
              ? message
              : "Tavern unavailable. Try again later.",
      },
      400,
    );
  }
});
