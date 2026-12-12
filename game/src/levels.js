// The five depths of the vault. Each one is bigger, darker and less
// forgiving than the last; par is the time a careful first run should beat.

export const LEVELS = [
  {
    name: "Depth I — The Silted Entry",
    cols: 15, rows: 11, seed: 1201,
    shards: 2, wisps: 1, flasks: 3,
    braid: 0.16, oilSeconds: 100, par: 55,
    tint: "#7fd4c1", wall: "#33546b", floor: "#1b2b3d",
    lesson: "Gather the moonshards. The gate opens only for a full lantern.",
  },
  {
    name: "Depth II — Root and Cinder",
    cols: 19, rows: 13, seed: 2407,
    shards: 3, wisps: 2, flasks: 3,
    braid: 0.13, oilSeconds: 115, par: 82,
    tint: "#a8d97a", wall: "#3d5c46", floor: "#1e3328",
    lesson: "Wisps hunt by lamplight. Break their line, or outrun them.",
  },
  {
    name: "Depth III — The Drowned Stair",
    cols: 23, rows: 15, seed: 3911,
    shards: 3, wisps: 2, flasks: 4,
    braid: 0.11, oilSeconds: 130, par: 108,
    tint: "#6fb7e8", wall: "#2f4a73", floor: "#182a44",
    lesson: "Chalk marks (C) remember a corridor your map has not kept.",
  },
  {
    name: "Depth IV — Ember Galleries",
    cols: 27, rows: 17, seed: 5173,
    shards: 4, wisps: 3, flasks: 4,
    braid: 0.09, oilSeconds: 145, par: 138,
    tint: "#f0b26b", wall: "#6b4433", floor: "#38231c",
    lesson: "A compass pulse (Space) points to the gate — and costs oil.",
  },
  {
    name: "Depth V — The Moonstone Vault",
    cols: 31, rows: 19, seed: 7919,
    shards: 4, wisps: 4, flasks: 5,
    braid: 0.08, oilSeconds: 165, par: 172,
    tint: "#d9a7f2", wall: "#4c3868", floor: "#271d3d",
    lesson: "Every shard, every wisp, one way out. Draw the last map well.",
  },
];

export function timeLimitFor(level) {
  return Math.round(level.par * 2.4);
}

export function starsFor(level, seconds, oilLeft) {
  if (seconds <= level.par && oilLeft > 0.25) return 3;
  if (seconds <= level.par * 1.45) return 2;
  return 1;
}
