// Moth & Moonstone — game state, movement, wisps and the run's clock.
// You fly a lantern-moth through five seeded depths: gather the
// moonshards, unseal the exit gate, and let the sidebar map ink
// itself in as you explore. Oil and the time limit both run down.

import { generateMaze, findRoute, distanceField, treasureSpots, cellIndex } from "./maze.js";
import { LEVELS, timeLimitFor, starsFor } from "./levels.js";
import { drawGame, screenToWorld, formatTime, VIEW_W } from "./render.js";
import { VaultAudio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const audio = new VaultAudio();
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

const PLAYER_RADIUS = 0.27;
const WALK_SPEED = 3.55; // cells per second
const DASH_SPEED = 5.6;

const state = {
  mode: "title",
  levelIndex: 0,
  level: LEVELS[0],
  maze: null,
  player: null,
  camera: { x: 1, y: 1 },
  explored: new Set(),
  shards: [],
  flasks: [],
  wisps: [],
  gate: { x: 0, y: 0, open: false },
  marks: new Set(),
  trail: [],
  particles: [],
  time: 0,
  steps: 0,
  oil: 1,
  lightRadius: 3.4,
  message: null,
  pulse: null,
  muted: false,
  lastStars: 0,
  totalTime: 0,
  totalSteps: 0,
  totalStars: 0,
  wispHits: 0,
  course: null,
};

const keys = new Set();
let lastCellKey = -1;
let stepSoundAt = 0;
let bumpSoundAt = 0;

function say(text, seconds = 3.2) {
  state.message = { text, until: performance.now() + seconds * 1000 };
  statusEl.textContent = text;
}

function startDepth(index) {
  const level = LEVELS[index];
  state.levelIndex = index;
  state.level = level;
  const seed = level.seed + Number(params.get("seed") || 0);
  state.maze = generateMaze(level.cols, level.rows, seed, level.braid);
  const maze = state.maze;
  const start = { x: 0, y: level.rows - 1 };
  // The gate sits at the cell farthest (by corridor) from the start.
  const dist = distanceField(maze, start.x, start.y);
  let gate = { x: level.cols - 1, y: 0 };
  let best = -1;
  for (const cell of maze.cells) {
    const d = dist[cellIndex(maze, cell.x, cell.y)];
    if (d > best) { best = d; gate = { x: cell.x, y: cell.y }; }
  }
  state.gate = { ...gate, open: false };
  const wanted = level.shards + level.flasks + level.wisps;
  let spots = treasureSpots(maze, start.x, start.y, wanted, seed, 4)
    .filter((spot) => !(spot.x === gate.x && spot.y === gate.y));
  if (spots.length < wanted) {
    // A tight depth may not fit the preferred spacing; relax it rather
    // than quietly dropping a wisp or a flask.
    const extra = treasureSpots(maze, start.x, start.y, wanted, seed ^ 0x51ab, 2)
      .filter((spot) => !(spot.x === gate.x && spot.y === gate.y))
      .filter((spot) => !spots.some((s) => s.x === spot.x && s.y === spot.y));
    spots = spots.concat(extra).slice(0, wanted);
  }
  state.shards = spots.slice(0, level.shards).map((s) => ({ ...s, taken: false }));
  state.flasks = spots.slice(level.shards, level.shards + level.flasks).map((s) => ({ ...s, taken: false }));
  state.wisps = spots.slice(level.shards + level.flasks).map((s, i) => ({
    x: s.x + 0.5, y: s.y + 0.5, home: s, route: null, routeAt: 0,
    seed: i * 1.7 + 1, hunting: false, speed: 1.55 + index * 0.16,
  }));
  state.player = {
    x: start.x + 0.5, y: start.y + 0.5, vx: 0, vy: 0,
    face: -Math.PI / 2, invuln: 0, stamina: 1,
  };
  state.camera = { x: state.player.x, y: state.player.y };
  state.explored = new Set();
  state.marks = new Set();
  state.trail = [];
  state.particles = [];
  state.time = 0;
  state.steps = 0;
  state.oil = 1;
  state.course = null;
  state.pulse = null;
  lastCellKey = -1;
  revealAround();
}

function revealAround() {
  const { maze, player } = state;
  const radius = state.oil > 0.02 ? 3.1 : 1.7;
  state.lightRadius = state.oil > 0.02 ? 2.4 + state.oil * 1.5 : 1.5;
  const cx = Math.floor(player.x);
  const cy = Math.floor(player.y);
  for (let y = cy - 4; y <= cy + 4; y++) {
    for (let x = cx - 4; x <= cx + 4; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      if (Math.hypot(x + 0.5 - player.x, y + 0.5 - player.y) <= radius) {
        state.explored.add(cellIndex(maze, x, y));
      }
    }
  }
}

// Circle-versus-walls: try each axis alone so the moth slides along stone.
function blockedAt(x, y) {
  const { maze } = state;
  const minCx = Math.floor(x - PLAYER_RADIUS);
  const maxCx = Math.floor(x + PLAYER_RADIUS);
  const minCy = Math.floor(y - PLAYER_RADIUS);
  const maxCy = Math.floor(y + PLAYER_RADIUS);
  for (let cy = minCy; cy <= maxCy; cy++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) return true;
      const cell = maze.cells[cellIndex(maze, cx, cy)];
      // Each standing wall is a segment; the circle must keep its distance.
      const walls = [
        cell.walls[0] && [cx, cy, cx + 1, cy],
        cell.walls[1] && [cx + 1, cy, cx + 1, cy + 1],
        cell.walls[2] && [cx, cy + 1, cx + 1, cy + 1],
        cell.walls[3] && [cx, cy, cx, cy + 1],
      ];
      for (const wall of walls) {
        if (!wall) continue;
        const [x1, y1, x2, y2] = wall;
        const nearestX = Math.max(Math.min(x, Math.max(x1, x2)), Math.min(x1, x2));
        const nearestY = Math.max(Math.min(y, Math.max(y1, y2)), Math.min(y1, y2));
        if (Math.hypot(x - nearestX, y - nearestY) < PLAYER_RADIUS) return true;
      }
    }
  }
  return false;
}

