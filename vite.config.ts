import { cp } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Ship data/ (written by the daily scrape) next to the built site as /data/*.json. */
function copyData(): Plugin {
  let outDir = 'dist';
  return {
    name: 'copy-data',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    async closeBundle() {
      await cp(path.resolve(import.meta.dirname, 'data'), path.resolve(outDir, 'data'), { recursive: true });
    },
  };
}

export default defineConfig({
  // Relative asset URLs so the site works under a sub-path (GitHub Pages: /seattle-movies/).
  base: './',
  publicDir: false,
  plugins: [copyData()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
});
