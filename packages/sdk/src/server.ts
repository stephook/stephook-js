import { createServer, type StephookServer } from './server/create';

export type { ServerInitOptions, StephookServer, TraceOptions } from './server/create';
export type { PromptOptions, PromptValue } from './server/prompt';

/** The SDK for a company's own server: `@stephook/sdk/server`. */
export const stephook: StephookServer = createServer();
