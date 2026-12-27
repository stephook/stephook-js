import type { Page } from '@playwright/test';
import {
  locatorOf,
  stepId,
  walkSteps,
  type ConfirmLevel,
  type JourneyData,
  type RunGoal,
  type StepData,
} from '@stephook/protocol';
import { withId, withKey } from '../markers';
import type { Performs } from '../dev-hook';
import type { PerformError, PerformResult, PerformStatus } from '../perform/result';
import { journeysFrom, ownJourney, type JourneysSource } from './journeys';
import { listen, type HeardEvent, type PageState } from './page';

/** Inside the page, where Playwright runs the functions below, nothing outside them exists. */
type Held = { __stephookTest: PageState };

export interface RunOptions {
  /**
   * What to do at each `confirm`, with the site's own control: press it (`accept`, the default) or
   * say no (`decline`). The helper only presses what a person could press. `stop` presses nothing:
   * the run ends at the first one, with the path `waiting_for_confirmation`.
   */
  confirm?: 'accept' | 'decline' | 'stop';
  /**
   * The journeys, so the helper knows which step is a `confirm`. Defaults to the file that
   * `serveLocalBundle` serves the page, or else to the project's local drafts or pulled file. Pass
   * them when the page holds journeys from somewhere else, or pass the journey in place of its id.
   */
  journeys?: JourneysSource;
  /** Milliseconds for the whole run. Defaults to 30 000. */
  timeout?: number;
}

/** What went wrong with the element a step looked for. */
export interface MarkerFault {
  /** The `data-stephook` the step looks for. */
  key: string;
  value?: string;
  problem?: 'missing' | 'wrong_kind' | 'repeated';
  /** What was there instead. */
  found?: string;
}

/**
 * What the helper found about one confirmation: whether the site's control needs the person at the
 * level the journey declares.
 *
 * - `ok`: it does, as far as the helper can tell.
 * - `no_user_verification`: a `passkey` step whose control did not ask for a passkey with user
 *   verification (`navigator.credentials.get` with `userVerification: 'required'`).
 * - `no_approved_marker`: an `out-of-band` step with no `approved` marker, so pressing the control
 *   passes it.
 * - `not_checked`: a `passkey` step in a browser other than Chromium, where the helper can't check.
 */
export interface ConfirmCheck {
  /** The step's id. */
  step: string;
  level: ConfirmLevel;
  /** The `data-stephook` of the site's control. */
  marker: string;
  result: 'ok' | 'no_user_verification' | 'no_approved_marker' | 'not_checked';
}

/** How a run went. Pass it to `expectJourney`. */
export interface JourneyRun {
  /** The journey's id. */
  journey: string;
  /**
   * How the run ended: a path, `rejected` (the site refused a value), `not_run`, or
   * `waiting_for_confirmation` when the helper was told to stop there.
   */
  path: PerformStatus | 'waiting_for_confirmation';
  /** Whether the journey's goal was met. */
  goal?: RunGoal;
  /** The step the run ended at, when it did not complete. */
  stoppedAt?: string;
  /** What stopped it, with the step. */
  error?: PerformError;
  /** The marker involved, when a step could not use its element. */
  marker?: MarkerFault;
  /** The `read` values, by step id. */
  results?: Record<string, unknown>;
  /** The goal's `report` fields. */
  report?: Record<string, unknown>;
  /** What `perform` said to do next. */
  message?: string;
  /** Each confirmation the helper answered, and what it found about the site's control. */
  confirmations: ConfirmCheck[];
  /** Every SDK event the run produced, in order. */
  events: HeardEvent[];
}

const MISSING_SDK =
  'There is no StepHook SDK on the page. Load the script tag, or import `stephook` from ' +
  '@stephook/sdk/browser in the page, and call `stephook.init`.';

/** Waits for the SDK to be on the page and listens to it. */
export async function attach(page: Page, timeout: number): Promise<void> {
  try {
    await page.waitForFunction(
      () => {
        // An SDK from npm is under a registry symbol until the page is opened by a helper.
        const w = window as unknown as Record<PropertyKey, { init?: unknown } | undefined>;
        w.stephook ??= w[Symbol.for('stephook')];
        return typeof w.stephook?.init === 'function';
      },
      undefined,
      { timeout: Math.min(timeout, 10_000) },
    );
  } catch (error) {
    throw new Error(MISSING_SDK, { cause: error });
  }
  await page.evaluate(listen, []);
}

