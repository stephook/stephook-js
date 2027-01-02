/**
 * `stephook.trace` on a server: which calls belong to one piece of work. A program does many at once,
 * and wraps its tools once for all of them, so each call finds its trace by where it was made from.
 */
import {
  TRACE_OPEN_MAX,
  traceIdPattern,
  workflowNamePattern,
  type OfTrace,
  type OpenCall,
} from '@stephook/protocol';
import { newId } from '../id';

/** What the whole of one `stephook.trace` shares. */
export interface Part<Words> {
  of: Required<Omit<OfTrace, 'traceCall'>>;
  /** What was published when it began: a model reads the same words from its start to its end. */
  words: Words;
  /** How many calls began, and those without an answer by their number. */
  calls: number;
  open: Map<number, string>;
  /** Once its function returned or threw. */
  over?: { status: 'completed' | 'failed'; ms: number };
}

/** What the SDK needs of `AsyncLocalStorage`. */
interface Storage<Value> {
  getStore(): Value | undefined;
  run<Answer>(value: Value, body: () => Answer): Answer;
}

type StorageClass = new () => Storage<unknown>;

/** Asked of the host and not imported, so that the SDK loads where there is none. */
function findStorage(): StorageClass | undefined {
  const host = globalThis as {
    AsyncLocalStorage?: StorageClass;
    process?: { getBuiltinModule?: (name: string) => { AsyncLocalStorage?: StorageClass } };
  };
  try {
    return (
      host.process?.getBuiltinModule?.('node:async_hooks')?.AsyncLocalStorage ??
      host.AsyncLocalStorage
    );
  } catch {
    return undefined;
  }
}

const isGenerator = (value: unknown): value is AsyncGenerator =>
  Object.prototype.toString.call(value) === '[object AsyncGenerator]';

export interface TraceHost<Words> {
  words(): Words;
  /** A part is over, or what is known of one that is over has changed. */
  over(part: Part<Words>): void;
  warn(message: string): void;
}

export function createTraces<Words>(host: TraceHost<Words>, Storage = findStorage()) {
  const storage = Storage && (new Storage() as Storage<Part<Words>>);

  const idOf = (id: unknown) => {
    if (id === undefined || id === null || id === '') return newId();
    const text = String(id);
    if (traceIdPattern.test(text)) return text;
    // Never the id itself: it can be somebody's address.
    host.warn(
      'The id of a trace is at most 128 characters and has no "@", so StepHook made one of its own. Never use an id of a person.',
    );
    return newId();
  };

  return {
    /** The part this code runs in. */
    now: () => storage?.getStore(),

    /** A call began. Gives what its event says of the trace, and what to do when it has answered. */
    began(toolName: string): { of: OfTrace; ended(): void } | undefined {
      const part = storage?.getStore();
      if (!part) return undefined;
      const call = ++part.calls;
      part.open.set(call, toolName);
      if (part.over) host.over(part);
      return {
        of: { ...part.of, traceCall: call },
        ended() {
          part.open.delete(call);
          if (part.over) host.over(part);
        },
      };
    },

    trace<Answer>(workflow: string, id: unknown, body: () => Answer): Answer {
      if (!storage) {
        host.warn('This host has no AsyncLocalStorage, so StepHook shows no traces from it.');
        return body();
      }
      if (!workflowNamePattern.test(workflow)) {
        host.warn(
          `${JSON.stringify(workflow)} can't name a trace: use up to 64 letters, digits, "_", "-" and ".".`,
        );
        return body();
      }
      const part: Part<Words> = {
        of: { workflow, traceId: idOf(id), tracePart: newId() },
        words: host.words(),
        calls: 0,
        open: new Map(),
      };
      const from = Date.now();
      const end = (status: 'completed' | 'failed') => () => {
        if (part.over) return;
        part.over = { status, ms: Math.max(0, Date.now() - from) };
        host.over(part);
      };
      const worked = end('completed');
      const failed = end('failed');
      const inside = <Value>(run: () => Value) => storage.run(part, run);
      let answer: Answer;
      try {
        answer = inside(body);
      } catch (error) {
        failed();
        throw error;
      }
      if (answer instanceof Promise) {
        // Listened to beside the caller, who gets the promise itself.
        answer.then(worked, failed);
        return answer;
      }
      if (isGenerator(answer)) return readInside(answer, inside, worked, failed) as Answer;
      worked();
      return answer;
    },
  };
}

/** A generator runs where it is read, which is outside. So each reading goes inside again. */
function readInside(
  from: AsyncGenerator,
  inside: <Value>(run: () => Value) => Value,
  worked: () => void,
  failed: () => void,
): AsyncGenerator {
  const step = async (run: () => Promise<IteratorResult<unknown>>) => {
    try {
      const next = await inside(run);
      if (next.done) worked();
      return next;
    } catch (error) {
      failed();
      throw error;
    }
  };
  const made: AsyncGenerator = {
    next: (value) => step(() => from.next(value)),
    return: (value) => step(() => from.return(value)),
    throw: (error) => step(() => from.throw(error)),
    [Symbol.asyncIterator]: () => made,
    [Symbol.asyncDispose]: async () => void (await made.return(undefined)),
  };
  return made;
}

/** What is said of the calls that have no answer. */
export const openCalls = (open: Map<number, string>): OpenCall[] =>
  [...open].slice(0, TRACE_OPEN_MAX).map(([call, toolName]) => ({ call, toolName }));
