export function linksToOtherHalf(dist: string, base: string): Map<string, string[]>;
export function brokenLinks(
  links: Map<string, string[]>,
  origin: string,
  request?: (url: URL) => Promise<Response>,
): Promise<string[]>;
