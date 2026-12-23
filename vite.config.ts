import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Serves `/assets/characters/*` live from the project root in dev & preview
 * (no rebuild needed when editing manifest.json or adding SVGs) and copies
 * them into `dist/assets/characters/` during production builds.
 */
function liveCharacterAssetsPlugin(): Plugin {
  const srcDir = path.resolve(__dirname, 'assets/characters');

  const middleware = (req: { url?: string }, res: { setHeader: (k: string, v: string) => void; end: (b: Buffer) => void }, next: () => void) => {
    const cleanUrl = (req.url || '').split('?')[0];
    const prefix = '/assets/characters/';
    const idx = cleanUrl.indexOf(prefix);
    if (idx === -1) return next();

    const relFile = decodeURIComponent(cleanUrl.slice(idx + prefix.length));
    if (!relFile || relFile.includes('..') || relFile.includes('/') || relFile.includes('\\')) {
      return next();
    }

    const fullPath = path.join(srcDir, relFile);
    if (!fs.existsSync(fullPath)) return next();

    const ext = path.extname(fullPath).toLowerCase();
    const mime =
      ext === '.json'
        ? 'application/json; charset=utf-8'
        : ext === '.svg'
          ? 'image/svg+xml; charset=utf-8'
          : 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.end(fs.readFileSync(fullPath));
  };

  return {
    name: 'buffgrid-live-character-assets',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
    closeBundle() {
      const destDir = path.resolve(__dirname, 'dist/assets/characters');
      if (!fs.existsSync(srcDir)) return;
      fs.mkdirSync(destDir, { recursive: true });
      for (const file of fs.readdirSync(srcDir)) {
        const srcFile = path.join(srcDir, file);
        if (fs.statSync(srcFile).isFile()) {
          fs.copyFileSync(srcFile, path.join(destDir, file));
        }
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), liveCharacterAssetsPlugin()],
  base: mode === 'production' ? './' : '/',
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'lucide-react'],
        },
      },
    },
  },
}));
