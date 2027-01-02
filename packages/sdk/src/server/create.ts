import {
  EVENT_SCHEMA_VERSION,
  isLoopback,
  SERVER_KEY_HEADER,
  siteOfServerKey,
  WRAPPED_TOOLS_MAX,
  type PromptInCode,
  type ServerBundle,
  type ServerSync,
  type SignedBundle,
  type ToolRanEvent,
  type TraceRanEvent,
} from '@stephook/protocol';
import { fromBase64Url } from '../bundle/base64url';
import { verifyBundle } from '../bundle/verify';
import { newId } from '../id';
import { sdkVersion } from '../version';
import { createWrap, type WrapHost } from '../wrap';
import { createPrompt, type PromptOptions } from './prompt';
import { createTraces, openCalls, type Part } from './trace';

/** Where StepHook answers a company's server. A released SDK asks here for good. */
export const SERVICE = 'https://e.stephook.com/v1';

/** The longest `init` waits for the words. */
const INIT_WAIT = 1_000;
const TIMEOUT = 5_000;
/** How old the words may get before StepHook is asked again. */
const FRESH = 60_000;
/**
 * When a request to StepHook counts as lost. Cloudflare Workers drops what is still running when the
 * visitor's request ends, timers included, and then its promise never settles.
 */
const LOST = TIMEOUT + 1_000;
/** The longest a count waits for others to leave with. */
const DELAY = 5_000;
/** The most counts in one request, and the most bytes of them: StepHook takes 32 KB. */
const BATCH = 40;
const BATCH_SIZE = 30_000;
/** The most bytes of prompts in one request. The rest go in the next. */
const TEXTS = 90_000;
/** The longest a new tool waits for the others, before StepHook is told their names. */
const GATHER = 1_000;
/** The most counts kept while they can't be sent. The oldest go first. */
const WAITING = 500;

export interface ServerInitOptions {
  /**
   * The server key of the environment this server runs in, from the dashboard's Settings. It is a
   * secret: keep it in an environment variable, and never in code that a browser loads.
   */
  serverKey: string | undefined;
  /** For local work on StepHook itself: where it answers, when it isn't stephook.com. */
  url?: string;
}

export interface TraceOptions {
  /**
   * The id you already have for this piece of work, such as the conversation's or the job's, so that you
   * can find it in your own logs. At most 128 characters, and never a person's: one with an `@` is not
   * used. Give the page the same one in its `trace`, and StepHook shows both sides together. Without
   * it, StepHook makes one.
   */
  id?: string | number | null | undefined;
}

export interface StephookServer {
  /**
   * Loads what your product team published. It waits a second at most and never rejects: until the
   * words are there, and whenever StepHook can't be reached, each tool keeps the description in your
   * code. From then on the words follow each publish within about a minute.
   *
   * It costs nothing to call it again, so a function that starts for each request can await it there.
   */
  init(options: ServerInitOptions): Promise<void>;
  /**
   * Gives back your tools, each as its library made it, with the description your product team
   * published. It takes one tool, a list, or an object of tools by name. The functions run as
   * before, and StepHook counts that they ran and whether they threw: never what went in or came
   * out.
   *
   * Wrap at any time, also before `init`: a tool reads its description each time it is asked for.
   */
  wrap<Tools>(tools: Tools): Tools;
  /**
   * Runs `work` and gives back what it gives. Every wrapped tool called in it, however deep, belongs to
   * one piece of work, such as one conversation or one invoice, so that StepHook can show which tools
   * were used for it and in which order. Your product team says which steps it needs, and sees the
   * ones that were skipped. StepHook never stops a call for it.
   *
   * Put it around one item, not around a whole list: with forty invoices in one trace, one check counts
   * for all of them.
   *
   * Inside it the tools' descriptions and the prompts stay as they were at its start.
   */
  trace<Answer>(workflow: string, options: TraceOptions, work: () => Answer): Answer;
  /**
   * The prompt with this name, with your values in it: the one your product team published, or your
   * `default`. Ask for it each time you use it, and don't keep it.
   *
   * With neither, it throws: a model without its instructions can do anything.
   */
  prompt(name: string, options?: PromptOptions): string;
  /** Sends the counts that are waiting. Await it before a serverless function ends, or a server stops. */
  flush(): Promise<void>;
}