function burst(x, y, color, count = 16, speed = 1.6) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = (0.4 + Math.random() * 0.6) * speed;
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.5,
      life: 0.9, maxLife: 0.9,
      size: 2 + Math.random() * 3, color,
    });
  }
}

function inputVector() {
  let dx = 0;
  let dy = 0;
  if (keys.has("arrowleft") || keys.has("a")) dx -= 1;
  if (keys.has("arrowright") || keys.has("d")) dx += 1;
  if (keys.has("arrowup") || keys.has("w")) dy -= 1;
  if (keys.has("arrowdown") || keys.has("s")) dy += 1;
  if (dx !== 0 || dy !== 0) state.course = null;
  else if (state.course && state.course.length > 0) {
    const target = state.course[0];
    const tx = target.x + 0.5 - state.player.x;
    const ty = target.y + 0.5 - state.player.y;
    if (Math.hypot(tx, ty) < 0.16) state.course.shift();
    else { dx = tx; dy = ty; }
    if (state.course.length === 0) state.course = null;
  }
  const len = Math.hypot(dx, dy);
  return len > 0 ? { dx: dx / len, dy: dy / len } : { dx: 0, dy: 0 };
}

function updatePlayer(dt, now) {
  const p = state.player;
  const { dx, dy } = inputVector();
  const dashing = (keys.has("shift")) && p.stamina > 0.05 && (dx !== 0 || dy !== 0);
  p.stamina = Math.max(0, Math.min(1, p.stamina + (dashing ? -dt * 0.55 : dt * 0.4)));
  const dry = state.oil <= 0.02;
  const speed = (dashing ? DASH_SPEED : WALK_SPEED) * (dry ? 0.55 : 1);
  const accel = 14;
  p.vx += (dx * speed - p.vx) * Math.min(1, accel * dt);
  p.vy += (dy * speed - p.vy) * Math.min(1, accel * dt);
  if (Math.hypot(p.vx, p.vy) > 0.2) {
    const wanted = Math.atan2(p.vy, p.vx);
    let turn = wanted - p.face;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    p.face += turn * Math.min(1, dt * 14);
  }
  const beforeX = p.x;
  const beforeY = p.y;
  if (!blockedAt(p.x + p.vx * dt, p.y)) p.x += p.vx * dt;
  else p.vx = 0;
  if (!blockedAt(p.x, p.y + p.vy * dt)) p.y += p.vy * dt;
  else p.vy = 0;
  const moved = Math.hypot(p.x - beforeX, p.y - beforeY);
  if ((dx !== 0 || dy !== 0) && moved < speed * dt * 0.25 && now - bumpSoundAt > 260) {
    bumpSoundAt = now;
    audio.bump();
  }
  if (moved > 0.001 && now - stepSoundAt > 240) {
    stepSoundAt = now;
    audio.step();
  }
  if (p.invuln > 0) p.invuln -= dt;

  // Counted: one step per new cell entered, trail dotted behind you.
  const cellKey = cellIndex(state.maze, Math.floor(p.x), Math.floor(p.y));
  if (cellKey !== lastCellKey) {
    if (lastCellKey !== -1) state.steps++;
    lastCellKey = cellKey;
    state.trail.push({ x: p.x, y: p.y });
    if (state.trail.length > 900) state.trail.shift();
  }
  revealAround();
}

