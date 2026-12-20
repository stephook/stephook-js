import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { cliReferencePage } from '../scripts/cli-reference.mjs';
import { CLI_REFERENCE, CLI_REFERENCE_PAGE } from '../scripts/events-paths.mjs';

const { reference } = await import(/* @vite-ignore */ CLI_REFERENCE);
const page = readFileSync(CLI_REFERENCE_PAGE, 'utf8');

test('the CLI reference is the one generated from the command definitions (run `pnpm --filter @stephook/docs cli-reference`)', async () => {
  expect(page).toBe(await cliReferencePage(reference, CLI_REFERENCE_PAGE));
});

test('the CLI reference has a section for every command, and every flag of it', () => {
  for (const [name, command] of Object.entries(reference.commands) as [
    string,
    { options?: Record<string, { description: string }> },
  ][]) {
    expect(page).toContain(`## \`${name}\`\n`);
    for (const [flag, option] of Object.entries(command.options ?? {})) {
      expect(page).toContain(`\`--${flag}\``);
      expect(option.description.length).toBeGreaterThan(0);
    }
  }
});

test('the CLI reference lists every check and every environment variable', () => {
  for (const id of Object.keys(reference.checks)) expect(page).toContain(`\`${id}\``);
  for (const { name } of reference.environment) expect(page).toContain(`\`${name}\``);
});

test('the CLI reference names no command that does not exist', () => {
  const commands = Object.keys(reference.commands);
  for (const gone of ['push', 'scenario', 'bundle', 'publish', 'rollback', 'kill']) {
    expect(commands).not.toContain(gone);
    expect(page).not.toMatch(new RegExp(`^## \`${gone}\``, 'm'));
    expect(page).not.toMatch(new RegExp(`stephook ${gone}\\b`));
  }
});
