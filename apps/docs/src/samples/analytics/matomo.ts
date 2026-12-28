import { stephook } from '@stephook/sdk/browser';

// From the Matomo code on your page.
declare const _paq: unknown[][];

// Subscribe before `init`, on every page, so that no run is missed.
stephook.on('run_ended', ({ journeyId, channel, path, ms }) => {
  if (channel === 'test') return;
  // Category, action, name and value. The value is the seconds the run took.
  _paq.push(['trackEvent', 'StepHook', `${journeyId}: ${path}`, channel, Math.round(ms / 1000)]);
});

stephook.init({ siteKey: 'us1_abc123' });
