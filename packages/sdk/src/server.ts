import { createServer, type StephookServer } from './server/create';

export type { ServerInitOptions, StephookServer } from './server/create';

/** The SDK for a company's own server: `@stephook/sdk/server`. */
export const stephook: StephookServer = createServer();
