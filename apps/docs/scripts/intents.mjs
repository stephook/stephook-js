// Turns the intent list of `@stephook/protocol` into the intents reference page. Change the list,
// then run `pnpm --filter @stephook/docs intents`.
import { intentObjects, intentVerbs } from '@stephook/protocol';
import { format, resolveConfig } from 'prettier';

const code = (value) => `\`${value}\``;

/** `software`, or `software.trial` for a kind within a kind. */
const paths = (tree) =>
  Object.entries(tree).flatMap(([name, children]) => [
    name,
    ...paths(children).map((rest) => `${name}.${rest}`),
  ]);

const verbRows = Object.entries(intentVerbs).map(
  ([verb, { description, writes }]) =>
    `| ${code(verb)} | ${description} | ${writes ? 'Yes' : 'No'} |`,
);

const objectRows = Object.entries(intentObjects).map(
  ([object, { description, verbs, qualifiers }]) => {
    const intents = verbs.map((verb) => code(`${verb}.${object}`)).join(', ');
    const kinds = paths(qualifiers ?? {})
      .map(code)
      .join(', ');
    return `| ${code(object)} | ${description} | ${intents} | ${kinds || 'None'} |`;
  },
);

/** The intents reference page, laid out as the repository's other pages are. */
export async function intentsPage(file) {
  return format(page, { ...(await resolveConfig(file)), filepath: file });
}

const page = `---
title: Intents
description: The fixed list of what a journey can be for, such as booking an appointment or checking a quote.
sidebar:
  order: 2
---

<!-- Generated from the intent list by scripts/build-intents.mjs. Do not edit this page by hand. -->

Every journey has one intent: what the task is, whatever the site calls it. Your product team picks it
in the dashboard, under **What it does**. Results are grouped by it, and it decides what a link may do.

An intent is a verb and an object, such as \`create.appointment\`. Some objects have narrower kinds, which
come third, as in \`cancel.subscription.software\`.

The list only grows. An intent is never renamed or removed, so results keep their meaning.

## Verbs

| Verb | What it means | Changes something |
| ---- | ------------- | ----------------- |
${verbRows.join('\n')}

A journey whose verb changes something needs a \`confirm\` step before it can be offered by
[link](/sdk/links/#what-a-link-can-and-cannot-do).

## Objects

| Object | What it is | Intents | Kinds |
| ------ | ---------- | ------- | ----- |
${objectRows.join('\n')}

## When nothing fits

Use the verb with \`other\`, such as \`create.other\`. Each verb has one, and it takes no kinds.

## In code

\`@stephook/protocol\` exports the list as \`intents\`, with \`parseIntent\` to split one into its parts and
\`intentWrites\` to ask whether it changes something. The journey format refuses an intent that isn't on
the list.
`;
