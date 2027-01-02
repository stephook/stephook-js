/**
 * The tools a product team built from the company's own API, on this page: which are offered now, and
 * one call of each. A tool that changes something waits for the yes that the site's `confirm` gives.
 */
import {
  apiCallPattern,
  apiNamePattern,
  apiToolArgs,
  CALLS_ALLOWED_MAX,
  onlyReads,
  type AllowedCall,
  type ApiErrorKind,
  type ApiTool,
  type OfTrace,
  type PerformChannel,
} from '@stephook/protocol';
import { createOffers } from '../adapters/offer';
import { onRoute } from '../adapters/route';
import { checkArgs, PATTERN_INPUT_MAX, type Args } from '../perform/args';
import type { ToolResult } from '../perform/result';
import { print } from '../print';
import type { Inside, JourneyTool, JourneyTools } from '../seams';
import { allowed, labelOf, send, within, type Ending, type Sent } from './call';
import { ask, type Asked } from './ask';
import type { ApiOptions } from './options';
import { dropLeft, isNews, saveLeft, takeLeft } from './left';
import { describeApiTool, describeStatus, refusal, resultOf, waiting } from './words';

/** How long the page's own functions may take. */
const PATIENCE = 3_000;

/** A change one of the tools was called for: waiting for the user, on its way, or over. */
interface Change {
  name: string;
  channel: PerformChannel;
  /** Prints of what is sent and of who is there, to compare by. */
  values: number;
  user: number;
  asked?: Asked;
  /** How it went. None while it is going on. */
  result?: ToolResult;
  /** Settles once it is over. */
  over: Promise<unknown>;
  /** The model was told to come back, and has not been told how it went. */
  isOwed: boolean;
  /** Where the user was when it was told. It can ask again until they leave. */
  told?: string;
  /** The conversation it was called in, for its event. */
  trace?: OfTrace | undefined;
}

/** A tool as this page has it. It stays the same one until what is published of it changes. */
interface Here {
  tool: ApiTool;
  /** Why it can't be used now. */
  off?: ApiErrorKind | 'turned_off' | undefined;
  bot: JourneyTools;
  /** With what ends it when it is offered to agents as well. */
  stop?: () => void;
  offer?: () => void;
}

const spoken = ({ kind, ...rest }: Ending) => ({ ...rest, errorKind: kind });
const NOBODY = print('');

const gone: ToolResult = {
  status: 'not_run',
  error: { kind: 'turned_off', message: 'This tool is turned off.' },
};
const broken: ToolResult = resultOf({ status: 'failed', kind: 'unexpected', ms: 0 });

