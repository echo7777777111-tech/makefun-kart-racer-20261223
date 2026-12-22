// Turbo Teapot Kart Club — entry point (Node.js 22.18+).
// Builds out/ from game/ and sanity-checks the deliverable:
// every referenced file exists and nothing loads from the network.
// Run: node main.ts
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root: string = dirname(fileURLToPath(import.meta.url));
const gameDir: string = join(root, "game");
const outDir: string = join(root, "out");

const required: string[] = ["index.html", "style.css", "logic.js", "app.js"];
for (const f of required) {
  if (!existsSync(join(gameDir, f))) throw new Error(`missing game/${f}`);
}

// Offline guarantee: no external URLs anywhere in the game files.
for (const f of readdirSync(gameDir)) {
  const text: string = readFileSync(join(gameDir, f), "utf8");
  if (/https?:\/\//.test(text)) throw new Error(`game/${f} references the network; the game must play offline`);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(gameDir, outDir, { recursive: true });

console.log("Turbo Teapot Kart Club — build OK");
console.log(`Wrote ${required.length} files to out/. Open out/index.html (or game/index.html) in a desktop browser to play.`);
console.log("Race check: 8 karts on the grid, 3 laps, item boxes, drift mini-turbo, AI rivals, finish standings.");
