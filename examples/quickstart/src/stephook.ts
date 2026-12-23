import { stephook } from '@stephook/sdk/browser';
import config from '../stephook.config';

stephook.init({ siteKey: config.siteKey, debug: import.meta.env.DEV });

// Only in development: a production build leaves the overlay out.
if (import.meta.env.DEV) {
  const { overlay } = await import('@stephook/sdk/dev');
  overlay(stephook);
}