export function createApiTools(
  {
    bus,
    layers,
    client,
    watchers,
    variable,
    trace,
  }: Inside & { variable(name: string): Promise<{ value?: unknown } | undefined> },
  given: ApiOptions,
) {
  let here = new Map<string, Here>();
  /** The last change each tool was called for. */
  const changes = new Map<string, Change>();
  /** What the page before left behind, until it is known who is here. */
  let left = takeLeft();
  /** Who is there, as a print, and nothing when nobody is. */
  let user: number | undefined;
  let hasTold = false;
  /** The tools whose setup was found missing. */
  const warned = new Set<string>();

  /** A question nobody answered before the page went, or a call whose answer never got here. */
  const takeUp = (id: unknown) => {
    if (!left) return;
    const { salt, left: each } = left;
    left = undefined;
    const ending: Ending =
      each.state === 'asking'
        ? { status: 'abandoned', ms: 0 }
        : { status: 'may_have_happened', kind: 'unreachable', ms: 0 };
    bus.emit({
      type: 'api_tool_ran',
      toolName: each.name,
      channel: each.channel,
      ...spoken(ending),
      ...each.trace,
    });
    // Somebody else hears nothing of it.
    if (print(id, salt) !== each.user) return;
    changes.set(each.name, {
      name: each.name,
      channel: each.channel,
      user: print(id),
      values: NaN,
      result: resultOf(ending),
      over: Promise.resolve(),
      isOwed: true,
    });
  };

  const now = async () => {
    try {
      const id = await within(given.user?.(), AbortSignal.timeout(PATIENCE));
      takeUp(id ?? undefined);
      return id === undefined || id === null || id === '' ? undefined : print(id);
    } catch (error) {
      bus.report('user', error);
      return undefined;
    }
  };

  const going = () => [...changes.values()].find(({ result }) => !result);

  /** What the site publishes, and nothing where it is stopped. */
  const published = (): readonly ApiTool[] => {
    const bundle = layers.bundle();
    return bundle && !bundle.killed.site && !layers.halted() ? (bundle.apiTools ?? []) : [];
  };

  const whyOff = (tool: ApiTool): Here['off'] => {
    if (layers.bundle()?.killed.apiTools?.includes(tool.name)) return 'turned_off';
    const call = allowed(given.apis, tool);
    const missing = !call
      ? `"${tool.call}" is not in the calls of "${tool.api}"`
      : call.changes && !given.confirm && 'init has no "confirm" to ask the user with';
    if (missing) {
      if (!warned.has(tool.name)) {
        warned.add(tool.name);
        console.warn(`[stephook] The tool "${tool.name}" is not offered: ${missing}.`);
      }
      return 'turned_off';
    }
    return call?.isForAnyone || user !== undefined ? undefined : 'signed_out';
  };

  /** Every value the call sends, or why there is none to send. */
  async function gather(tool: ApiTool, args: Args): Promise<Sent[] | ToolResult> {
    const sent: Sent[] = [];
    for (const each of tool.values) {
      let value: unknown = each.fixed;
      if (each.arg !== undefined) value = args[each.arg];
      else if (each.variable !== undefined) {
        const late = AbortSignal.timeout(PATIENCE);
        const own = await within(variable(each.variable), late).catch(() => undefined);
        value = own?.value;
        const isUsable = typeof value === 'string' || Number.isFinite(value);
        if (!isUsable || value === '' || String(value).length > PATTERN_INPUT_MAX) {
          value = undefined;
        }
      }
      if (value !== undefined) {
        sent.push({ to: each.to, label: labelOf(each), value: value as Sent['value'] });
      } else if (!each.optional) {
        return refusal(
          'no_value',
          `The site has no value for "${labelOf(each)}". Nothing was sent. Tell the user.`,
        );
      }
    }
    return sent;
  }

  /** Asks the user, then sends it. What it gives settles once all of that is over. */
  function change(
    tool: ApiTool,
    sent: Sent[],
    values: number,
    channel: PerformChannel,
    of: OfTrace | undefined,
  ) {
    const asked = ask(given.confirm!, tool.title ?? tool.name.replaceAll('_', ' '), sent);
    const end = ({ ms, ...ending }: Ending) => {
      made.result = resultOf({ ...ending, ms });
      tell(tool, channel, made.result, ms, of);
      void refresh();
    };
    const made = {
      name: tool.name,
      channel,
      values,
      user: user ?? NOBODY,
      asked,
      isOwed: false,
      trace: of,
    } as Change;
    made.over = (async () => {
      try {
        const verdict = await asked.verdict;
        delete made.asked;
        if (verdict === 'failed') return end({ status: 'failed', kind: 'unexpected', ms: 0 });
        if (verdict !== 'yes') return end({ status: verdict, ms: 0 });
        // The same one who was asked, and still allowed.
        user = await now();
        if ((user ?? NOBODY) !== made.user)
          return end({ status: 'not_run', kind: 'user_changed', ms: 0 });
        const call = here.has(tool.name) && !whyOff(tool) && allowed(given.apis, tool);
        if (!call) return end({ status: 'not_run', kind: 'cancelled', ms: 0 });
        end(await send(tool, call, sent));
      } catch (error) {
        bus.report('api', error);
        end({ status: 'failed', kind: 'unexpected', ms: 0 });
      }
    })();
    changes.set(tool.name, made);
    return made;
  }

  /** How a change went, for a model that has to come back for it. */
  const outcome = (made: Change): ToolResult => {
    if (made.asked) return waiting(made.name);
    made.isOwed = false;
    made.told = location.href;
    return made.result!;
  };

  const tell = (
    tool: ApiTool,
    channel: PerformChannel,
    { status, error }: ToolResult,
    ms: number,
    of: OfTrace | undefined,
  ) =>
    bus.emit({
      type: 'api_tool_ran',
      toolName: tool.name,
      intent: tool.intent,
      status,
      // Stored under a fixed list of kinds.
      errorKind:
        status === 'may_have_happened'
          ? 'unreachable'
          : error?.kind === 'turned_off'
            ? 'cancelled'
            : error?.kind,
      ms,
      channel,
      ...of,
    });

  /** One call. What it gives back has been told of, unless the user still has to answer. */
  async function call(each: Here, input: unknown, signal: AbortSignal, channel: PerformChannel) {
    const { tool } = each;
    // Asked before anything is waited for. An agent from outside is in no conversation of the site's.
    const number = channel === 'bot' ? trace() : () => undefined;
    const done = (result: ToolResult, ms = 0) => {
      tell(tool, channel, result, ms, number());
      return result;
    };
    try {
      user = await now();
      const off = whyOff(tool);
      if (here.get(tool.name) !== each || off === 'turned_off') return done(gone);
      if (off) return done(refusal(off));
      const checked = checkArgs(input, apiToolArgs(tool), () => false);
      if ('error' in checked) {
        const { message, argument } = checked.error;
        return done(refusal('invalid_arguments', message, argument));
      }
      const sent = await gather(tool, checked.args);
      if (!Array.isArray(sent)) return done(sent);
      if (signal.aborted) return done(refusal('cancelled'));
      const way = allowed(given.apis, tool)!;
      if (!way.changes) {
        const ending = await send(tool, way, sent, signal);
        return done(resultOf(ending), ending.ms);
      }

      const before = changes.get(tool.name);
      const values = print(JSON.stringify(sent));
      const other = going();
      if (
        other &&
        (other !== before || other.values !== values || other.user !== (user ?? NOBODY))
      ) {
        return done(refusal('busy'));
      }
      if (before && (other || (before.isOwed && before.user === (user ?? NOBODY)))) {
        // Asked for again. The user is not asked twice, and hears of no second one.
        if (before.asked) return waiting(tool.name);
        await before.over;
        const { message = '', ...result } = outcome(before);
        return {
          ...result,
          message:
            `This call did nothing: this is how the one before it ended. Call ${tool.name} again only if the user wants it done once more. ${message}`.trim(),
        };
      }
      const made = change(tool, sent, values, channel, number());
      // A site can answer at once, as with the browser's own dialog. Then there is nothing to wait for.
      await Promise.race([made.asked!.verdict, new Promise((resolve) => setTimeout(resolve))]);
      if (made.asked) {
        made.isOwed = true;
        void refresh();
        return waiting(tool.name);
      }
      await made.over;
      return made.result!;
    } catch (error) {
      bus.report('api', error);
      return done(broken);
    }
  }

  /** What a model may still ask about: not what somebody else did here. */
  const asked = (name: string) => {
    const made = changes.get(name);
    const isTheirs = made && made.user === (user ?? NOBODY);
    return isTheirs && (made.isOwed || made.told === location.href) ? made : undefined;
  };

  const toolsOf = (each: Here, channel: PerformChannel): JourneyTools => ({
    tool: {
      describe: () => describeApiTool(each.tool, allowed(given.apis, each.tool)?.changes),
      isUseful: () => !each.off,
      call: (input, signal) => call(each, input, signal, channel),
    },
    status: {
      describe: () => describeStatus(each.tool),
      isUseful: () => asked(each.tool.name) !== undefined,
      // No event: asking is no call of the service.
      async call() {
        user = await now();
        const made = asked(each.tool.name);
        if (!made)
          return refusal('cancelled', `Nothing is going on. Call ${each.tool.name} to start.`);
        if (!made.asked) await made.over;
        return outcome(made);
      },
    },
  });

  /** Offers a tool to agents, where its product team switched that on. */
  const expose = async (each: Here) => {
    const ended = new AbortController();
    each.stop = () => ended.abort();
    try {
      const { createWebMcpConnection } = await import('../adapters/webmcp/connection');
      if (ended.signal.aborted) return;
      each.offer = createOffers({
        connection: createWebMcpConnection(),
        tools: toolsOf(each, 'webmcp'),
        ended: ended.signal,
        answered: () => void refresh(),
        told: (result) => {
          if (!result.ok) {
            console.warn(
              `[stephook] Agents are not offered "${each.tool.name}": ${result.reason}.`,
            );
          }
        },
      });
      each.offer();
    } catch (error) {
      bus.report('webmcp.load', error);
    }
  };

  /** Tells StepHook which calls there are, so that a person can build tools from them there. */
  const tellCalls = () => {
    const bundle = layers.bundle();
    if (hasTold || !bundle || (client()?.source ?? 'defaults') === 'defaults') return;
    hasTold = true;
    const calls: AllowedCall[] = [];
    for (const [api, { calls: own }] of Object.entries(given.apis ?? {})) {
      for (const [call, access] of Object.entries(own)) {
        if (!apiNamePattern.test(api) || !apiCallPattern.test(call)) {
          console.warn(
            `[stephook] "${call}" of "${api}" can't be used: a call is a method and a path, such as "GET /orders/:id".`,
          );
          continue;
        }
        const { who, reads = onlyReads(call) } =
          typeof access === 'string' ? { who: access } : access;
        calls.push({ api, call, who: who === 'anyone' ? who : 'signed-in', reads });
      }
    }
    if (!isNews(JSON.stringify([bundle.site, calls]))) return;
    while (calls.length > 0) {
      bus.emit({ type: 'calls_allowed', calls: calls.splice(0, CALLS_ALLOWED_MAX) });
    }
  };

  /** Brings the tools in line with what is published and with who is there. */
  const refresh = async () => {
    user = await now();
    const before = here;
    here = new Map();
    for (const tool of published()) {
      const old = before.get(tool.name);
      let each = old;
      if (!old || JSON.stringify(old.tool) !== JSON.stringify(tool)) {
        each = { tool } as Here;
        each.bot = toolsOf(each, 'bot');
      }
      here.set(tool.name, each!);
      each!.off = whyOff(tool);
    }
    for (const each of before.values()) if (here.get(each.tool.name) !== each) each.stop?.();
    for (const each of here.values()) {
      if (each.offer) each.offer();
      else if (!each.stop && !each.off && each.tool.expose?.includes('webmcp')) void expose(each);
    }
    tellCalls();
  };

  const look = () => void refresh();
  watchers.add(look);
  onRoute(look);
  // Signing in or out in another tab.
  document.addEventListener('visibilitychange', () => document.hidden || look());
  addEventListener('pagehide', () => {
    const made = going();
    if (!made) return;
    const { name, channel, user, trace } = made;
    saveLeft({ name, channel, user, trace, state: made.asked ? 'asking' : 'sent' });
  });
  addEventListener('pageshow', dropLeft);

  return {
    refresh,
    async tools(): Promise<JourneyTool[]> {
      await refresh();
      return [...here.values()].flatMap(({ bot }) => [bot.tool, bot.status]);
    },
    isAsking: () => going()?.asked !== undefined,
  };
}
