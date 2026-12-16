let audio;
let enabled = false;
export function unlockAudio() {
  if (!enabled) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== "running") audio.resume().catch(() => {});
  } catch {}
}

export function sound(type, delay = 0) {
  if (!enabled) return;
  unlockAudio();
  if (!audio) return;
  try {
    const notes = {
      pick: [440, 660],
      roll: [160, 90, 130, 80],
      crit: [990, 1320],
      win: [392, 494, 587, 784],
      loss: [294, 220, 147],
    };
    notes[type].forEach((freq, i) => {
      const o = audio.createOscillator(),
        gain = audio.createGain(),
        t = audio.currentTime + delay + i * 0.075;
      o.type = "triangle";
      o.frequency.value = freq;
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      o.connect(gain).connect(audio.destination);
      o.start(t);
      o.stop(t + 0.18);
    });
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
    if (result.players.some((p) => p.refund)) play("crit", 0.2);
  } else if (op === "play" && phase !== "over") {
    play("pick");
  }
  if (phase === "over" && previous.phase !== "over" && winner != null) {
    play(winner === seat ? "win" : "loss", rolled ? 0.4 : 0);
  } else if (rolled && result.winner === seat) {
    play("win", 0.4);
  }
}
