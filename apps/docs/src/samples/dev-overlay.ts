import { stephook } from '@stephook/sdk/browser';

// `debug` only in development: in production it loads checks nobody reads.
stephook.init({ siteKey: 'us1_abc123', debug: import.meta.env.DEV });

// Only in development: a production build never imports the overlay.
if (import.meta.env.DEV) {
  const { overlay } = await import('@stephook/sdk/dev');
  overlay(stephook);
}
