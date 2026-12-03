// Coral Bay Grand Prix (revision) — the hand-in program for the
// best-racing-game bounty (Node 22, standard library only). The game is
// plain static files under game/ (index.html plus ES modules, no library
// and no network request), and the screenshots under screenshots/ are
// real renders of that game in a browser, the first by name being the
// cover — a race shot straddling the chequered finish line. This program
// copies both trees beside this file into the output directory and
// writes output/dossier.json with the vendored make.fun library, so the
// scorer can rebuild the same dossier byte for byte from the same files.
//
// Run it locally the way the grader runs it, with MAKEFUN_OUTPUT_DIR
// standing in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty: the dossier text cap shapes the
// bytes; the rest refuse an entry the scorer would refuse, so this
// program checks them up front and reports every breach at once.
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
const INDEX_HTML_MAX = 1048576;

function copyTree(source, dest) {
  mkdirSync(dest, { recursive: true });
  let files = 0;
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name);
    const to = join(dest, entry.name);
    if (entry.isDirectory()) files += copyTree(from, to);
    else if (entry.isFile()) { copyFileSync(from, to); files += 1; }
    else throw new Error('unsupported entry (not a plain file or directory): ' + relative(REPO_ROOT, from));
  }
  return files;
}

function walkTree(root) {
  const found = [];
  const stack = [''];
  while (stack.length > 0) {
    const rel = stack.pop();
    const dir = rel === '' ? root : join(root, rel);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = rel === '' ? entry.name : rel + '/' + entry.name;
      if (entry.isDirectory()) { found.push({ path, dir: true, bytes: 0 }); stack.push(path); }
      else if (entry.isFile()) found.push({ path, dir: false, bytes: statSync(join(root, path)).size });
      else found.push({ path, dir: false, bytes: 0, special: true });
    }
  }
  return found;
}

function checkEntry() {
  const problems = [];
  const gameDir = join(REPO_ROOT, 'game');
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    problems.push('game/ is missing: the playable game lives under game/, with index.html at its root');
    return problems;
  }
  const gameEntries = walkTree(gameDir);
  const gameFiles = gameEntries.filter((e) => !e.dir);
  if (gameEntries.length > DOSSIER_CAPS.game_max_files) {
    problems.push('game/ holds ' + gameEntries.length + ' files and directories (max ' + DOSSIER_CAPS.game_max_files + ')');
  }
  const gameBytes = gameFiles.reduce((sum, f) => sum + f.bytes, 0);
  if (gameBytes > DOSSIER_CAPS.game_max_bytes) {
    problems.push('game/ files total ' + gameBytes + ' bytes (max ' + DOSSIER_CAPS.game_max_bytes + ')');
  }
  for (const e of gameEntries) {
    if (Buffer.byteLength(e.path) > DOSSIER_CAPS.game_path_max_bytes) problems.push('game/' + e.path + ' has a path over ' + DOSSIER_CAPS.game_path_max_bytes + ' bytes');
    if (e.special) problems.push('game/' + e.path + ' is not a plain file or directory');
  }
  const index = gameFiles.find((f) => f.path === 'index.html');
  if (!index) problems.push('game/index.html is missing: the page a browser opens');
  else if (index.bytes > INDEX_HTML_MAX) problems.push('game/index.html is ' + index.bytes + ' bytes (max ' + INDEX_HTML_MAX + ')');

  const shotsDir = join(REPO_ROOT, 'screenshots');
  if (!existsSync(shotsDir) || !lstatSync(shotsDir).isDirectory()) {
    problems.push('screenshots/ is missing: it holds 3 or 4 PNG or JPEG renders of the game');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length < 3 || shots.length > DOSSIER_CAPS.screenshots.max) {
      problems.push('screenshots/ holds ' + shots.length + ' images (needs 3 or 4)');
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push('screenshots/' + name + ': names use letters, digits and . _ - only');
      const file = join(shotsDir, name);
      const size = statSync(file).size;
      if (size > DOSSIER_CAPS.screenshots.max_bytes) problems.push('screenshots/' + name + ' is ' + size + ' bytes (max ' + DOSSIER_CAPS.screenshots.max_bytes + ')');
      const head = readFileSync(file).subarray(0, 8);
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) problems.push('screenshots/' + name + ' is neither a PNG nor a JPEG');
    }
  }
  return problems;
}

const problems = checkEntry();
if (problems.length > 0) {
  console.error('main.ts: entry refused before copying (' + problems.length + '):');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });
const gameCopied = copyTree(join(REPO_ROOT, 'game'), join(OUT_DIR, 'game'));
const shotsCopied = existsSync(join(REPO_ROOT, 'screenshots'))
  ? copyTree(join(REPO_ROOT, 'screenshots'), join(OUT_DIR, 'screenshots'))
  : 0;

let dossierBytes;
try {
  dossierBytes = buildDossier(OUT_DIR, DOSSIER_CAPS);
} catch (err) {
  if (err instanceof DossierError) {
    console.error('main.ts: no dossier.json written: ' + err.message);
    console.error('main.ts: fix the files above, then run again — the scorer rebuilds the dossier with the same library.');
    process.exit(1);
  }
  throw err;
}
writeFileSync(join(OUT_DIR, 'dossier.json'), dossierBytes);
console.log('Coral Bay Grand Prix (revision) handed in: ' + gameCopied + ' game files, ' + shotsCopied + ' screenshots, dossier.json ' + dossierBytes.length + ' bytes.');
