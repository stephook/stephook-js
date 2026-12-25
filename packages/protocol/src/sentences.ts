/**
 * What a journey does, in plain sentences for a person. Every sentence is a fixed one filled with the
 * journey's own names: none is written by a model. The CLI and the development overlay both print
 * these, so a journey reads the same in a terminal and on the page. A page never loads this.
 */
import type { JourneyData, JsonSchema, StepData } from './journey';
import { locatorOf, pageOf, stepId } from './walk';

export interface Sentence {
  /** The step's id. The last sentence, on when the journey is done, has none. */
  step?: string;
  text: string;
  /** For a branch: what each case waits for, and its own steps. */
  cases?: { when: string; steps: Sentence[] }[];
}

const FORMATS: Record<string, string> = {
  date: 'a date',
  time: 'a time',
  'date-time': 'a date and time',
  email: 'an email address',
  uri: 'an address',
};

const listed = (values: readonly unknown[]): string => {
  const words = values.map(String);
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`;
};

/** What kind of value a schema takes: `a date`, `tyres or full-service`. */
function valueWords(schema: JsonSchema | undefined): string {
  if (!schema) return 'text';
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum.length > 6 ? `one of ${schema.enum.length} choices` : listed(schema.enum);
  }
  const { type, format, minimum, maximum } = schema;
  const kind =
    (format && FORMATS[format]) ??
    { number: 'a number', integer: 'a whole number', boolean: 'yes or no', string: 'text' }[
      type as string
    ] ??
    'a value';
  const range =
    minimum !== undefined && maximum !== undefined
      ? ` from ${minimum} to ${maximum}`
      : minimum !== undefined
        ? `, at least ${minimum}`
        : maximum !== undefined
          ? `, at most ${maximum}`
          : '';
  return `${kind}${range}${schema.pattern === undefined ? '' : ', in a set pattern'}`;
}

function sentence(step: StepData): Sentence {
  const locator = locatorOf(step);
  const what =
    locator?.value === undefined ? (locator?.key ?? '?') : `${locator.key} "${locator.value}"`;
  const say = (text: string): Sentence => ({ step: stepId(step), text });
  const { variable } = step;
  if (step.fill !== undefined || step.choose !== undefined) {
    const verb = step.fill !== undefined ? 'Fills in' : 'Chooses';
    if (variable !== undefined) {
      const other = step.override ? ', unless another value is given' : '';
      return say(`${verb} ${what} with what the site knows as {{${variable}}}${other}.`);
    }
    const from =
      step.choose !== undefined && step.from !== undefined
        ? `an item of the catalog ${step.from}`
        : valueWords(step.schema);
    return say(`${verb} ${what}${step.optional ? ', if a value is given' : ''}: ${from}.`);
  }
  if (step.click !== undefined) return say(`Presses ${what}.`);
  if (step.waitFor !== undefined) {
    const page = pageOf(step);
    return say(page === undefined ? `Waits until ${what} shows.` : `Waits for the page ${page}.`);
  }
  if (step.confirm !== undefined) {
    if (step.required === false) return say(`Presses ${what} without stopping.`);
    const how = {
      ask: 'The visitor confirms there.',
      passkey: 'The visitor confirms there, with a passkey.',
      'out-of-band': `The visitor approves somewhere else${step.approved ? `, and then ${step.approved} shows` : ''}.`,
    }[step.level ?? 'ask'];
    return say(`Stops at ${what}. ${how}`);
  }
  if (step.read !== undefined) return say(`Reads ${what}.`);
  return {
    ...say('Depends on what the page shows:'),
    cases: (step.branch ?? []).map((each) => ({
      when: `If ${each.when.marker} shows:`,
      steps: each.steps.map(sentence),
    })),
  };
}

/** One sentence for each step of a valid journey, then one on when it is done. */
export function journeySentences(journey: JourneyData): Sentence[] {
  const { done } = journey.goal;
  const { response } = done;
  const end =
    response === undefined
      ? `Done when ${done.marker} shows.`
      : `Done when the server answers ${response.method ?? 'any request to'} ${response.url}${response.status === undefined ? '' : ` with ${response.status}`}${response.match ? `, and its ${response.match.path} fits` : ''}.`;
  return [...journey.steps.map(sentence), { text: end }];
}

/** The same as numbered lines, with the steps of a case indented under it. */
export function journeyLines(journey: JourneyData): string[] {
  const lines = (sentences: Sentence[], indent: string): string[] =>
    sentences.flatMap(({ step, text, cases }, index) => [
      `${indent}${step === undefined ? '' : `${index + 1}. `}${text}`,
      ...(cases ?? []).flatMap((each) => [
        `${indent}   ${each.when}`,
        ...lines(each.steps, `${indent}     `),
      ]),
    ]);
  return lines(journeySentences(journey), '');
}
