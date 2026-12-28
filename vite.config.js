import { defineConfig } from 'vite';
import { handleApi } from './api.mjs';
import { readFileSync } from 'node:fs';
import { migrateState } from './src/schema.js';

export default defineConfig(({ mode }) => ({
  base: mode === 'pages' ? './' : '/',
  build: { outDir: mode === 'pages' ? 'dist-pages' : 'dist' },
  plugins: [{
    name: 'published-defaults',
    resolveId(id) { if (id === 'virtual:mos-defaults') return '\0mos-defaults'; },
    load(id) {
      if (id === '\0mos-defaults') return `export default ${JSON.stringify(migrateState(JSON.parse(readFileSync(new URL('./data/defaults.json', import.meta.url), 'utf8'))))};`;
    },
  }, ...(mode === 'pages' ? [] : [{
    name: 'local-json-api',
    configureServer(server) { server.middlewares.use(handleApi); },
    configurePreviewServer(server) { server.middlewares.use(handleApi); },
  }])],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, fs: { deny: ['.env', '.env.*', '*.xlsx', '**/data/**', '**/.git/**'] } },
}));
