import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the built files also load from file:// (desktop) and from a GitHub Pages sub-path.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      'blake3-wasm/browser.js': fileURLToPath(new URL('./src/vendor/blake3-stub.js', import.meta.url)),
    },
  },
  optimizeDeps: { exclude: ['@siglum/engine'] },
  worker: { format: 'es' },
  build: {
    rollupOptions: {
      output: {
        // Emit .mjs assets (the pdf.js worker) as .js: some static hosts don't serve .mjs as JavaScript.
        assetFileNames: (info) =>
          (info.names?.[0] ?? '').endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    // `npm run dev` + `npm run server` together: the dev page reaches the compile server same-origin.
    proxy: { '/api': 'http://localhost:8080' },
  },
});
