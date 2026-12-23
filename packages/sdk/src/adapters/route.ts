/** How often to look at the address in a browser that doesn't say when it changes, in ms. */
const POLL = 250;

/** The part of the browser's Navigation API this uses. */
const navigation = () => (globalThis as { navigation?: EventTarget }).navigation;

/**
 * Calls `listener` after the page's address changes without a page load, as a client-side router
 * changes it. It only listens: the page's `history` stays as it is.
 */
export function onRoute(listener: () => void): () => void {
  const api = navigation();
  if (api) {
    api.addEventListener('currententrychange', listener);
    return () => api.removeEventListener('currententrychange', listener);
  }
  // Older browsers tell nobody of a `pushState`.
  let { href } = location;
  const timer = setInterval(() => {
    if (location.href === href) return;
    ({ href } = location);
    listener();
  }, POLL);
  return () => clearInterval(timer);
}
