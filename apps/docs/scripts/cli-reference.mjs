// Turns the CLI's command definitions into the CLI reference page. The page says nothing the
// definitions do not: change a command or a flag in `packages/cli/src/definitions.ts`, then run
// `pnpm --filter @stephook/docs cli-reference`.
import { format, resolveConfig } from 'prettier';

const code = (value) => `\`${value}\``;
const cell = (text) => String(text).replaceAll('|', '\\|');

function flagTable(options) {
  const rows = Object.entries(options).map(([name, option]) => {
    const flag = [`--${name}`, option.short && `-${option.short}`].filter(Boolean).map(code);
    const takes = option.type === 'string' ? code(`<${option.value ?? 'value'}>`) : 'No value';
    return `| ${flag.join(', ')} | ${cell(takes)} | ${cell(option.description)} |`;
  });
  return ['| Flag | Takes | What it does |', '| ---- | ----- | ------------ |', ...rows].join('\n');
}

function commandSection(name, command) {
  const parts = [`## ${code(name)}`, '', command.description, '', '```sh', command.usage, '```'];
  if (command.arguments) {
    parts.push('', ...command.arguments.map((each) => `- ${code(each.name)}: ${each.description}`));
  }
  if (command.options) parts.push('', flagTable(command.options));
  const { reads, writes, network } = command.touches;
  parts.push(
    '',
    '| Reads | Writes | Network |',
    '| ----- | ------ | ------- |',
    `| ${cell(reads)} | ${cell(writes)} | ${cell(network)} |`,
  );
  return parts.join('\n');
}

/** The CLI reference page for these definitions, laid out as the repository's other pages are. */
export async function cliReferencePage(reference, file) {
  const options = await resolveConfig(file);
  return format(page(reference), { ...options, filepath: file });
}

function page({ commands, exitCodes, environment, checks }) {
  const names = Object.keys(commands);
  const overview = names
    .map((name) => `| [${code(name)}](#${name}) | ${cell(commands[name].summary)}. |`)
    .join('\n');
  const rules = Object.entries(checks)
    .map(([id, check]) => `| ${code(id)} | ${check.level} | ${cell(check.summary)} |`)
    .join('\n');

  return `---
title: CLI reference
description: Every command, flag and exit code of the stephook command line.
sidebar:
  order: 9
---

<!-- Generated from the command definitions by scripts/build-cli-reference.mjs. Do not edit this page by hand. -->

This page lists every command of the \`stephook\` command line. For a walk through them, start at the
[overview](/cli/).

Three things hold for every command:

- No command publishes, switches a journey on or changes one that was published. A draft goes to
  StepHook switched off, and a person reviews it in the dashboard.
- In your project, only \`stephook.config.ts\` is ever written. Drafts and pulled journeys are kept
  [in your home folder](/cli/drafts/#where-drafts-are-kept), unless you name a file with \`--out\`.
- \`register\` reports the marker keys in your repository to StepHook as elements, and nothing else
  about your code.

Every command takes \`--help\` (\`-h\`). \`stephook --version\` prints the version.

| Command | What it does |
| ------- | ------------ |
${overview}

${names.map((name) => commandSection(name, commands[name])).join('\n\n')}

## Check rules

Each check has an id and a level. A level of \`error\` makes \`check\` exit with 1. Change a level, or
turn a check \`off\`, under \`checks\` in \`stephook.config.ts\`.

| Check | Level | Finds |
| ----- | ----- | ----- |
${rules}

## Exit codes

| Code | Meaning |
| ---- | ------- |
${exitCodes.map((each) => `| ${each.code} | ${cell(each.meaning)} |`).join('\n')}

## Environment variables

| Variable | What it does |
| -------- | ------------ |
${environment.map((each) => `| ${code(each.name)} | ${cell(each.description)} |`).join('\n')}
`;
}
