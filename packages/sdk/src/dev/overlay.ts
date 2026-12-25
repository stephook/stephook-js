import {
  collectArgs,
  isLoopback,
  isSecret,
  kindsOf,
  locatorOf,
  renderBrief,
  stepId,
  walkSteps,
  type Adapter,
  type JourneyData,
  type JsonSchema,
  type SiteBundle,
} from '@stephook/protocol';
import { journeyLines, journeySentences, type Sentence } from '@stephook/protocol/sentences';
import { DEV, type DevView } from '../dev-hook';
import type { StephookEvent } from '../events';
import type { Stephook } from '../shell';

/** The overlay's element name. A production build is checked for it, and must not hold it. */
export const OVERLAY_TAG = 'stephook-dev-overlay';

export interface OverlayOptions {
  /** Where the site serves its briefs, as given to `brief()` on the server. Defaults to `/steps`. */
  briefPrefix?: string;
  /** Opens the panel at once, instead of showing only its button. */
  open?: boolean;
}

/** What the overlay knows of a journey's run on this page, from the SDK's events. */
interface Live {
  runId?: string;
  state?: string;
  channel?: string;
  ended?: { path: string; goal: string; reason?: string };
  errors: string[];
}

/** A value to start from for an argument: its first example, its default, or its first choice. */
export function exampleValue(schema: JsonSchema): unknown {
  const {
    examples,
    default: fallback,
    enum: choices,
    type,
  } = schema as JsonSchema & {
    examples?: unknown[];
    default?: unknown;
    enum?: unknown[];
  };
  if (Array.isArray(examples) && examples.length > 0) return examples[0];
  if (fallback !== undefined) return fallback;
  if (Array.isArray(choices) && choices.length > 0) return choices[0];
  if (type === 'number' || type === 'integer') return 1;
  if (type === 'boolean') return true;
  return '';
}

/** Example arguments for a journey, from its `fill` and `choose` steps' schemas. */
export function exampleArgs(journey: JourneyData): Record<string, unknown> {
  const args = collectArgs(journey);
  return Object.fromEntries(
    Object.entries(args.properties).map(([name, schema]) => [name, exampleValue(schema)]),
  );
}

/** The link that starts a journey with these values, in the shape the site's settings name. */
export function exampleLink(
  journey: JourneyData,
  args: Record<string, unknown>,
  origin: string,
  shape: 'fragment' | 'hash-route' = 'fragment',
): string {
  const properties = collectArgs(journey).properties;
  const names = [
    `sh.journey=${encodeURIComponent(journey.id)}`,
    ...Object.entries(args)
      // A link never carries a password, a payment detail or a code.
      .filter(([name, value]) => value !== '' && properties[name] && !isSecret(properties[name]))
      .map(([name, value]) => `sh.${name}=${encodeURIComponent(String(value))}`),
  ];
  const start = journey.start ?? '/';
  return shape === 'hash-route'
    ? `${origin}/#${start}?${names.join('&')}`
    : `${origin}${start}#${names.join('&')}`;
}

/** The adapters a journey is offered through, as its settings say. */
const exposed = (entry: DevView['journeys'][number]): readonly Adapter[] =>
  entry.resolver.expose().value;

/**
 * A prompt for a coding agent on this machine, written from fixed text and the journey's own
 * fields: never from text on the page.
 */
export function promptFor(
  journey: JourneyData,
  args: Record<string, unknown>,
  options: { briefUrl?: string; link?: string; toolName?: string },
): string {
  const goal = journey.title ?? journey.tool?.description ?? journey.id;
  const values = Object.entries(args)
    .filter(([, value]) => value !== '')
    .map(([name, value]) => `- ${name}: ${JSON.stringify(value)}`);
  const withValues = values.length > 0 ? ['', 'Use these values:', ...values] : [];
  const stop =
    'Stop at the page\u2019s own confirmation and tell me: I will confirm it myself on the page.';
  if (options.briefUrl) {
    return [
      `Read ${options.briefUrl}. It describes tasks on this site, each as a link that opens the page`,
      'with the details filled in.',
      '',
      `Use it to do this task: ${goal}.`,
      ...withValues,
      '',
      stop,
    ].join('\n');
  }
  if (options.link) {
    return [`Open ${options.link} to do this task: ${goal}.`, '', stop].join('\n');
  }
  return [
    `On the page that is open, call the WebMCP tool ${options.toolName ?? journey.id} to do this task: ${goal}.`,
    ...withValues,
    '',
    stop,
  ].join('\n');
}

/** What a run came to, in the SDK's own names: a path, step ids and error kinds. */
export interface Outcome {
  path?: string;
  goal?: string;
  errors: readonly string[];
}

