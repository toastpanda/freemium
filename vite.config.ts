import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// Set by `npm run build:store` (scripts/build.mjs --store): drop the developer playground page.
const storeBuild = process.env.VITE_OPENREVIEW_STORE === '1';

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        background: path.resolve(import.meta.dirname, 'src/background/index.ts'),
        offscreen: path.resolve(import.meta.dirname, 'offscreen.html'),
        popup: path.resolve(import.meta.dirname, 'popup.html'),
        ...(storeBuild ? {} : { playground: path.resolve(import.meta.dirname, 'playground.html') }),
      },
      output: {
        entryFileNames: (chunk) => {
          if (chunk.name === 'background') return 'background/index.js';
          return 'assets/[name]-[hash].js';
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: {
    open: '/playground.html',
    port: 5173,
  },
});