/** What the SDK needs of the machine, so that tests can give their own. */
export interface ServerParts {
  answer?: WrapHost['answer'];
  verify?: typeof verifyBundle;
}

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

const unref = (timer: unknown) => {
  // Node and Bun would keep the process alive for it. Elsewhere a timer is a number.
  (timer as { unref?: () => void } | undefined)?.unref?.();
};

const isWords = (value: unknown): value is ServerBundle => {
  const bundle = value as ServerBundle | null | undefined;
  return (
    bundle?.for === 'server' &&
    typeof bundle.site === 'string' &&
    Number.isSafeInteger(bundle.version) &&
    Array.isArray(bundle.tools) &&
    bundle.tools.every(
      (tool) => typeof tool?.name === 'string' && typeof tool.description === 'string',
    ) &&
    (bundle.prompts === undefined ||
      (Array.isArray(bundle.prompts) &&
        bundle.prompts.every(
          (prompt) => typeof prompt?.name === 'string' && typeof prompt.text === 'string',
        )))
  );
};

/** What is published, as the tools and the prompts read it. Replaced whole, and never changed. */
interface Words {
  bundle?: ServerBundle;
  tools: ReadonlyMap<string, string>;
  prompts: ReadonlyMap<string, string>;
}

const NOTHING: Words = { tools: new Map(), prompts: new Map() };

const wordsOf = (bundle: ServerBundle): Words => ({
  bundle,
  tools: new Map(bundle.tools.map(({ name, description }) => [name, description])),
  prompts: new Map(bundle.prompts?.map(({ name, text }) => [name, text])),
});

/**
 * Runs `work` once, however many want it, and gives each the same promise. One that is lost is
 * left behind, so nobody waits for it for good.
 */
function once(work: () => Promise<void>) {
  let running: { done: Promise<void>; since: number } | undefined;
  const now = () => (running && Date.now() - running.since < LOST ? running.done : undefined);
  return {
    now,
    start(): Promise<void> {
      const under = now();
      if (under) return under;
      const mine = { done: Promise.resolve(), since: Date.now() };
      running = mine;
      mine.done = work().finally(() => {
        if (running === mine) running = undefined;
      });
      return mine.done;
    },
  };
}

