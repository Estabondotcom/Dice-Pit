// The game resolves independently. Only the reveal waits for the Fight banner.
const blade = angle => `<g transform="rotate(${angle} 50 50)">
  <path fill="#fff2c8" d="M50 2 56 15 54 68H46L44 15Z"/>
  <path fill="#ad8556" d="M50 5 55 15 53 68H50Z"/>
  <path fill="#efbc62" d="M47 70H53V90H47ZM30 63 36 66H64L70 63V73H30Z"/>
  <circle cx="50" cy="92" r="5" fill="#efbc62"/>
</g>`;
const phases = {
  summon: ["Initial Summon", 1380, '<path d="M50 5 90 28V72L50 95 10 72V28ZM10 28 50 20 90 28 73 68 50 95 27 68 10 28M27 68H73L50 20ZM10 72 27 68M73 68 90 72M50 5V20"/>'],
  raise: ["Raise", 630, '<path stroke-width="7" d="M15 53 50 20 85 53M15 81 50 48 85 81"/>'],
  fight: ["Fight", 1450, blade(42) + blade(-42)],
  result: ["Results", 850, '<path d="M15 30 34 50 50 17 66 50 85 30 76 72H24ZM24 82H76"/>'],
};

export function phaseBanner(phase, round, { fast, speed = 1 } = {}) {
  if (fast || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  const [title, duration, crest] = phases[phase];
  const veil = document.createElement("div");
  veil.className = "phase-veil";
  veil.dataset.phase = phase;
  veil.setAttribute("role", "status");
  veil.style.setProperty("--swipe", duration / speed + "ms");
  veil.innerHTML = `<div class="phase-standard">
    <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round">${crest}</svg>
    <div class="phase-round">Round ${round}</div>
    <div class="phase-name">${title}</div>
  </div>`;
  const board = document.querySelector("main");
  board.inert = true;
  document.body.append(veil);
  const finish = () => {
    veil.remove();
    board.inert = false;
  };
  return Promise.allSettled(veil.getAnimations().map(a => a.finished)).then(finish);
}
