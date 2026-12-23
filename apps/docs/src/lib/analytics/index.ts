import {
  analyticsAllowed,
  analyticsEnvironment,
  analyticsTurnedOff,
  posthogKey,
  turnAnalytics,
} from './config';
import type { Analytics } from './posthog';

// A build can name a key of its own, to try this on a laptop.
const testKey = import.meta.env.PUBLIC_POSTHOG_KEY as string | undefined;
const key = testKey ?? posthogKey;
const environment = analyticsEnvironment(location.hostname) ?? (testKey ? 'local' : undefined);

let analytics: Analytics | undefined;

/** Which pages of the docs help people. Nothing here may get in the way of the page. */
export async function startAnalytics(): Promise<void> {
  if (!key || !environment) return;
  // A laptop has no edge to ask.
  if (environment !== 'local' && !(await analyticsAllowed())) return;
  const off = analyticsTurnedOff();
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-analytics-switch]')) {
    button.textContent = off ? 'Turn on analytics' : 'Turn off analytics';
    button.hidden = false;
    button.addEventListener('click', () => {
      turnAnalytics(off ? 'on' : 'off');
      analytics?.stop();
      location.reload();
    });
  }
  if (off) return;
  const { createAnalytics } = await import('./posthog');
  analytics = createAnalytics(key, environment);
}
