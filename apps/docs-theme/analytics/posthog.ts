import posthog from 'posthog-js/dist/module.slim.no-external';
import { posthogPath } from './config';

/** What the docs tell PostHog. `stop` sends nothing more and removes what PostHog stored. */
export interface Analytics {
  stop(): void;
}

/** A link to a journey can carry its answers after the `#`, so no address keeps that part. */
const withoutFragment = (value: unknown) =>
  typeof value === 'string' && /^https?:/.test(value) ? value.replace(/#.*$/s, '') : value;
const clean = (properties: Record<string, unknown> = {}) =>
  Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [key, withoutFragment(value)]),
  );

/**
 * PostHog for the docs: page views, and nothing it would collect by itself.
 */
export function createAnalytics(key: string, environment: string): Analytics {
  let stopped = false;
  posthog.init(key, {
    api_host: `${location.origin}${posthogPath}`,
    ui_host: 'https://us.posthog.com',
    capture_pageview: true,
    capture_pageleave: true,
    autocapture: false,
    rageclick: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
    capture_exceptions: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_external_dependency_loading: true,
    advanced_disable_flags: true,
    before_send: (event) =>
      event && !stopped
        ? {
            ...event,
            properties: { ...clean(event.properties), environment, surface: 'docs' },
            ...(event.$set && { $set: clean(event.$set) }),
            ...(event.$set_once && { $set_once: clean(event.$set_once) }),
          }
        : null,
  });
  return {
    stop() {
      stopped = true;
      posthog.set_config({ disable_persistence: true });
    },
  };
}
