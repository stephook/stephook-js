import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { journeyIdPattern, locateSteps, stepId, type StepData } from '@stephook/protocol';
import type { PageReading } from '@stephook/sdk/testing';
import { addressOf, pageUrl } from '../browser';
import { readAddress } from '../commands/look';
import { loadProject, type Project } from '../config';
import { CliError, type Context } from '../context';
import { checkDraft, saveDraft, type DraftIssue } from '../drafts';
import { localDrafts, placeOf, readInfo } from '../local';
import { scanMarkers, type ScanResult } from '../markers/scan';
import { Cancelled, type Choice } from '../prompt';
import { clean, count, MARK, paint } from '../ui';
import {
  asData,
  endOf,
  listAt,
  placesOf,
  rowsOf,
  type Draft,
  type Place,
  type Row,
  type StepDraft,
} from './draft';
import { firstVersion, idFrom } from './first';
import { askAbout, askDone, askIntent, askStart, askWebmcp, JOURNEY_TOPICS } from './journey';
import { needed, topicChoices, type Session, type Topic } from './session';
import { askCase, askStep, STEP_TOPICS } from './steps';

/**
 * Making and changing a journey by answering questions. It has no rules of its own: it builds the
 * same document an agent writes, and hands it to the same save.
 */

/** Questions need a person, and drafts are made here only until a site is linked. */
async function guidedProject(ctx: Context): Promise<Project> {
  const project = await loadProject(ctx.cwd);
  if (project.config.siteKey) {
    throw new CliError(
      'This project has a linked site, so its journeys are made and changed in the StepHook dashboard: https://app.stephook.com. `stephook drafts save` still saves one there from a file.',
      1,
      'in_dashboard',
    );
  }
  if (!ctx.interactive) {
    throw new CliError(
      'This asks questions, so it needs a terminal with a person at it. A script or a coding agent saves a whole document: `stephook drafts save -`. `stephook context` shows the format.',
      2,
      'needs_terminal',
    );
  }
  return project;
}

const sessionOf = (ctx: Context, scan: ScanResult, reading?: PageReading): Session => ({
  ctx,
  markers: reading?.markers ?? [],
  keys: scan.keys,
  variables: scan.variables.map(({ name }) => name),
});

/** Runs a question whose answer may be given up with Escape. Says whether it was answered. */
async function answered(ask: () => Promise<void>): Promise<boolean> {
  try {
    await ask();
    return true;
  } catch (error) {
    if (error instanceof Cancelled) return false;
    throw error;
  }
}

