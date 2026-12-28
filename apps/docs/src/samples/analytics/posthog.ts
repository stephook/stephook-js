import { stephook } from '@stephook/sdk/browser';
import posthog from 'posthog-js';

stephook.init({
  siteKey: 'us1_abc123',
  // Asked again for each event, so the ids are always the current visitor's.
  identify: () =>
    posthog.has_opted_out_capturing()
      ? {}
      : {
          sessionId: posthog.get_session_id(),
          personId: posthog.get_distinct_id(),
        },
});
