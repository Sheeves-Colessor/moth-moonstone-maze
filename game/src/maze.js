// Maze generation and route-finding.
// A depth is a grid of cells; each cell knows which of its four walls stand.
// The generator carves a spanning tree, then braids in a few loops so a
// wrong turn can be recovered from instead of always ending in a dead end.

import { makeRng, shuffle } from "./random.js";

export const DIRS = [
  { name: "north", dx: 0, dy: -1, wall: 0, opposite: 2 },
  { name: "east", dx: 1, dy: 0, wall: 1, opposite: 3 },
  { name: "south", dx: 0, dy: 1, wall: 2, opposite: 0 },
  { name: "west", dx: -1, dy: 0, wall: 3, opposite: 1 },
];

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

export function generateMaze(cols, rows, seed, braidChance) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: [true, true, true, true], visited: false });
    }
  }
  const maze = { cols, rows, cells, seed };
  const stack = [cells[0]];
  cells[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (!inBounds(maze, nx, ny)) continue;
      const next = cells[cellIndex(maze, nx, ny)];
      if (!next.visited) options.push({ dir, next });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, next } = options[Math.floor(rng() * options.length)];
    current.walls[dir.wall] = false;
    next.walls[dir.opposite] = false;
    next.visited = true;
    stack.push(next);
  }
  braidLoops(maze, rng, braidChance);
  for (const cell of cells) delete cell.visited;
  return maze;
}

// Knock through a share of remaining inner walls: loops make chases fair
// and give the player a second way home when a wisp blocks a corridor.
function braidLoops(maze, rng, chance) {
  for (const cell of maze.cells) {
    if (rng() > chance) continue;
    const standing = DIRS.filter((dir) => {
      if (!cell.walls[dir.wall]) return false;
      return inBounds(maze, cell.x + dir.dx, cell.y + dir.dy);
    });
    if (standing.length === 0) continue;
    const dir = standing[Math.floor(rng() * standing.length)];
    const other = maze.cells[cellIndex(maze, cell.x + dir.dx, cell.y + dir.dy)];
    cell.walls[dir.wall] = false;
    other.walls[dir.opposite] = false;
  }
}

export function openNeighbours(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  const out = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.wall]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inBounds(maze, nx, ny)) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

// Breadth-first distances from one cell to everywhere reachable.
export function distanceField(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: sx, y: sy }];
  dist[cellIndex(maze, sx, sy)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    const d = dist[cellIndex(maze, x, y)];
    for (const n of openNeighbours(maze, x, y)) {
      const i = cellIndex(maze, n.x, n.y);
      if (dist[i] !== -1) continue;
      dist[i] = d + 1;
      queue.push(n);
    }
  }
  return dist;
}

// Shortest cell-by-cell route, or null when there is none.
export function findRoute(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [{ x: sx, y: sy }];
  prev[cellIndex(maze, sx, sy)] = -1;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    for (const n of openNeighbours(maze, x, y)) {
      const i = cellIndex(maze, n.x, n.y);
      if (prev[i] !== -2) continue;
      prev[i] = cellIndex(maze, x, y);
      if (n.x === tx && n.y === ty) {
        const route = [];
        let at = i;
        while (at !== -1) {
          route.push({ x: at % maze.cols, y: Math.floor(at / maze.cols) });
          at = prev[at];
        }
        return route.reverse();
      }
      queue.push(n);
    }
  }
  return null;
}

// Cells worth hiding something in: far from the start, spread apart,
// preferring dead ends so detours feel deliberate.
export function treasureSpots(maze, sx, sy, count, seed, minGap) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const dist = distanceField(maze, sx, sy);
  const ranked = maze.cells
    .map((cell) => {
      const deadEnd = cell.walls.filter(Boolean).length === 3;
      return {
        x: cell.x,
        y: cell.y,
        score: dist[cellIndex(maze, cell.x, cell.y)] + (deadEnd ? 6 : 0) + rng() * 5,
      };
    })
    .filter((spot) => dist[cellIndex(maze, spot.x, spot.y)] >= 5)
    .sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const spot of ranked) {
    if (chosen.length >= count) break;
    const crowded = chosen.some(
      (other) => Math.abs(other.x - spot.x) + Math.abs(other.y - spot.y) < minGap,
    );
    if (!crowded) chosen.push({ x: spot.x, y: spot.y });
  }
  return shuffle(rng, chosen);
}
