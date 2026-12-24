// Packages the store build for sharing: `npm run package`.
// Produces release/freemium-chess-com-v<version>/ (an unpacked folder for "Load unpacked")
// and release/freemium-chess-com-v<version>.zip (the same files, for sharing or Web Store upload).
// Run after `npm run build:store`; the npm script does both.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
if (fs.existsSync(path.join(dist, 'playground.html'))) {
  throw new Error('dist/ is a developer build (it has playground.html). Run `npm run build:store` first.');
}

const isFullBuild = process.argv.includes('--full');
const name = `freemium-chess-com-v${manifest.version}${isFullBuild ? '-full' : ''}`;
const releaseDir = path.join(root, 'release');
const outDir = path.join(releaseDir, name);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.cpSync(dist, outDir, { recursive: true });

// Third-party licences that must travel with the bundled code.
const licenses = path.join(outDir, 'LICENSES');
fs.mkdirSync(licenses);
const copy = (from, to) => fs.copyFileSync(path.join(root, from), path.join(licenses, to));
copy('node_modules/stockfish/Copying.txt', 'Stockfish-GPL-3.0.txt');
copy('node_modules/chess.js/LICENSE', 'chess.js-LICENSE.txt');
copy('node_modules/react/LICENSE', 'React-LICENSE.txt');
fs.writeFileSync(
  path.join(licenses, 'NOTICE.txt'),
  `Freemium for Chess.com ${manifest.version}

Bundled third-party software and assets:
- Stockfish 19 (${isFullBuild ? 'Full NNUE + Lite fallback' : 'lite'}, WebAssembly build from the "stockfish" npm package), GPL-3.0.
  Licence: Stockfish-GPL-3.0.txt. Source: https://github.com/official-stockfish/Stockfish
  and https://github.com/nmrugg/stockfish.js (WebAssembly build).
- chess.js, BSD-2-Clause. Licence: chess.js-LICENSE.txt.
- React and React DOM, MIT. Licence: React-LICENSE.txt.
- Fallback chess pieces derived from the "cburnett" set by Colin M.L. Burnett,
  CC BY-SA 3.0 / GPLv2+ (https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces).
- Puzzles: a selection from the Lichess puzzle database, CC0 (https://database.lichess.org/#puzzles).
- Coach mascot sprites: original artwork made for Freemium.

No Chess.com assets are bundled. At runtime the extension loads the page's own board and
pieces (or the standard Chess.com pieces) and Chess.com's own sounds from their servers.
`,
);

fs.writeFileSync(
  path.join(outDir, 'INSTALL.txt'),
  `Installing Freemium for Chess.com (Chrome, Brave, Edge, Opera and other Chromium browsers)

1. Unzip this file somewhere permanent, e.g. Documents\\Freemium. Don't delete the folder
   afterwards: the browser loads the extension from it.
2. Open the extensions page: chrome://extensions (Brave: brave://extensions, Edge: edge://extensions).
3. Turn on "Developer mode" (top right).
4. Click "Load unpacked" and choose the unzipped folder (the one containing manifest.json).
5. Open a finished game on chess.com and click "Free Review" under the Game Review button.
6. For puzzles, open chess.com/puzzles and click the blue "Free Puzzles" button.
7. Insights and Openings are in Chess.com's menu on the left.

To update: replace the folder's contents with the new version, then click the reload arrow
on the extension's card, and refresh chess.com. The card should now say ${manifest.version}.
`,
);

// Minimal zip writer (deflate + CRC-32 from node:zlib), so packaging needs no dependencies.
function zipDirectory(dir, zipPath) {
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(dir);
  files.sort();

  const chunks = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  for (const file of files) {
    const nameBuf = Buffer.from(path.relative(dir, file).split(path.sep).join('/'), 'utf8');
    const data = fs.readFileSync(file);
    const crc = zlib.crc32(data);
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const stored = deflated.length >= data.length;
    const body = stored ? data : deflated;
    const method = stored ? 0 : 8;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, body);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(method, 10);
    cen.writeUInt16LE(dosTime, 12);
    cen.writeUInt16LE(dosDate, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(body.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += local.length + nameBuf.length + body.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  fs.writeFileSync(zipPath, Buffer.concat([...chunks, centralBuf, end]));
  return files.length;
}

const zipPath = path.join(releaseDir, `${name}.zip`);
const count = zipDirectory(outDir, zipPath);
const kb = Math.round(fs.statSync(zipPath).size / 1024);
console.log(`Packaged ${count} files -> ${path.relative(root, zipPath)} (${kb} KB)`);
console.log(`Unpacked folder -> ${path.relative(root, outDir)}`);
