// Writes the guided setup's text, as the CLI's MCP server gives it, to the file the docs show for
// copying. The file is committed, and a test fails when it is out of date. The CLI must be built
// first (`pnpm --filter @stephook/cli build`).
import { writeFileSync } from 'node:fs';
import { CLI_REFERENCE, SETUP_PROMPT_SAMPLE } from './events-paths.mjs';

const { SETUP_GUIDE } = await import(CLI_REFERENCE);
writeFileSync(SETUP_PROMPT_SAMPLE, SETUP_GUIDE);
