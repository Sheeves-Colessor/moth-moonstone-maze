// Tiny static server for local play: `node serve.ts`, then open
// http://localhost:8080. Serves game/ only; the game itself is offline.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "game");
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
};
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent((req.url || "/").split("?")[0]));
  const file = join(root, path === "/" ? "index.html" : path);
  if (!file.startsWith(root)) {
    res.writeHead(403).end("forbidden");
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});
server.listen(8080, () => console.log("Moth & Moonstone at http://localhost:8080"));
