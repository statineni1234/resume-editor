import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the built files also load from file:// inside the Electron desktop app.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: true, port: 5173 },
});
