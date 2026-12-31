import type { MarkerRef, StepKind } from '@stephook/protocol';
import type { PageMarker } from '@stephook/sdk/testing';
import type { Context } from '../context';
import type { FoundKey } from '../markers/scan';
import type { Choice } from '../prompt';
import { valueFrom, wrongWith } from './values';

/** What the questions know: the marked elements of the page and of the source. */
export interface Session {
  ctx: Context;
  /** What is marked on the page that was opened. None when none was. */
  markers: readonly PageMarker[];
  keys: readonly FoundKey[];
  /** The variables the source gives `stephook.init`. */
  variables: readonly string[];
}

/** One thing that can be changed, and the question that changes it. */
export interface Topic<T> {
  label: string;
  /** The fields of the format it asks about. A test holds the format against these. */
  covers: readonly string[];
  /** Whether it has a place here. */
  when?: (value: T) => boolean;
  /** What is there now. */
  now?: (value: T) => string | undefined;
  /** Asks, and changes the value. */
  ask: (session: Session, value: T) => Promise<void>;
}

/** Lets a person pick what to change. */
export const topicChoices = <T>(topics: readonly Topic<T>[], value: T): Choice<Topic<T>>[] =>
  topics
    .filter(({ when }) => when === undefined || when(value))
    .map((topic) => {
      const now = topic.now?.(value);
      return { label: topic.label, ...(now ? { hint: now } : {}), value: topic };
    });

const LONG_LIST = 10;

const KEY = /^[a-z0-9-]{1,64}$/;

export const markerOn = ({ markers }: Session, key: string) =>
  markers.find((marker) => marker.key === key);

/** Asks which marked element. Those that fit the step come first, then the rest of the source. */
export async function askKey(
  session: Session,
  message: string,
  { kind, now }: { kind?: StepKind | undefined; now?: string | undefined } = {},
): Promise<string> {
  const { ctx, markers, keys } = session;
  const acts = kind !== undefined && kind !== 'waitFor' && kind !== 'read';
  const fits = (marker: PageMarker) => !acts || marker.steps.includes(kind);
  const onPage = [...markers.filter(fits), ...markers.filter((each) => !fits(each))].map(
    (marker) => ({
      key: marker.key,
      hint: [
        marker.element,
        marker.label && `"${marker.label}"`,
        fits(marker) ? '' : "a step like this can't use it",
      ]
        .filter(Boolean)
        .join('  '),
    }),
  );
  const seen = new Set(onPage.map(({ key }) => key));
  const inSource = keys
    .filter(({ key }) => !seen.has(key))
    .map(({ key, sources }) => ({ key, hint: `in ${sources[0]}` }));
  const all = [...onPage, ...inSource];
  if (now !== undefined && !all.some(({ key }) => key === now)) {
    all.unshift({ key: now, hint: 'not found in your source' });
  }
  const typed = Symbol('typed');
  const picked =
    all.length === 0
      ? typed
      : await ctx.prompt.select<string | symbol>(
          message,
          [
            ...all.map(({ key, hint }) => ({ label: key, hint, value: key })),
            { label: 'Another one, by its name', value: typed },
          ],
          { initial: now, search: all.length > LONG_LIST },
        );
  if (typeof picked === 'string') return picked;
  return ctx.prompt.text(all.length === 0 ? message : 'Its data-stephook', {
    hint: 'such as quote-submit',
    check: (answer) =>
      KEY.test(answer)
        ? undefined
        : 'Type the value of its data-stephook: lowercase letters, digits and hyphens.',
  });
}

/** Asks which of the elements that share a key. */
export async function askWhich(
  { ctx, ...session }: Session,
  key: string,
  now: string | undefined,
): Promise<MarkerRef> {
  const { ids = [] } = markerOn({ ctx, ...session }, key) ?? {};
  const any = Symbol('any');
  const typed = Symbol('typed');
  const all = now === undefined || ids.includes(now) ? ids : [now, ...ids];
  const picked = await ctx.prompt.select<string | symbol>(
    `Which ${key}?`,
    [
      { label: 'The only one on the page', value: any },
      ...all.map((id) => ({ label: id, value: id })),
      { label: 'Another one, by its data-stephook-id', value: typed },
    ],
    { initial: now, search: all.length > LONG_LIST },
  );
  if (picked === any) return { key };
  if (typeof picked === 'string') return { key, value: picked };
  return {
    key,
    value: await ctx.prompt.text('Its data-stephook-id', { check: needed }),
  };
}

export const needed = (answer: string) => (answer === '' ? 'Type an answer.' : undefined);

/** Asks for a number that may be left out. */
export async function askNumber(
  { ctx }: Session,
  message: string,
  now: number | undefined,
  options: { whole?: boolean; min?: number; max?: number; empty: string },
): Promise<number | undefined> {
  const { whole = true, min = -Infinity, max = Infinity, empty } = options;
  const read = (typed: string) => {
    const value = valueFrom(typed, whole ? 'integer' : 'number') as number;
    if (value < min) throw new Error(`Use ${min} or more.`);
    if (value > max) throw new Error(`Use ${max} or less.`);
    return value;
  };
  const typed = await ctx.prompt.text(`${message} Leave it empty ${empty}.`, {
    value: now?.toString(),
    check: wrongWith(read),
  });
  return typed === '' ? undefined : read(typed);
}
