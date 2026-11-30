import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // /api goes to `npm start` (server/server.mjs) when it runs locally on 8080.
  server: { port: 5176, strictPort: true, proxy: { '/api': 'http://localhost:8080' } },
  // One bundle is fine for a desktop app loaded from disk.
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  test: { globals: true, environment: 'node' },
});
