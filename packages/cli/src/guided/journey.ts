import {
  toolNamePattern,
  type Goal,
  type ResponseGoal,
  type ResponseMatch,
} from '@stephook/protocol';
import { put, type Draft } from './draft';
import { intentsFor, toolNameFrom } from './first';
import { askKey, askNumber, needed, type Session, type Topic } from './session';
import { pathCheck } from './steps';
import { listFrom, listText, textOf } from './values';

/** The questions on a journey as a whole: its name, what agents read, where it starts and ends. */

export const askIntent = async ({ ctx }: Session, title: string, now?: Draft['intent']) =>
  ctx.prompt.select('What kind of task is it?', intentsFor(title), {
    ...(now ? { initial: now } : {}),
    search: true,
  });

export async function askAbout({ ctx }: Session, draft: Draft, initial?: string): Promise<void> {
  const description = await ctx.prompt.text(
    'What does it do, in a sentence for agents? Leave it empty if no agent may have it.',
    {
      value: draft.tool?.description ?? initial,
      check: (typed) => (typed.length > 1024 ? 'Use at most 1024 characters.' : undefined),
    },
  );
  if (description === '') {
    delete draft.tool;
    delete draft.expose;
  } else draft.tool = { name: draft.tool?.name ?? toolNameFrom(draft.id), description };
}

export async function askWebmcp({ ctx }: Session, draft: Draft): Promise<void> {
  const yes = await ctx.prompt.confirm(
    'Offer it to agents in the browser too, through WebMCP?',
    draft.expose?.includes('webmcp') ?? false,
  );
  if (yes) draft.expose = ['webmcp'];
  else delete draft.expose;
}

type Match = 'any' | 'there' | 'missing' | 'equals';

/** Reads what a field has to be: `true`, `3` and `null` are what JSON says they are, or else text. */
function scalar(typed: string): string | number | boolean | null {
  try {
    const value: unknown = JSON.parse(typed);
    if (value === null || typeof value !== 'object') return value as string | number | boolean;
  } catch {
    // It is text.
  }
  return typed;
}

/** Writes such a value so that it reads back the same: the text `3` needs its quotes. */
const scalarText = (value: unknown) =>
  typeof value === 'string' && scalar(value) !== value ? JSON.stringify(value) : textOf(value);

async function askMatch({ ctx }: Session, now?: ResponseMatch): Promise<ResponseMatch | undefined> {
  const was: Match =
    now === undefined
      ? 'any'
      : now.equals !== undefined
        ? 'equals'
        : now.exists === false
          ? 'missing'
          : 'there';
  const match = await ctx.prompt.select<Match>(
    'Does its content matter?',
    [
      { label: 'No, any answer will do', value: 'any' },
      { label: 'A field has to be there', value: 'there' },
      { label: 'A field must not be there', value: 'missing' },
      { label: 'A field has to have one value', value: 'equals' },
    ],
    { initial: was },
  );
  if (match === 'any') return undefined;
  const path = await ctx.prompt.text('Which field?', {
    value: now?.path,
    hint: 'such as booking.status',
    check: needed,
  });
  if (match === 'missing') return { path, exists: false };
  if (match === 'there') return { path, ...(now?.exists ? { exists: true } : {}) };
  const equals = await ctx.prompt.text('Which value?', {
    value: now?.equals === undefined ? undefined : scalarText(now.equals),
    hint: 'such as confirmed',
    check: needed,
  });
  return { path, equals: scalar(equals) };
}

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

