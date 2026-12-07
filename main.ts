// Lantern Yard Soccer — the hand-in program (Node 22, standard library only).
//
// The game itself is plain static files under game/: an index.html that opens
// in desktop Chrome and plays offline, with the match, the AI, the renderer
// and the sound each in their own module under game/src/. This program's job
// is only to hand that game in: it copies game/ and screenshots/ from beside
// this file into /output and writes /output/dossier.json, the summary the
// judge reads, using buildDossier from the kit's vendored library
// (vendor/makefun-game.ts, unchanged).
//
// Run it locally to check the hand-in before submitting:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output; the grader
// runs the same file twice and requires both runs to write identical bytes,
// which holds because the inputs are fixed files and buildDossier is
// deterministic over them.
//
// Serve the game locally while building it with `node serve.ts`, then open
// http://localhost:8080 — the screenshots in screenshots/ were staged with
// the game's own ?shot= scenes and captured in headless Chromium, so every
// frame is a real render of the game's code.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, from the kit's reference/gate.json: the dossier's
// text budget shapes the bytes, and the rest refuse an entry the scorer
// would refuse — too many screenshots or one over 256 KiB, too many files in
// game/ or too many bytes, a path over 1,000 bytes, a missing index.html.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// A quick pre-flight of the entry's shape, so a local run names the problem
// in plain words instead of failing silently inside buildDossier.
const problems = preflight(out, caps);
if (problems.length > 0) {
  console.error(`main.ts: the entry is not ready (${problems.length} problem${problems.length === 1 ? '' : 's'}):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exitCode = 1;
} else {
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    console.log('main.ts: wrote /output/dossier.json for Lantern Yard Soccer');
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  }
}

// ---- pre-flight: the shape of a hand-in, checked before the dossier ----

/** Every plain-words problem with the copied entry, or [] when it is ready. */
function preflight(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const fmt = (n: number): string => n.toLocaleString('en-US');

  // game/: plain files and directories only, within the file and byte caps,
  // no path over the limit, and an index.html at the root under 1 MiB.
  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    found.push('game/ is missing or not a directory (it holds the static game, its index.html at its root)');
    return found;
  }
  let entries = 0;
  let bytes = 0;
  const walk = (path: string, rel: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      entries += 1;
      if (Buffer.byteLength(childRel) > (caps.game_path_max_bytes ?? 1000)) {
        found.push(`game/${childRel} is a path of ${fmt(Buffer.byteLength(childRel))} bytes (max ${fmt(caps.game_path_max_bytes ?? 1000)})`);
      }
      const child = join(path, entry.name);
      if (entry.isDirectory()) walk(child, childRel);
      else if (entry.isFile()) bytes += lstatSync(child).size;
      else found.push(`game/${childRel} is a symbolic link or special file (game/ holds plain files and directories only)`);
    }
  };
  walk(gameDir, '');
  if (entries > (caps.game_max_files ?? 993)) {
    found.push(`game/ has ${fmt(entries)} files and directories (max ${fmt(caps.game_max_files ?? 993)})`);
  }
  if (bytes > (caps.game_max_bytes ?? 50331648)) {
    found.push(`game/'s files come to ${fmt(bytes)} bytes (max ${fmt(caps.game_max_bytes ?? 50331648)})`);
  }
  const index = join(gameDir, 'index.html');
  if (!existsSync(index)) found.push('game/index.html is missing (the page a browser opens, at game/\'s root)');
  else if (lstatSync(index).size > 1048576) found.push(`game/index.html is ${fmt(lstatSync(index).size)} bytes (max 1,048,576)`);

  // screenshots/: 3 or 4 images, each a whole PNG or JPEG under 256 KiB.
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir) || !lstatSync(shotsDir).isDirectory()) {
    found.push('screenshots/ is missing or not a directory (it holds the game\'s screenshots, the first by name the cover)');
    return found;
  }
  const shots = readdirSync(shotsDir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length < 3) found.push(`screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'} (at least 3)`);
  if (shots.length > 4) found.push(`screenshots/ holds ${shots.length} images (max 4): ${shots.join(', ')}`);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    if (lstatSync(path).size > 262144) {
      found.push(`screenshots/${name} is ${fmt(lstatSync(path).size)} bytes (max 262,144)`);
    }
    const head = readFileSync(path).subarray(0, 8);
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) found.push(`screenshots/${name} is neither a PNG nor a JPEG`);
  }
  return found;
}
