let audio;
let enabled = false;
export function unlockAudio() {
  if (!enabled) return;
  try {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      for (const name of Object.keys(levels)) loadClip(name, audio);
    }
    if (audio.state !== "running") audio.resume().catch(() => {});
  } catch {}
}

// Each impact excites the low wooden table and the harder edges of a die.
// Short noise bursts soften the attack. Uneven bounce spacing avoids a beat.
const impacts = {
  // [seconds, strength, relative pitch]
  pick: [
    [0, 0.85, 1],
    [0.021, 0.23, 1.34],
  ],
};
const effects = new Map();
function makeEffect(type) {
  const hits = impacts[type];
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(
    1,
    Math.ceil((hits.at(-1)[0] + 0.11) * rate),
    rate,
  );
  const samples = buffer.getChannelData(0);
  for (const [time, strength, pitch] of hits) {
    const offset = Math.floor(time * rate);
    const variation = pitch * (0.95 + Math.random() * 0.1);
    // Inharmonic resonances decay independently, with a longer table thump.
    for (const [hz, level, decay] of [
      [216, 0.23, 0.019],
      [488, 0.21, 0.012],
      [1093 * variation, 0.29, 0.007],
      [1841 * variation, 0.21, 0.005],
      [3149 * variation, 0.15, 0.003],
    ]) {
      const step = (2 * Math.PI * hz) / rate;
      const damping = Math.exp(-1 / (rate * decay));
      let amplitude = level * strength * 0.32;
      for (let i = 0; i < rate * 0.1; i++) {
        samples[offset + i] += amplitude * Math.sin(i * step);
        amplitude *= damping;
      }
    }
    let noise = 0;
    for (let i = 0; i < rate * 0.035; i++) {
      noise = 0.6 * noise + 0.4 * (Math.random() * 2 - 1);
      samples[offset + i] +=
        strength * 0.28 * noise * Math.exp(-i / (rate * 0.005));
    }
  }
  return buffer;
}

// Keep rolls soft and compensate for the different recording levels.
const levels = {
  "dice-roll-1": 2.3,
  "dice-roll-2": 1,
  "dice-roll-3": 1,
  "dice-roll-4": 1,
  "round-won": 0.38,
  "round-lost": 0.4,
  "round-tie": 0.45,
  versus: 0.47,
  summon: 0.20,
  raise: 0.22,
  fight: 0.91,
  click: 0.54,
  crit: 0.74,
  victory: 0.13,
  "match-lost": 0.27,
};

function loadClip(name, context) {
  if (!effects.has(name)) {
    const clip = fetch(new URL("./sfx/" + name + ".mp3", import.meta.url))
      .then((response) => response.arrayBuffer())
      .then((bytes) => context.decodeAudioData(bytes))
      .catch(() => {
        effects.delete(name);
        return null;
      });
    effects.set(name, clip);
  }
  return effects.get(name);
}

export function rollClip(random = Math.random) {
  return "dice-roll-" + (1 + Math.floor(random() * 4));
}

export async function sound(type, delay = 0, rate = 1) {
  if (!enabled) return;
  unlockAudio();
  const context = audio;
  if (!context) return;
  try {
    const when = context.currentTime + delay;
    const name = type === "roll" ? rollClip() : type === "match-won" ? "victory" : type;
    if (impacts[name] && !effects.has(name))
      effects.set(name, makeEffect(name));
    const buffer = impacts[name]
      ? effects.get(name)
      : await loadClip(name, context);
    if (!buffer || context !== audio || !enabled || document.hidden) return;
    // Never replay stale cues when the browser unlocks audio after page load.
    if (context.state !== "running" || context.currentTime > when + 0.35) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = impacts[name] ? 0.95 + Math.random() * 0.1 : rate;
    const gain = context.createGain();
    gain.gain.value = levels[name] ?? 1;
    source.connect(gain).connect(context.destination);
    source.start(when);
  } catch {}
}

export function bannerSound(phase, speed) {
  // A page-load intro may precede the first gesture required for audio.
  if (!audio || phase === "result") return;
  if (phase === "versus") return sound("versus", 0, speed);
  sound(phase, phase === "fight" ? 0.22 / speed : 0);
}

function buttonSound(event) {
  const button = event.target.closest("button:enabled");
  if (button && !button.matches("[data-d], #mute")) sound("click");
}

export function setSound(button, on) {
  document.addEventListener("pointerdown", unlockAudio, true);
  document.addEventListener("click", buttonSound, true);
  enabled = on;
  if (!on && audio) {
    audio.close().catch(() => {});
    audio = null;
  }
  button.setAttribute("aria-label", on ? "Mute sound" : "Enable sound");
  button.title = button.getAttribute("aria-label");
  button.innerHTML =
    '<svg width="20" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 9h4l6-5v16l-6-5H2Z"/><path d="' +
    (on ? "M16 7Q21 12 16 17M19 4Q26 12 19 20" : "M16 9l6 6m0-6-6 6") +
    '"/></svg>';
}

export function roundSounds(result, seat, winner, play = sound, alreadyRolled = false) {
  if (!alreadyRolled && !result.beforeSummon) play("roll");
  const critical = result.players.some((p) => p.refund);
  if (critical) play("crit", alreadyRolled ? 0 : 0.8);
  const cue =
    winner != null
      ? winner === seat
        ? "match-won"
        : "match-lost"
      : result.winner == null
        ? "round-tie"
        : result.winner === seat
          ? "round-won"
          : "round-lost";
  play(cue, (alreadyRolled ? 0 : 1) + (critical ? 0.42 : 0));
}

// A fresh view of a saved game or history is silent. A new reveal can
// arrive via either player's submission or a poll while the table is open.
export function matchSounds(previous, current, op, play) {
  if (!current.room || previous?.room !== current.room || !previous.phase)
    return;
  const { result, seat, phase, winner } = current;
  const rolled = result && result.round !== previous.result?.round;
  if (rolled) {
    roundSounds(result, seat, winner, play, previous.phase === "post" || previous.reaction?.stage === "post");
  } else if (phase === "over" && previous.phase !== "over" && winner != null) {
    play(winner === seat ? "match-won" : "match-lost");
  } else if (op === "play" && phase !== "over") {
    play("pick");
  }
}
