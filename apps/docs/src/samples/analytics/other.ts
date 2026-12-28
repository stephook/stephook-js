import { stephook } from '@stephook/sdk/browser';

// Stands in for your own analytics client.
declare const analytics: { track(name: string, properties: Record<string, unknown>): void };

// Subscribe before `init`, on every page, so that no run is missed.
stephook.on('run_ended', ({ journeyId, channel, path, goal, ms }) => {
  if (channel === 'test') return;
  analytics.track('stephook_journey_run', {
    journey_id: journeyId,
    channel,
    path,
    goal,
    duration_ms: ms,
  });
});

stephook.init({ siteKey: 'us1_abc123' });
