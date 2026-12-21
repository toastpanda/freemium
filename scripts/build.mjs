import { build } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// `--store` produces a Chrome Web Store build without the developer playground page.
// Vite exposes VITE_* process env vars to the bundles as import.meta.env.VITE_*.
const storeBuild = process.argv.includes('--store');
if (storeBuild) {
  process.env.VITE_OPENREVIEW_STORE = '1';
  console.log('Store build: excluding playground.html');
}

console.log('Building OpenReview extension pages & service worker...');
await build({
  configFile: path.join(rootDir, 'vite.config.ts'),
  mode: 'production',
});

console.log('Building OpenReview content script (IIFE)...');
await build({
  configFile: path.join(rootDir, 'vite.content.config.ts'),
  mode: 'production',
});

console.log('OpenReview build complete -> dist/');
