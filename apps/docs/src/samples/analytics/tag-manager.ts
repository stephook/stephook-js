import { stephook } from '@stephook/sdk/browser';

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

// Subscribe before `init`, on every page, so that no run is missed.
stephook.on('run_ended', ({ journeyId, channel, path, goal, ms }) => {
  if (channel === 'test') return;
  (window.dataLayer ??= []).push({
    event: 'stephook_journey_run',
    journey_id: journeyId,
    channel,
    path,
    goal,
    duration_ms: ms,
  });
});

stephook.init({ siteKey: 'us1_abc123' });