function stepsOf(data: JourneyData | undefined) {
  const confirms = new Set<string>();
  const steps = data ? [...walkSteps(data.steps)] : [];
  for (const step of steps) if (step.confirm !== undefined) confirms.add(stepId(step));
  return { confirms, first: steps[0] && stepId(steps[0]), steps };
}

const attr = (key: string, value?: string) =>
  `${withKey(key)}${value === undefined ? '' : withId(value)}`;

/** How long a control has, once pressed, to ask for a passkey. */
const PASSKEY_WAIT = 1_000;

/**
 * Watches for a passkey request in Chromium, with a virtual authenticator so that no browser prompt
 * opens. Returns what it saw once the control was pressed, or `undefined` in another browser.
 */
async function watchPasskey(page: Page) {
  if (page.context().browser()?.browserType().name() !== 'chromium') return undefined;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  // Only records what the page asks for. The request itself goes on to the virtual authenticator.
  await page.evaluate(() => {
    const store = (window as unknown as { __stephookPasskey?: string[] }).__stephookPasskey;
    if (store) return void (store.length = 0);
    const asked: string[] = ((
      window as unknown as { __stephookPasskey: string[] }
    ).__stephookPasskey = []);
    const { credentials } = navigator;
    const get = credentials.get.bind(credentials);
    credentials.get = (options) => {
      asked.push(options?.publicKey?.userVerification ?? 'preferred');
      return get(options);
    };
  });
  return async (): Promise<boolean> => {
    const deadline = Date.now() + PASSKEY_WAIT;
    let asked: string[] = [];
    while (Date.now() < deadline) {
      asked = await page.evaluate(
        () => (window as unknown as { __stephookPasskey: string[] }).__stephookPasskey,
      );
      if (asked.includes('required')) break;
      await page.waitForTimeout(50);
    }
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {});
    await cdp.detach().catch(() => {});
    return asked.includes('required');
  };
}

const levelOf = (step: StepData): ConfirmLevel => step.level ?? 'ask';

/**
 * Presses the site's own control for a confirmation, or throws what the page lacks. Returns what
 * it found about the control, or `undefined` when the control isn't there yet.
 */
async function answer(
  page: Page,
  data: JourneyData,
  id: string,
  how: 'accept' | 'decline' | 'stop',
): Promise<ConfirmCheck | 'stop' | undefined> {
  const step = [...walkSteps(data.steps)].find((each) => stepId(each) === id)!;
  const { key, value } = locatorOf(step)!;
  const own = page.locator(attr(key, value)).first();
  if (!(await own.isVisible())) return undefined;
  if (how === 'stop') return 'stop';
  const level = levelOf(step);
  const check: ConfirmCheck = { step: id, level, marker: key, result: 'ok' };
  if (level === 'out-of-band' && step.approved === undefined) check.result = 'no_approved_marker';
  const passkey = level === 'passkey' && how === 'accept' ? await watchPasskey(page) : undefined;
  if (level === 'passkey' && how === 'accept' && passkey === undefined) {
    check.result = 'not_checked';
  }
  const verdict = page.locator(
    `${attr(key, value)} ${attr(`${key}-${how === 'accept' ? 'approve' : 'decline'}`)}`,
  );
  if ((await verdict.count()) > 0) {
    await verdict.first().click();
  } else if (how === 'accept') {
    await own.click();
  } else if (await own.evaluate((element) => element instanceof HTMLDialogElement)) {
    await page.keyboard.press('Escape');
  } else {
    throw new Error(
      `Journey "${data.id}" cannot be declined at "${id}": the page has no element with data-stephook="${key}-decline" inside the confirmation, and it is not a <dialog>.`,
    );
  }
  if (passkey && !(await passkey())) check.result = 'no_user_verification';
  return check;
}

interface Heard {
  result: PerformResult | undefined;
  events: HeardEvent[];
}

/** What the page has said since event number `from`. A page that loads again forgets all of it. */
async function heard(page: Page, id: string, from: number): Promise<Heard> {
  let lost: unknown;
  const seen = await page
    .evaluate((start) => {
      const store = (window as unknown as Partial<Held>).__stephookTest;
      return store && { result: store.result, events: store.events.slice(start) };
    }, from)
    .catch((error: unknown) => {
      if (!/context was destroyed|navigation/i.test(String(error))) throw error;
      lost = error;
    });
  if (seen) return seen as Heard;
  throw new Error(
    `The page loaded again while journey "${id}" ran, and the run was lost with it. If you just changed a file, your dev server reloaded the page: run the journey again.`,
    { cause: lost },
  );
}

