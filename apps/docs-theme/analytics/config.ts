/**
 * The PostHog project's key. It is public: it can only send events. While it
 * is empty nothing is loaded, sent or stored.
 */
export const posthogKey = 'phc_BCny4fNRzzicURtTxYXfHbbzEo6h7uxW6rGx52oEmA65';

/** PostHog, through our own distributions. */
export const posthogPath = '/ph';

/** Every event says where it is from. Anywhere else, a laptop included, sends nothing. */
export function analyticsEnvironment(hostname: string): 'production' | 'staging' | undefined {
  if (/^([a-z-]+\.)?staging\.stephook\.com$/.test(hostname)) return 'staging';
  if (/^((www|docs|app)\.)?stephook\.com$/.test(hostname)) return 'production';
  return undefined;
}

/**
 * Whether this visitor may be counted at all. Not in the
 * EEA, the United Kingdom, Switzerland or Quebec, not where we can't tell, and
 * not in a browser that sends Global Privacy Control. That is why there is no
 * cookie banner: the edge answers from the visitor's place.
 */
export async function analyticsAllowed(): Promise<boolean> {
  if ((navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl) return false;
  try {
    const response = await fetch('/analytics-region.json');
    return response.ok && ((await response.json()) as { allowed?: unknown }).allowed === true;
  } catch {
    return false;
  }
}

const choice = 'stephook_analytics';

/** Whether the visitor turned analytics off, here or on another of our sites. */
export const analyticsTurnedOff = (): boolean =>
  document.cookie.split('; ').includes(`${choice}=off`);

/** Remembers it for a year, on every site of ours. */
export function turnAnalytics(to: 'on' | 'off'): void {
  const everywhere = analyticsEnvironment(location.hostname) ? '; domain=stephook.com; secure' : '';
  const age = to === 'off' ? 60 * 60 * 24 * 365 : 0;
  document.cookie = `${choice}=off; path=/; samesite=lax; max-age=${age}${everywhere}`;
}
