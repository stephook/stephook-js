/**
 * The intent taxonomy. Every journey carries one intent:
 *
 *   verb.object[.qualifier[.qualifier]]
 *
 * This file is the only place the list is written.
 *
 * To add a qualifier, an object or a verb: add it below, then run
 * `pnpm --filter @stephook/protocol intents:record` and
 * `pnpm --filter @stephook/protocol schema:build`.
 *
 * Never rename or remove a value: stored events and journeys keep it.
 * A test fails if a recorded value disappears.
 */

/** Bumps only if the grammar changes. Adding values does not change it. */
export const INTENT_TAXONOMY_VERSION = 1;

/** `writes` says whether a tool with this verb changes something. */
export const intentVerbs = {
  search: { label: 'Search', writes: false, description: 'Find things that match criteria' },
  view: { label: 'View', writes: false, description: 'Return the details of a thing' },
  check: {
    label: 'Check',
    writes: false,
    description: 'Answer a question now: availability, status, price, eligibility',
  },
  add: { label: 'Add to', writes: true, description: 'Put an item into a cart or list' },
  remove: { label: 'Remove from', writes: true, description: 'Take an item out' },
  create: { label: 'Create', writes: true, description: 'Make a new record that takes effect' },
  change: { label: 'Change', writes: true, description: 'Alter an existing record' },
  cancel: { label: 'Cancel', writes: true, description: 'End or delete an existing record' },
  request: { label: 'Request', writes: true, description: 'Ask the business to respond later' },
  pay: { label: 'Pay', writes: true, description: 'Move money' },
  sign_in: { label: 'Sign in to', writes: true, description: 'Authenticate' },
} as const;

export type IntentVerb = keyof typeof intentVerbs;

/**
 * Narrower kinds of an object, at most two levels deep (the type enforces it).
 * Each level is a kind of the one above, and names a kind of thing rather than
 * a brand or item: `consumable`, not `shampoo`.
 */
export type QualifierTree = Record<string, Record<string, Record<string, never>>>;

interface IntentObjectDefinition {
  description: string;
  verbs: readonly IntentVerb[];
  qualifiers?: QualifierTree;
}

export const intentObjects = {
  product: {
    description: 'Something sold, including a menu dish',
    verbs: ['search', 'view', 'check'],
  },
  cart: { description: 'A basket before purchase', verbs: ['view', 'add', 'remove', 'change'] },
  list: { description: 'Wishlist, favourites, comparison', verbs: ['view', 'add', 'remove'] },
  order: {
    description: 'A purchase',
    verbs: ['view', 'check', 'create', 'change', 'cancel', 'pay'],
  },
  return: { description: 'Sending a purchase back', verbs: ['check', 'create', 'cancel'] },
  reservation: {
    description: 'A place or seat for a time: table, room, flight, ticket',
    verbs: ['search', 'view', 'check', 'create', 'change', 'cancel'],
  },
  appointment: {
    description: 'Time with a person',
    verbs: ['search', 'view', 'check', 'create', 'change', 'cancel'],
  },
  account: {
    description: 'The customer’s login and profile',
    verbs: ['view', 'create', 'change', 'cancel', 'sign_in'],
  },
  subscription: {
    description: 'A plan or newsletter',
    verbs: ['view', 'create', 'change', 'cancel'],
    qualifiers: { software: {}, consumable: {} },
  },
  quote: { description: 'A price for the customer’s circumstances', verbs: ['check', 'request'] },
  enquiry: { description: 'A message, support case or demo request', verbs: ['check', 'request'] },
  application: {
    description: 'Something to be approved: loan, job, policy',
    verbs: ['check', 'create', 'change', 'cancel'],
  },
  content: { description: 'Articles, help, documentation', verbs: ['search', 'view'] },
  location: { description: 'A branch, store or practice', verbs: ['search', 'view'] },
  record: {
    description: 'Something the customer owns inside an app: project, document',
    verbs: ['search', 'view', 'create', 'change', 'cancel'],
  },
} satisfies Record<string, IntentObjectDefinition>;

export type IntentObject = keyof typeof intentObjects;

/** `<verb>.other` is the fallback when no object fits. It takes no qualifiers. */
const OTHER = 'other';

export type Intent =
  `${IntentVerb}.${IntentObject | typeof OTHER}` | `${IntentVerb}.${IntentObject}.${string}`;

function qualifierPaths(tree: object): string[] {
  return Object.entries(tree).flatMap(([name, children]: [string, object]) => [
    name,
    ...qualifierPaths(children).map((rest) => `${name}.${rest}`),
  ]);
}

function allIntents(): Intent[] {
  const objects = Object.entries(intentObjects) as [IntentObject, IntentObjectDefinition][];
  const named = objects.flatMap(([object, { verbs, qualifiers = {} }]) =>
    verbs.flatMap((verb): Intent[] => [
      `${verb}.${object}`,
      ...qualifierPaths(qualifiers).map((path): Intent => `${verb}.${object}.${path}`),
    ]),
  );
  const fallbacks = (Object.keys(intentVerbs) as IntentVerb[]).map(
    (verb): Intent => `${verb}.${OTHER}`,
  );
  return [...named, ...fallbacks];
}

/** Every valid intent. Pure, so a page that never reads the list doesn't ship the table. */
export const intents: readonly Intent[] = /* @__PURE__ */ allIntents();

export interface IntentParts {
  verb: IntentVerb;
  object: IntentObject | typeof OTHER;
  qualifiers: string[];
}

export function parseIntent(intent: Intent): IntentParts {
  const [verb, object, ...qualifiers] = intent.split('.');
  return { verb: verb as IntentVerb, object: object as IntentParts['object'], qualifiers };
}

/**
 * The groups an intent counts towards, broadest first:
 * `cancel`, `cancel.subscription`, `cancel.subscription.software`.
 * The benchmark leaves `.other` out of comparisons below the verb.
 */
/** Whether a journey with this intent changes something. */
export function intentWrites(intent: Intent): boolean {
  return intentVerbs[parseIntent(intent).verb].writes;
}

export function intentLevels(intent: Intent): string[] {
  const segments = intent.split('.');
  return segments.map((_, i) => segments.slice(0, i + 1).join('.'));
}

const words = (name: string) => name.replaceAll('_', ' ');

/** Plain label, for example "Cancel subscription (software)". */
export function intentLabel(intent: Intent): string {
  const { verb, object, qualifiers } = parseIntent(intent);
  const thing = object === OTHER ? 'something else' : words(object);
  const kind = qualifiers.length > 0 ? ` (${qualifiers.map(words).join(', ')})` : '';
  return `${intentVerbs[verb].label} ${thing}${kind}`;
}
