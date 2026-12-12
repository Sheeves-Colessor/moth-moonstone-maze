// All drawing: the lamplit maze, the cartographer's sidebar map,
// and the title / verdict panels. Pure canvas, no images.

import { cellHash } from "./random.js";
import { timeLimitFor } from "./levels.js";

export const VIEW_W = 972;
export const VIEW_H = 720;
export const CELL = 62;

const INK = "#f3e9d2";
const DIM = "#b9ac8f";
const GOLD = "#f4c95d";

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function worldToScreen(state, wx, wy) {
  return [
    (wx - state.camera.x) * CELL + VIEW_W / 2,
    (wy - state.camera.y) * CELL + VIEW_H / 2,
  ];
}

export function screenToWorld(state, sx, sy) {
  return [
    (sx - VIEW_W / 2) / CELL + state.camera.x,
    (sy - VIEW_H / 2) / CELL + state.camera.y,
  ];
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((n & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

export function drawGame(ctx, state, now) {
  ctx.fillStyle = "#05080f";
  ctx.fillRect(0, 0, 1280, 720);
  drawMaze(ctx, state, now);
  drawDarkness(ctx, state);
  drawSidebar(ctx, state, now);
  drawObjective(ctx, state);
  if (state.message && now < state.message.until) drawToast(ctx, state.message.text);
  if (state.mode === "title") drawTitle(ctx, state, now);
  if (state.mode === "pause") drawPanel(ctx, "Paused", ["The lantern waits.", "", "P or Esc — resume      R — restart depth"], now);
  if (state.mode === "clear") drawClear(ctx, state, now);
  if (state.mode === "fail") drawFail(ctx, state, now);
  if (state.mode === "win") drawWin(ctx, state, now);
}

function drawMaze(ctx, state, now) {
  const { maze, level } = state;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW_W, VIEW_H);
  ctx.clip();
  const bg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 80, VIEW_W / 2, VIEW_H / 2, 720);
  bg.addColorStop(0, shade(level.floor, 1.25));
  bg.addColorStop(1, "#04070d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const minCx = Math.max(0, Math.floor(state.camera.x - VIEW_W / CELL / 2) - 1);
  const maxCx = Math.min(maze.cols - 1, Math.ceil(state.camera.x + VIEW_W / CELL / 2) + 1);
  const minCy = Math.max(0, Math.floor(state.camera.y - VIEW_H / CELL / 2) - 1);
  const maxCy = Math.min(maze.rows - 1, Math.ceil(state.camera.y + VIEW_H / CELL / 2) + 1);

  // Floors first, tinted by how well the lantern knows them.
  for (let y = minCy; y <= maxCy; y++) {
    for (let x = minCx; x <= maxCx; x++) {
      const [sx, sy] = worldToScreen(state, x, y);
      const explored = state.explored.has(y * maze.cols + x);
      const near = Math.hypot(x + 0.5 - state.player.x, y + 0.5 - state.player.y);
      const light = Math.max(0, 1 - near / (state.lightRadius + 1.6));
      const checker = (x + y) % 2 === 0 ? 1 : 0.88;
      const factor = explored ? checker * (0.52 + 0.8 * light) : 0.24;
      ctx.fillStyle = shade(level.floor, factor * 1.5);
      ctx.fillRect(sx, sy, CELL + 1, CELL + 1);
      if (explored) drawFloorDetail(ctx, state, x, y, sx, sy, light);
    }
  }

  drawTrailAndMarks(ctx, state);
  for (const flask of state.flasks) if (!flask.taken) drawFlask(ctx, state, flask, now);
  for (const shard of state.shards) if (!shard.taken) drawShard(ctx, state, shard, now);
  drawWalls(ctx, state, minCx, maxCx, minCy, maxCy);
  drawGate(ctx, state, now);
  for (const wisp of state.wisps) drawWisp(ctx, state, wisp, now);
  drawPlayer(ctx, state, now);
  drawPulse(ctx, state, now);
  drawParticles(ctx, state);
  ctx.restore();
}

function drawFloorDetail(ctx, state, x, y, sx, sy, light) {
  const h = cellHash(x, y, state.levelIndex + 3);
  ctx.save();
  ctx.globalAlpha = 0.16 + 0.5 * light;
  if (h < 0.34) {
    // A crack wandering across the flagstone.
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx + 8 + h * 30, sy + 6);
    ctx.lineTo(sx + 22 + h * 20, sy + 26);
    ctx.lineTo(sx + 14 + h * 34, sy + 50);
    ctx.stroke();
  } else if (h < 0.52) {
    // Pebbles.
    ctx.fillStyle = "#d8cdb2";
    for (let i = 0; i < 3; i++) {
      const px = sx + 10 + cellHash(x, y, i + 11) * 42;
      const py = sy + 10 + cellHash(x, y, i + 23) * 42;
      ctx.beginPath();
      ctx.ellipse(px, py, 3.2, 2.2, i, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (h < 0.62) {
    // Glow-cap mushrooms in the damp corners.
    const mx = sx + 12 + h * 34;
    const my = sy + 44;
    ctx.strokeStyle = "#e8e2cc";
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, my - 7); ctx.stroke();
    ctx.fillStyle = state.level.tint;
    ctx.beginPath(); ctx.arc(mx, my - 8, 6, Math.PI, 0); ctx.fill();
    ctx.globalAlpha *= 0.35;
    ctx.beginPath(); ctx.arc(mx, my - 8, 13, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawWalls(ctx, state, minCx, maxCx, minCy, maxCy) {
  const { maze, level } = state;
  const segments = [];
  for (let y = minCy; y <= maxCy; y++) {
    for (let x = minCx; x <= maxCx; x++) {
      const cell = maze.cells[y * maze.cols + x];
      const explored = state.explored.has(y * maze.cols + x);
      const [sx, sy] = worldToScreen(state, x, y);
      if (cell.walls[0]) segments.push([sx, sy, sx + CELL, sy, explored]);
      if (cell.walls[3]) segments.push([sx, sy, sx, sy + CELL, explored]);
      if (y === maze.rows - 1 && cell.walls[2]) segments.push([sx, sy + CELL, sx + CELL, sy + CELL, explored]);
      if (x === maze.cols - 1 && cell.walls[1]) segments.push([sx + CELL, sy, sx + CELL, sy + CELL, explored]);
    }
  }
  ctx.lineCap = "round";
  // Drop shadow, stone body, then a lit top edge: walls read as raised.
  const passes = [
    { dy: 7, width: 17, color: "rgba(0,0,0,0.5)", alpha: 1 },
    { dy: 0, width: 15, color: null, alpha: 1 },
    { dy: -4, width: 5, color: null, alpha: 0.85 },
  ];
  for (const pass of passes) {
    for (const [x1, y1, x2, y2, explored] of segments) {
      const near = Math.hypot((x1 + x2) / 2 - VIEW_W / 2, (y1 + y2) / 2 - VIEW_H / 2) / CELL;
      const light = Math.max(0, 1 - near / (state.lightRadius + 2.2));
      ctx.globalAlpha = pass.alpha;
      ctx.strokeStyle = pass.color
        || shade(level.wall, explored ? 0.55 + 1.05 * light + (pass.dy < 0 ? 0.55 : 0) : 0.34);
      ctx.lineWidth = pass.width;
      ctx.beginPath();
      ctx.moveTo(x1, y1 + pass.dy);
      ctx.lineTo(x2, y2 + pass.dy);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // Mossy caps where the hash says so, only on explored stone.
  for (const [x1, y1, x2, y2, explored] of segments) {
    if (!explored) continue;
    const h = cellHash(Math.round(x1), Math.round(y1), 77);
    if (h < 0.72) continue;
    ctx.fillStyle = "rgba(126, 199, 130, 0.5)";
    ctx.beginPath();
    ctx.ellipse((x1 + x2) / 2 + (h - 0.8) * 40, (y1 + y2) / 2 - 6, 9, 4, h * 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTrailAndMarks(ctx, state) {
  ctx.save();
  ctx.fillStyle = "rgba(243, 233, 210, 0.35)";
  for (const dot of state.trail) {
    const [sx, sy] = worldToScreen(state, dot.x, dot.y);
    if (sx < -20 || sy < -20 || sx > VIEW_W + 20 || sy > VIEW_H + 20) continue;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#ffe9a8";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (const key of state.marks) {
    const x = key % state.maze.cols;
    const y = Math.floor(key / state.maze.cols);
    const [sx, sy] = worldToScreen(state, x + 0.5, y + 0.5);
    ctx.beginPath();
    ctx.moveTo(sx - 9, sy - 9); ctx.lineTo(sx + 9, sy + 9);
    ctx.moveTo(sx + 9, sy - 9); ctx.lineTo(sx - 9, sy + 9);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGate(ctx, state, now) {
  const [sx, sy] = worldToScreen(state, state.gate.x + 0.5, state.gate.y + 0.5);
  if (sx < -90 || sy < -110 || sx > VIEW_W + 90 || sy > VIEW_H + 110) return;
  const open = state.gate.open;
  const pulse = 0.5 + 0.5 * Math.sin(now / 380);
  ctx.save();
  ctx.translate(sx, sy);
  // Beacon: an open gate advertises itself across the dark.
  if (open) {
    const beam = ctx.createLinearGradient(0, -340, 0, 10);
    beam.addColorStop(0, "rgba(244,201,93,0)");
    beam.addColorStop(1, `rgba(244,201,93,${0.20 + 0.12 * pulse})`);
    ctx.fillStyle = beam;
    ctx.fillRect(-17, -340, 34, 350);
    ctx.fillStyle = `rgba(244,201,93,${0.16 + 0.1 * pulse})`;
    ctx.beginPath(); ctx.ellipse(0, 22, 46, 14, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Stone arch.
  ctx.fillStyle = shade(state.level.wall, 1.7);
  ctx.fillRect(-30, -34, 12, 58);
  ctx.fillRect(18, -34, 12, 58);
  ctx.beginPath(); ctx.arc(0, -32, 30, Math.PI, 0); ctx.lineTo(30, -22); ctx.lineTo(-30, -22); ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(state.level.wall, 2.3);
  ctx.beginPath(); ctx.arc(0, -32, 30, Math.PI, 0); ctx.lineTo(24, -30); ctx.arc(0, -32, 24, 0, Math.PI, true); ctx.closePath(); ctx.fill();
  // The way through: moonlit portal, or iron bars while shards are missing.
  if (open) {
    const portal = ctx.createRadialGradient(0, -4, 4, 0, -4, 34);
    portal.addColorStop(0, "#fff7d6");
    portal.addColorStop(0.55, "#f4c95d");
    portal.addColorStop(1, "rgba(244,201,93,0.15)");
    ctx.fillStyle = portal;
    ctx.beginPath();
    ctx.moveTo(-18, 24); ctx.lineTo(-18, -28);
    ctx.arc(0, -28, 18, Math.PI, 0);
    ctx.lineTo(18, 24); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = "#0a0f18";
    ctx.fillRect(-18, -40, 36, 64);
    ctx.strokeStyle = "#8d99ad";
    ctx.lineWidth = 4;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(i * 11, -40); ctx.lineTo(i * 11, 24); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-18, -6); ctx.lineTo(18, -6); ctx.stroke();
    // One socket per shard above the arch; filled sockets glow.
    const total = state.shards.length;
    for (let i = 0; i < total; i++) {
      const gx = (i - (total - 1) / 2) * 17;
      const got = state.shards.filter((s) => s.taken).length > i;
      ctx.fillStyle = got ? "#bfe9ff" : "#233044";
      ctx.strokeStyle = "#cfe6ff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(gx, -66); ctx.lineTo(gx + 6, -57); ctx.lineTo(gx, -48); ctx.lineTo(gx - 6, -57);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  ctx.fillStyle = open ? "#ffe9a8" : "#cfd8e6";
  ctx.font = "bold 15px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(open ? "EXIT — GO!" : "EXIT GATE", 0, 44);
  ctx.restore();
}

function drawShard(ctx, state, shard, now) {
  const [sx, sy] = worldToScreen(state, shard.x + 0.5, shard.y + 0.5);
  if (sx < -60 || sy < -60 || sx > VIEW_W + 60 || sy > VIEW_H + 60) return;
  const bob = Math.sin(now / 420 + shard.x) * 4;
  ctx.save();
  ctx.translate(sx, sy + bob);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 42);
  glow.addColorStop(0, "rgba(160,220,255,0.55)");
  glow.addColorStop(1, "rgba(160,220,255,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#dff4ff";
  ctx.strokeStyle = "#7fc4ea";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -19); ctx.lineTo(11, -4); ctx.lineTo(6, 17); ctx.lineTo(-6, 17); ctx.lineTo(-11, -4);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(127,196,234,0.65)";
  ctx.beginPath();
  ctx.moveTo(0, -19); ctx.lineTo(11, -4); ctx.lineTo(0, 2); ctx.lineTo(-11, -4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(-3, -9, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawFlask(ctx, state, flask, now) {
  const [sx, sy] = worldToScreen(state, flask.x + 0.5, flask.y + 0.5);
  if (sx < -50 || sy < -50 || sx > VIEW_W + 50 || sy > VIEW_H + 50) return;
  const bob = Math.sin(now / 500 + flask.y * 2) * 2.5;
  ctx.save();
  ctx.translate(sx, sy + bob);
  const glow = ctx.createRadialGradient(0, 2, 2, 0, 2, 34);
  glow.addColorStop(0, "rgba(244,170,80,0.5)");
  glow.addColorStop(1, "rgba(244,170,80,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 2, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#c97b2d";
  ctx.beginPath();
  ctx.moveTo(-4, -15); ctx.lineTo(4, -15); ctx.lineTo(5, -7);
  ctx.quadraticCurveTo(13, -2, 12, 9);
  ctx.quadraticCurveTo(11, 18, 0, 18);
  ctx.quadraticCurveTo(-11, 18, -12, 9);
  ctx.quadraticCurveTo(-13, -2, -5, -7);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#f4aa50";
  ctx.beginPath(); ctx.ellipse(0, 9, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#8a5a33";
  ctx.fillRect(-4.5, -19, 9, 5);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath(); ctx.ellipse(-5, 2, 2.4, 5, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawWisp(ctx, state, wisp, now) {
  const [sx, sy] = worldToScreen(state, wisp.x, wisp.y);
  if (sx < -70 || sy < -70 || sx > VIEW_W + 70 || sy > VIEW_H + 70) return;
  const flicker = Math.sin(now / 90 + wisp.seed * 9) * 3;
  ctx.save();
  ctx.translate(sx, sy + Math.sin(now / 300 + wisp.seed) * 4);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 52);
  glow.addColorStop(0, wisp.hunting ? "rgba(255,110,90,0.5)" : "rgba(140,170,255,0.42)");
  glow.addColorStop(1, "rgba(140,170,255,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.fill();
  // Flame body with a torn tail.
  ctx.fillStyle = wisp.hunting ? "#ffb199" : "#c9dcff";
  ctx.beginPath();
  ctx.moveTo(0, -22 - flicker);
  ctx.quadraticCurveTo(15, -8, 13, 8);
  ctx.quadraticCurveTo(9, 16, 5, 10);
  ctx.quadraticCurveTo(2, 20, -2, 11);
  ctx.quadraticCurveTo(-7, 19, -9, 9);
  ctx.quadraticCurveTo(-15, -6, 0, -22 - flicker);
  ctx.fill();
  ctx.fillStyle = wisp.hunting ? "#ff6b4a" : "#6f9be8";
  ctx.beginPath(); ctx.ellipse(0, 2, 7.5, 11, 0, 0, Math.PI * 2); ctx.fill();
  // Eyes: they find you before you find them.
  ctx.fillStyle = "#10182b";
  const look = Math.atan2(state.player.y - wisp.y, state.player.x - wisp.x);
  const ex = Math.cos(look) * 2.4;
  const ey = Math.sin(look) * 2;
  ctx.beginPath(); ctx.arc(-4.5 + ex, -4 + ey, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(4.5 + ex, -4 + ey, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, state, now) {
  const p = state.player;
  const [sx, sy] = worldToScreen(state, p.x, p.y);
  const moving = Math.hypot(p.vx, p.vy) > 0.25;
  const flap = Math.sin(now / (moving ? 55 : 150)) * (moving ? 0.65 : 0.3);
  ctx.save();
  ctx.translate(sx, sy);
  if (p.invuln > 0 && Math.floor(now / 90) % 2 === 0) ctx.globalAlpha = 0.45;
  // Lantern light pool underfoot.
  const pool = ctx.createRadialGradient(6, 8, 2, 6, 8, 58);
  pool.addColorStop(0, "rgba(255,214,120,0.4)");
  pool.addColorStop(1, "rgba(255,214,120,0)");
  ctx.fillStyle = pool;
  ctx.beginPath(); ctx.ellipse(4, 12, 52, 26, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath(); ctx.ellipse(0, 16, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(p.face + Math.PI / 2);
  // Wings, pale and patterned, beating either side of the body.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * (0.5 + flap * 0.45));
    ctx.fillStyle = "#e9ddc0";
    ctx.strokeStyle = "#b39b6d";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(side * 19, -4, 19, 10.5, side * -0.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#c96f4a";
    ctx.beginPath(); ctx.arc(side * 27, -8, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#7a4a2b";
    ctx.beginPath(); ctx.arc(side * 27, -8, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(179,155,109,0.7)";
    ctx.beginPath(); ctx.ellipse(side * 13, 6, 11, 6, side * -0.7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Fuzzy body and head.
  ctx.fillStyle = "#8a6a45";
  ctx.beginPath(); ctx.ellipse(0, 2, 9, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#a37f52";
  ctx.beginPath(); ctx.ellipse(0, -2, 7, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#6e5233";
  ctx.beginPath(); ctx.arc(0, -14, 7.5, 0, Math.PI * 2); ctx.fill();
  // Feathered antennae.
  ctx.strokeStyle = "#e9ddc0";
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 3, -19);
    ctx.quadraticCurveTo(side * 11, -28, side * 15, -24 + flap * 3);
    ctx.stroke();
  }
  // Eyes.
  ctx.fillStyle = "#14100a";
  ctx.beginPath(); ctx.arc(-3, -15, 2.1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -15, 2.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(-3.6, -15.8, 0.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(2.4, -15.8, 0.8, 0, Math.PI * 2); ctx.fill();
  // Scarf, the cartographer's red.
  ctx.fillStyle = "#b83a32";
  ctx.beginPath(); ctx.ellipse(0, -8, 8, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // The lantern itself, swung ahead of the moth.
  const lx = sx + Math.cos(p.face) * 22;
  const ly = sy + Math.sin(p.face) * 22 + 6 + Math.sin(now / 260) * 2;
  ctx.save();
  ctx.strokeStyle = "rgba(243,233,210,0.7)";
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(sx, sy + 4); ctx.lineTo(lx, ly - 9); ctx.stroke();
  const lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 30);
  lampGlow.addColorStop(0, "rgba(255,226,150,0.95)");
  lampGlow.addColorStop(1, "rgba(255,226,150,0)");
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(lx, ly, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#3a2c18";
  ctx.fillRect(lx - 6, ly - 9, 12, 4);
  ctx.fillRect(lx - 6, ly + 7, 12, 4);
  ctx.fillStyle = "#ffd977";
  ctx.fillRect(lx - 4.5, ly - 5, 9, 12);
  ctx.fillStyle = "#fff3c4";
  ctx.beginPath(); ctx.ellipse(lx, ly + 1, 2.6, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPulse(ctx, state, now) {
  if (!state.pulse || now > state.pulse.until) return;
  const left = Math.max(0, Math.min(1, (state.pulse.until - now) / 1600));
  const [sx, sy] = worldToScreen(state, state.player.x, state.player.y);
  ctx.save();
  ctx.strokeStyle = `rgba(160,220,255,${0.75 * left})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(sx, sy, (1 - left) * 300 + 24, 0, Math.PI * 2);
  ctx.stroke();
  // A needle of light toward the gate.
  const angle = Math.atan2(state.gate.y + 0.5 - state.player.y, state.gate.x + 0.5 - state.player.x);
  ctx.strokeStyle = `rgba(244,201,93,${0.95 * left})`;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(sx + Math.cos(angle) * 34, sy + Math.sin(angle) * 34);
  ctx.lineTo(sx + Math.cos(angle) * 86, sy + Math.sin(angle) * 86);
  ctx.stroke();
  ctx.fillStyle = `rgba(244,201,93,${left})`;
  const tipX = sx + Math.cos(angle) * 108;
  const tipY = sy + Math.sin(angle) * 108;
  const baseX = sx + Math.cos(angle) * 82;
  const baseY = sy + Math.sin(angle) * 82;
  const perpX = Math.cos(angle + Math.PI / 2) * 12;
  const perpY = Math.sin(angle + Math.PI / 2) * 12;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(baseX + perpX, baseY + perpY);
  ctx.lineTo(baseX - perpX, baseY - perpY);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawParticles(ctx, state) {
  ctx.save();
  for (const particle of state.particles) {
    const [sx, sy] = worldToScreen(state, particle.x, particle.y);
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(sx, sy, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDarkness(ctx, state) {
  // Explored stone stays readable; the dark only closes in at the edges.
  const [sx, sy] = worldToScreen(state, state.player.x, state.player.y);
  const radius = CELL * (state.lightRadius + 1.9);
  const veil = ctx.createRadialGradient(sx, sy, radius * 0.42, sx, sy, radius);
  veil.addColorStop(0, "rgba(3,6,12,0)");
  veil.addColorStop(0.72, "rgba(3,6,12,0.16)");
  veil.addColorStop(1, "rgba(3,6,12,0.55)");
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW_W, VIEW_H);
  ctx.clip();
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();
}

function drawObjective(ctx, state) {
  if (state.mode !== "play" && state.mode !== "pause") return;
  const got = state.shards.filter((s) => s.taken).length;
  const total = state.shards.length;
  const text = state.gate.open
    ? "The gate is open — fly to the EXIT!"
    : `Find ${total - got} more moonshard${total - got === 1 ? "" : "s"} to open the EXIT GATE`;
  ctx.save();
  ctx.font = "bold 21px Georgia, serif";
  const width = ctx.measureText(text).width + 44;
  ctx.fillStyle = "rgba(8,13,24,0.78)";
  roundRect(ctx, (VIEW_W - width) / 2, 14, width, 40, 20);
  ctx.fill();
  ctx.strokeStyle = state.gate.open ? GOLD : "rgba(160,220,255,0.55)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = state.gate.open ? "#ffe9a8" : "#dff4ff";
  ctx.textAlign = "center";
  ctx.fillText(text, VIEW_W / 2, 41);
  ctx.restore();
}

function drawToast(ctx, text) {
  ctx.save();
  ctx.font = "italic 20px Georgia, serif";
  const width = ctx.measureText(text).width + 40;
  ctx.fillStyle = "rgba(8,13,24,0.82)";
  roundRect(ctx, (VIEW_W - width) / 2, VIEW_H - 66, width, 42, 12);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.fillText(text, VIEW_W / 2, VIEW_H - 38);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSidebar(ctx, state, now) {
  const x0 = VIEW_W;
  const w = 1280 - VIEW_W;
  const panel = ctx.createLinearGradient(x0, 0, 1280, 720);
  panel.addColorStop(0, "#17233a");
  panel.addColorStop(1, "#0c1424");
  ctx.fillStyle = panel;
  ctx.fillRect(x0, 0, w, 720);
  ctx.fillStyle = GOLD;
  ctx.fillRect(x0, 0, 3, 720);
  ctx.save();
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.font = "bold 25px Georgia, serif";
  ctx.fillText("Moth & Moonstone", x0 + 22, 40);
  ctx.fillStyle = state.level.tint;
  ctx.font = "italic 16.5px Georgia, serif";
  ctx.fillText(state.level.name, x0 + 22, 66);

  // Timer, par and the hard limit: the run is timed and counted.
  const limit = timeLimitFor(state.level);
  const urgent = state.time > limit - 30 && state.mode === "play";
  ctx.fillStyle = DIM;
  ctx.font = "bold 13px Georgia, serif";
  ctx.fillText("TIME", x0 + 22, 102);
  ctx.fillText("STEPS", x0 + 168, 102);
  ctx.fillStyle = urgent && Math.floor(now / 400) % 2 === 0 ? "#ff8a70" : INK;
  ctx.font = "bold 42px 'Courier New', monospace";
  ctx.fillText(formatTime(state.time), x0 + 20, 142);
  ctx.fillStyle = INK;
  ctx.fillText(String(state.steps), x0 + 166, 142);
  ctx.fillStyle = DIM;
  ctx.font = "15px Georgia, serif";
  ctx.fillText(`par ${formatTime(state.level.par)} · limit ${formatTime(limit)}`, x0 + 22, 166);

  // Moonshards.
  ctx.fillStyle = DIM;
  ctx.font = "bold 13px Georgia, serif";
  ctx.fillText("MOONSHARDS", x0 + 22, 198);
  state.shards.forEach((shard, i) => {
    const cx = x0 + 36 + i * 40;
    ctx.save();
    ctx.translate(cx, 226);
    ctx.fillStyle = shard.taken ? "#dff4ff" : "rgba(120,150,180,0.25)";
    ctx.strokeStyle = shard.taken ? "#7fc4ea" : "#54677f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -16); ctx.lineTo(10, -3); ctx.lineTo(5, 15); ctx.lineTo(-5, 15); ctx.lineTo(-10, -3);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  });
  ctx.fillStyle = state.gate.open ? "#ffe9a8" : DIM;
  ctx.font = "italic 15.5px Georgia, serif";
  ctx.fillText(state.gate.open ? "Gate open!" : "Gate sealed", x0 + 198, 232);

  // Lantern oil.
  ctx.fillStyle = DIM;
  ctx.font = "bold 13px Georgia, serif";
  ctx.fillText("LANTERN OIL", x0 + 22, 272);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  roundRect(ctx, x0 + 22, 282, w - 44, 16, 8);
  ctx.fill();
  const oilColor = state.oil > 0.35 ? "#f4aa50" : state.oil > 0.15 ? "#e87c3a" : "#d64533";
  ctx.fillStyle = oilColor;
  if (state.oil > 0.01) {
    roundRect(ctx, x0 + 22, 282, (w - 44) * state.oil, 16, 8);
    ctx.fill();
  }
  ctx.fillStyle = DIM;
  ctx.font = "14px Georgia, serif";
  ctx.fillText(state.oil <= 0.01 ? "Dry! Find a flask — you crawl in the dark." : "Flasks refill the lantern.", x0 + 22, 318);

  drawMinimap(ctx, state, x0 + 22, 354, w - 44, 224);

  ctx.fillStyle = DIM;
  ctx.font = "15px Georgia, serif";
  const lines = [
    "WASD / arrows — fly      Shift — dash",
    "Click a corridor — chart a course",
    "Space — compass pulse (oil)   C — chalk",
    "P pause · R restart · M sound",
  ];
  lines.forEach((line, i) => ctx.fillText(line, x0 + 22, 612 + i * 24));
  if (state.muted) {
    ctx.fillStyle = "#ff8a70";
    ctx.fillText("sound off", x0 + 238, 684);
  }
  ctx.restore();
}

function drawMinimap(ctx, state, x, y, w, h) {
  const { maze } = state;
  ctx.save();
  ctx.fillStyle = DIM;
  ctx.font = "bold 13px Georgia, serif";
  const pct = Math.round((state.explored.size / (maze.cols * maze.rows)) * 100);
  ctx.fillText(`CARTOGRAPHER'S MAP — ${pct}% drawn`, x, y - 8);
  ctx.fillStyle = "#0a101d";
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(214,196,150,0.4)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const scale = Math.min((w - 16) / maze.cols, (h - 16) / maze.rows);
  const ox = x + (w - scale * maze.cols) / 2;
  const oy = y + (h - scale * maze.rows) / 2;
  // Only explored corridors are inked: the map fills as you go.
  for (const key of state.explored) {
    const cx = key % maze.cols;
    const cy = Math.floor(key / maze.cols);
    ctx.fillStyle = shade(state.level.floor, 2.1);
    ctx.fillRect(ox + cx * scale, oy + cy * scale, scale + 0.5, scale + 0.5);
  }
  ctx.strokeStyle = shade(state.level.wall, 2.6);
  ctx.lineWidth = Math.max(1.4, scale * 0.22);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const key of state.explored) {
    const cx = key % maze.cols;
    const cy = Math.floor(key / maze.cols);
    const cell = maze.cells[key];
    const px = ox + cx * scale;
    const py = oy + cy * scale;
    if (cell.walls[0]) { ctx.moveTo(px, py); ctx.lineTo(px + scale, py); }
    if (cell.walls[3]) { ctx.moveTo(px, py); ctx.lineTo(px, py + scale); }
    if (cell.walls[2]) { ctx.moveTo(px, py + scale); ctx.lineTo(px + scale, py + scale); }
    if (cell.walls[1]) { ctx.moveTo(px + scale, py); ctx.lineTo(px + scale, py + scale); }
  }
  ctx.stroke();
  // Chalk, shards, gate and moth — each only once the map knows it.
  ctx.strokeStyle = "#ffe9a8";
  ctx.lineWidth = 1.8;
  for (const key of state.marks) {
    const cx = ox + ((key % maze.cols) + 0.5) * scale;
    const cy = oy + (Math.floor(key / maze.cols) + 0.5) * scale;
    ctx.beginPath();
    ctx.moveTo(cx - 3.4, cy - 3.4); ctx.lineTo(cx + 3.4, cy + 3.4);
    ctx.moveTo(cx + 3.4, cy - 3.4); ctx.lineTo(cx - 3.4, cy + 3.4);
    ctx.stroke();
  }
  for (const shard of state.shards) {
    if (shard.taken || !state.explored.has(shard.y * maze.cols + shard.x)) continue;
    ctx.fillStyle = "#bfe9ff";
    const cx = ox + (shard.x + 0.5) * scale;
    const cy = oy + (shard.y + 0.5) * scale;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5); ctx.lineTo(cx + 4, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx - 4, cy);
    ctx.closePath(); ctx.fill();
  }
  const gateKnown = state.explored.has(state.gate.y * maze.cols + state.gate.x) || state.gate.open;
  if (gateKnown) {
    ctx.fillStyle = GOLD;
    const gx = Math.max(x + 14, Math.min(x + w - 14, ox + (state.gate.x + 0.5) * scale));
    const gy = Math.max(y + 8, Math.min(y + h - 8, oy + (state.gate.y + 0.5) * scale));
    ctx.beginPath(); ctx.arc(gx, gy, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#0a101d";
    ctx.font = "bold 8px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("EXIT", Math.max(x + 16, Math.min(x + w - 16, gx)), gy + 2.6);
    ctx.textAlign = "left";
  }
  const px = ox + state.player.x * scale;
  const py = oy + state.player.y * scale;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(px, py, 4.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#b83a32";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px, py, 4.6, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function panelShell(ctx, title, subtitle) {
  ctx.save();
  ctx.fillStyle = "rgba(4,7,13,0.62)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 640;
  const h = 470;
  const x = (VIEW_W - w) / 2;
  const y = (VIEW_H - h) / 2;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, "#1a2947");
  grad.addColorStop(1, "#0d1628");
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = "rgba(244,201,93,0.35)";
  roundRect(ctx, x + 9, y + 9, w - 18, h - 18, 13);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = "bold 46px Georgia, serif";
  ctx.fillText(title, VIEW_W / 2, y + 78);
  if (subtitle) {
    ctx.fillStyle = GOLD;
    ctx.font = "italic 20px Georgia, serif";
    ctx.fillText(subtitle, VIEW_W / 2, y + 112);
  }
  ctx.restore();
  return { x, y, w, h };
}

function drawTitle(ctx, state, now) {
  const { y } = panelShell(ctx, "Moth & Moonstone", "a cartographer's maze in five depths");
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = "19.5px Georgia, serif";
  const story = [
    "You are the moth who maps the vault no one returns from.",
    "Gather each depth's moonshards to unseal its EXIT GATE,",
    "keep your lantern fed, and do not let the wisps touch you:",
    "their cold hands spill your oil and steal your time.",
  ];
  story.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 156 + i * 28));
  ctx.fillStyle = "#bfe9ff";
  ctx.font = "bold 19px Georgia, serif";
  ctx.fillText("WASD / arrows fly · click charts a course · Shift dashes", VIEW_W / 2, y + 292);
  ctx.fillStyle = DIM;
  ctx.font = "17.5px Georgia, serif";
  ctx.fillText("Space: compass pulse · C: chalk mark · P: pause · M: sound", VIEW_W / 2, y + 322);
  ctx.fillText("Your map inks itself as you explore. Wrong turns cost oil.", VIEW_W / 2, y + 350);
  const blink = 0.65 + 0.35 * Math.sin(now / 320);
  ctx.globalAlpha = blink;
  ctx.fillStyle = GOLD;
  ctx.font = "bold 26px Georgia, serif";
  ctx.fillText("Press Enter or click to descend", VIEW_W / 2, y + 412);
  ctx.restore();
}

function drawPanel(ctx, title, lines, now) {
  const { y } = panelShell(ctx, title, "");
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = "21px Georgia, serif";
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 180 + i * 34));
  ctx.restore();
}

function drawStars(ctx, cx, y, earned) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = "44px Georgia, serif";
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < earned ? GOLD : "rgba(185,172,143,0.3)";
    ctx.fillText("★", cx + (i - 1) * 58, y);
  }
  ctx.restore();
}

function drawClear(ctx, state, now) {
  const last = state.levelIndex >= 4;
  const { y } = panelShell(ctx, last ? "The Vault Opens" : "Depth Mapped!", state.level.name);
  drawStars(ctx, VIEW_W / 2, y + 172, state.lastStars);
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = "22px Georgia, serif";
  ctx.fillText(`Time ${formatTime(state.time)}   ·   par ${formatTime(state.level.par)}   ·   ${state.steps} steps`, VIEW_W / 2, y + 222);
  ctx.fillText(`Oil left ${Math.round(state.oil * 100)}%   ·   map ${Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100)}% drawn`, VIEW_W / 2, y + 258);
  ctx.fillStyle = DIM;
  ctx.font = "italic 18.5px Georgia, serif";
  ctx.fillText(state.level.lesson, VIEW_W / 2, y + 304);
  const blink = 0.65 + 0.35 * Math.sin(now / 320);
  ctx.globalAlpha = blink;
  ctx.fillStyle = GOLD;
  ctx.font = "bold 25px Georgia, serif";
  ctx.fillText(last ? "Press Enter for your verdict" : "Press Enter to descend deeper", VIEW_W / 2, y + 388);
  ctx.restore();
}

function drawFail(ctx, state, now) {
  const { y } = panelShell(ctx, "The Dark Keeps You", state.level.name);
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = "21px Georgia, serif";
  ctx.fillText(`The limit was ${formatTime(timeLimitFor(state.level))}. Your map reached`, VIEW_W / 2, y + 190);
  ctx.fillText(`${Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100)}% of the depth in ${state.steps} steps.`, VIEW_W / 2, y + 226);
  ctx.fillStyle = DIM;
  ctx.font = "italic 18.5px Georgia, serif";
  ctx.fillText("A wrong turn is only wasted if the map forgets it.", VIEW_W / 2, y + 282);
  const blink = 0.65 + 0.35 * Math.sin(now / 320);
  ctx.globalAlpha = blink;
  ctx.fillStyle = GOLD;
  ctx.font = "bold 25px Georgia, serif";
  ctx.fillText("Press Enter to try this depth again", VIEW_W / 2, y + 388);
  ctx.restore();
}

function drawWin(ctx, state, now) {
  const { y } = panelShell(ctx, "Master Cartographer", "all five depths, mapped and escaped");
  drawStars(ctx, VIEW_W / 2, y + 176, state.totalStars >= 12 ? 3 : state.totalStars >= 8 ? 2 : 1);
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = "23px Georgia, serif";
  ctx.fillText(`Total time ${formatTime(state.totalTime)}   ·   ${state.totalSteps} steps`, VIEW_W / 2, y + 232);
  ctx.fillText(`Stars ${state.totalStars} of 15   ·   wisps met ${state.wispHits}`, VIEW_W / 2, y + 270);
  ctx.fillStyle = DIM;
  ctx.font = "italic 18.5px Georgia, serif";
  ctx.fillText("The moonstone is yours. The vault keeps the copies.", VIEW_W / 2, y + 322);
  const blink = 0.65 + 0.35 * Math.sin(now / 320);
  ctx.globalAlpha = blink;
  ctx.fillStyle = GOLD;
  ctx.font = "bold 25px Georgia, serif";
  ctx.fillText("Press Enter to map it all again", VIEW_W / 2, y + 398);
  ctx.restore();
}
