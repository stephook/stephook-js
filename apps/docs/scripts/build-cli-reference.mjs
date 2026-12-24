// Writes the CLI reference page from the CLI's command definitions. The page is committed, and a
// test fails when it is out of date. The CLI must be built first (`pnpm --filter @stephook/cli build`).
import { writeFileSync } from 'node:fs';
import { cliReferencePage } from './cli-reference.mjs';
import { CLI_REFERENCE, CLI_REFERENCE_PAGE } from './events-paths.mjs';

const { reference } = await import(CLI_REFERENCE);
writeFileSync(CLI_REFERENCE_PAGE, await cliReferencePage(reference, CLI_REFERENCE_PAGE));
