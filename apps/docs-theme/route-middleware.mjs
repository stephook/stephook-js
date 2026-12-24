import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

/** The logo leads to the docs' front page from both halves. */
export const onRequest = defineRouteMiddleware(({ locals }) => {
  locals.starlightRoute.siteTitleHref = '/';
});
