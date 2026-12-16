// Two streaming decks share a master gain so volume works on iOS too.
const panel = document.createElement("dialog");
panel.id = "music-panel";
panel.setAttribute("aria-label", "Music settings");
panel.innerHTML = `
  <form method="dialog">
    <label>Music <input type="checkbox"></label>
    <label>Volume <input type="range" min="0" max="100"></label>
    <button>Done</button>
  </form>`;
document.body.append(panel);
const [enabled, volume] = panel.querySelectorAll("input");
const button = document.getElementById("music");
button.onclick = () => panel.showModal();
volume.value = 25;
try {
  enabled.checked = localStorage.getItem("pit.music") === "on";
  volume.value = localStorage.getItem("pit.volume") ?? 25;
} catch {}

const fade = 5;
let context, master, current, next, timer;
let queue = [],
  last;
function pick() {
  if (!queue.length) {
    queue = [1, 2, 3, 4, 5, 6];
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    if (queue.at(-1) === last) [queue[0], queue[5]] = [queue[5], queue[0]];
  }
  last = queue.pop();
  return new URL("./music/dice-pit-" + last + ".mp3", import.meta.url).href;
}
function deck() {
  const audio = new Audio();
  const gain = context.createGain();
  context.createMediaElementSource(audio).connect(gain).connect(master);
  audio.onended = update;
  return { audio, gain: gain.gain };
}
function play(track) {
  if (track.audio.paused && !track.audio.ended)
    track.audio.play().catch(() => {}); // Retry on the next user gesture.
}
function update() {
  if (!timer) return;
  const audio = current.audio;
  const remaining = audio.duration - audio.currentTime;
  if (!(remaining <= 15 || audio.ended)) return;
  if (!next.audio.src) {
    next.audio.preload = "auto";
    next.audio.src = pick();
  }
  if (remaining > fade && !audio.ended) return;
  if (next.audio.paused) play(next);
  if (audio.ended) {
    audio.removeAttribute("src");
    audio.load();
    [current, next] = [next, current];
    current.gain.cancelScheduledValues(0);
    next.gain.cancelScheduledValues(0);
    current.gain.value = 1;
    next.gain.value = 0;
    return;
  }
  if (next.audio.readyState < 3) return;
  const angle = (Math.max(0, 1 - remaining / fade) * Math.PI) / 2;
  current.gain.setTargetAtTime(Math.cos(angle), context.currentTime, 0.04);
  next.gain.setTargetAtTime(Math.sin(angle), context.currentTime, 0.04);
}
function stop() {
  clearInterval(timer);
  timer = null;
  current?.audio.pause();
  next?.audio.pause();
}
function start() {
  if (!enabled.checked || document.hidden) return;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.connect(context.destination);
    master.gain.value = volume.value / 100;
    current = deck();
    next = deck();
    next.gain.value = 0;
    current.audio.src = pick();
  }
  if (context.state !== "running") context.resume().catch(() => {});
  play(current);
  if (!timer) timer = setInterval(update, 100);
  update();
}
enabled.onchange = () => {
  if (enabled.checked) start();
  else stop();
  try {
    localStorage.setItem("pit.music", enabled.checked ? "on" : "off");
  } catch {}
};
volume.oninput = () => {
  if (master)
    master.gain.setTargetAtTime(volume.value / 100, context.currentTime, 0.02);
  try {
    localStorage.setItem("pit.volume", volume.value);
  } catch {}
};
document.addEventListener("click", start);
document.addEventListener("visibilitychange", () =>
  document.hidden ? stop() : context && start(),
);
window.addEventListener("pagehide", stop);
window.addEventListener("pageshow", () => context && start());
