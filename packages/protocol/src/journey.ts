import type { Intent } from './intent';

/**
 * Augment this with the markers your app has, and marker fields complete and type-check:
 *
 * ```ts
 * declare module '@stephook/protocol' {
 *   interface Markers {
 *     'quote-form': true;
 *     'zip-code': true;
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Markers {}

/**
 * The value of a `data-stephook-key` attribute on the page: 1 to 64 lowercase letters, digits and
 * hyphens. It names a kind of thing, and may repeat, as on the rows of a list. Never a CSS
 * selector.
 */
export type Marker = [keyof Markers] extends [never] ? string : keyof Markers & string;

/** One element among those that share a key: the one whose `data-stephook-value` is `value`. */
export interface MarkerRef {
  key: Marker;
  /**
   * The value of the element's `data-stephook-value` attribute: the public id of one item, such
   * as a URL slug. Never an internal id or personal data, and never the value to type into a
   * field.
   */
  value?: string;
}

/** How a step names its element: by key, or by key and value where the key repeats. */
export type Locator = Marker | MarkerRef;

/** A page of the site, by its address. */
export interface PageRef {
  /**
   * The page's path, starting with `/`, without query or fragment: `/book/details`. A `*` stands
   * for one segment: `/orders/*`. A slash at the end makes no difference.
   */
  url: string;
}

/** JSON Schema (2020-12) for one argument. */
export interface JsonSchema {
  type?: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'null';
  /** A short name for the value, in the tool's schema. StepHook never shows it on the page. */
  title?: string;
  /** What the agent reads about the value, in the tool's schema. */
  description?: string;
  enum?: readonly unknown[];
  format?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  default?: unknown;
  [keyword: string]: unknown;
}

/**
 * A schema from a library that implements Standard JSON Schema (standardschema.dev), such as
 * Zod 4. It is converted to JSON Schema.
 */
export interface StandardSchema {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly jsonSchema?: {
      readonly input: (options: { target: 'draft-2020-12' }) => Record<string, unknown>;
    };
  };
}

export type SchemaInput = JsonSchema | StandardSchema;

/**
 * The ways a journey can be offered as a tool. The observer always runs; an adapter is an optional
 * way in, and acts only through the page's own UI.
 *
 * - `url`: a link. The page opens with the journey's values after the `#`, such as
 *   `/book#sh.journey=book-table&sh.date=2027-03-01`, and the SDK fills them in. A link never gets
 *   past a `confirm`: the user reviews the page and presses the site's own button.
 * - `webmcp`: a WebMCP tool, where the browser or a polyfill has WebMCP.
 */
export const adapters = ['webmcp', 'url'] as const;

export type Adapter = (typeof adapters)[number];

/** @deprecated Use `adapters`. */
export const drivers = adapters;

/** @deprecated Use `Adapter`. */
export type Driver = Adapter;

export const confirmLevels = ['ask', 'passkey', 'out-of-band'] as const;

/** How the site's own control confirms: a plain approval, a passkey, or an approval elsewhere. */
export type ConfirmLevel = (typeof confirmLevels)[number];

export const stepKinds = [
  'fill',
  'choose',
  'click',
  'waitFor',
  'confirm',
  'branch',
  'read',
] as const;

export type StepKind = (typeof stepKinds)[number];

/** Rules out every other step's fields, so a step has exactly one kind. */
type Only<Field extends string> = {
  [
    Other in Exclude<
      | StepKind
      | 'schema'
      | 'optional'
      | 'variable'
      | 'override'
      | 'required'
      | 'level'
      | 'approved'
      | 'from',
      Field
    >
  ]?: never;
};

interface StepBase {
  /** Names the step's state. Defaults to its key. Unique in the journey. */
  id?: string;
  /** Milliseconds. */
  timeout?: number;
  /**
   * How long nothing may happen on the page while the run is at this step, in milliseconds. After
   * that the run is abandoned as stale. Defaults by kind: see `defaultMaxGaps`.
   */
  maxGap?: number;
}

/** Where a `fill` or `choose` step takes its value from, when it is the page. */
interface FromVariable {
  /**
   * The name of a variable the page sets, with `stephook.setVariable('phone', user.phone)`. The
   * step takes its value, and is no longer an argument: agents aren't offered it, and a link's value
   * for it is left out. Where the page has none, the user fills the field in. 1 to 64 letters and
   * digits, starting with a lowercase letter.
   *
   * It is not an access control. A person can edit the field, so the site's server still checks what
   * it is sent.
   */
  variable?: string;
  /**
   * With `variable`: a link or an agent may give another value, and theirs is then used. The step
   * is an optional argument. Defaults to `false`.
   */
  override?: boolean;
}

export type FillStep<S = SchemaInput> = StepBase &
  FromVariable &
  Only<'fill' | 'schema' | 'optional' | keyof FromVariable> & {
    /** Type a value into the marked field. The value is an argument of the journey. */
    fill: Locator;
    schema: S;
    optional?: boolean;
  };

export type ChooseStep<S = SchemaInput> = StepBase &
  FromVariable &
  Only<'choose' | 'schema' | 'optional' | 'from' | keyof FromVariable> & {
    /** Pick from the marked list, select or radio group. The pick is an argument. */
    choose: Locator;
    schema: S;
    optional?: boolean;
    /**
     * The id of a catalog of the site. The argument is then the public id of one of its items, and
     * the option picked is the one whose `data-stephook-value` is that id. The words an option
     * shows are never matched.
     */
    from?: string;
  };

