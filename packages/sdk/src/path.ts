/** Whether a path is the page a journey names: `*` stands for one segment, a last `/` counts for nothing. */
export function isPath(pattern: string, path: string): boolean {
  const trim = (each: string) => each.replace(/\/+$/, '');
  // As the address bar has it: a journey may write `/réservation`, and the browser `/r%C3%A9servation`.
  const source = trim(new URL(`http://a${pattern}`).pathname)
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '[^/]+');
  return new RegExp(`^${source}$`).test(trim(path));
}

/**
 * Whether the visitor is on the page a journey names. On a site that routes with `#`, the page is
 * the route inside the hash. At its root the path may name the page too, as such a site puts the
 * root there by itself.
 */
export function isAt(pattern: string): boolean {
  const route = location.hash.slice(1).split('?')[0]!;
  const isRouted = route.startsWith('/');
  return (
    (isRouted && isPath(pattern, route)) ||
    ((!isRouted || route === '/') && isPath(pattern, location.pathname))
  );
}