function updateWisps(dt, now) {
  const p = state.player;
  for (const wisp of state.wisps) {
    const distToPlayer = Math.hypot(p.x - wisp.x, p.y - wisp.y);
    wisp.hunting = distToPlayer < 4.6 && state.oil > 0.02;
    if (now > wisp.routeAt || !wisp.route || wisp.route.length === 0) {
      wisp.routeAt = now + (wisp.hunting ? 420 : 1600);
      const from = { x: Math.floor(wisp.x), y: Math.floor(wisp.y) };
      const to = wisp.hunting
        ? { x: Math.floor(p.x), y: Math.floor(p.y) }
        : {
            x: Math.max(0, Math.min(state.maze.cols - 1, wisp.home.x + Math.round((Math.random() - 0.5) * 8))),
            y: Math.max(0, Math.min(state.maze.rows - 1, wisp.home.y + Math.round((Math.random() - 0.5) * 8))),
          };
      wisp.route = findRoute(state.maze, from.x, from.y, to.x, to.y) || [];
      if (wisp.route.length > 0) wisp.route.shift();
    }
    if (wisp.route && wisp.route.length > 0) {
      const target = wisp.route[0];
      const tx = target.x + 0.5 - wisp.x;
      const ty = target.y + 0.5 - wisp.y;
      const len = Math.hypot(tx, ty);
      const speed = wisp.speed * (wisp.hunting ? 1.3 : 0.72);
      if (len < 0.12) wisp.route.shift();
      else {
        wisp.x += (tx / len) * speed * dt;
        wisp.y += (ty / len) * speed * dt;
      }
    }
    if (distToPlayer < 0.52 && p.invuln <= 0 && state.mode === "play") {
      p.invuln = 1.6;
      state.wispHits++;
      state.oil = Math.max(0, state.oil - 0.16);
      state.time += 5;
      const away = Math.atan2(p.y - wisp.y, p.x - wisp.x);
      p.vx = Math.cos(away) * 6;
      p.vy = Math.sin(away) * 6;
      burst(p.x, p.y, "#ffb199", 22, 2.2);
      audio.wispHit();
      say("A wisp's cold hands! Oil spilled, +5s on the clock.");
    }
  }
}

