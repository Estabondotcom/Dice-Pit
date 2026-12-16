let audio;
let enabled = false;
export function unlockAudio() {
  if (!enabled) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== "running") audio.resume().catch(() => {});
  } catch {}
}

// Each impact excites the low wooden table and the harder edges of a die.
// Short noise bursts soften the attack. Uneven bounce spacing avoids a beat.
const impacts = {
  // [seconds, strength, relative pitch]
  pick: [[0, .85, 1], [.021, .23, 1.34]],
  roll: [
    [0, .6, .86], [.029, .46, 1.2], [.084, .56, .94],
    [.142, .42, 1.33], [.185, .45, .81], [.22, .34, 1.17],
    [.302, .34, .93], [.335, .24, 1.19], [.391, .29, .9],
    [.455, .22, 1.08], [.504, .15, .97], [.538, .09, 1.13],
  ],
  crit: [[0, .58, 1.8], [.05, .42, 2.13]],
  win: [[0, .61, 1.21], [.036, .5, 1.62], [.11, .48, 1.44],
        [.158, .39, 1.82], [.19, .26, 1.52], [.229, .17, 1.31]],
  loss: [[0, .85, .56], [.119, .35, .69]],
};
const effects = new Map();
function makeEffect(type) {
  const hits = impacts[type];
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.ceil((hits.at(-1)[0] + .11) * rate), rate);
  const samples = buffer.getChannelData(0);
  for (const [time, strength, pitch] of hits) {
    const offset = Math.floor(time * rate);
    const variation = pitch * (.95 + Math.random() * .1);
    // Inharmonic resonances decay independently, with a longer table thump.
    for (const [hz, level, decay] of [
      [216, .23, .019], [488, .21, .012], [1093 * variation, .29, .007],
      [1841 * variation, .21, .005], [3149 * variation, .15, .003],
    ]) {
      const step = 2 * Math.PI * hz / rate;
      const damping = Math.exp(-1 / (rate * decay));
      let amplitude = level * strength * .32;
      for (let i = 0; i < rate * .1; i++) {
        samples[offset + i] += amplitude * Math.sin(i * step);
        amplitude *= damping;
      }
    }
    let noise = 0;
    for (let i = 0; i < rate * .035; i++) {
      noise = .6 * noise + .4 * (Math.random() * 2 - 1);
      samples[offset + i] += strength * .28 * noise * Math.exp(-i / (rate * .005));
    }
  }
  return buffer;
}

export function sound(type, delay = 0) {
  if (!enabled) return;
  unlockAudio();
  if (!audio) return;
  try {
    if (!effects.has(type)) effects.set(type, makeEffect(type));
    const source = audio.createBufferSource();
    source.buffer = effects.get(type);
    source.playbackRate.value = .95 + Math.random() * .1;
    source.connect(audio.destination);
    source.start(audio.currentTime + delay);
  } catch {}
}

export function setSound(button, on) {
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

// A fresh view of a saved game or history is silent. A new reveal can
// arrive via either player's submission or a poll while the table is open.
export function matchSounds(previous, current, op, play) {
  if (!current.room || previous?.room !== current.room || !previous.phase)
    return;
  const { result, seat, phase, winner } = current;
  const rolled = result && result.round !== previous.result?.round;
  if (rolled) {
    play("roll");
    if (result.players.some((p) => p.refund)) play("crit", 0.55);
  } else if (op === "play" && phase !== "over") {
    play("pick");
  }
  if (phase === "over" && previous.phase !== "over" && winner != null) {
    play(winner === seat ? "win" : "loss", rolled ? 0.74 : 0);
  } else if (rolled && result.winner === seat) {
    play("win", 0.74);
  }
}