/**
 * What to hand a coding agent when a run didn't work: what the journey does, what happened, and the
 * commands to change it with. Like the prompt above, it holds nothing the page said.
 */
export function fixPromptFor(journey: JourneyData, outcome: Outcome): string {
  const { path, goal, errors } = outcome;
  return [
    `The StepHook journey "${journey.id}" didn't work on my page (${location.pathname}). It does this:`,
    '',
    ...journeyLines(journey),
    '',
    `The run ended ${path ?? 'early'}${goal ? `, with its goal ${goal}` : ''}.`,
    ...errors.map((error) => `- ${error}`),
    '',
    'Find out why, in the source and in the journey:',
    '',
    `1. Read it with \`npx stephook drafts show ${journey.id} --json\`, and the format with \`npx stephook context\`.`,
    '2. Fix the data-stephook-key markers in the source, or change the journey and save it with `npx stephook drafts save <file>`. Don\u2019t change what the page shows or does.',
    `3. Run it with \`npx stephook try ${journey.id} --url ${location.origin}\` until it works. It stops at a confirmation by itself. Leave that to me.`,
  ].join('\n');
}

/** Each step's sentence by its id, with those inside a branch. */
function sentencesOf(journey: JourneyData): Map<string, string> {
  const found = new Map<string, string>();
  const add = (sentences: Sentence[]): void => {
    for (const { step, text, cases } of sentences) {
      if (step !== undefined) found.set(step, text);
      for (const { when, steps } of cases ?? []) {
        // The first step of a case says when the case is taken.
        const [first] = steps;
        add(steps);
        if (first?.step !== undefined) found.set(first.step, `${when} ${first.text}`);
      }
    }
  };
  add(journeySentences(journey));
  return found;
}

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; font-family: 'Public Sans', system-ui, sans-serif; }
.toggle { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; border: 0; border-radius: 999px;
  padding: 8px 14px; background: #0f1b2d; color: #f6b93b; font: 600 13px/1 'Figtree', system-ui, sans-serif;
  cursor: pointer; box-shadow: 0 2px 8px rgb(0 0 0 / .3); }
.panel { position: fixed; right: 16px; bottom: 60px; z-index: 2147483647; width: min(420px, calc(100vw - 32px));
  max-height: min(70vh, 640px); overflow: auto; background: #fff; color: #0f1b2d; border-radius: 10px;
  box-shadow: 0 8px 28px rgb(0 0 0 / .25); font-size: 13px; line-height: 1.4; }
.panel[hidden] { display: none; }
header { position: sticky; top: 0; background: #0f1b2d; color: #fff; padding: 10px 12px; display: flex;
  gap: 8px; align-items: center; justify-content: space-between; }
