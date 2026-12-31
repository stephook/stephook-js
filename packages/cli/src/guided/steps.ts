import {
  confirmLevels,
  kindsOf,
  locateSteps,
  stepId,
  variableNamePattern,
  type ConfirmLevel,
  type PageRef,
  type StepKind,
} from '@stephook/protocol';
import type { Choice } from '../prompt';
import { asData, markOf, put, setMark, type Draft, type StepDraft } from './draft';
import { askKind, askValues, DESCRIPTION, schemaFor } from './schema';
import { askKey, askNumber, askWhich, markerOn, needed, type Session, type Topic } from './session';

/** The questions on a step: what a new one does, and everything that can be said of one. */

export const KIND_WORDS: Record<StepKind, string> = {
  fill: 'Fill in a field',
  choose: 'Choose from a list',
  click: 'Press something',
  confirm: 'Stop for the visitor to confirm',
  waitFor: 'Wait for something to show, or for a page',
  read: 'Read something for the agent',
  branch: 'Go one way or another, by what shows',
};

export const kindOf = (step: StepDraft) => kindsOf(step)[0]!;

type Marked = Exclude<StepKind, 'branch'>;

const isArgument = (step: StepDraft) => step.fill !== undefined || step.choose !== undefined;
const hasValue = (step: StepDraft) => isArgument(step) || step.read !== undefined;

