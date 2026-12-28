import { stephook } from '@stephook/sdk/browser';
import { AnalyticsBrowser } from '@segment/analytics-next';

// The client your site already has.
const analytics = AnalyticsBrowser.load({ writeKey: 'YOUR_WRITE_KEY' });

// Subscribe before `init`, on every page, so that no run is missed.
stephook.on('run_ended', ({ journeyId, channel, path, goal, ms }) => {
  if (channel === 'test') return;
  void analytics.track('stephook_journey_run', {
    journey_id: journeyId,
    channel,
    path,
    goal,
    duration_ms: ms,
  });
});

stephook.init({ siteKey: 'us1_abc123' });
