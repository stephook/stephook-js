import type { ObjectSchema } from './args';
import type { Intent } from './intent';
import type { Adapter, JsonSchema } from './journey';

/**
 * A tool that makes one call to the company's own service, as the page's user. A product team builds
 * it from a call the developer allowed in `stephook.init`, and it is data: the address of the service,
 * how a call is signed and who may make it stay in the page's code.
 */
export interface ApiTool {
  /** What a model calls it by. Unique among the site's tools. */
  name: string;
  /** A short name for people. It heads the question when a call changes something. */
  title?: string;
  /** What it does and when to use it, for the model. */
  description: string;
  /** What a call is for, in the words every tool of every site shares. */
  intent: Intent;
  /** Which of the page's `apis`. */
  api: string;
  /** The call, written as the developer wrote it: `GET /orders/:id`. */
  call: string;
  /** How the values for the body are sent. JSON unless it says otherwise. */
  body?: ApiBody;
  /** Every value the call sends. */
  values: ApiToolValue[];
  /** The only parts of the answer a model gets. Without any it hears how the call went. */
  returns?: ApiToolField[];
  /** The adapters that offer the tool to agents. Without any it is for the page's own code only. */
  expose?: readonly Adapter[];
}

/** `form` is a web form's own encoding and `parts` a form in parts. */
export const apiBodies = ['json', 'form', 'parts'] as const;

export type ApiBody = (typeof apiBodies)[number];

/** One value a call sends. It comes from the model (`arg`), the page (`variable`) or nobody (`fixed`). */
export interface ApiToolValue {
  /** Where it goes: `path.id`, `query.size` or `body.item.sku`. `body.items[0].sku` is in a list. */
  to: string;
  /** What the value is called where the user is asked for a yes. */
  label?: string;
  /** The name of the argument a model gives it as. */
  arg?: string;
  /** With `arg`: what the value has to be. */
  schema?: ApiArgSchema;
  /** The call can go without it. */
  optional?: boolean;
  /** The name of a variable the page gives `stephook.init` a function for. */
  variable?: string;
  /** The same in every call. */
  fixed?: string | number | boolean;
}

/** What an argument has to be: one value, never a list or an object. */
export interface ApiArgSchema {
  type: 'string' | 'number' | 'integer' | 'boolean';
  description?: string;
  enum?: (string | number)[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

/** One field of the service's answer. */
export interface ApiToolField {
  /** Where it is: `order.status`, or `orders[].id` for that field of everything in a list. */
  at: string;
  /** What it means, for the model. */
  description?: string;
}

/** The most tools of this kind a site has. Every visitor loads them. */
export const API_TOOLS_MAX = 50;
/** The most values one call sends, and the most fields it gives back. */
export const API_VALUES_MAX = 40;
/** How many entries of a list a model gets. */
export const API_ROWS_MAX = 20;

/** The name of one of the page's `apis`. */
export const apiNamePattern = /^[a-z][a-zA-Z0-9]{0,63}$/;
/** A call as a developer allows it: a method, a space and a path, with `:name` for what varies. */
export const apiCallPattern =
  /^(GET|POST|PUT|PATCH|DELETE) (?:\/(?::[A-Za-z_][A-Za-z0-9_]{0,63}|[A-Za-z0-9_.~$@!+,;=-]+))*\/?$/;

/** The names that vary in a call's path. */
export const pathNames = (call: string): string[] =>
  [...call.matchAll(/\/:([A-Za-z0-9_]+)/g)].map(([, name]) => name!);

/** Whether a call only reads, unless the developer says otherwise. */
export const onlyReads = (call: string): boolean => call.startsWith('GET ');

/** A place as the keys that lead to it: `items[0].sku` is `['items', 0, 'sku']`. */
export const placeKeys = (place: string): (string | number)[] =>
  [...place.matchAll(/\[(\d+)\]|([^.[\]]+)/g)].map(([, index, key]) =>
    index === undefined ? key! : Number(index),
  );

/** A tool's arguments, as JSON Schema. */
export function apiToolArgs({ values }: Pick<ApiTool, 'values'>): ObjectSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const { arg, schema, label, optional } of values) {
    if (arg === undefined) continue;
    properties[arg] = {
      ...schema,
      description: schema?.description ?? label ?? arg.replaceAll('_', ' '),
    } as JsonSchema;
    if (!optional) required.push(arg);
  }
  return { type: 'object', properties, required, additionalProperties: false };
}

/** The fields a tool gives back as a tree. `[]` is what is in a list, and a leaf is its field. */
export interface FieldTree {
  [key: string]: FieldTree | ApiToolField;
}

/** Whether it is a leaf. In a tree, `at` is an object: only a field's own is text. */
export const isField = (each: FieldTree | ApiToolField): each is ApiToolField =>
  typeof each.at === 'string';

/** The keys of a field's place, with `[]` for everything in a list. */
const fieldKeys = (at: string) => at.match(/\[\]|[^.[\]]+/g) ?? [];

export function fieldTree(fields: readonly ApiToolField[] = []): FieldTree {
  const root: FieldTree = Object.create(null) as FieldTree;
  for (const field of fields) {
    const keys = fieldKeys(field.at);
    const last = keys.pop();
    if (last === undefined) continue;
    let tree = root;
    for (const key of keys) {
      const next = tree[key];
      tree = tree[key] = next && !isField(next) ? next : (Object.create(null) as FieldTree);
    }
    tree[last] = field;
  }
  return root;
}
