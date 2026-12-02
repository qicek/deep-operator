import { defineConfig } from 'vite';

export default defineConfig({
  base: '/deep-operator/',
  build: { chunkSizeWarningLimit: 2000 },
});