function checkPickupsAndGate() {
  const p = state.player;
  for (const shard of state.shards) {
    if (shard.taken) continue;
    if (Math.hypot(p.x - (shard.x + 0.5), p.y - (shard.y + 0.5)) < 0.55) {
      shard.taken = true;
      const got = state.shards.filter((s) => s.taken).length;
      burst(shard.x + 0.5, shard.y + 0.5, "#bfe9ff", 26, 2);
      audio.shard(got);
      if (got === state.shards.length) {
        state.gate.open = true;
        audio.gateOpen();
        say("Every moonshard gathered — the EXIT GATE is open!");
      } else {
        say(`Moonshard ${got} of ${state.shards.length}. The gate still sleeps.`);
      }
    }
  }
  for (const flask of state.flasks) {
    if (flask.taken) continue;
    if (Math.hypot(p.x - (flask.x + 0.5), p.y - (flask.y + 0.5)) < 0.55) {
      flask.taken = true;
      state.oil = Math.min(1, state.oil + 0.42);
      burst(flask.x + 0.5, flask.y + 0.5, "#f4aa50", 18, 1.6);
      audio.flask();
      say("Lantern refilled. The dark steps back.");
    }
  }
  const atGate = Math.hypot(p.x - (state.gate.x + 0.5), p.y - (state.gate.y + 0.5)) < 0.6;
  if (atGate && state.mode === "play") {
    if (state.gate.open) finishDepth();
    else if (!state.gate.warnedAt || performance.now() - state.gate.warnedAt > 2400) {
      state.gate.warnedAt = performance.now();
      audio.denied();
      const left = state.shards.filter((s) => !s.taken).length;
      say(`Sealed. ${left} moonshard${left === 1 ? "" : "s"} still out in the dark.`);
    }
  }
}

function finishDepth() {
  state.lastStars = starsFor(state.level, state.time, state.oil);
  state.totalTime += state.time;
  state.totalSteps += state.steps;
  state.totalStars += state.lastStars;
  burst(state.player.x, state.player.y, "#f4c95d", 42, 2.6);
  audio.fanfare();
  state.mode = "clear";
  statusEl.textContent = `${state.level.name} mapped in ${formatTime(state.time)}.`;
}

function update(dt, now) {
  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += dt * 1.1;
    particle.life -= dt;
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);
  // Camera glides after the moth, never snapping, and stays over the
  // maze instead of drifting into empty dark at the edges.
  if (!state.cameraLock) {
    state.camera.x += (state.player.x - state.camera.x) * Math.min(1, dt * 5.2);
    state.camera.y += (state.player.y - state.camera.y) * Math.min(1, dt * 5.2);
  }
  const halfW = 972 / 62 / 2;
  const halfH = 720 / 62 / 2;
  state.camera.x = state.maze.cols <= halfW * 2
    ? state.maze.cols / 2
    : Math.max(halfW - 0.6, Math.min(state.maze.cols - halfW + 0.6, state.camera.x));
  state.camera.y = state.maze.rows <= halfH * 2
    ? state.maze.rows / 2
    : Math.max(halfH - 0.6, Math.min(state.maze.rows - halfH + 0.6, state.camera.y));
  if (state.mode !== "play") return;
  state.time += dt;
  state.oil = Math.max(0, state.oil - dt / state.level.oilSeconds);
  updatePlayer(dt, now);
  updateWisps(dt, now);
  checkPickupsAndGate();
  if (state.mode === "play" && state.time > timeLimitFor(state.level)) {
    state.mode = "fail";
    audio.fail();
    statusEl.textContent = "Time ran out in the dark.";
  }
}

function compassPulse() {
  if (state.mode !== "play") return;
  if (state.oil < 0.06) {
    audio.denied();
    say("Too little oil for a pulse. Find a flask.");
    return;
  }
  state.oil -= 0.05;
  state.pulse = { until: performance.now() + 1600 };
  // The pulse inks the gate's neighbourhood onto the map.
  for (let y = state.gate.y - 1; y <= state.gate.y + 1; y++) {
    for (let x = state.gate.x - 1; x <= state.gate.x + 1; x++) {
      if (x >= 0 && y >= 0 && x < state.maze.cols && y < state.maze.rows) {
        state.explored.add(cellIndex(state.maze, x, y));
      }
    }
  }
  audio.pulse();
  say(state.gate.open ? "The needle burns toward the open gate." : "The needle points to the sealed gate.");
}

