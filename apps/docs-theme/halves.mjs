/**
 * docs.stephook.com is two builds under one address: this repository's developer docs at `/`, and
 * the dashboard's guides, built with the dashboard, at `/product-teams/`. Each knows itself by
 * Astro's `base`.
 */
export const developers = { label: 'Developers', base: '/' };
export const product = { label: 'Product', base: '/product-teams/' };
export const halves = [developers, product];

/** The half a build with this Astro `base`, or a page at this path, belongs to. */
export const halfOf = (path) => (`${path}/`.startsWith(product.base) ? product : developers);
