// vite.config.ts: load both entry points up front, so the first page load doesn't stop on an
// outdated dependency.
export default {
  optimizeDeps: { include: ['@stephook/sdk/browser', '@stephook/sdk/dev'] },
};
