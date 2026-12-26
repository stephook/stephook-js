import type { Page } from '@playwright/test';
import { withKey } from '../markers';
import { attach } from './run';
import { listen, type HeardEvent } from './page';

export interface LinkOptions {
  /**
   * Values the page's fields must hold once the link has filled them, by `data-stephook`. The
   * value a person would see in the field.
   */
  fields?: Record<string, string>;
  /** Milliseconds to wait for the link to be acted on. Defaults to 15 000. */
  timeout?: number;
}

/** What opening a link did. */
export interface LinkRun {
  journey: string;
  /**
   * The step the link stopped at: the first `confirm`, or the first `click` before it on a button
   * rather than a link to another page of the site, which the user presses.
   */
  stoppedAt?: string;
  /** The names of the arguments the link left for the user. Never values. */
  left: { missing: string[]; invalid: string[]; ignored: string[]; unknown: number };
  events: HeardEvent[];
}

const fail = (message: string): never => {
  throw new Error(message);
};

/**
 * Opens a journey link, and checks that the page was filled and that the run stopped at the first
 * `confirm`, or at a button before it, without pressing it. It never presses either: a link never
 * submits.
 *
 * The helper listens before the page's own code runs, so nothing from the start of the page is
 * missed. The SDK shows itself to the helper as `window.stephook`, from npm or a script tag.
 */
export async function openJourneyLink(
  page: Page,
  url: string,
  options: LinkOptions = {},
): Promise<LinkRun> {
  const timeout = options.timeout ?? 15_000;
  await page.addInitScript(listen, []);
  // A link opened on the page that is already there is read without a page load, so what was heard
  // before it doesn't count. A page that loads starts with nothing heard.
  const held = () =>
    page.evaluate(() => ({
      load: performance.timeOrigin,
      count:
        (window as unknown as { __stephookTest?: { events: unknown[] } }).__stephookTest?.events
          .length ?? 0,
    }));
  await page.evaluate(listen, []).catch(() => undefined);
  const before = await held().catch(() => undefined);
  await page.goto(url);
  await attach(page, timeout);
  const settled = (events: HeardEvent[]) =>
    events.some((event) =>
      ['link_performed', 'link_ignored', 'unknown_journey'].includes(event.type),
    );
  const read = () =>
    page.evaluate(
      (earlier) =>
        (
          window as unknown as { __stephookTest: { events: HeardEvent[] } }
        ).__stephookTest.events.slice(earlier?.load === performance.timeOrigin ? earlier.count : 0),
      before,
    );
  const deadline = Date.now() + timeout;
  let events = await read();
  while (!settled(events)) {
    if (Date.now() > deadline) {
      return fail(
        `The link ${url} was not acted on within ${timeout} ms: no journey link was read on the page.`,
      );
    }
    await page.waitForTimeout(50);
    events = await read();
  }
  const ignored = events.find((event) => event.type === 'link_ignored');
  if (ignored) return fail(`The link ${url} was ignored: ${ignored.reason}.`);
  const unknown = events.find((event) => event.type === 'unknown_journey');
  if (unknown)
    return fail(`The link ${url} names a journey the page does not have ("${unknown.name}").`);

  const performed = events.find((event) => event.type === 'link_performed')!;
  const journey = String(performed.journeyId ?? '');
  // Another journey's run, such as one the person finished just before, says nothing of the link.
  const own = events.filter(
    (event) => event.journeyId === undefined || event.journeyId === journey,
  );
  const fault = own.find((event) => event.type === 'step_error');
  if (performed.status !== 'waiting_for_confirmation') {
    const why = fault
      ? `step "${fault.stepId}" looks for data-stephook="${fault.marker}": ${fault.problem ?? fault.errorKind}`
      : `${performed.errorKind ?? 'no error'}${performed.stepId ? ` at step "${performed.stepId}"` : ''}`;
    return fail(
      `Journey "${journey}", opened by link, ended ${performed.status} and did not stop at a confirmation (${why}).`,
    );
  }
  if (own.some((event) => event.type === 'run_ended' || event.type === 'confirm')) {
    return fail(`Journey "${journey}" went past the first confirmation when opened by link.`);
  }
  for (const [key, expected] of Object.entries(options.fields ?? {})) {
    const field = page.locator(withKey(key)).first();
    const actual = await field.inputValue().catch(() => undefined);
    if (actual !== expected) {
      return fail(
        `Journey "${journey}", opened by link, did not fill data-stephook="${key}" as expected: ${actual === undefined ? 'no such field' : `it holds "${actual}", not "${expected}"`}.`,
      );
    }
  }
  const moves = own.filter((event) => event.type === 'transition' && !event.offPath);
  const opened = own.find((event) => event.type === 'partial_fill');
  return {
    journey,
    ...(moves.at(-1)?.to !== undefined && { stoppedAt: moves.at(-1)!.to as string }),
    left: {
      missing: opened?.missing ?? [],
      invalid: opened?.invalid ?? [],
      ignored: opened?.ignored ?? [],
      unknown: opened?.unknown ?? 0,
    },
    events,
  };
}