const STEP_NAME = /^[a-z][a-z0-9-]*$/;
const PATH = /^\/[^?#\s]*$/;

export const pathCheck = (typed: string) =>
  typed === '' || PATH.test(typed)
    ? undefined
    : "Type the page's path, such as /book/details, with no ? or #. A * stands for one part.";

async function askPage({ ctx }: Session, step: StepDraft): Promise<void> {
  const { url } = (step.waitFor ?? {}) as Partial<PageRef>;
  const typed = await ctx.prompt.text('Which page?', {
    value: url,
    hint: 'such as /book/details',
    check: (path) => needed(path) ?? pathCheck(path),
  });
  step.waitFor = { url: typed };
}

/** Asks for a step's element, and for which one where the page has several. */
async function askElement(session: Session, step: StepDraft, kind: Marked): Promise<void> {
  const messages: Record<Marked, string> = {
    fill: 'Which field?',
    choose: 'Which list?',
    click: 'What does it press?',
    confirm: 'What does the visitor press to confirm?',
    waitFor: 'What has to show?',
    read: 'What does it read?',
  };
  const now = markOf(step, kind);
  const key = await askKey(session, messages[kind], { kind, now: now?.key });
  const value = key === now?.key ? now.value : undefined;
  // For a list to choose from, the ids are what an agent picks between.
  const repeats =
    kind !== 'choose' &&
    ((markerOn(session, key)?.ids?.length ?? 0) > 0 ||
      session.keys.some((each) => each.key === key && each.repeats));
  setMark(
    step,
    kind,
    repeats || value !== undefined ? await askWhich(session, key, value) : { key },
  );
}

async function askWaitFor(session: Session, step: StepDraft): Promise<void> {
  const isPage = await session.ctx.prompt.select('What does it wait for?', [
    { label: 'Something to show', value: false },
    { label: 'A page', value: true },
  ]);
  await (isPage ? askPage(session, step) : askElement(session, step, 'waitFor'));
}

export async function askCase(session: Session, now?: string): Promise<string> {
  return askKey(session, now === undefined ? 'If what shows?' : 'What has to show for it?', {
    now,
  });
}

/** Asks for the cases of a new branch. Their steps are added like any other step. */
async function askCases(session: Session, step: StepDraft): Promise<void> {
  step.branch = [];
  do {
    step.branch.push({ when: { marker: await askCase(session) }, steps: [] });
  } while (
    await session.ctx.prompt.confirm('Is there another way it can go?', step.branch.length < 2)
  );
}

async function askSource({ ctx, variables }: Session, step: StepDraft): Promise<void> {
  const agent = 'agent';
  const typed = Symbol('typed');
  const all = [...new Set([...variables, ...(step.variable ? [step.variable] : [])])];
  const picked = await ctx.prompt.select<string | symbol>(
    'Where does the value come from?',
    [
      { label: 'The agent gives it', value: agent },
      ...all.map((name) => ({
        label: `Your site knows it, as {{${name}}}`,
        value: `{{${name}}}`,
      })),
      { label: 'Your site knows it, under another name', value: typed },
    ],
    { initial: step.variable && `{{${step.variable}}}` },
  );
  if (picked === agent) {
    delete step.variable;
    delete step.override;
    return;
  }
  step.variable =
    typeof picked === 'string'
      ? picked.slice(2, -2)
      : await ctx.prompt.text('The name of the variable you give stephook.init', {
          hint: 'such as phone',
          check: (name) =>
            variableNamePattern.test(name)
              ? undefined
              : 'Use letters and digits, starting with a lowercase letter.',
        });
  put(
    step,
    'override',
    await ctx.prompt.confirm('Can an agent give another value?', step.override ?? false),
  );
}

const LEVELS: Record<ConfirmLevel, string> = {
  ask: 'They press it, and that is all',
  passkey: 'They press it and use a passkey',
  'out-of-band': 'They approve somewhere else, such as in an app',
};

async function askLevel(session: Session, step: StepDraft): Promise<void> {
  const { ctx } = session;
  const level = await ctx.prompt.select(
    'How does the visitor confirm?',
    confirmLevels.map((value) => ({ label: LEVELS[value], value })),
    { initial: step.level ?? 'ask' },
  );
  // `ask` is what no level means. One that was written out stays written out.
  if (level !== 'ask' || step.level !== undefined) step.level = level;
  if (level !== 'ask') delete step.required;
  if (level !== 'out-of-band') {
    delete step.approved;
    return;
  }
  const shows = await ctx.prompt.confirm(
    'Does something show on the page once they have approved?',
    true,
  );
  put(
    step,
    'approved',
    shows ? await askKey(session, 'What shows then?', { now: step.approved }) : undefined,
  );
}

const wait = (label: string, message: string, field: 'timeout' | 'maxGap'): Topic<StepDraft> => ({
  label,
  covers: [field],
  now: (step) => (step[field] === undefined ? undefined : `${step[field]} ms`),
  ask: async (session, step) =>
    put(
      step,
      field,
      await askNumber(session, message, step[field], { min: 1, empty: 'for the usual' }),
    ),
});

/** Everything there is to say of a step. Each kind has the ones that make sense for it. */
export const STEP_TOPICS: readonly Topic<StepDraft>[] = [
  {
    ...DESCRIPTION,
    covers: ['schema'],
    when: hasValue,
    now: ({ schema }) => schema?.description,
    ask: (session, step) => DESCRIPTION.ask(session, (step.schema ??= { type: 'string' })),
  },
  {
    label: 'What values it can have',
    covers: ['schema'],
    when: hasValue,
    ask: (session, step) => askValues(session, (step.schema ??= { type: 'string' })),
  },
  {
    label: 'Where its value comes from',
    covers: ['variable', 'override'],
    when: isArgument,
    now: ({ variable }) => variable && `{{${variable}}}`,
    ask: askSource,
  },
  {
    label: 'Whether it can be left out',
    covers: ['optional'],
    when: hasValue,
    now: ({ optional }) => (optional ? 'yes' : 'no'),
    ask: async ({ ctx }, step) =>
      put(
        step,
        'optional',
        await ctx.prompt.confirm(
          step.read === undefined
            ? 'Can an agent leave the value out?'
            : 'Can the journey go on when it is not there to read?',
          step.optional ?? false,
        ),
      ),
  },
  {
    label: 'How the visitor confirms',
    covers: ['level', 'approved'],
    when: ({ confirm }) => confirm !== undefined,
    now: ({ level = 'ask' }) => LEVELS[level],
    ask: askLevel,
  },
  {
    label: 'Whether it has to stop there',
    covers: ['required'],
    when: ({ confirm, level = 'ask' }) => confirm !== undefined && level === 'ask',
    now: ({ required }) => (required === false ? 'no' : 'yes'),
    ask: async ({ ctx }, step) => {
      const stops = await ctx.prompt.confirm(
        'Does it stop for the visitor? If not, it presses this without asking.',
        step.required ?? true,
      );
      if (stops) delete step.required;
      else step.required = false;
    },
  },
  {
    label: 'Which element it uses',
    covers: ['fill', 'choose', 'click', 'confirm', 'read', 'waitFor', 'key'],
    when: (step) => step.branch === undefined,
    now: (step) => markOf(step, kindOf(step))?.key ?? (step.waitFor as PageRef | undefined)?.url,
    ask: (session, step) => {
      const kind = kindOf(step) as Marked;
      return kind === 'waitFor' ? askWaitFor(session, step) : askElement(session, step, kind);
    },
  },
  {
    label: 'Which one, where several have that name',
    covers: ['value'],
    when: (step) => markOf(step, kindOf(step)) !== undefined,
    now: (step) => markOf(step, kindOf(step))?.value,
    ask: async (session, step) => {
      const kind = kindOf(step) as Marked;
      const { key, value } = markOf(step, kind)!;
      setMark(step, kind, await askWhich(session, key, value));
    },
  },
  {
    label: 'The ways it can go',
    covers: ['branch', 'when', 'marker'],
    when: ({ branch }) => branch !== undefined,
    ask: async (session, step) => {
      step.branch!.push({ when: { marker: await askCase(session) }, steps: [] });
    },
    now: ({ branch }) => `add one to ${branch!.map(({ when }) => when.marker).join(', ')}`,
  },
  {
    label: 'What it does',
    covers: [],
    when: ({ branch }) => branch === undefined,
    now: (step) => KIND_WORDS[kindOf(step)],
    ask: changeKind,
  },
  {
    label: 'Its name',
    covers: ['id'],
    now: (step) => stepId(step as never),
    ask: async ({ ctx }, step) => {
      const typed = await ctx.prompt.text(
        'What is the step called? Agents give its value under this name. Leave it empty to use the name of its element.',
        { value: step.id, check: nameCheck },
      );
      put(step, 'id', typed);
    },
  },
  wait('How long to wait for it', 'How many milliseconds can it take?', 'timeout'),
  wait(
    'How long the page can stand still at it',
    'After how many milliseconds with nothing happening is the visitor gone?',
    'maxGap',
  ),
];

const nameCheck = (typed: string) =>
  typed === '' || STEP_NAME.test(typed)
    ? undefined
    : 'Use lowercase letters, digits and hyphens, starting with a letter.';

/** Makes a step do something else with the same element. */
async function changeKind(session: Session, step: StepDraft): Promise<void> {
  const from = kindOf(step);
  const kind = await askStepKind(session, 'What does it do?', from);
  if (kind === from) return;
  const { key, value } = markOf(step, from) ?? {};
  const { id, timeout, maxGap, schema, optional } = step;
  const next: StepDraft = { id, timeout, maxGap } as StepDraft;
  if (kind === 'branch' || key === undefined) await askMain(session, next, kind);
  else setMark(next, kind, value === undefined ? { key } : { key, value });
  if (hasValue(next)) {
    const marker = key === undefined ? undefined : markerOn(session, key);
    next.schema = schema ?? schemaFor(marker) ?? { type: 'string' };
    put(next, 'optional', optional);
  }
  for (const field of Object.keys(step)) delete step[field as keyof StepDraft];
  for (const [field, said] of Object.entries(next)) {
    if (said !== undefined) Object.assign(step, { [field]: said });
  }
}

const askStepKind = ({ ctx }: Session, message: string, initial?: StepKind) =>
  ctx.prompt.select(
    message,
    (Object.entries(KIND_WORDS) as [StepKind, string][]).map(
      ([value, label]): Choice<StepKind> => ({ label, value }),
    ),
    { initial },
  );

/** Asks for what a step of this kind can't be without. */
async function askMain(session: Session, step: StepDraft, kind: StepKind): Promise<void> {
  if (kind === 'branch') await askCases(session, step);
  else if (kind === 'waitFor') await askWaitFor(session, step);
  else await askElement(session, step, kind);
}

/** Asks for a new step. What an agent reads about its value is asked later, with the others. */
export async function askStep(session: Session, draft: Draft): Promise<StepDraft> {
  const step: StepDraft = {};
  const kind = await askStepKind(session, 'What does it do?');
  await askMain(session, step, kind);
  if (hasValue(step)) {
    step.schema = schemaFor(markerOn(session, markOf(step, kind)!.key)) ?? { type: 'string' };
    // The page says what a field takes. With no page, only the person knows.
    if (isArgument(step) && markerOn(session, markOf(step, kind)!.key) === undefined) {
      await askKind(session, step.schema);
    }
  }
  await askName(session, draft, step);
  return step;
}

/** Asks for a name where the step has none of its own: a second one on an element, or a page. */
async function askName({ ctx }: Session, draft: Draft, step: StepDraft): Promise<void> {
  const taken = new Set([...locateSteps(asData(draft).steps)].map((each) => stepId(each.step)));
  const name = stepId(step as never);
  if (STEP_NAME.test(name) && !taken.has(name)) return;
  const { url = '' } = (step.waitFor ?? {}) as Partial<PageRef>;
  const base = /[a-z][a-z0-9-]*[a-z0-9]/.exec(name || url.split('/').findLast(Boolean) || '')?.[0];
  let free = base ?? 'step';
  for (let n = 2; taken.has(free); n += 1) free = `${base ?? 'step'}-${n}`;
  step.id = await ctx.prompt.text(
    taken.has(name)
      ? `Another step is called ${name}. What is this one called?`
      : 'What is the step called?',
    {
      initial: free,
      check: (typed) =>
        taken.has(typed) ? `Another step is called ${typed}.` : (needed(typed) ?? nameCheck(typed)),
    },
  );
}
