import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: { include: ['@stephook/sdk/browser', '@stephook/sdk/dev'] },
});
