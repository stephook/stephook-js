import type { Intent } from './intent';
import type { KeyedText } from './keyed-text';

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

/** The value of a `data-agent` attribute. Never a CSS selector. */
export type Marker = [keyof Markers] extends [never] ? string : keyof Markers & string;

/** JSON Schema (2020-12) for one argument. */
export interface JsonSchema {
  type?: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'null';
  /** The default visible label. */
  title?: string;
  /** The default help text, and what the agent reads about the argument. */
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

export type Target = 'markup' | 'webmcp';

export const stepKinds = [
  'fill',
  'choose',
  'click',
  'waitFor',
  'confirm',
  'takeOver',
  'branch',
  'read',
] as const;

export type StepKind = (typeof stepKinds)[number];

/** Rules out every other step's fields, so a step has exactly one kind. */
type Only<Field extends string> = {
  [Other in Exclude<StepKind | 'schema' | 'optional' | 'text' | 'required', Field>]?: never;
};

interface StepBase {
  /** Names the step's state. Defaults to its marker or key. Unique in the journey. */
  id?: string;
  /** Milliseconds. */
  timeout?: number;
}

export type FillStep<S = SchemaInput> = StepBase &
  Only<'fill' | 'schema' | 'optional'> & {
    /** Type a value into the marked field. The value is an argument of the journey. */
    fill: Marker;
    schema: S;
    optional?: boolean;
  };

export type ChooseStep<S = SchemaInput> = StepBase &
  Only<'choose' | 'schema' | 'optional'> & {
    /** Pick from the marked list, select or radio group. The pick is an argument. */
    choose: Marker;
    schema: S;
    optional?: boolean;
  };

export type ClickStep = StepBase &
  Only<'click'> & {
    /** Click the marked element. */
    click: Marker;
  };

export type WaitForStep = StepBase &
  Only<'waitFor'> & {
    /** Wait until the marked element is present and visible. */
    waitFor: Marker;
  };

export type ConfirmStep = StepBase &
  Only<'confirm' | 'text' | 'required'> & {
    /** Ask the person to approve. The value is this step's key. */
    confirm: string;
    text: KeyedText;
    /** Defaults to `true`. */
    required?: boolean;
  };

export type TakeOverStep = StepBase &
  Only<'takeOver' | 'text'> & {
    /** Hand control to the person, which ends the run. Must be the last step of its list. */
    takeOver: string;
    text: KeyedText;
  };

export type ReadStep<S = SchemaInput> = StepBase &
  Only<'read' | 'schema' | 'optional'> & {
    /**
     * Wait until the marked element is visible, then return its value to the agent: a form
     * control's value, otherwise its rendered text. A hidden element fails the step.
     */
    read: Marker;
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
 * There is no code step. Every step acts on the page's own markup, so an agent can do nothing
 * through a tool that a person couldn't do through the page.
 */
export type StepOf<S> =
  | FillStep<S>
  | ChooseStep<S>
  | ClickStep
  | WaitForStep
  | ConfirmStep
  | TakeOverStep
  | BranchStep<S>
  | ReadStep<S>;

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

export interface JourneyOf<S> {
  /** Lets an editor validate a JSON file against the published schema. */
  $schema?: string;
  /** Kebab-case. Never changes: settings and results are keyed on it. */
  id: string;
  /** What kind of task this is, from the fixed taxonomy. */
  intent: Intent;
  /** What the journey does, in the person's words. Agents read it to decide when to use it. */
  description: KeyedText;
  /** The agent-facing name. */
  title?: KeyedText;
  /** Defaults to both. */
  targets?: readonly Target[];
  goal: Goal;
  steps: readonly StepOf<S>[];
}

/** A journey as written in TypeScript. */
export type Journey = JourneyOf<SchemaInput>;

/** A journey as it is stored: plain JSON. */
export type JourneyData = JourneyOf<JsonSchema>;

/** Returns the journey unchanged, typed so an editor completes it. */
export function defineJourney(journey: Journey): Journey {
  return journey;
}
