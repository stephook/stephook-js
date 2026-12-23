// Writes the intents reference page from the list in `@stephook/protocol`. The page is committed, and
// a test fails when it is out of date.
import { writeFileSync } from 'node:fs';
import { INTENTS_PAGE } from './events-paths.mjs';
import { intentsPage } from './intents.mjs';

writeFileSync(INTENTS_PAGE, await intentsPage(INTENTS_PAGE));