export function createServer({ answer, verify = verifyBundle }: ServerParts = {}): StephookServer {
  let key: string | undefined;
  let site: string | undefined;
  let base = SERVICE;
  let words = NOTHING;

  /** The tools wrapped so far, and those StepHook has been told of. */
  const names = new Set<string>();
  const told = new Set<string>();
  /** The prompts the code asked for, and those StepHook has to be told of. */
  const prompts = new Map<string, PromptInCode>();
  const untold = new Set<PromptInCode>();
  const said = new Set<string>();
  let waiting: (ToolRanEvent | TraceRanEvent)[] = [];
  let last = 0;
  let asked = -Infinity;
  let answered = true;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  let askTimer: ReturnType<typeof setTimeout> | undefined;

  const warn = (message: string) => {
    if (said.has(message)) return;
    said.add(message);
    console.warn(`[stephook] ${message}`);
  };

  const post = (path: string, body: unknown) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [SERVER_KEY_HEADER]: key! },
      body: JSON.stringify(body),
      // The key goes nowhere else.
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT),
    });

  const refused = () =>
    warn('StepHook refused the server key. Each tool keeps the description it has.');

  /** What StepHook signed, or why it can't be used. */
  async function open(file: unknown): Promise<ServerBundle | string> {
    let text: string;
    if (isLoopback(new URL(base).hostname)) {
      // A stack on this machine signs with a key of its own.
      text = new TextDecoder().decode(fromBase64Url((file as SignedBundle).payload));
    } else {
      const checked = await verify(file);
      if ('rejected' in checked) return checked.rejected;
      text = checked.payload;
    }
    const next: unknown = JSON.parse(text);
    if (!isWords(next)) return 'bad_shape';
    if (next.site !== site) return 'wrong_site';
    // An old file is as genuine as today's, so each is signed for a few days only.
    if (!(Date.parse(next.expiresAt) > Date.now())) return 'expired';
    if (words.bundle && next.version < words.bundle.version) return 'rollback';
    return next;
  }

  async function ask(): Promise<void> {
    asked = Date.now();
    answered = false;
    const from = key;
    const tools = [...names].slice(0, WRAPPED_TOOLS_MAX);
    const telling: PromptInCode[] = [];
    let size = 0;
    const body: ServerSync = {
      ...(words.bundle && { version: words.bundle.version }),
      tools,
      ...(prompts.size > 0 && {
        prompts: [...prompts.values()].map((prompt) => {
          const { text, ...rest } = prompt;
          if (!untold.has(prompt)) return rest;
          size += text ? bytes(text) : 0;
          if (size > TEXTS && telling.length > 0) return rest;
          telling.push(prompt);
          return prompt;
        }),
      }),
    };
    try {
      const response = await post('/server/sync', body);
      if (response.status === 401) return refused();
      if (!response.ok) return;
      for (const name of tools) told.add(name);
      for (const prompt of telling) untold.delete(prompt);
      if (untold.size > 0) keepFresh(GATHER);
      if (response.status === 204) return;
      const next = await open(await response.json()).catch(() => 'unverifiable');
      if (typeof next === 'string') {
        return warn(`The published descriptions could not be used (${next}).`);
      }
      if (from !== key) return;
      words = wordsOf(next);
    } catch {
      // Offline, blocked or too slow. The words in use stay, and it asks again later.
    } finally {
      answered = true;
    }
  }

  /** Asks StepHook now, once however many want it. */
  const asking = once(ask);
  const refresh = asking.start;
  const isStale = () => Date.now() - asked >= (answered ? FRESH : LOST);

  /** Keeps asking while the process lives. A host that stops it between requests loses only this. */
  function keepFresh(after = FRESH) {
    try {
      clearTimeout(askTimer);
      askTimer = setTimeout(() => void refresh().finally(() => keepFresh()), after);
      unref(askTimer);
    } catch {
      // Some hosts allow no timer outside a request. A tool that is read still asks.
    }
  }

  async function send(): Promise<void> {
    clearTimeout(sendTimer);
    sendTimer = undefined;
    while (key && waiting.length > 0) {
      let size = 0;
      const end = waiting.findIndex((event, at) => {
        size += bytes(event) + 60;
        return at > 0 && (at === BATCH || size > BATCH_SIZE);
      });
      const events = waiting.splice(0, end < 0 ? waiting.length : end);
      const failed = await post('/events', {
        events: events.map((event) => ({ ...event, site })),
      }).then(
        (response) =>
          response.status === 401
            ? (refused(), false)
            : response.status >= 500 || response.status === 429,
        () => true,
      );
      if (!failed) continue;
      // Each has an id, so one that did arrive is counted once.
      waiting = [...events, ...waiting].slice(-WAITING);
      return;
    }
  }

  const sendSoon = () => {
    if (!key) return;
    if (waiting.length >= BATCH) void sendNow();
    else if (sendTimer === undefined) {
      sendTimer = setTimeout(() => void sendNow(), DELAY);
      unref(sendTimer);
    }
  };
  const sending = once(send);
  const sendNow = sending.start;

  /** The time of a `trace_ran`. Never the same twice, so the newer of two is known. */
  const at = () => (last = Math.max(Date.now(), last + 1));

  const add = (event: ToolRanEvent | TraceRanEvent) => {
    waiting.push(event);
    if (waiting.length > WAITING) waiting = waiting.slice(-WAITING);
    sendSoon();
  };

  /** What every event says, for words that were published or not. */
  const envelope = ({ bundle }: Words) => ({
    schemaVersion: EVENT_SCHEMA_VERSION,
    eventId: newId(),
    at: Date.now(),
    source: bundle ? ('stephook' as const) : ('defaults' as const),
    sdkVersion,
    install: 'npm' as const,
    server: true as const,
    ...(bundle && { configHash: bundle.configHash, bundleVersion: bundle.version }),
  });

  const traces = createTraces<Words>({
    warn,
    words: () => words,
    over(part: Part<Words>) {
      const { of, over, calls, open } = part;
      // One that has not left yet says less than this one.
      waiting = waiting.filter(
        (event) => event.type !== 'trace_ran' || event.tracePart !== of.tracePart,
      );
      add({
        ...envelope(part.words),
        at: at(),
        type: 'trace_ran',
        ...of,
        ...over!,
        calls,
        ...(open.size > 0 && { open: openCalls(open) }),
      });
    },
  });

  /** What is published, as the code that asks should read it. */
  const reading = () => {
    if (key && isStale()) void refresh();
    return traces.now()?.words ?? words;
  };

  const wrap = createWrap({
    answer,
    warn,
    words: (name) => reading().tools.get(name),
    wrapped(name) {
      names.add(name);
      // Soon, and not now: a program wraps its tools one after the other.
      if (key && !told.has(name)) keepFresh(GATHER);
    },
    began(name) {
      const call = traces.began(name);
      const from = traces.now()?.words;
      return (status, ms) => {
        add({
          ...envelope(from ?? words),
          type: 'tool_ran',
          kind: 'wrapped',
          channel: 'bot',
          toolName: name,
          status,
          ms,
          ...call?.of,
        });
        call?.ended();
      };
    },
  });

  const prompt = createPrompt({
    warn,
    published(name) {
      const { bundle, prompts } = reading();
      return { text: prompts.get(name), isOff: bundle?.off === true };
    },
    seen(each) {
      const before = prompts.get(each.name);
      if (before) untold.delete(before);
      prompts.set(each.name, each);
      untold.add(each);
      if (key) keepFresh(GATHER);
    },
  });

  return {
    wrap,
    prompt,
    trace: (workflow, options, work) => traces.trace(workflow, options?.id, work),
    async init({ serverKey, url }) {
      const its = siteOfServerKey(serverKey ?? '');
      if (!its) {
        warn(
          serverKey
            ? 'That is not a server key: it starts with "shk_". Each tool keeps the description in your code.'
            : 'There is no server key, so each tool keeps the description in your code.',
        );
        return;
      }
      if (typeof document !== 'undefined') {
        warn('A server key is a secret and this is a browser, so it was not used.');
        return;
      }
      if (url !== undefined) {
        const to = URL.canParse(url) ? new URL(url) : undefined;
        // The key is a secret, so it leaves this machine over HTTPS alone.
        if (!to || (to.protocol !== 'https:' && !isLoopback(to.hostname))) {
          warn('`url` has to start with https://, so it was not used.');
          return;
        }
        base = url.replace(/\/+$/, '');
      }
      if (serverKey !== key) {
        key = serverKey;
        if (its !== site) {
          words = NOTHING;
        }
        site = its;
        asked = -Infinity;
        told.clear();
        for (const prompt of prompts.values()) untold.add(prompt);
        keepFresh();
      }
      // Another request may be asking already. With no words yet, this one waits for them too.
      if (!isStale() && (words.bundle || !asking.now())) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        refresh(),
        new Promise<void>((resolve) => (timer = setTimeout(resolve, INIT_WAIT))),
      ]);
      clearTimeout(timer);
      sendSoon();
    },
    async flush() {
      if (!key) return;
      const isNews = untold.size > 0 || [...names].some((name) => !told.has(name));
      await Promise.all([sendNow(), isNews ? refresh() : asking.now()]);
      // What came in while the last batch was on its way.
      if (waiting.length > 0) await sendNow();
    },
  };
}