function chalkMark() {
  if (state.mode !== "play") return;
  const key = cellIndex(state.maze, Math.floor(state.player.x), Math.floor(state.player.y));
  if (state.marks.has(key)) state.marks.delete(key);
  else state.marks.add(key);
  audio.chalk();
}

function advance() {
  audio.wake();
  if (state.mode === "title") {
    state.totalTime = 0;
    state.totalSteps = 0;
    state.totalStars = 0;
    state.wispHits = 0;
    startDepth(0);
    state.mode = "play";
    say(state.level.lesson, 4.5);
  } else if (state.mode === "clear") {
    if (state.levelIndex >= LEVELS.length - 1) state.mode = "win";
    else {
      startDepth(state.levelIndex + 1);
      state.mode = "play";
      say(state.level.lesson, 4.5);
    }
  } else if (state.mode === "fail") {
    startDepth(state.levelIndex);
    state.mode = "play";
    say(state.level.lesson, 4.5);
  } else if (state.mode === "win") {
    state.mode = "title";
    startDepth(0);
  }
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
  audio.wake();
  keys.add(key === " " ? "space" : key);
  if (key === "enter") advance();
  else if (key === " " && !event.repeat) compassPulse();
  else if (key === "c" && !event.repeat) chalkMark();
  else if (key === "m" && !event.repeat) {
    state.muted = audio.toggleMute();
    say(state.muted ? "Sound off." : "Sound on.");
  } else if ((key === "p" || key === "escape") && !event.repeat) {
    if (state.mode === "play") state.mode = "pause";
    else if (state.mode === "pause") state.mode = "play";
  } else if (key === "r" && !event.repeat && state.mode !== "title") {
    startDepth(state.levelIndex);
    state.mode = "play";
    say("Depth restarted. The map is blank again.");
  }
});
window.addEventListener("keyup", (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key === " " ? "space" : key);
});

