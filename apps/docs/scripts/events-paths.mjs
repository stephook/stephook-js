import { fileURLToPath } from 'node:url';

/** The published event format, and the page written from it. */
export const EVENT_FORMAT = fileURLToPath(
  new URL('../../../packages/protocol/schema/event.v1.json', import.meta.url),
);
export const EVENTS_PAGE = fileURLToPath(
  new URL('../src/content/docs/reference/events.md', import.meta.url),
);

/** The published journey format, and the page written from it. */
export const JOURNEY_FORMAT = fileURLToPath(
  new URL('../../../packages/protocol/schema/journey.v0.json', import.meta.url),
);
export const JOURNEY_FORMAT_PAGE = fileURLToPath(
  new URL('../src/content/docs/reference/journey-format.md', import.meta.url),
);

/** The page written from the intent list. */
export const INTENTS_PAGE = fileURLToPath(
  new URL('../src/content/docs/reference/intents.md', import.meta.url),
);

/** The CLI's command definitions (built), and the reference page written from them. */
export const CLI_REFERENCE = new URL('../../../packages/cli/dist/reference.js', import.meta.url)
  .href;
export const CLI_REFERENCE_PAGE = fileURLToPath(
  new URL('../src/content/docs/cli/reference.md', import.meta.url),
);

/** The guided setup's text (from the built CLI), and the copy of it the docs offer to copy. */
export const SETUP_PROMPT_SAMPLE = fileURLToPath(
  new URL('../src/samples/setup-prompt.md', import.meta.url),
);