header strong { font-family: 'Figtree', system-ui, sans-serif; color: #f6b93b; }
header small { color: #c9d2e0; }
button.small { border: 1px solid #c9d2e0; background: #fff; color: #0f1b2d; border-radius: 6px; padding: 3px 8px;
  font-size: 12px; cursor: pointer; }
header button.small { background: transparent; color: #fff; border-color: #51607a; }
section { padding: 10px 12px; border-top: 1px solid #e6eaf0; }
h3 { margin: 0 0 2px; font: 600 14px/1.3 'Figtree', system-ui, sans-serif; }
.muted { color: #5b6880; }
.tag { display: inline-block; border-radius: 4px; padding: 0 5px; margin-right: 4px; background: #eef1f6;
  font-size: 11px; }
.tag.off { background: #fde8e8; color: #9b1c1c; }
ol { margin: 6px 0; padding-left: 20px; }
li.current { font-weight: 600; color: #b45309; }
li.missing .key { color: #9b1c1c; text-decoration: underline wavy; }
code, textarea, pre { font-family: 'Atkinson Hyperlegible Mono', ui-monospace, monospace; font-size: 12px; }
textarea { width: 100%; min-height: 64px; margin: 6px 0; border: 1px solid #c9d2e0; border-radius: 6px; padding: 6px; }
pre { white-space: pre-wrap; word-break: break-word; background: #f6f8fb; border-radius: 6px; padding: 6px; margin: 6px 0 0; }
.row { display: flex; gap: 6px; flex-wrap: wrap; }
.box { position: fixed; z-index: 2147483646; pointer-events: none; border: 2px solid #f6b93b; border-radius: 3px; }
.box.focus { border-color: #b45309; background: rgb(246 185 59 / .15); }
.box span { position: absolute; left: -2px; top: -18px; background: #0f1b2d; color: #f6b93b; font-size: 11px;
  padding: 1px 4px; border-radius: 3px; white-space: nowrap; }
`;

type Child = Node | string | false | undefined;

function el(tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  for (const child of children) {
    if (child === false || child === undefined) continue;
    // Text from a journey or the page is only ever set as text.
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

const markerSelector = (key: string) => `[data-stephook-key="${CSS.escape(key)}"]`;

/** The key of each step, in document order, with its id. */
const stepsOf = (journey: JourneyData) =>
  [...walkSteps(journey.steps)].map((step) => ({
    id: stepId(step),
    kind: kindsOf(step)[0] ?? '?',
    key: locatorOf(step)?.key,
    variable: step.variable,
  }));

/** The path without slashes at either end. A loop, not a regex: the prefix is the caller's. */
function trimSlashes(path: string): string {
  let start = 0;
  let end = path.length;
  while (start < end && path[start] === '/') start += 1;
  while (end > start && path[end - 1] === '/') end -= 1;
  return path.slice(start, end);
}

/**
 * Shows the development overlay: the page's journeys and the briefs that name them, each step's
 * marker and whether the page has it, the run as it goes, and a way to run a journey and to copy a
 * prompt for a coding agent. It only reads the page and the SDK: it changes nothing on the page,
 * and runs a journey only through `perform`, on the `test` channel.
 *
 * It opens only on this machine (localhost, a name under `.localhost`, 127.0.0.1 or [::1]), and is
 * its own entry point, so a production bundle that doesn't import it holds none of it. Returns the
 * function that removes it.
 */
export function overlay(stephook: Stephook, options: OverlayOptions = {}): () => void {
  if (typeof document === 'undefined') return () => {};
  if (!isLoopback(location.hostname)) {
    console.warn('[stephook] The dev overlay opens only on this machine, such as on localhost.');
    return () => {};
  }
  const read = (stephook as unknown as Record<symbol, (() => DevView) | undefined>)[DEV];
  if (typeof read !== 'function') {
    console.warn('[stephook] The dev overlay needs the SDK from @stephook/sdk/browser.');
    return () => {};
  }

  const prefix = `/${trimSlashes(options.briefPrefix ?? '/steps')}`;
  const host = el(OVERLAY_TAG);
  const root = host.attachShadow({ mode: 'open' });
  root.append(el('style', {}, STYLE));
  const toggle = el(
    'button',
    { class: 'toggle', type: 'button', 'aria-expanded': 'false' },
    'StepHook',
  );
  const panel = el('div', { class: 'panel', role: 'dialog', 'aria-label': 'StepHook dev overlay' });
  panel.hidden = true;
  const boxes = el('div');
  root.append(toggle, panel, boxes);
  document.body.append(host);

  const live = new Map<string, Live>();
  const args = new Map<string, string>();
  const results = new Map<string, string>();
  let showMarkers = false;
  let focusKey: string | undefined;
  let frame = 0;

  const liveOf = (id: string) => {
    let entry = live.get(id);
    if (!entry) live.set(id, (entry = { errors: [] }));
    return entry;
  };

  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) render();
  };
  toggle.addEventListener('click', () => setOpen(panel.hidden === true));

  const drawBoxes = () => {
    frame = 0;
    boxes.replaceChildren();
    if (!showMarkers && focusKey === undefined) return;
    const selector = showMarkers ? '[data-stephook-key]' : markerSelector(focusKey!);
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      if (host.contains(element)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      const key = element.dataset.stephookKey ?? '';
      const value = element.dataset.stephookValue;
      const box = el(
        'div',
        { class: key === focusKey ? 'box focus' : 'box' },
        el('span', {}, value ? `${key} = ${value}` : key),
      );
      Object.assign(box.style, {
        left: `${rect.left - 2}px`,
        top: `${rect.top - 2}px`,
        width: `${rect.width + 4}px`,
        height: `${rect.height + 4}px`,
      });
      boxes.append(box);
    }
  };
  const redraw = () => {
    if (!frame) frame = requestAnimationFrame(drawBoxes);
  };
  addEventListener('scroll', redraw, true);
  addEventListener('resize', redraw);

  const copy = async (text: string, button: HTMLElement) => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Copy failed: select the text below';
    }
  };

  const briefsOf = (bundle: SiteBundle | undefined, id: string) =>
    (bundle?.briefs ?? []).filter((brief) => brief.journeys.includes(id));

  const journeyCard = (
    entry: DevView['journeys'][number],
    bundle: SiteBundle | undefined,
    variables: string[],
  ) => {
    const { journey, resolver } = entry;
    const run = live.get(journey.id);
    const adapters = exposed(entry);
    const toolName = resolver.tool('name').value;
    const toolDescription = resolver.tool('description').value;
    const stopped = resolver.stopped();

    const sentences = sentencesOf(journey);
    const steps = stepsOf(journey).map(({ id, kind, key, variable }) => {
      const count = key ? document.querySelectorAll(markerSelector(key)).length : 0;
      const missing = key !== undefined && count === 0;
      const item = el(
        'li',
        { class: [run?.state === id ? 'current' : '', missing ? 'missing' : ''].join(' ').trim() },
        sentences.get(id) ?? kind,
        key && missing
          ? el('span', { class: 'muted' }, ' ', el('code', { class: 'key' }, key))
          : '',
        variable
          ? el(
              'span',
              { class: 'muted' },
              ` {{${variable}}}: ${variables.includes(variable) ? 'set' : 'not set'} on this page`,
            )
          : '',
        missing ? el('span', { class: 'muted' }, ' not on this page') : '',
        count > 1 ? el('span', { class: 'muted' }, ` ×${count}`) : '',
      );
      if (key) {
        item.addEventListener('mouseenter', () => {
          focusKey = key;
          redraw();
        });
        item.addEventListener('mouseleave', () => {
          focusKey = undefined;
          redraw();
        });
      }
      return item;
    });

    const text = args.get(journey.id) ?? JSON.stringify(exampleArgs(journey), null, 2);
    const input = el('textarea', {
      'aria-label': `Arguments for ${journey.id}`,
      spellcheck: 'false',
    });
    (input as HTMLTextAreaElement).value = text;
    input.addEventListener('input', () =>
      args.set(journey.id, (input as HTMLTextAreaElement).value),
    );

    const parsed = (): Record<string, unknown> | undefined => {
      try {
        const value = JSON.parse((input as HTMLTextAreaElement).value || '{}') as unknown;
        return typeof value === 'object' && value !== null
          ? (value as Record<string, unknown>)
          : undefined;
      } catch {
        return undefined;
      }
    };

    const runButton = el('button', { class: 'small', type: 'button' }, 'Run');
    runButton.addEventListener('click', () => {
      const values = parsed();
      if (!values) {
        results.set(journey.id, 'The arguments are not a JSON object.');
        render();
        return;
      }
      results.set(journey.id, 'Running… At a confirm, answer it on the page yourself.');
      render();
      void stephook
        .journey(journey.id)
        .perform(values, { channel: 'test' })
        .then((result) => {
          results.set(journey.id, JSON.stringify(result, null, 2));
          render();
        });
    });

    const failed =
      run !== undefined &&
      (run.errors.length > 0 || (run.ended !== undefined && run.ended.goal !== 'met')) &&
      run.ended?.path !== 'declined';
    const fixButton =
      failed && el('button', { class: 'small', type: 'button' }, 'Copy for your agent');
    if (fixButton) {
      fixButton.addEventListener(
        'click',
        () =>
          void copy(
            fixPromptFor(journey, { ...run.ended, errors: run.errors.slice(-3) }),
            fixButton,
          ),
      );
    }

    const brief = briefsOf(bundle, journey.id)[0];
    const briefUrl = brief ? `${location.origin}${prefix}/${brief.slug}` : undefined;
    const byLink = adapters.includes('url');
    const shape = bundle?.settings.links ?? 'fragment';
    const promptButton = el('button', { class: 'small', type: 'button' }, 'Copy prompt');
    promptButton.addEventListener('click', () => {
      const values = parsed() ?? {};
      const link = byLink ? exampleLink(journey, values, location.origin, shape) : undefined;
      void copy(
        promptFor(journey, values, {
          ...(briefUrl ? { briefUrl } : {}),
          ...(link ? { link } : {}),
          ...(toolName ? { toolName } : {}),
        }),
        promptButton,
      );
    });
    const linkButton = byLink && el('button', { class: 'small', type: 'button' }, 'Copy link');
    if (linkButton) {
      linkButton.addEventListener(
        'click',
        () => void copy(exampleLink(journey, parsed() ?? {}, location.origin, shape), linkButton),
      );
    }
    const briefButton =
      brief && bundle ? el('button', { class: 'small', type: 'button' }, 'Copy brief') : undefined;
    if (briefButton && brief && bundle) {
      briefButton.addEventListener('click', () => {
        const written = renderBrief(brief, bundle.journeys, {
          host: location.host,
          settings: bundle.settings,
          catalogs: bundle.catalogs,
          ...(bundle.settings.links ? { links: bundle.settings.links } : {}),
        });
        void copy(
          written.ok ? written.markdown : written.errors.map((e) => e.message).join('\n'),
          briefButton,
        );
      });
    }

    const status = run?.ended
      ? `Last run: ${run.ended.path}, goal ${run.ended.goal}${run.ended.reason ? ` (${run.ended.reason})` : ''}`
      : run?.state
        ? `Running (${run.channel ?? 'page'}): at ${run.state}`
        : 'No run yet';

    return el(
      'section',
      { 'data-journey': journey.id },
      el('h3', {}, journey.title ?? journey.id),
      el(
        'div',
        {},
        el('span', { class: 'tag' }, journey.id),
        stopped ? el('span', { class: 'tag off' }, 'stopped') : '',
        ...adapters.map((adapter) =>
          el(
            'span',
            { class: 'tag' },
            adapter === 'url' ? 'link' : adapter === 'webmcp' ? 'WebMCP' : adapter,
          ),
        ),
      ),
      toolName
        ? el(
            'div',
            { class: 'muted' },
            `Tool: ${toolName}${toolDescription ? `: ${toolDescription}` : ''}`,
          )
        : '',
      el(
        'div',
        { class: 'muted' },
        `Starts when ${journey.goal.start?.marker ?? 'the first step'} shows. ${journeySentences(journey).at(-1)!.text}`,
      ),
      brief ? el('div', { class: 'muted' }, `Brief: ${brief.title} (${prefix}/${brief.slug})`) : '',
      el('ol', {}, ...steps),
      el('div', {}, status),
      ...(run?.errors.slice(-3).map((error) => el('div', { class: 'tag off' }, error)) ?? []),
      input,
      el('div', { class: 'row' }, runButton, fixButton, promptButton, linkButton, briefButton),
      results.has(journey.id) ? el('pre', {}, results.get(journey.id)!) : '',
    );
  };

  const render = () => {
    if (panel.hidden) return;
    const view = read.call(stephook);
    const markersButton = el(
      'button',
      { class: 'small', type: 'button', 'aria-pressed': String(showMarkers) },
      showMarkers ? 'Hide markers' : 'Show markers',
    );
    markersButton.addEventListener('click', () => {
      showMarkers = !showMarkers;
      render();
      redraw();
    });
    const closeButton = el(
      'button',
      { class: 'small', type: 'button', 'aria-label': 'Close' },
      '×',
    );
    closeButton.addEventListener('click', () => setOpen(false));
    const source = view.source ? `${view.source} bundle` : 'no bundle';
    const keys = new Set(
      [...document.querySelectorAll<HTMLElement>('[data-stephook-key]')]
        .filter((element) => !host.contains(element))
        .map((element) => element.dataset.stephookKey),
    );
    panel.replaceChildren(
      el(
        'header',
        {},
        el(
          'div',
          {},
          el('strong', {}, 'StepHook'),
          ' ',
          el('small', {}, `dev · ${source} · ${keys.size} marker keys`),
        ),
        el('div', { class: 'row' }, markersButton, closeButton),
      ),
      ...(view.journeys.length > 0
        ? view.journeys.map((entry) => journeyCard(entry, view.bundle, view.variables))
        : [
            el(
              'section',
              { class: 'muted' },
              'No journey is on this page yet. Run `npx stephook dev` beside your app, and ask your coding agent to run `npx stephook guide` and follow it. A draft it saves shows here when you reload the page.',
            ),
          ]),
    );
  };

  const off = stephook.on('event', (event: StephookEvent) => {
    const id = event.journeyId;
    if (id === undefined) return;
    const entry = liveOf(id);
    switch (event.type) {
      case 'run_started':
        Object.assign(entry, { runId: event.runId, channel: event.channel });
        entry.errors = [];
        delete entry.state;
        delete entry.ended;
        break;
      case 'transition':
        entry.state = event.to;
        break;
      case 'run_ended':
        entry.ended = {
          path: event.path,
          goal: event.goal,
          ...(event.reason ? { reason: event.reason } : {}),
        };
        delete entry.state;
        break;
      case 'step_error':
        entry.errors.push(
          `${event.stepId ?? 'step'}: ${event.errorKind}${event.problem ? ` (${event.problem})` : ''}${event.marker ? `, data-stephook-key="${event.marker}"` : ''}`,
        );
        break;
      default:
        return;
    }
    render();
  });

  // The bundle often loads after the overlay opens: show its journeys when it does.
  const unwatch = read.call(stephook).watch?.(render);

  if (options.open) setOpen(true);

  return () => {
    off();
    unwatch?.();
    if (frame) cancelAnimationFrame(frame);
    removeEventListener('scroll', redraw, true);
    removeEventListener('resize', redraw);
    host.remove();
  };
}
