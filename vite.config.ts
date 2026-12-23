import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Serves `/assets/characters/*` and `/data/equipment/*` (including an auto-generated
 * `/data/equipment/all.json` aggregated from all JSON files in `/data/equipment/`)
 * live from disk during dev & preview, and emits them into `dist/` during production build
 * so dropping a new character or equipment JSON file works immediately on refresh.
 */
function liveExtensibleAssetsPlugin(): Plugin {
  const charSrcDir = path.resolve(__dirname, 'assets/characters');
  const eqSrcDir = path.resolve(__dirname, 'data/equipment');

  const readAllEquipment = () => {
    if (!fs.existsSync(eqSrcDir)) return [];
    const list: unknown[] = [];
    for (const file of fs.readdirSync(eqSrcDir).sort()) {
      if (!file.endsWith('.json') || file === 'all.json') continue;
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(eqSrcDir, file), 'utf-8'));
        if (Array.isArray(raw)) list.push(...raw);
        else if (raw && typeof raw === 'object') list.push(raw);
      } catch {
        // Skip malformed file safely
      }
    }
    return list;
  };

  const middleware = (
    req: { url?: string },
    res: { setHeader: (k: string, v: string) => void; end: (b: Buffer | string) => void },
    next: () => void
  ) => {
    const cleanUrl = (req.url || '').split('?')[0];

    // Live aggregated equipment endpoint
    if (cleanUrl.endsWith('/data/equipment/all.json')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.end(JSON.stringify(readAllEquipment()));
      return;
    }

    // Live character assets
    const prefix = '/assets/characters/';
    const idx = cleanUrl.indexOf(prefix);
    if (idx === -1) return next();

    const relFile = decodeURIComponent(cleanUrl.slice(idx + prefix.length));
    if (!relFile || relFile.includes('..') || relFile.includes('/') || relFile.includes('\\')) {
      return next();
    }

    const fullPath = path.join(charSrcDir, relFile);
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
    name: 'buffgrid-live-extensible-assets',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
    closeBundle() {
      const charDestDir = path.resolve(__dirname, 'dist/assets/characters');
      if (fs.existsSync(charSrcDir)) {
        fs.mkdirSync(charDestDir, { recursive: true });
        for (const file of fs.readdirSync(charSrcDir)) {
          const srcFile = path.join(charSrcDir, file);
          if (fs.statSync(srcFile).isFile()) {
            fs.copyFileSync(srcFile, path.join(charDestDir, file));
          }
        }
      }

      const eqDestDir = path.resolve(__dirname, 'dist/data/equipment');
      if (fs.existsSync(eqSrcDir)) {
        fs.mkdirSync(eqDestDir, { recursive: true });
        for (const file of fs.readdirSync(eqSrcDir)) {
          const srcFile = path.join(eqSrcDir, file);
          if (fs.statSync(srcFile).isFile()) {
            fs.copyFileSync(srcFile, path.join(eqDestDir, file));
          }
        }
        fs.writeFileSync(
          path.join(eqDestDir, 'all.json'),
          JSON.stringify(readAllEquipment()),
          'utf-8'
        );
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), liveExtensibleAssetsPlugin()],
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
