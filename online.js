import { tutorial } from "./tutorial.js?v=25";
import { rulebook } from "./rules.js?v=25";
import {draftHTML,belt,special,windowHTML,cardClick,notes,details,afterRoll,flash,status as cardStatus,closeCard} from "./cards.js?v=25";
const picks=new Map();
function chosen(s){
  if(!picks.has(s.room))picks.set(s.room,[]);
  return s.chosen||picks.get(s.room);
}
import { matchup, phaseBanner } from "./phase.js?v=2";
import { sound, setSound, unlockAudio, matchSounds } from "./sound.js";
import { dieStatus, refreshRack } from "./rack.js";
import { AuthClient } from "./vendor/auth.js";
import { die, rackDie, isFrozen, coin, cloaks, portrait, netBadge } from "./art.js?v=20";
import { dice, price, defaults } from "./config.js";
import { minimum, held, canAdd, removed } from "./engine.js?v=23";

const url = "https://rsbevtsqvvyukcbkhejz.supabase.co";
const key = "sb_publishable_Ztf9duzvCdEkT9Jpx9qoHw_QMD034cE";
const redirectTo = new URL("online.html", location.href).href;
const $ = (id) => document.getElementById(id);
const page = $("online");
$("tutorial").onclick = () => tutorial();
let soundOn = true;
try {
  soundOn = localStorage.getItem("pit-tavern-sound") !== "off";
} catch {}
setSound($("mute"), soundOn);
$("mute").onclick = () => {
  soundOn = !soundOn;
  setSound($("mute"), soundOn);
  try {
    localStorage.setItem("pit-tavern-sound", soundOn ? "on" : "off");
  } catch {}
  sound("pick");
};
// Start Web Audio inside the gesture, before a server response arrives.
page.addEventListener("click", unlockAudio, true);
const message = (text) => ($("message").textContent = text);
const recovery = location.hash.includes("type=recovery");
let auth,
  state,
  mode,
  busy = false,
  polling = false,
  revision = 0,
  selected = [],
  pay = 0;
const button = (op, text, primary = false) =>
  `<button type="button" data-op="${op}" class="${primary ? "primary" : ""}">${text}</button>`;
