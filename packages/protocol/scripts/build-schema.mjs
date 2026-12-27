import { writeFileSync } from 'node:fs';
import {
  buildJsonSchema,
  buildMachineJsonSchema,
  buildBundleJsonSchema,
  buildEventJsonSchema,
} from '../dist/validate.js';

const write = (file, schema) =>
  writeFileSync(
    new URL(`../schema/${file}`, import.meta.url),
    `${JSON.stringify(schema, null, 2)}\n`,
  );

write('journey.v0.json', buildJsonSchema());
write('machine.v0.json', buildMachineJsonSchema());
write('bundle.v0.json', buildBundleJsonSchema());
write('event.v1.json', buildEventJsonSchema());