async function askResponse(session: Session, now?: ResponseGoal): Promise<ResponseGoal> {
  const { ctx } = session;
  const response: ResponseGoal = {
    url: await ctx.prompt.text('Which address answers?', {
      value: now?.url,
      hint: 'such as /api/bookings',
      check: needed,
    }),
  };
  const any = 'any';
  const method = await ctx.prompt.select<(typeof METHODS)[number] | typeof any>(
    'To what kind of request?',
    [{ label: 'Any', value: any }, ...METHODS.map((value) => ({ label: value, value }))],
    { initial: now?.method },
  );
  if (method !== any) response.method = method;
  put(
    response,
    'status',
    await askNumber(session, 'With which status, such as 201?', now?.status, {
      min: 100,
      max: 599,
      empty: 'for any that says it went well',
    }),
  );
  put(response, 'match', await askMatch(session, now?.match));
  const report = await ctx.prompt.text(
    'Which fields of the answer should the agent get? Put commas between them, at most 8. Leave it empty for none.',
    {
      value: listText(now?.report),
      hint: 'such as bookingNumber',
      check: (typed) => (listFrom(typed).length > 8 ? 'Name at most 8.' : undefined),
    },
  );
  put(response, 'report', report === '' ? undefined : (listFrom(report) as string[]));
  return response;
}

export async function askDone(session: Session, now?: Goal['done']): Promise<Goal['done']> {
  const byAnswer = await session.ctx.prompt.select(
    'How can StepHook tell that it is done?',
    [
      { label: 'Something shows on the page, only then', value: false },
      { label: 'Your server answers', value: true },
    ],
    { initial: now?.response !== undefined },
  );
  return byAnswer
    ? { response: await askResponse(session, now?.response) }
    : { marker: await askKey(session, 'What shows when it is done?', { now: now?.marker }) };
}

export const askStart = (session: Session, now?: string) =>
  askKey(session, 'What shows that it can start?', { now });

const isTool = ({ tool }: Draft) => tool !== undefined;

/** What there is to say of the journey itself. */
export const JOURNEY_TOPICS: readonly Topic<Draft>[] = [
  {
    label: 'When it is done',
    covers: [
      'goal',
      'done',
      'marker',
      'response',
      'url',
      'method',
      'status',
      'match',
      'path',
      'exists',
      'equals',
      'report',
    ],
    ask: async (session, draft) => {
      draft.goal.done = await askDone(session, draft.goal.done);
    },
  },
  {
    label: 'What shows that it can start',
    covers: ['start', 'marker'],
    now: ({ goal }) => goal.start.marker,
    ask: async (session, draft) => {
      draft.goal.start.marker = await askStart(session, draft.goal.start.marker);
    },
  },
  {
    label: 'The page it starts on',
    covers: ['start'],
    now: ({ start }) => start ?? 'any page',
    ask: async ({ ctx }, draft) =>
      put(
        draft,
        'start',
        await ctx.prompt.text('Which page does it start on? Leave it empty for every page.', {
          value: draft.start,
          hint: 'such as /book, or /orders/* for any order',
          check: pathCheck,
        }),
      ),
  },
  {
    label: 'What it is called',
    covers: ['title'],
    now: ({ title }) => title,
    ask: async ({ ctx }, draft) =>
      put(
        draft,
        'title',
        await ctx.prompt.text('What is it called, for people? Leave it empty for no name.', {
          value: draft.title,
        }),
      ),
  },
  {
    label: 'What kind of task it is',
    covers: ['intent'],
    now: ({ intent }) => intent,
    ask: async (session, draft) => {
      draft.intent = await askIntent(session, draft.title ?? '', draft.intent);
    },
  },
  {
    label: 'What agents read about it',
    covers: ['tool', 'description'],
    now: ({ tool }) => tool?.description ?? 'nothing, so no agent has it',
    ask: (session, draft) => askAbout(session, draft),
  },
  {
    label: 'The name agents call it by',
    covers: ['name'],
    when: isTool,
    now: ({ tool }) => tool?.name,
    ask: async ({ ctx }, draft) => {
      draft.tool!.name = await ctx.prompt.text('Which name do agents call it by?', {
        value: draft.tool!.name,
        check: (typed) =>
          toolNamePattern.test(typed)
            ? undefined
            : 'Use letters, digits and underscores, starting with a letter, at most 64.',
      });
    },
  },
  {
    label: 'Whether agents in the browser have it (WebMCP)',
    covers: ['expose'],
    when: isTool,
    now: ({ expose = [] }) => (expose.length > 0 ? 'yes' : 'no'),
    ask: askWebmcp,
  },
];