/**
 * Performs a journey on the page as a test, by its id, and says how it went.
 *
 * It calls `perform` on the `test` channel, so the run is recorded as a test's. At each `confirm`
 * it presses the site's own control, the way a person would, or declines. It does nothing else to
 * the page. The journey must be registered on the page already.
 */
export async function runJourney(
  page: Page,
  journey: string | JourneyData,
  args: Record<string, unknown> = {},
  options: RunOptions = {},
): Promise<JourneyRun> {
  const { confirm = 'accept', timeout = 30_000 } = options;
  const id = typeof journey === 'string' ? journey : journey.id;
  const data =
    typeof journey === 'object'
      ? journey
      : options.journeys
        ? journeysFrom(options.journeys).find((each) => each.id === id)
        : ownJourney(page, id);
  const { confirms, first } = stepsOf(data);

  await attach(page, timeout);
  const from = await page.evaluate(() => (window as unknown as Held).__stephookTest.events.length);
  await page.evaluate(
    ([name, given]) => {
      // Serialised into the page, so it names the symbol of `PERFORM` itself.
      const perform = (window as unknown as { stephook: Performs }).stephook[
        Symbol.for('stephook.perform')
      ];
      if (!perform) {
        throw new Error('The page has another version of @stephook/sdk than this helper.');
      }
      const store = (window as unknown as Held).__stephookTest;
      delete store.result;
      void perform(name, given, {
        channel: 'test',
        signal: (store.stop = new AbortController()).signal,
      }).then((result) => {
        store.result = result;
      });
    },
    [id, args] as const,
  );

  const deadline = Date.now() + timeout;
  let pressed = -1;
  const confirmations: ConfirmCheck[] = [];
  let seen: Heard;
  for (;;) {
    seen = await heard(page, id, from);
    if (seen.result) break;
    const moves = seen.events.filter((event) => event.type === 'transition' && !event.offPath);
    const current = (moves.at(-1)?.to as string | undefined) ?? first;
    if (data && current !== undefined && confirms.has(current) && pressed < moves.length) {
      const check = await answer(page, data, current, confirm);
      if (check === 'stop') {
        // Ends the call, so nothing goes on by itself once the helper has answered.
        await page.evaluate(() => (window as unknown as Held).__stephookTest.stop?.abort());
        return {
          journey: id,
          path: 'waiting_for_confirmation',
          stoppedAt: current,
          confirmations,
          events: seen.events,
        };
      }
      if (check) {
        pressed = moves.length;
        confirmations.push(check);
      }
    }
    if (Date.now() > deadline) {
      const hint =
        data === undefined
          ? ' If it is waiting at a confirmation, give the helper the journeys (option `journeys`) so that it can answer.'
          : '';
      throw new Error(
        `Journey "${id}" had not finished after ${timeout} ms${current ? `; it was at step "${current}"` : ''}.${hint}`,
      );
    }
    await page.waitForTimeout(50);
  }
  const result = seen.result;
  // The call can answer a moment before the event that says why is heard.
  for (let waited = 0; result.status === 'failed' && waited < 1000; waited += 50) {
    if (seen.events.some((event) => event.type === 'step_error')) break;
    await page.waitForTimeout(50);
    seen = await heard(page, id, from);
  }
  const { events } = seen;

  const fault = events.findLast((event) => event.type === 'step_error');
  const declined = events.findLast(
    (event) => event.type === 'transition' && event.cause === 'declined',
  );
  const moves = events.filter((event) => event.type === 'transition' && !event.offPath);
  const stopped =
    result.status === 'completed'
      ? undefined
      : (result.error?.step ??
        (fault?.stepId as string | undefined) ??
        (declined?.stepId as string | undefined) ??
        (moves.at(-1)?.to as string | undefined) ??
        first);
  const { status, goal, error, results, report, message } = result;
  return {
    journey: id,
    path: status,
    ...(goal !== undefined && { goal }),
    ...(stopped !== undefined && { stoppedAt: stopped }),
    ...(error !== undefined && { error }),
    ...(fault?.marker !== undefined && {
      marker: {
        key: fault.marker,
        ...(fault.value !== undefined && { value: fault.value }),
        ...(fault.problem !== undefined && {
          problem: fault.problem as NonNullable<MarkerFault['problem']>,
        }),
        ...(fault.found !== undefined && { found: fault.found }),
      },
    }),
    ...(results !== undefined && { results }),
    ...(report !== undefined && { report }),
    ...(message !== undefined && { message }),
    confirmations,
    events,
  };
}
