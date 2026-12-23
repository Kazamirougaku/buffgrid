import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Serves `/assets/characters/*`, `/assets/exercises/*`, and `/data/equipment/all.json`
 * live from the project root FIRST (unshift before built-in static middleware) during
 * dev & preview, and emits them into `dist/` during production builds.
 */
function liveExtensibleAssetsPlugin(): Plugin {
  const charSrcDir = path.resolve(__dirname, 'assets/characters');
  const exMediaSrcDir = path.resolve(__dirname, 'assets/exercises');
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

  const getMime = (filePath: string) => {
    const ext = path.extname(filePath).toLowerCase();
    const map: Record<string, string> = {
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml; charset=utf-8',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.mp4': 'video/mp4',
    };
    return map[ext] ?? 'application/octet-stream';
  };

  const serveFileFromDir = (
    dir: string,
    prefix: string,
    cleanUrl: string,
    res: { setHeader: (k: string, v: string) => void; end: (b: Buffer | string) => void }
  ): boolean => {
    const idx = cleanUrl.indexOf(prefix);
    if (idx === -1) return false;
    const relFile = decodeURIComponent(cleanUrl.slice(idx + prefix.length));
    if (!relFile || relFile.includes('..') || relFile.includes('/') || relFile.includes('\\')) {
      return false;
    }
    const fullPath = path.join(dir, relFile);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return false;
    res.setHeader('Content-Type', getMime(fullPath));
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.end(fs.readFileSync(fullPath));
    return true;
  };

  const middleware = (
    req: { url?: string },
    res: { setHeader: (k: string, v: string) => void; end: (b: Buffer | string) => void },
    next: () => void
  ) => {
    const cleanUrl = (req.url || '').split('?')[0];

    if (cleanUrl.endsWith('/data/equipment/all.json')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.end(JSON.stringify(readAllEquipment()));
      return;
    }

    if (serveFileFromDir(charSrcDir, '/assets/characters/', cleanUrl, res)) return;
    if (serveFileFromDir(exMediaSrcDir, '/assets/exercises/', cleanUrl, res)) return;

    next();
  };

  const copyDirFiles = (src: string, dest: string) => {
    if (!fs.existsSync(src)) return;
    fs.mkdirSync(dest, { recursive: true });
    for (const file of fs.readdirSync(src)) {
      const srcFile = path.join(src, file);
      if (fs.statSync(srcFile).isFile()) {
        fs.copyFileSync(srcFile, path.join(dest, file));
      }
    }
  };

  return {
    name: 'buffgrid-live-extensible-assets',
    configureServer(server) {
      server.middlewares.stack.unshift({ route: '', handle: middleware });
    },
    configurePreviewServer(server) {
      server.middlewares.stack.unshift({ route: '', handle: middleware });
    },
    closeBundle() {
      copyDirFiles(charSrcDir, path.resolve(__dirname, 'dist/assets/characters'));
      copyDirFiles(exMediaSrcDir, path.resolve(__dirname, 'dist/assets/exercises'));
      const eqDestDir = path.resolve(__dirname, 'dist/data/equipment');
      if (fs.existsSync(eqSrcDir)) {
        copyDirFiles(eqSrcDir, eqDestDir);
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