/** Opens the page a journey is for. `undefined` when the person goes on without one. */
async function openPage(
  ctx: Context,
  project: Project,
  scan: ScanResult,
): Promise<PageReading | undefined> {
  const p = paint(ctx);
  const known = (await readInfo(placeOf(ctx, project)))?.url;
  for (;;) {
    const typed = await ctx.prompt.text('Where is the page?', {
      ...(known ? { initial: known } : { hint: 'such as http://localhost:3000/book' }),
      check: needed,
    });
    try {
      const url =
        typed.startsWith('/') && known !== undefined
          ? addressOf(pageUrl(known).origin, typed, scan.hashRouting)
          : pageUrl(/^[a-z]+:\/\//i.test(typed) ? typed : `http://${typed}`).href;
      const { reading } = await readAddress(ctx, project, url);
      const { length } = reading.markers;
      ctx.out(`${p.green(MARK.ok)} Read ${count(length, 'marked element')} on it.`);
      return reading;
    } catch (error) {
      if (!(error instanceof CliError) || error instanceof Cancelled) throw error;
      ctx.out(`${p.yellow(MARK.warn)} ${error.message}`);
      const again = await ctx.prompt.select('What now?', [
        { label: 'Try an address again', value: true },
        { label: 'Go on without the page, with the names in your source', value: false },
      ]);
      if (!again) return undefined;
    }
  }
}

/** The path of the page that was read, or the route inside its hash. */
function pathOf({ address }: PageReading): string {
  const { pathname, hash } = new URL(address);
  return hash.startsWith('#/') ? hash.slice(1) : pathname;
}

const idCheck = (taken: ReadonlySet<string>) => (id: string) =>
  !journeyIdPattern.test(id)
    ? 'Use 2 to 63 lowercase letters, digits and hyphens, starting with a letter.'
    : taken.has(id)
      ? `There is a draft called ${id} already.`
      : undefined;

/** Its id never changes once it is saved, so only a new journey has this one. */
export const idTopic = (taken: ReadonlySet<string>): Topic<Draft> => ({
  label: 'Its id',
  covers: ['id'],
  now: ({ id }) => id,
  ask: async ({ ctx }, draft) => {
    draft.id = await ctx.prompt.text('What is its id? It never changes later.', {
      value: draft.id,
      check: idCheck(taken),
    });
  },
});

/** An id that no draft has: the title's, or that with a number. */
async function freeId(ctx: Context, taken: ReadonlySet<string>, title: string): Promise<string> {
  const base = idFrom(title);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return ctx.prompt.text(`There is a draft called ${base}. What is the id of this one?`, {
    initial: `${base}-${n}`,
    check: idCheck(taken),
  });
}

export interface Guided {
  id: string;
  isSaved: boolean;
  /** Whether its page was there, so that it can be tried. */
  canTry: boolean;
}

/** Asks for a new journey and saves it. */
export async function newDraft(ctx: Context): Promise<Guided> {
  const project = await guidedProject(ctx);
  const p = paint(ctx);
  const scan = await scanMarkers(project.root);
  const reading = await openPage(ctx, project, scan);
  const session = sessionOf(ctx, scan, reading);
  if (session.markers.length === 0 && session.keys.length === 0) {
    ctx.out(
      `${p.yellow(MARK.warn)} Nothing is marked with data-stephook yet. You can go on, and type the names you will give your elements.`,
    );
  }
  const title = await ctx.prompt.text('What does a visitor get done here?', {
    hint: 'such as Book a visit',
    check: needed,
  });
  const intent = await askIntent(session, title);
  const first = firstVersion(session.markers, intent);
  const taken = new Set((await localDrafts(placeOf(ctx, project))).map(({ id }) => id));
  const draft: Draft = {
    id: await freeId(ctx, taken, title),
    intent,
    title,
    ...(reading ? { start: pathOf(reading) } : {}),
    goal: {
      start: { marker: first.start ?? (await askStart(session)) },
      done: first.done === undefined ? await askDone(session) : { marker: first.done },
    },
    steps: first.steps,
  };
  if (first.steps.length > 0) {
    ctx.out('\nHere is a first version, from what is on the page:\n');
    printDraft(ctx, draft);
    for (const { key, why } of first.leftOut) ctx.out(p.dim(`  Left out: ${key}. ${why}.`));
    ctx.out();
  }
  const made = await change(session, draft, {
    question: first.steps.length > 0 ? 'Is that right?' : 'What does it do?',
    done: first.steps.length > 0 ? 'Yes, go on' : 'That is all, go on',
    first: first.steps.length > 0,
    topics: [...JOURNEY_TOPICS, idTopic(taken)],
    // The words come after the steps, and a first version has none yet.
    finish: async (next) => {
      await askWords(session, next, title);
      return save(ctx, next);
    },
  });
  return { ...made, canTry: reading !== undefined };
}

/** What an agent reads: about each value, then about the whole. */
async function askWords(session: Session, draft: Draft, title: string): Promise<void> {
  const { ctx, markers } = session;
  for (const { step } of locateSteps(asData(draft).steps)) {
    const { schema, variable, override } = step as unknown as StepDraft;
    // One the page alone fills in is nothing an agent is told of.
    if (schema === undefined || schema.description !== undefined) continue;
    if (variable !== undefined && !override) continue;
    const id = stepId(step);
    const key = Object.values(step).find((value) => typeof value === 'string');
    const label = markers.find((marker) => marker.key === key)?.label;
    const description = await ctx.prompt.text(`What should an agent know about ${id}?`, {
      value: label ?? '',
      hint: 'such as The day of the visit',
    });
    if (description !== '') schema.description = description;
  }
  if (draft.tool !== undefined) return;
  await askAbout(session, draft, title);
  if (draft.tool !== undefined) await askWebmcp(session, draft);
}

/** Changes a saved draft by answering questions. `step` opens that step first. */
export async function editDraft(ctx: Context, id?: string, step?: string): Promise<Guided> {
  const project = await guidedProject(ctx);
  const at = placeOf(ctx, project);
  const all = await localDrafts(at);
  if (all.length === 0) {
    throw new CliError(
      'There are no drafts yet. Make one with `stephook drafts new`.',
      1,
      'no_draft',
    );
  }
  const found =
    id === undefined
      ? all.length === 1
        ? all[0]!
        : await ctx.prompt.select(
            'Which draft?',
            all.map((each) => ({
              label: each.id,
              ...(typeof each.document.title === 'string'
                ? { hint: clean(each.document.title) }
                : {}),
              value: each,
            })),
          )
      : all.find((each) => each.id === id);
  if (found === undefined) {
    throw new CliError(`No draft is named "${id}". \`stephook drafts\` lists them.`, 1, 'no_draft');
  }
  const scan = await scanMarkers(project.root);
  const draft = structuredClone(found.document) as unknown as Draft;
  const reading = await reread(ctx, project, scan, draft);
  const session = sessionOf(ctx, scan, reading);
  const row = step === undefined ? undefined : rowOf(draft, step);
  const made = await change(session, draft, {
    question: 'What do you want to change?',
    done: 'Save it',
    at: row,
    finish: (next) => save(ctx, next),
  });
  return { ...made, canTry: reading !== undefined };
}

/** Reads the start page again for what is on it. Without it, the names in the source will do. */
async function reread(
  ctx: Context,
  project: Project,
  scan: ScanResult,
  { start = '/' }: Draft,
): Promise<PageReading | undefined> {
  const origin = (await readInfo(placeOf(ctx, project)))?.url;
  if (origin === undefined || start.includes('*')) return undefined;
  try {
    const url = addressOf(pageUrl(origin).origin, start, scan.hashRouting);
    return (await readAddress(ctx, project, url)).reading;
  } catch (error) {
    if (!(error instanceof CliError)) throw error;
    ctx.out(
      paint(ctx).dim('Your page could not be read, so the choices come from your source only.'),
    );
    return undefined;
  }
}

function rowOf(draft: Draft, step: string): Row | undefined {
  return rowsOf(draft).find(
    ({ list, index, case: at }) =>
      at === undefined && stepId(listAt(draft, list)[index] as StepData) === step,
  );
}

function printDraft(ctx: Context, draft: Draft): void {
  for (const { text } of rowsOf(draft)) ctx.out(`  ${text}`);
  ctx.out(`  ${endOf(draft)}`);
}

function printIssues(ctx: Context, issues: readonly DraftIssue[]): void {
  for (const { step, path, message } of issues) {
    ctx.out(`  ${step === undefined ? path : `Step ${step}`}: ${message}`);
  }
}

/** Saves a journey, or says what is wrong with it. */
async function save(ctx: Context, draft: Draft): Promise<boolean> {
  const p = paint(ctx);
  const result = await saveDraft(ctx, draft);
  if (!result.saved) {
    ctx.out(`${p.red(MARK.fail)} It can't be saved yet:`);
    if (result.reason !== 'invalid') ctx.out(`  ${result.message}`);
    else printIssues(ctx, result.issues);
    return false;
  }
  ctx.out(`${p.green(MARK.ok)} Saved "${draft.title ?? draft.id}" as ${p.cyan(draft.id)}.`);
  for (const { message } of result.warnings) ctx.out(`${p.yellow(MARK.warn)} ${message}`);
  return true;
}

type Action =
  | { do: 'done' | 'add' | 'move' | 'remove' | 'json' | 'leave' }
  | { do: 'row'; row: Row }
  | { do: 'topic'; topic: Topic<Draft> };

interface ChangeOptions {
  question: string;
  /** What the choice that ends it says. */
  done: string;
  /** Whether that is the first choice from the start. Otherwise it is once something changed. */
  first?: boolean;
  /** A step to open at once. */
  at?: Row | undefined;
  /** What there is to change of the journey itself. */
  topics?: readonly Topic<Draft>[];
  /** Saves it. Says whether it could. */
  finish: (draft: Draft) => Promise<boolean>;
}

/**
 * Shows the journey as a list to pick from, changes what is picked, and shows it again. Escape in a
 * question goes back to the list with nothing changed, and in the list it ends.
 */
async function change(
  session: Session,
  draft: Draft,
  { question, done, first = false, at, topics = JOURNEY_TOPICS, finish }: ChangeOptions,
): Promise<Omit<Guided, 'canTry'>> {
  const { ctx } = session;
  let now = draft;
  let isChanged = first;
  const attempt = async (ask: (next: Draft) => Promise<void>) => {
    const next = structuredClone(now);
    if (!(await answered(() => ask(next)))) return;
    isChanged ||= JSON.stringify(next) !== JSON.stringify(now);
    now = next;
  };
  if (at !== undefined) await attempt((next) => changeRow(session, next, at));
  for (;;) {
    const rows = rowsOf(now);
    const many = now.steps.length > 0;
    const end: Choice<Action> = { label: done, value: { do: 'done' } };
    const action = await ctx.prompt.select<Action>(question, [
      ...(isChanged && many ? [end] : []),
      ...rows.map((row): Choice<Action> => ({ label: row.text, value: { do: 'row', row } })),
      { label: 'Add a step', value: { do: 'add' } },
      ...(many
        ? ([
            { label: 'Move a step', value: { do: 'move' } },
            { label: 'Remove a step', value: { do: 'remove' } },
          ] satisfies Choice<Action>[])
        : []),
      ...topicChoices(topics, now).map(({ value: topic, ...choice }) => ({
        ...choice,
        ...(topic.label === 'When it is done' ? { hint: endOf(now) } : {}),
        value: { do: 'topic', topic } as const,
      })),
      { label: 'Edit it as JSON', hint: 'in your editor', value: { do: 'json' } },
      ...(isChanged
        ? []
        : [{ label: 'Nothing, leave it as it is', value: { do: 'leave' } } as const]),
    ]);
    switch (action.do) {
      case 'leave':
        return { id: now.id, isSaved: false };
      case 'done': {
        let isSaved = false;
        await attempt(async (next) => {
          isSaved = await finish(next);
        });
        if (isSaved) return { id: now.id, isSaved };
        break;
      }
      case 'row':
        await attempt((next) => changeRow(session, next, action.row));
        break;
      case 'topic':
        await attempt((next) => action.topic.ask(session, next));
        break;
      case 'add':
        await attempt(async (next) => {
          const places = placesOf(next);
          const step = await askStep(session, next);
          const end = places.findLast(({ list }) => list.length === 1)!;
          const { list, index } =
            places.length === 1
              ? end
              : await ctx.prompt.select('Where does it go?', placeChoices(places), {
                  initial: end,
                });
          listAt(next, list).splice(index, 0, step);
        });
        break;
      case 'move':
        await attempt(async (next) => {
          const { list, index } = await askRow(ctx, next, 'Which step?');
          const [step] = listAt(next, list).splice(index, 1);
          const to = await ctx.prompt.select('Where does it go?', placeChoices(placesOf(next)));
          listAt(next, to.list).splice(to.index, 0, step!);
        });
        break;
      case 'remove':
        await attempt(async (next) => {
          const { list, index } = await askRow(ctx, next, 'Which step?');
          listAt(next, list).splice(index, 1);
        });
        break;
      case 'json':
        await attempt(async (next) => {
          const edited = await editJson(ctx, next);
          for (const field of Object.keys(next)) delete next[field as keyof Draft];
          Object.assign(next, edited);
        });
        break;
    }
  }
}

const placeChoices = (places: Place[]): Choice<Place>[] =>
  places.map((place) => ({ label: place.label, value: place }));

const askRow = (ctx: Context, draft: Draft, message: string) =>
  ctx.prompt.select(
    message,
    rowsOf(draft)
      .filter((row) => row.case === undefined)
      .map((row) => ({ label: row.text, value: row })),
  );

/** Changes one thing of a step, or of a case of a branch. */
async function changeRow(session: Session, draft: Draft, row: Row): Promise<void> {
  const { ctx } = session;
  const step = listAt(draft, row.list)[row.index]!;
  if (row.case !== undefined) {
    const cases = step.branch!;
    const at = row.case;
    const what = await ctx.prompt.select(`${row.text.trim()} Change what?`, [
      { label: 'What has to show for it', value: 'when' },
      ...(at > 0 ? [{ label: 'Look for it before the one above', value: 'up' }] : []),
      ...(cases.length > 1 ? [{ label: 'Remove it, with its steps', value: 'remove' }] : []),
    ]);
    if (what === 'when') cases[at]!.when.marker = await askCase(session, cases[at]!.when.marker);
    else {
      const [moved] = cases.splice(at, 1);
      if (what === 'up') cases.splice(at - 1, 0, moved!);
    }
    return;
  }
  const topic = await ctx.prompt.select(
    `${row.text.trim()} Change what?`,
    topicChoices(STEP_TOPICS, step),
  );
  await topic.ask(session, step);
}

/** Opens the document in the person's own editor, and reads it back. */
async function editJson(ctx: Context, draft: Draft): Promise<Draft> {
  const command =
    ctx.env.VISUAL || ctx.env.EDITOR || (process.platform === 'win32' ? 'notepad' : 'vi');
  const [program, ...args] = command.split(/\s+/);
  const dir = await mkdtemp(join(tmpdir(), 'stephook-edit-'));
  const file = join(dir, `${draft.id}.json`);
  try {
    await writeFile(file, `${JSON.stringify(draft, null, 2)}\n`, { mode: 0o600 });
    for (;;) {
      const { code } = await ctx.exec(program!, [...args, file], dir);
      if (code !== 0) {
        throw new CliError(
          `\`${command}\` did not open the file. Set EDITOR to your editor, such as \`code --wait\`.`,
        );
      }
      try {
        const edited: unknown = JSON.parse(await readFile(file, 'utf8'));
        const issues = checkDraft(edited);
        if (issues.length === 0) return edited as Draft;
        printIssues(ctx, issues);
      } catch (error) {
        ctx.out(`${paint(ctx).red(MARK.fail)} ${(error as Error).message}`);
      }
      if (!(await ctx.prompt.confirm('Open it again?', true))) throw new Cancelled();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
