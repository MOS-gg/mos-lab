import { defineConfig } from 'vite';
import { handleApi } from './api.mjs';

export default defineConfig({
  plugins: [{
    name: 'local-json-api',
    configureServer(server) { server.middlewares.use(handleApi); },
    configurePreviewServer(server) { server.middlewares.use(handleApi); },
  }],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, fs: { deny: ['.env', '.env.*', '*.xlsx', '**/data/**', '**/.git/**'] } },
});