canvas.addEventListener("pointerdown", (event) => {
  audio.wake();
  if (state.mode !== "play") {
    advance();
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const sx = ((event.clientX - rect.left) / rect.width) * 1280;
  const sy = ((event.clientY - rect.top) / rect.height) * 720;
  if (sx > VIEW_W) return;
  const [wx, wy] = screenToWorld(state, sx, sy);
  const tx = Math.floor(wx);
  const ty = Math.floor(wy);
  // You can only chart a course through corridors your map has drawn;
  // the dark beyond the lantern must be flown, not clicked through.
  if (tx < 0 || ty < 0 || tx >= state.maze.cols || ty >= state.maze.rows
      || !state.explored.has(cellIndex(state.maze, tx, ty))) {
    say("That corridor is not on your map yet. Fly it first.");
    return;
  }
  chartCourse(tx, ty);
});

// Click-to-fly: chart the corridor route to a cell and follow it.
function chartCourse(tx, ty) {
  const cx = Math.max(0, Math.min(state.maze.cols - 1, tx));
  const cy = Math.max(0, Math.min(state.maze.rows - 1, ty));
  const route = findRoute(
    state.maze,
    Math.floor(state.player.x), Math.floor(state.player.y),
    cx, cy,
  );
  if (route && route.length > 1) {
    state.course = route.slice(1);
    say("Course charted. Any key takes back the wings.", 2);
    return true;
  }
  return false;
}

// ---- Deterministic states for screenshots and automated play-tests ----
function stageShot(name) {
  if (name === "cover" || name === "play") {
    startDepth(1);
    state.mode = "play";
    // Walk the true route toward the first shard, inking the map honestly.
    const target = state.shards[0];
    const route = findRoute(state.maze, 0, state.level.rows - 1, target.x, target.y);
    const walk = route.slice(0, Math.floor(route.length * 0.72));
    for (const cell of walk) {
      state.player.x = cell.x + 0.5;
      state.player.y = cell.y + 0.5;
      state.trail.push({ x: state.player.x, y: state.player.y });
      state.steps++;
      revealAround();
    }
    state.shards[0].taken = true;
    state.time = 47;
    state.oil = 0.68;
    state.marks.add(cellIndex(state.maze, walk[3].x, walk[3].y));
    // Frame moth and sealed gate together for the cover.
    state.camera = { x: state.player.x, y: state.player.y + 0.9 };
    state.cameraLock = true;
    say("Moonshard 1 of 3. The gate still sleeps.", 999);
  } else if (name === "deep") {
    startDepth(3);
    state.mode = "play";
    const route = findRoute(state.maze, 0, state.level.rows - 1, state.gate.x, state.gate.y);
    // Stop mid-maze, where the ember corridors and a hunting wisp read best.
    let stop = Math.floor(route.length * 0.55);
    for (let i = Math.floor(route.length * 0.35); i < route.length; i++) {
      if (route[i].y >= 5 && route[i].y <= 11 && route[i].x >= 8) { stop = i; break; }
    }
    const walk = route.slice(0, stop);
    for (const cell of walk) {
      state.player.x = cell.x + 0.5;
      state.player.y = cell.y + 0.5;
      state.trail.push({ x: state.player.x, y: state.player.y });
      state.steps++;
      revealAround();
    }
    state.shards[0].taken = true;
    state.shards[1].taken = true;
    state.time = 96;
    state.oil = 0.44;
    state.camera = { x: state.player.x, y: state.player.y };
    state.pulse = { until: performance.now() + 999999 };
    say("The needle points to the sealed gate.", 999);
  } else if (name === "gate") {
    startDepth(0);
    state.mode = "play";
    for (const shard of state.shards) shard.taken = true;
    state.gate.open = true;
    const route = findRoute(state.maze, 0, state.level.rows - 1, state.gate.x, state.gate.y);
    const walk = route.slice(0, -3);
    for (const cell of walk) {
      state.player.x = cell.x + 0.5;
      state.player.y = cell.y + 0.5;
      state.trail.push({ x: state.player.x, y: state.player.y });
      state.steps++;
      revealAround();
    }
    state.time = 68;
    state.oil = 0.57;
    state.camera = { x: (state.player.x + state.gate.x + 0.5) / 2, y: (state.player.y + state.gate.y + 0.5) / 2 };
    state.cameraLock = true;
    say("Every moonshard gathered — the EXIT GATE is open!", 999);
  } else if (name === "clear") {
    startDepth(2);
    state.mode = "play";
    const route = findRoute(state.maze, 0, state.level.rows - 1, state.gate.x, state.gate.y);
    for (const cell of route) {
      state.player.x = cell.x + 0.5;
      state.player.y = cell.y + 0.5;
      state.trail.push({ x: state.player.x, y: state.player.y });
      state.steps++;
      revealAround();
    }
    for (const shard of state.shards) shard.taken = true;
    state.gate.open = true;
    state.time = 121;
    state.oil = 0.39;
    state.camera = { x: state.player.x, y: state.player.y };
    finishDepth();
  }
}

startDepth(0);
if (shot) stageShot(shot);
else {
  // Behind the title, show a lamplit stretch of Depth I already explored.
  const route = findRoute(state.maze, 0, state.level.rows - 1, state.shards[0].x, state.shards[0].y);
  for (const cell of route.slice(0, 9)) {
    state.player.x = cell.x + 0.5;
    state.player.y = cell.y + 0.5;
    revealAround();
  }
  state.camera = { x: state.player.x, y: state.player.y };
}

// A tiny handle for automated play-tests; harmless in normal play.
window.__moth = { state, startDepth, advance, compassPulse, chalkMark, chartCourse };

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt, now);
  drawGame(ctx, state, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