export type ClickStep = StepBase &
  Only<'click'> & {
    /** Click the marked element. */
    click: Locator;
  };

export type WaitForStep = StepBase &
  Only<'waitFor'> & {
    /**
     * Wait until the marked element is present and visible, or, with `{ url }`, until the visitor
     * is on that page. A step that waits for a page needs an `id`.
     */
    waitFor: Locator | PageRef;
  };

export type ConfirmStep = StepBase &
  Only<'confirm' | 'required' | 'level' | 'approved'> & {
    /**
     * The user approves on the site's own confirmation control, named by its marker. StepHook
     * draws no dialog. A step only the account holder can pass is a `confirm` with a `level`.
     */
    confirm: Locator;
    /** Defaults to `true`. */
    required?: boolean;
    /** How the site's control confirms. Declared here and checked by the CLI. Defaults to `ask`. */
    level?: ConfirmLevel;
    /**
     * With `level: 'out-of-band'`: the marker of the element the site shows once the user has
     * approved somewhere else, such as in an app on their phone. The step is approved when it
     * appears.
     */
    approved?: Marker;
  };

export type ReadStep<S = SchemaInput> = StepBase &
  Only<'read' | 'schema' | 'optional'> & {
    /**
     * Wait until the marked element is visible, then return its value to the caller: a form
     * control's value, otherwise its rendered text. A hidden element fails the step.
     */
    read: Locator;
    /** Describes the value and coerces it from text. Without one, the value is a string. */
    schema?: S;
    optional?: boolean;
  };

export interface BranchCase<S = SchemaInput> {
  when: { marker: Marker };
  steps: readonly StepOf<S>[];
}

export type BranchStep<S = SchemaInput> = StepBase &
  Only<'branch'> & {
    /** Wait for the first `when` marker to appear and run its steps. List order wins a tie. */
    branch: readonly BranchCase<S>[];
  };

/**
 * There is no code step. Every step acts on, waits for or reads an element on the page, so the
 * user can do nothing through a tool that they couldn't do through the page itself.
 */
export type StepOf<S> =
  FillStep<S> | ChooseStep<S> | ClickStep | WaitForStep | ConfirmStep | BranchStep<S> | ReadStep<S>;

export type Step = StepOf<SchemaInput>;
/** A step as it is stored: plain JSON. */
export type StepData = StepOf<JsonSchema>;

/** A test on a field of a response body. `{ path }` alone means the field exists. */
export type ResponseMatch =
  | { path: string; exists?: boolean; equals?: never }
  | { path: string; equals: string | number | boolean | null; exists?: never };

export interface ResponseGoal {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  status?: number;
  match?: ResponseMatch;
  /** Field paths of the response to report. Nothing else leaves the page. */
  report?: readonly string[];
}

export interface Goal {
  start: { marker: Marker };
  done: { marker: Marker; response?: never } | { response: ResponseGoal; marker?: never };
}

/** What an agent reads about a journey's tool. */
export interface JourneyTool {
  /** Letters, digits and underscores, starting with a letter, at most 64. Such as `get_quote`. */
  name: string;
  /** What the journey does, in the user's words. Agents read it to decide when to use it. */
  description: string;
}

export interface JourneyOf<S> {
  /** Lets an editor validate a JSON file against the published schema. */
  $schema?: string;
  /** Kebab-case. Never changes: settings and results are keyed on it. */
  id: string;
  /** What kind of task this is, from the fixed taxonomy. */
  intent: Intent;
  /** A short name for people, such as "Get a quote". Never becomes the tool's name. */
  title?: string;
  /**
   * How agents find and call the journey as a tool. Needed only when `expose` lists an adapter.
   * Settings can change both fields without a release.
   */
  tool?: JourneyTool;
  /**
   * The adapters that offer this journey as a tool. Defaults to none: the journey is observed
   * only. Settings can change it.
   */
  expose?: readonly Adapter[];
  /**
   * The path of the page the journey starts on, such as `/book`. A `*` stands for one segment.
   * Needed when `expose` lists `url`: a link runs only on this page. With it, an adapter offers the
   * tool only on this page and while a run goes on; without it, on every page. On a site that routes
   * with `#`, it is the route inside the hash.
   */
  start?: string;
  goal: Goal;
  steps: readonly StepOf<S>[];
}

/** A journey as written in TypeScript. */
export type Journey = JourneyOf<SchemaInput>;

/** A journey as it is stored: plain JSON. */
export type JourneyData = JourneyOf<JsonSchema>;

/**
 * The names a link uses for itself after `sh.`, so a journey offered by link can have no argument
 * with one of them.
 */
export const reservedLinkNames = ['journey', 'via'] as const;

/**
 * Returns the journey unchanged, typed so an editor completes it. A schema is JSON Schema: the
 * browser runtime takes no other. A journey written with a library such as Zod goes through
 * `toJourneyData` first, in a test, the CLI or a build step.
 */
export function defineJourney(journey: JourneyData): JourneyData;
export function defineJourney(journey: Journey): Journey;
export function defineJourney(journey: Journey): Journey {
  return journey;
}
