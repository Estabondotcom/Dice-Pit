import { choose } from "../../../ai.js";
import { view } from "../../../engine.js";

// Fixed Elo benchmarks. Each game snapshots its opponent, including the
// probability of overlooking the third die during the initial summon.
export const roster = [
  {
    name: "Sven",
    difficulty: "Easy",
    style: "Aggressive",
    rating: 800,
    mistake: 0.8,
  },
  {
    name: "Pip",
    difficulty: "Easy",
    style: "Conservative",
    rating: 750,
    mistake: 0.7,
  },
  {
    name: "Mara",
    difficulty: "Medium",
    style: "Deceiver",
    rating: 1000,
    mistake: 0.25,
  },
  {
    name: "Borin",
    difficulty: "Medium",
    style: "Aggressive",
    rating: 1050,
    mistake: 0.2,
  },
  {
    name: "Astrid",
    difficulty: "Hard",
    style: "Tactical",
    rating: 1200,
    mistake: 0,
  },
  {
    name: "Vesper",
    difficulty: "Hard",
    style: "Adaptive",
    rating: 1250,
    mistake: 0,
  },
  {
    name: "Rowan",
    difficulty: "Easy",
    style: "Deceiver",
    rating: 850,
    mistake: 0.6,
    deck: ["freeze", "fortune", "reinforce"],
  },
  {
    name: "Iona",
    difficulty: "Medium",
    style: "Tactical",
    rating: 1100,
    mistake: 0.15,
    deck: ["divine", "resurrection", "stakes"],
  },
  {
    name: "Rook",
    difficulty: "Hard",
    style: "Adaptive",
    rating: 1300,
    mistake: 0,
    deck: ["freeze", "sabotage", "nullify"],
  },
  {
    name: "Nell", difficulty: "Easy", style: "Random", rating: 700,
    mistake: 0.85, deck: ["fortune", "reinforce", "divine"],
  },
  {
    name: "Garrick", difficulty: "Medium", style: "Aggressive", rating: 1150,
    mistake: 0.1, deck: ["stakes", "allin", "challenger"],
  },
  {
    name: "Nyx", difficulty: "Hard", style: "Adaptive", rating: 1350,
    mistake: 0, deck: ["banish", "sacrifice", "nullify"],
  },
];

// Profiles without a fixed ranked deck get a signature deck in campaign only.
const campaignDecks = {
  Pip: ["divine", "freeze", "nullify"],
  Sven: ["fortune", "sabotage", "reinforce"],
  Mara: ["banish", "freeze", "sabotage"],
  Borin: ["allin", "fortune", "challenger"],
  Astrid: ["resurrection", "challenger", "sacrifice"],
  Vesper: ["resurrection", "reinforce", "nullify"],
};

export const ladder = roster
  .map(bot => ({ ...bot, deck: [...(bot.deck ?? campaignDecks[bot.name])] }))
  .sort((a, b) => a.rating - b.rating);

export function planMove(board, rng) {
  const { g, bot, model } = board;
  // A fresh, restricted view is the only game information the strategy receives.
  const v = view(g, 1);
  if (g.phase === "summon") {
    board.handLimit = rng() < bot.mistake ? 2 : v.r.max;
  }
  v.r.max = board.handLimit;
  board.pending[1] = choose(bot.style, v, model, rng);
}
