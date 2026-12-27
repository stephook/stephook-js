import { stephook } from '@stephook/sdk/browser';

/** Your analytics, such as PostHog. */
declare const posthog: { get_session_id(): string; get_distinct_id(): string };

stephook.init({
  siteKey: 'us1_abc123',
  identify: () => ({
    sessionId: posthog.get_session_id(),
    personId: posthog.get_distinct_id(),
  }),
});
