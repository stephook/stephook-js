import { stephook } from '@stephook/sdk/browser';

// From the Plausible script on your page.
declare function plausible(name: string, options: { props: Record<string, string> }): void;

// Subscribe before `init`, on every page, so that no run is missed.
stephook.on('run_ended', ({ journeyId, channel, path, goal }) => {
  if (channel === 'test') return;
  plausible('stephook_journey_run', {
    props: { journey_id: journeyId, channel, path, goal },
  });
});

stephook.init({ siteKey: 'us1_abc123' });
