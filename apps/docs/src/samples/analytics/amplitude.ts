import * as amplitude from '@amplitude/analytics-browser';
import { stephook } from '@stephook/sdk/browser';

stephook.init({
  siteKey: 'us1_abc123',
  // Asked again for each event, so the ids are always the current visitor's.
  identify: () =>
    amplitude.getOptOut()
      ? {}
      : {
          sessionId: amplitude.getSessionId(),
          personId: amplitude.getDeviceId(),
        },
});
