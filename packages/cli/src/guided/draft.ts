import type {
  Adapter,
  ConfirmLevel,
  DocumentPath,
  Goal,
  Intent,
  JourneyData,
  JourneyTool,
  JsonSchema,
  Locator,
  MarkerRef,
  PageRef,
  StepKind,
} from '@stephook/protocol';
import { journeySentences, type Sentence } from '@stephook/protocol/sentences';

/** A journey while questions change it: the stored form, with every field open to change. */

export interface StepDraft {
  fill?: Locator;
  choose?: Locator;
  click?: Locator;
  waitFor?: Locator | PageRef;
  confirm?: Locator;
  branch?: CaseDraft[];
  read?: Locator;
  id?: string;
  timeout?: number;
  maxGap?: number;
  schema?: JsonSchema;
  optional?: boolean;
  variable?: string;
  override?: boolean;
  required?: boolean;
  level?: ConfirmLevel;
  approved?: string;
}

export interface CaseDraft {
  when: { marker: string };
  steps: StepDraft[];
}

export interface Draft {
  $schema?: string;
  id: string;
  intent: Intent;
  title?: string;
  tool?: JourneyTool;
  expose?: Adapter[];
  start?: string;
  goal: { start: { marker: string }; done: Goal['done'] };
  steps: StepDraft[];
}

/** The parts of the protocol that read a journey take the stored form. */
export const asData = (draft: Draft) => draft as unknown as JourneyData;

/** Sets a field, or takes it out where there is nothing to say: `optional: false` says nothing. */
export function put<T extends object, F extends keyof T>(on: T, field: F, value: T[F] | undefined) {
  if (value === undefined || value === false || value === '') delete on[field];
  else on[field] = value;
}

/** The key and value a step names its element by. */
export function markOf(step: StepDraft, kind: StepKind): MarkerRef | undefined {
  const mark = step[kind];
  if (typeof mark === 'string') return { key: mark };
  return typeof mark === 'object' && 'key' in mark ? mark : undefined;
}

/** Names a step's element, as short as the format allows. */
export function setMark(step: StepDraft, kind: Exclude<StepKind, 'branch'>, mark: MarkerRef) {
  step[kind] = mark.value === undefined ? mark.key : { key: mark.key, value: mark.value };
}

/** The list of steps at a place: `['steps']`, or `['steps', 3, 'branch', 1, 'steps']`. */
export function listAt(draft: Draft, at: DocumentPath): StepDraft[] {
  let value: unknown = draft;
  for (const key of at) value = (value as Record<PropertyKey, unknown>)[key];
  return value as StepDraft[];
}

/** One line of a journey read out: a step, or a case of a branch. */
export interface Row {
  text: string;
  /** The list the step is in, and where in it. For a case, those of its branch. */
  list: DocumentPath;
  index: number;
  /** For a case, which one. */
  case?: number;
}

/** A journey as numbered lines that each know which step they are. */
export function rowsOf(draft: Draft): Row[] {
  const read = (steps: StepDraft[], said: Sentence[], list: DocumentPath, pad: string): Row[] =>
    steps.flatMap((step, index) => [
      { text: `${pad}${index + 1}. ${said[index]!.text}`, list, index },
      ...(step.branch ?? []).flatMap((each, at) => [
        { text: `${pad}   ${said[index]!.cases![at]!.when}`, list, index, case: at },
        ...read(
          each.steps,
          said[index]!.cases![at]!.steps,
          [...list, index, 'branch', at, 'steps'],
          `${pad}     `,
        ),
      ]),
    ]);
  return read(draft.steps, journeySentences(asData(draft)), ['steps'], '');
}

/** On when the journey is done, in a sentence. */
export const endOf = (draft: Draft) => journeySentences(asData(draft)).at(-1)!.text;

/** A place a step can be put. */
export interface Place {
  label: string;
  list: DocumentPath;
  index: number;
}

/** Every place a step can go, in the order of the journey. */
export function placesOf(draft: Draft): Place[] {
  const rows = rowsOf(draft);
  return [
    { label: 'First', list: ['steps'], index: 0 },
    ...rows.map(({ text, list, index, case: at }): Place => {
      const pad = /^ */.exec(text)![0];
      return at === undefined
        ? { label: `${pad}After ${text.trim()}`, list, index: index + 1 }
        : {
            label: `${pad}First ${text.trim().replace(/^If/, 'if').replace(/:$/, '')}`,
            list: [...list, index, 'branch', at, 'steps'],
            index: 0,
          };
    }),
  ];
}
