import { brief } from '@stephook/sdk/server';
import { defineConfig, type Plugin } from 'vite';
import config from './stephook.config.ts';

/** Serves your briefs at /steps/<name> while you develop, from what `stephook dev` serves. */
const briefs: Plugin = {
  name: 'briefs',
  configureServer({ middlewares }) {
    middlewares.use('/steps', async (incoming, outgoing) => {
      const request = new Request(`http://${incoming.headers.host}${incoming.originalUrl}`);
      const response = await brief(request, {
        siteKey: config.siteKey,
        prefix: '/steps',
        endpoint: 'http://localhost:4319',
      });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    });
  },
};

export default defineConfig({
  plugins: [briefs],
  optimizeDeps: { include: ['@stephook/sdk/browser', '@stephook/sdk/dev'] },
});
