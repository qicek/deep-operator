import { defineConfig } from 'vite';

export default defineConfig({
  // Ścieżki względne: działa i na GitHub Pages, i w aplikacji Android (Capacitor).
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
