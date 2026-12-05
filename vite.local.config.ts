import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
export default defineConfig({
  root: 'src/client',
  define: { __LOCAL_PREVIEW__: 'true' },
  plugins: [react(), tailwind()],
  server: { host: '127.0.0.1' },
  build: {
    outDir: resolve('dist-local'),
    emptyOutDir: true,
    rollupOptions: { input: resolve('src/client/game.html') },
  },
});