async function request(op, fields = {}) {
  const token = ["health", "login", "available"].includes(op)
    ? null
    : (await auth.getSession()).data.session?.access_token;
  const res = await fetch(url + "/functions/v1/tavern", {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({ op, ...fields }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "The tavern is offline.");
  return data;
}
function form(name) {
  mode = name;
  const signup = name === "register",
    login = name === "login",
    claim = name === "claim";
  const title = {
    register: "Create account",
    login: "Sign in",
    claim: "Choose username",
    recover: "Send recovery email",
    reset: "Set new password",
  }[name];
  page.innerHTML = `<h2>${title}</h2><form>
 ${login || signup || claim ? `<label>Username${login ? "" : " · 3–20 letters, digits or underscores"}<input name="identity" required pattern="[A-Za-z0-9_]{3,20}" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"></label>` : ""}
 ${signup || name === "recover" ? `<label>Recovery email${signup ? " (optional)" : ""}<input name="email" type="email" autocomplete="email" ${signup ? "" : "required"}></label>` : ""}
 ${login || signup || name === "reset" ? '<label>Password<input type="password" name="password" required minlength="' + (login ? 1 : 10) + '" autocomplete="' + (login ? "current" : "new") + '"></label>' : ""}
 ${signup || name === "reset" ? '<label>Confirm password<input name="confirmation" type="password" required autocomplete="new-password"></label>' : ""}
 <button class="primary">${title}</button></form>
 ${signup ? "<p>Use at least 10 characters for your password. Leave the recovery email blank to play without one. If you skip it, you won’t be able to reset a forgotten password.</p>" : ""}
 ${name === "recover" ? "<p>Enter the recovery address you supplied at signup. Accounts created without one cannot receive reset links.</p>" : ""}
 ${login ? button("register", "Create account") + button("recover", "Forgot password?") : claim || name === "reset" ? "" : button("login", "Back to sign in")}`;
}
async function submit(f) {
  const registering = mode === "register";
  const { identity, email, password, confirmation } = Object.fromEntries(
    new FormData(f),
  );
  if (confirmation !== undefined && password !== confirmation)
    throw Error("Passwords must match.");
  if (mode === "claim") return sync("claim", { handle: identity.trim() });
  let result;
  if (mode === "register") {
    const handle = identity.trim();
    const { available } = await request("available", { handle });
    if (!available) throw Error("Username taken. Choose another.");
    // Supabase password accounts require an identifier. .invalid cannot receive mail.
    const address =
      email.trim() || crypto.randomUUID() + "@players.dicepit.invalid";
    result = await auth.signUp({
      email: address,
      password,
      options: { data: { pit_handle: handle }, emailRedirectTo: redirectTo },
    });
    if (result.error && result.error.status >= 500) {
      if (!(await request("available", { handle })).available)
        throw Error("Username taken. Choose another.");
    }
    if (!result.error && !result.data.session)
      throw Error(
        "Registration did not start a session. Try signing in or check the account settings.",
      );
  }
  if (mode === "recover")
    result = await auth.resetPasswordForEmail(email, { redirectTo });
  if (mode === "reset") result = await auth.updateUser({ password });
  if (mode === "login") {
    result = await auth.setSession(
      await request("login", { handle: identity.trim(), password }),
    );
  }
  if (result.error) throw result.error;
  if (mode === "recover") {
    form("login");
    message(
      "If that address has an account, check your inbox for a reset link.",
    );
    return;
  }
  await sync();
  if (registering) tutorial(true);
}
const dateLabel = (date) =>
  new Date(date).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const roomButton = (s, op, text, primary = false) =>
  `<button type="button" data-op="${op}" data-room="${s.room}" class="${primary ? "primary" : ""}">${text}</button>`;
const botLabel = (bot) =>
  bot
    ? `<small class="bot-label">${bot.rating.toLocaleString("en-US")} Elo</small>`
    : "";
const deltaLabel = (delta) =>
  delta == null ? "" : ` · ${delta > 0 ? "+" : ""}${delta} Elo`;
const recordLine = (r) =>
  `<div class="record">${r.place ? "#" + r.place : "Unranked"} · ${r.elo} Elo · ${r.wins} W / ${r.losses} L</div>`;
function leaderboard(s) {
  return `<details id="leaders"><summary>Leaderboard</summary>
 <p>Human and Play Computer matches count. Campaign is unranked. Start at 1,000 Elo. Beating a stronger rival earns more points. Computer ratings stay fixed for each opponent. Surrender and forfeits count as losses. Solo practice stays unranked.</p>
 ${s.leaders.length ? "<table><thead><tr><th>Rank</th><th>Player</th><th>W/L</th><th>Elo</th></tr></thead><tbody>" + s.leaders.map((r) => `<tr class="${r.handle === s.me ? "turn" : ""}"><td>${r.place}</td><td>${r.handle}</td><td>${r.wins}/${r.losses}</td><td>${r.elo}</td></tr>`).join("") + "</tbody></table>" : "<p>Finish a match to claim the first spot.</p>"}</details>`;
}
function row(s) {
  const done = s.phase === "over";
  const invite = !s.phase;
  const turn = invite ? s.seat === 1 : !done && !s.waiting;
  const status = invite
    ? turn
      ? "Challenge received"
      : "Challenge sent"
    : done
      ? s.winner === s.seat
          ? "Victory"
          : "Defeat"
      : s.waiting
        ? "Waiting for opponent"
        : s.ready
          ? "Your move · Rival ready"
          : "Your move";
  const action = invite
    ? (turn ? roomButton(s, "accept", "Accept", true) : "") +
      roomButton(s, "decline", turn ? "Decline" : "Cancel")
    : roomButton(s, "open", done ? "Review" : turn ? "Play" : "Open", turn);
  return `<div class="member"><div><strong>${s.opponent}</strong>${botLabel(s.bot)}
 <div class="${turn ? "turn" : ""}">${s.stage ? "Campaign " + s.stage + " · " : ""}${status}${deltaLabel(s.delta)}</div>
 <small>${invite ? "" : "Round " + s.round + " · " + (done ? "" : (s.phase==="setup"?"pre-summon":s.phase) + " · ")}${done ? dateLabel(s.changed) : "Until " + dateLabel(s.deadline)}</small></div><div>${action}</div></div>`;
}
let tab = "lobby";
function summoner(s, completed) {
  const { wins, losses, elo, place } = s.record;
  const ratio = losses ? (wins / losses).toFixed(2) : wins ? wins + ":0" : "—";
  const rate = wins + losses ? (100 * wins / (wins + losses)).toFixed(1) + "%" : "—";
  const color = s.avatar ?? "Teal";
  const palette = Object.keys(cloaks).filter(name => !["Golden", "Celestial"].includes(name) || s.campaign?.[name.toLowerCase()]).map(name =>
    `<button type="button" data-op="avatar" data-color="${name}" aria-pressed="${name === color}" aria-label="${name}" title="${name}">${portrait(0, name)}</button>`
  ).join("");
  return `<section class="summoner">
    <div class="profile">${portrait(0, color)}<div><h2>${s.me}</h2>
      <strong>${elo} Elo</strong> · ${place ? "Rank #" + place : "Unranked"}</div></div>
    <dl class="stats">
      <div><dt>Wins</dt><dd>${wins}</dd></div><div><dt>Losses</dt><dd>${losses}</dd></div>
      <div><dt>W/L ratio</dt><dd>${ratio}</dd></div><div><dt>Win rate</dt><dd>${rate}</dd></div>
    </dl>
    <h3>Avatar · ${color}</h3>
    <div class="palette" role="group" aria-label="Choose cloak color">${palette}</div>
    <h3>Last 10 matches</h3>
    ${completed.slice(0, 10).map(row).join("") || "<p>Completed online matches will appear here.</p>"}
  </section>`;
}
function directory(s) {
  const current = new Map(
    s.games
      .filter((g) => !g.bot && g.phase !== "over")
      .map((g) => [g.opponent, g]),
  );
  const rows = s.directory.map(({ handle, online, avatar }) => {
    const match = current.get(handle);
    const action = !match
      ? `<button data-op="challenge" data-handle="${handle}">Challenge</button>`
      : match.phase
        ? roomButton(match, "open", "Open game")
        : match.seat
          ? roomButton(match, "accept", "Accept", true)
          : "<span>Invite sent</span>";
    return `<div class="member"><div><strong>${portrait(1, avatar)}${handle}</strong><small class="${online ? "turn" : ""}">${online ? "Online" : "Offline"}</small></div>${action}</div>`;
  });
  return `<form id="find"><label>Challenge by username<input name="handle" placeholder="Online or offline" required pattern="[A-Za-z0-9_]{3,20}" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button class="primary">Challenge</button></form>
  <h3>All players · ${rows.length}</h3>
  <p>Offline players will see your challenge when they return. Invitations last seven days.</p>
  ${rows.join("") || "<p>No other players have registered yet.</p>"}`;
}
function campaign(s, active) {
  const { wins, losses, rivals, golden, celestial } = s.campaign;
  const next = rivals[wins];
  const reward = (name, earned, goal) =>
    `<div>${portrait(0, name)}<strong>${name} robe</strong><small>${earned ? "Unlocked · Summoner" : goal}</small></div>`;
  return `<section class="campaign">
    <h2>${next ? "The Twelve Duels" : losses ? "Campaign complete" : "Flawless victory"}</h2>
    <p>${wins} / ${rivals.length} defeated · ${losses} ${losses === 1 ? "loss" : "losses"}</p>
    <progress max="${rivals.length}" value="${wins}" aria-label="Opponents defeated"></progress>
    ${next ? `<h3>${active ? "Resume" : "Next"} · ${next.name} · ${next.rating} Elo</h3>
      ${button("campaign", wins || losses || active ? "Return to campaign" : "Start campaign", true)}
      <p>Unranked · Progress saves automatically. Each rival keeps the same three abilities. On a retry, you can pick a new set to counter them.</p>`
      : `<p>You earned the Golden robe${losses ? "" : " and the Celestial robe"}. Equip your reward in Summoner.</p>${button("summoner","Choose robe",true)}`}
    <div class="robes">${reward("Golden",golden,"Beat all 12")}${reward("Celestial",celestial,"Beat all 12 undefeated")}</div>
    <ol>${rivals.map(({name,rating}, i) =>
      `<li ${i === wins ? 'aria-current="step"' : ""}><span>${i+1}. ${name}</span><small>${rating} Elo</small><b>${i < wins ? "✓ Won" : i === wins ? active ? "Playing" : "Next" : "Locked"}</b></li>`
    ).join("")}</ol>
    ${button("resetCampaign","Reset campaign")}
    <p>Restart at the first rival. Earned robes and ranked results stay yours.</p>
  </section>`;
}

function lobby(s) {
  const active = s.games
    .filter((x) => x.phase && x.phase !== "over")
    .sort((a, b) => Number(a.waiting) - Number(b.waiting));
  const invites = s.games.filter((x) => !x.phase);
  const completed = s.games.filter((x) => x.phase === "over");
  const computer = active.find((g) => g.bot && !g.stage);
  const tabs = `<div class="match-nav tabs">${button("leave", "My games", tab === "leave")}${button("lobby", "Lobby", tab === "lobby")}${s.campaign ? button("journey", "Campaign", tab === "journey") : ""}${button("summoner", "Summoner", tab === "summoner")}${button("rules", "Rules", tab === "rules")}</div>`;
  if (tab === "journey" && s.campaign) return tabs + campaign(s, active.find(g => g.stage));
  if (tab === "rules") return tabs + rulebook({ ranked: true });
  if (tab === "summoner") return tabs + summoner(s, completed);
  const heading = tabs + `
  <p>Welcome, ${s.me} · ${defaults.start} gold · ${defaults.roundLimit} rounds</p>
  ${recordLine(s.record)}
  ${leaderboard(s)}
  <div class="computer">
    ${button("computer", computer ? "Resume vs " + computer.opponent : "Play Computer", true)}
    ${computer ? botLabel(computer.bot) : "<small>Ranked · 1 of 12 opponents</small>"}
  </div>`;
  if (tab === "lobby") return heading + directory(s);
  return (
    heading +
    `
 ${invites.length ? "<h3>Challenges</h3>" + invites.map(row).join("") : ""}
 <h3>In play · ${active.length}</h3>
 ${active.map(row).join("") || "<p>Challenge a friend to start a game. You can play at different times.</p>"}
 <p>Invites last 7 days. After 7 days without a move, the player who submitted wins. If neither submitted, most gold wins. Equal balances trigger a D20 roll-off.</p>
 ${completed.length ? '<details id="past"><summary>Match history · ' + completed.length + "</summary>" + completed.map(row).join("") + "</details>" : ""}
`
  );
}
function rolledDie(d, value, refund = 0, critical = value === d, gone=false, frozen=false) {
  const extra = refund ? " +" + refund : "";
  return `<div class="roll${gone ? " removed" : critical ? " crit" : ""}" role="img" aria-label="D${d} rolled ${value}${frozen ? ", frozen" : ""}${refund ? ", refund " + refund : ""}">${die(d, value, frozen)}D${d}${extra}</div>`;
}
function rolledHand(p, name) {
  const hand = p.dice
    .map((d, j) => rolledDie(d, p.rolls[j], p.refunds[j],undefined,removed(p,j),isFrozen(p,j)))
    .join("");
  return `<div class="rolls"><div><span>${name}</span>${hand}<strong>= ${p.total}</strong></div></div>${details(p)}`;
}
function playoffs(h, label) {
  return [...h.tiebreak, ...h.sudden]
    .map(
      (pair) =>
        `<div class="rolls"><div><span>${label(0)}</span>${rolledDie(20, pair[0], 0, false)} vs ${rolledDie(20, pair[1], 0, false)}<span>${label(1)}</span></div></div>`,
    )
    .join("");
}
function replay(s) {
  const name = (i) => (i === s.seat ? "You" : s.opponent);
  return (
    "<h2>Round history</h2>" +
    button("closeHistory", "Back to match") +
    (s.history
      .slice()
      .reverse()
      .map(
        (
          h,
        ) => `<details><summary>Round ${h.round} · ${h.beforeSummon?"Pre-summon · ":""}${h.winner === null ? "Tie" : "Won by " + name(h.winner)}</summary>
 ${h.players.map((p, i) => `${rolledHand(p, name(i))}<p>Initial ${p.initial} · Raise ${p.raise}${p.reinforcementFee ? " · Reinforcements " + p.reinforcementFee : ""} · Refund ${p.refund}<br>${netBadge(p.net)} · Balance ${p.gold}</p>`).join("")}
 ${playoffs(h, name)}${notes(h.events,s.seat)}<p>Pot ${h.gross} · Awarded ${h.award} · Remaining ${h.carry}</p></details>`,
      )
      .join("") || "<p>No completed rounds yet.</p>")
  );
}
function rack(p, other, state) {
  return (
    (other ? '<div class="rack">' : '<div class="rack" id="my-rack">') +
    dice
      .map((d) => {
        const locked =
          !other && (p.dice.includes(d) || state.receipt?.add.includes(d));
        const { css, status, disabled } = dieStatus(
          state.r, p, d, selected, locked, !other && !state.waiting,
        );
        return `<button data-d="${d}" class="${css}" ${disabled ? "disabled" : ""} aria-label="D${d} ${state.r.cost[d]} gold, ${status}">${rackDie(p, d)}<span>${coin}${state.r.cost[d]}${state.r.delay[d] ? " ◷" + state.r.delay[d] : ""}<small>${status}</small></span></button>`;
      })
      .join("") +
    "</div>"
  );
}
// The server already accepts next-round moves. Each seat dismisses its
// own reveal independently, even if the opponent has already moved.
const reviewed = new Map();
const reviewKey = s => s.room + "/" + s.seat;
function screen(s) {
  const review = (["setup","summon"].includes(s.reaction?.stage ?? s.phase)) && (!s.waiting || s.phase==="setup" || s.reaction?.stage==="setup") && s.result &&
    reviewed.get(reviewKey(s)) !== s.result.round;
  return {
    phase: review || s.phase === "over" ? "result" : s.phase,
    round: review ? s.result.round : s.round,
  };
}
const introductions = new Set();
async function introduce(s) {
  if (s.round !== 1 || !["setup","summon"].includes(s.phase) || (s.waiting && s.phase!=="setup") || document.hidden) return;
  const key = reviewKey(s);
  if (introductions.has(key)) return;
  introductions.add(key);
  try {
    const seen = JSON.parse(localStorage.getItem("pit-intros") || "[]");
    if (seen.includes(key)) return;
    localStorage.setItem("pit-intros", JSON.stringify([...seen.slice(-99), key]));
  } catch {}
  await matchup(s.opponent, s.me, s);
}

function announce(s) {
  const current = screen(s);
  if (!special(current.phase)) return phaseBanner(current.phase, current.round);
}
function renderMatch(s) {
  const { seat, self, other, opponent, phase, result, waiting } = s;
  const ended = phase === "over",
    current = screen(s),
    reviewing = (["setup","summon","react"].includes(phase)) && current.phase === "result",
    playing = current.phase !== "result";
  if(special(phase) && !reviewing){
    $("phase").textContent=phase==="draft"?"Prepare for battle":"Round "+s.round+" · "+({setup:"Pre-summon",pre:"Pre-roll",post:"Post-roll",react:"Reaction"})[phase];
    page.innerHTML='<div class="match-nav">'+button("leave","My games")+button("lobby","Lobby")+button("history","Round history")+'</div>'+
      (phase==="draft"?draftHTML(chosen(s),waiting):windowHTML(s,opponent))+
      '<p>Deadline · '+dateLabel(s.deadline)+'</p>'+button("resign","Surrender");
    return;
  }
  const title = { summon: "Initial summon", raise: "Raise", result: "Results" };
  $("phase").textContent = "Round " + current.round + " / " + s.r.roundLimit +
    " · " + (ended ? "Game over" : title[current.phase]);
  const cardView = reviewing ? { ...s, round: current.round, waiting: true } : s;
  const player = (p, label, i) =>
    `<strong>${portrait(i, i ? s.opponentAvatar : s.avatar)}${label} · ${coin}${p.gold}</strong>${playing ? (i && phase === "summon" ? " · Bet hidden" : " · Paid " + (p.initial + (p.raise || 0))) : ""}`;
  const label = (i) => (i === seat ? "You" : opponent);
  let center = "Pot · " + s.pot + " gold" + cardStatus(s),
    controls = "";
  if (result?.beforeSummon) center=(result.sudden.length ? "Neither player can summon · Sudden death"+playoffs(result,label) : label(1-result.gameWinner)+" cannot summon.")+notes(result.events,seat);
  else if (result && (ended || reviewing || phase === "result")) {
    center =
      "<div>Round " +
      result.round +
      " · Results</div>" +
      [1 - seat, seat]
        .map((i) => {
          const p = result.players[i];
          return `<div>${rolledHand(p, label(i))}${netBadge(p.net)}</div>`;
        })
        .join("") +
      (result.winner === null
        ? "Round tied"
        : "Round won by " + label(result.winner));
    center += playoffs(result, label)+notes(result.events,seat);
  }
  if (ended)
    controls =
      "<h2>" +
      (s.winner === seat ? "Victory" : "Defeat") +
      "</h2>" +
      (s.timedOut
        ? "Seven-day timeout · " + (s.timeoutRolls == null
          ? "Forfeit"
          : s.timeoutRolls.length
            ? "D20 roll-off" + playoffs({ tiebreak: s.timeoutRolls, sudden: [] }, label)
            : "Most gold wins")
        : s.resigned != null
          ? "By surrender"
          : result?.atLimit
            ? "Round limit"
            : "Elimination");
  else if (reviewing)
    controls = '<div class="next-round">' + button("next", "Next Round", true) + "</div>";
  else if (waiting && (self.dice.length === s.r.max || s.receipt?.add.length === s.r.max))
    controls = '<button class="committed" disabled>Committed</button><p>Waiting for ' + opponent + '…</p>';
  else if (waiting)
    controls =
      "<p>Locked in · Waiting for " +
      opponent +
      "</p>" +
      (s.receipt
        ? "<p>Submitted " +
          (s.receipt.add.map((d) => "D" + d).join(", ") ||
            "no additional dice") +
          " · " +
          s.receipt.pay +
          " gold</p>"
        : "");
  else if (!playing) controls = button("play", "Next round", true);
  else
    controls = `<p>Dice cost <b id="dice-cost"></b> · Credit <span id="credit"></span></p><div class="bet"><label for="amount">${phase === "raise" ? "Gold due" : "Commit gold"}</label><input id="amount" ${phase === "raise" ? "readonly" : ""} type="number" inputmode="numeric" min="0" max="${self.gold}" value="${pay}">${button("play", phase === "summon" ? "Summon dice" : "Confirm raise", true)}</div>`;
  page.innerHTML =
    '<div class="match-nav">' +
    button("leave", "My games") +
    (ended ? "" : button("lobby", "Lobby")) +
    button("history", "Round history") +
    "</div>" +
    player(other, opponent, 1) +
    botLabel(s.bot) +
    belt(cardView,true) + (playing ? rack(other, true, s) : "") +
    '<div id="arena">' +
    center +
    "</div>" +
    player(self, s.me, 0) +
    belt(cardView) + (playing ? rack(self, false, s) : "") +
    controls +
    (ended ? (s.stage ? `<p>Campaign · ${s.campaign.wins}/12 defeated · Unranked</p>` + button("journey", "Return to campaign", true) : deltaLabel(s.delta) + recordLine(s.record)) + button("lobby", "Return to lobby", !s.stage) : "") +
    (!ended
      ? "<p>" +
        (reviewing
          ? "Round " + s.round + " is ready."
          : waiting
          ? "Move saved. You can leave and return later."
          : phase === "raise"
            ? s.allIn ? "All In · Add dice while you have room and can afford one. Credit applies first." : "Credit is spent first. Pay only the difference or pass. No extra gold."
          : s.ready
            ? "Your opponent has moved."
            : "Voluntary payments stay secret until Raise.") +
        "<br>Deadline · " +
        dateLabel(s.deadline) +
        "</p>" +
        button("resign", "Surrender")
      : "");
  if ($("amount")) {
    refreshRack($("my-rack"), s.r, self, selected);
    const update = () => {
      $("dice-cost").textContent = price(s.r, [...self.dice.slice(held(self).length), ...selected]);
      const submit=page.querySelector('[data-op="play"]');
      submit.disabled=!!(phase==="raise" && s.allIn && canAdd(s.r,self,selected));
      if(s.allIn && phase==="raise") submit.textContent=submit.disabled?"Add another die":s.filling?"Confirm All In":"Confirm raise";
      pay = $("amount").valueAsNumber;
      $("credit").textContent = Math.max(
        0,
        self.credit + (pay || 0) - price(s.r, selected),
      );
    };
    $("amount").oninput = update;
    update();
  }
}
// If both actions are already locked, the server can return a result in
// one response. Show only opening payments and our own hand before Fight.
async function showCommittedRaise(before, result) {
  if (document.hidden) return;
  const mine = result.players[before.seat];
  const rival = result.players[1 - before.seat];
  const paid = (p, initial) => ({ ...p, gold: p.gold - initial + p.initial, initial });
  renderMatch({
    ...before, phase: "raise", waiting: true, receipt: null,
    self: { ...paid(before.self, mine.initial), dice: mine.dice.filter((_,j)=>j!==mine.bonus) },
    other: paid(before.other, rival.initial),
    pot: before.pot + mine.initial + rival.initial - before.self.initial - before.other.initial,
  });
  await phaseBanner("raise", result.round);
  const main = document.querySelector("main");
  main.inert = true;
  await new Promise(resolve => setTimeout(resolve, 900));
  main.inert = false;
}
async function sync(op = "poll", fields = {}, returning = false) {
  const version = revision;
  const s = await request(op, {
    room: op === "leave" ? null : state?.room,
    ...fields,
  });
  // A foreground action supersedes any older background response.
  if (version !== revision) return;
  // Finish full hands already in Raise when the new rule went live.
  if (op !== "history" && op !== "play" && s.phase === "raise" &&
      !s.waiting && s.self.dice.length === s.r.max) {
    return sync("play", { room: s.room, phase: "raise", round: s.round, add: [], pay: 0 });
  }
  if (op === "history" && s.history) {
    closeCard();
    mode = "history";
    page.innerHTML = replay(s);
    return;
  }
  $("logout").hidden = false;
  if (s.claim) return form("claim");
  mode = "online";
  if (JSON.stringify(s) === JSON.stringify(state)) {
    if (returning && s.phase) await announce(s);
    return;
  }
  closeCard();
  const sameStage =
    state?.room &&
    state.room === s.room &&
    state.round === s.round &&
    ((state.phase === s.phase && state.waiting === s.waiting) ||
      ((state.phase==="react" || s.phase==="react") && (state.reaction?.stage||state.phase)===(s.reaction?.stage||s.phase)));
  const past = $("past")?.open;
  const leaders = $("leaders")?.open;
  const search = $("find")?.elements.handle.value;
  const focused = document.activeElement === $("amount") && !!$("amount");
  const sameRoom = s.room && state?.room === s.room && state.phase;
  const rolled = sameRoom && s.result && s.result.round !== state.result?.round;
  const changed = s.phase && (!sameRoom || s.phase !== state.phase || s.round !== state.round);
  const revealed = sameRoom && s.phase !== "over" && afterRoll(s) && !afterRoll(state);
  const entering = !sameRoom || state.phase==="draft";
  if(sameRoom && s.cards){
    const events=rolled?s.result.events:s.events;
    if(events?.length && (s.round!==state.round || events.length>state.events?.length)) flash(events);
  }
  if (rolled && state.phase === "summon" && s.result.round === state.round) {
    await showCommittedRaise(state, s.result);
  }
  if (sameRoom && state.phase==="summon" && (s.phase==="pre" || revealed || s.reaction?.stage==="pre")) {
    await showCommittedRaise(state,{round:s.round,players:s.seat?[s.other,s.self]:[s.self,s.other]});
  }
  if (revealed || (rolled && !s.result.beforeSummon && !afterRoll(state))) await phaseBanner("fight", rolled?s.result.round:s.round);
  if (revealed) sound("roll");
  if (!document.hidden) matchSounds(state, s, op, sound);
  state = s;
  if (!sameStage) {
    selected = [];
    pay = 0;
  }
  $("phase").textContent = s.phase
    ? "Round " + s.round + " / " + s.r.roundLimit + " · " + s.phase
    : "The Tavern";
  if (s.phase) {
    renderMatch(s);
    if (focused && sameStage) $("amount")?.focus();
    if (entering) await introduce(s);
    if (!rolled && (changed || returning)) await announce(s);
  } else {
    // Keep expanded rules, focus and scroll position during background polls.
    if (tab === "rules" && page.querySelector(".rulebook")) return;
    page.innerHTML = lobby(s);
    if (leaders) $("leaders").open = true;
    if (past && $("past")) $("past").open = true;
    if (search && op === "poll" && $("find"))
      $("find").elements.handle.value = search;
  }
}
async function run(fn) {
  if (busy) return;
  revision++;
  busy = true;
  message("");
  try {
    await fn();
  } catch (e) {
    message(e.message);
  } finally {
    busy = false;
  }
}
page.onsubmit = (e) => {
  e.preventDefault();
  if (e.target.id === "find")
    return run(() =>
      sync("challenge", { handle: e.target.elements.handle.value.trim() }),
    );
  run(() => submit(e.target));
};
page.onclick = (e) => {
  if(!busy && state?.phase && e.target.closest("[data-spell],[data-pick],[data-lock],[data-pass]")){
    const snapshot=state;
    cardClick(e,screen(snapshot).phase==="result"?{...snapshot,round:screen(snapshot).round,waiting:true}:snapshot,chosen(snapshot),input=>run(()=>sync("play",{
      ...input,step:snapshot.step,round:snapshot.round,phase:snapshot.phase
    })));
    return;
  }
  const b = e.target.closest(
    'button[type="button"],button[data-d],button[data-op]',
  );
  if (!b || b.disabled || busy) return;
  run(async () => {
    const { op, handle, d, room } = b.dataset;
    if (op === "next") {
      reviewed.set(reviewKey(state), state.result.round);
      renderMatch(state);
      return announce(state);
    }
    if (op === "closeHistory") {
      mode = "online";
      renderMatch(state);
      return sync();
    }
    if (op === "avatar") {
      await sync("avatar", { color: b.dataset.color });
      return;
    }
    if (["lobby", "leave", "summoner", "rules", "journey"].includes(op)) {
      tab = op;
      if (!state.room) {
        page.innerHTML = lobby(state);
        if (tab === "rules") return;
        return sync();
      }
      return sync("leave");
    }
    if (op === "campaign") return sync(op);
    if (op === "resetCampaign") {
      const open = state.games.some(g => g.stage && g.phase !== "over");
      const warning = open ? "This surrenders your current campaign duel as a campaign loss. " : "";
      if (confirm(warning + "Reset to the first rival? You keep earned robes and ranked results."))
        return sync(op);
      return;
    }
    if (op === "computer") return sync("computer");
    if (op === "open") return sync("poll", { room });
    if (room) return sync(op, { room });
    if (d) {
      const die = Number(d),
        { r, self } = state;
      const old = minimum(r, self, selected);
      const add = selected.includes(die)
        ? selected.filter((x) => x !== die)
        : [...selected, die];
      const min = minimum(r, self, add);
      if (add.length + self.dice.length > r.max || min > self.gold)
        throw Error("Check your gold and three-dice limit.");
      selected = add;
      sound("pick");
      if (state.phase === "raise" || !pay || pay === old || pay < min) pay = min;
      refreshRack(b.closest(".rack"), r, self, selected);
      $("amount").value = pay;
      $("amount").oninput();
      return;
    }
    if (["register", "login", "recover"].includes(op)) return form(op);
    if (op === "resign" && !confirm("Surrender this game?")) return;
    if (op === "play") {
      const label = b.textContent;
      b.disabled = true;
      b.textContent = "Saving…";
      try {
        await sync(op, { add: selected, pay, round: state.round, phase: state.phase });
      } finally {
        b.disabled = false;
        b.textContent = label;
      }
      return;
    }
    await sync(op, { handle });
  });
};
$("logout").onclick = () =>
  run(async () => {
    await request("away").catch(() => {});
    await auth.signOut({ scope: "local" });
    location.replace(redirectTo);
  });
async function init() {
  try {
    await request("health");
    auth = new AuthClient({
      url: url + "/auth/v1",
      headers: { apikey: key },
      storageKey: "dicepit-auth",
      flowType: "implicit",
    });
    const { data, error } = await auth.getSession();
    if (error) throw error;
    if (!data.session) form("login");
    else if (recovery) {
      $("logout").hidden = false;
      form("reset");
    } else await sync();
    function refresh(force = false) {
      if (
        mode === "online" &&
        !document.hidden &&
        !(state?.bot && state.phase === "over") &&
        !busy && !polling && !document.querySelector(".phase-veil") &&
        !document.activeElement?.closest("#find") &&
        (force || state?.room || Date.now() - lastPoll >= 9000)
      ) {
        lastPoll = Date.now();
        polling = true;
        const version = revision;
        sync("poll", {}, force)
          .then(() => {
            if ($("message").textContent === "Reconnecting…") message("");
          })
          .catch(() => { if (version === revision) message("Reconnecting…"); })
          .finally(() => (polling = false));
      }
    }
    setInterval(refresh, 3000);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden || document.querySelector(".phase-veil")) return;
      if (state?.bot && state.phase === "over" && mode === "online") announce(state);
      else refresh(true);
    });
  } catch {
    page.innerHTML =
      '<h2>Tavern offline</h2><p>Online matches are unavailable. Your solo game is still available.</p><a href="./solo.html">Play solo</a>';
  }
}
let lastPoll = 0;
init();
