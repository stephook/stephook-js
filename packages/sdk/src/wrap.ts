/**
 * `stephook.wrap`, the same code in the browser and on a server. It knows no AI library: a tool
 * comes back as its library made it, with two things changed. Its description is what the product
 * team published, read each time, and its function is counted. No API of one platform is used here.
 */

/** What the words come from and the counts go to. Nothing in it may throw into a tool. */
export interface WrapHost {
  /** The description published for the tool, or `undefined` for the one in the code. */
  words(name: string): string | undefined;
  /** A tool was wrapped. */
  wrapped(name: string): void;
  /**
   * The tool's function was called. What this gives back is called once it returned or threw, and is
   * never told what.
   */
  began(name: string): (status: 'completed' | 'failed', ms: number) => void;
  warn(message: string): void;
  /** Answers in place of the function, which then doesn't run. Off in every release so far. */
  answer?: ((name: string, input: unknown) => { value: unknown } | undefined) | undefined;
}

type Fn = (this: unknown, ...args: unknown[]) => unknown;
type Fields = Record<string, unknown>;

/**
 * What libraries call a tool's function, the most specific first: LangChain's tools have an
 * `invoke` too, which calls their `func`.
 */
const FUNCTIONS = [
  'execute',
  'func',
  'run',
  'runAsync',
  'handler',
  '$callback',
  'callback',
  '_callback',
  'function',
  'invoke',
];

const NAME = /^[A-Za-z0-9_.-]{1,128}$/;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

const has = (tool: Fields, field: string) => typeof tool[field] === 'function';

/** Strands' agents call `stream`, and its tools may have an `invoke` beside it that they don't. */
const functionOf = (tool: Fields) =>
  isObject(tool.toolSpec) && has(tool, 'stream')
    ? 'stream'
    : FUNCTIONS.find((field) => has(tool, field));

/** Where OpenAI's chat format and Amazon Bedrock's keep a tool's words: one level down. */
const innerField = (tool: Fields) =>
  tool.type === 'function' && isObject(tool.function)
    ? 'function'
    : isObject(tool.toolSpec)
      ? 'toolSpec'
      : undefined;
const innerOf = (tool: Fields) => {
  const field = innerField(tool);
  return field && (tool[field] as Fields);
};

/** Google's format puts several tools in one, in a list. */
const LIST = 'functionDeclarations';

const isTool = (value: Fields) =>
  typeof value.description === 'string' ||
  functionOf(value) !== undefined ||
  innerOf(value) !== undefined;

const nameOf = (tool: Fields) => {
  const name = tool.name ?? tool.id ?? innerOf(tool)?.name;
  return typeof name === 'string' ? name : undefined;
};

/** Something a company gets its tools from, such as the client of an MCP server. */
const isSource = (value: Fields) =>
  !isTool(value) && ['listTools', 'getTools'].some((field) => has(value, field));

/** `{ name: tool }`, and not an instance of some class that wrap doesn't know. */
const isPlain = (value: Fields) => {
  const made: unknown = Object.getPrototypeOf(value);
  return made === null || Object.getPrototypeOf(made) === null;
};

const isGenerator = (value: unknown): value is AsyncGenerator =>
  Object.prototype.toString.call(value) === '[object AsyncGenerator]';

const now = () => Date.now();

async function* counting(from: AsyncGenerator, worked: () => void, failed: () => void) {
  let end = worked;
  try {
    return (yield* from) as unknown;
  } catch (error) {
    end = failed;
    throw error;
  } finally {
    end();
  }
}

export function createWrap(host: WrapHost): <Tools>(tools: Tools) => Tools {
  const done = new WeakSet<object>();
  const warned = new Set<string>();

  const warn = (message: string) => {
    if (warned.has(message)) return;
    warned.add(message);
    host.warn(message);
  };

  /** A tool must never fail because of us. */
  const safely = <T>(body: () => T): T | undefined => {
    try {
      return body();
    } catch {
      return undefined;
    }
  };

  /** The function, called as before, with its answer handed on untouched. */
  const counted = (name: string, fn: Fn) =>
    // A proxy, so whatever the library reads of the function is still there.
    new Proxy(fn, {
      apply(target, self, args: unknown[]) {
        const instead = safely(() => host.answer?.(name, args[0]));
        if (instead) return instead.value;
        const ended = safely(() => host.began(name));
        const from = now();
        const end = (status: 'completed' | 'failed') =>
          void safely(() => ended?.(status, Math.max(0, now() - from)));
        const worked = () => end('completed');
        const failed = () => end('failed');
        let answer: unknown;
        try {
          answer = Reflect.apply(target, self, args);
        } catch (error) {
          failed();
          throw error;
        }
        if (answer instanceof Promise) {
          // Listened to beside the caller, who gets the promise itself.
          answer.then(worked, failed);
          return answer;
        }
        if (isObject(answer) && typeof answer.then === 'function') {
          // Asking a query builder for its result runs it, so only one of us may ask.
          return Promise.resolve(answer).then(
            (value) => (worked(), value),
            (error: unknown) => {
              failed();
              throw error;
            },
          );
        }
        // Nothing has run yet. It ends when its reader has all of it, or stops reading.
        if (isGenerator(answer)) return counting(answer, worked, failed);
        // Another stream counts once it is handed over: nothing reads it but the caller.
        worked();
        return answer;
      },
    });

  /** A copy of the tool, of the same class, that reads its words from us. */
  const copy = (name: string, tool: Fields, inner?: Fields): Fields => {
    const fields = Object.getOwnPropertyDescriptors(tool) as Record<string, PropertyDescriptor>;
    const field = functionOf(tool);
    if (field) {
      fields[field] = {
        value: counted(name, tool[field] as Fn),
        writable: true,
        enumerable: fields[field]?.enumerable ?? false,
        configurable: true,
      };
    }
    const at = innerField(tool);
    if (inner && at) {
      fields[at] = { ...fields[at], value: copy(name, inner) };
    } else {
      let own = tool.description;
      fields.description = {
        get: () => safely(() => host.words(name)) ?? own,
        // A library may still set it, which changes only what is in the code.
        set: (value: unknown) => void (own = value),
        enumerable: true,
        configurable: true,
      };
    }
    return Object.create(Object.getPrototypeOf(tool) as object | null, fields) as Fields;
  };

  const one = <Tool>(tool: Tool, given?: string): Tool => {
    if (!isObject(tool) || done.has(tool)) return tool;
    const list = tool[LIST];
    if (Array.isArray(list)) {
      return { ...tool, [LIST]: list.map((each: unknown) => one(each)) } as Tool;
    }
    if (isSource(tool)) {
      warn('An MCP client or a toolset was not wrapped. List its tools, and wrap the list.');
      return tool;
    }
    // A tool the provider runs, such as a web search, has neither words nor a function.
    if (!isTool(tool)) return tool;
    const name = given ?? nameOf(tool);
    if (name === undefined || !NAME.test(name)) {
      warn(
        name === undefined
          ? 'A tool without a name was not wrapped. Give it a name, or wrap an object with the names as its keys.'
          : `The tool ${JSON.stringify(name)} was not wrapped: use up to 128 letters, digits, "_", "-" and ".".`,
      );
      return tool;
    }
    try {
      const inner = innerOf(tool);
      const wrapped = copy(name, tool, inner);
      if (!functionOf(tool) && !(inner && functionOf(inner))) {
        warn(`Found no function in the tool "${name}", so its calls are not counted.`);
      }
      done.add(wrapped);
      host.wrapped(name);
      return wrapped as Tool;
    } catch {
      warn(`The tool "${name}" could not be wrapped, so it is as it was.`);
      return tool;
    }
  };

  return <Tools>(tools: Tools): Tools => {
    if (Array.isArray(tools)) return tools.map((tool: unknown) => one(tool)) as Tools;
    if (!isObject(tools) || isTool(tools) || LIST in tools || isSource(tools)) return one(tools);
    if (!isPlain(tools)) return tools;
    return Object.fromEntries(
      Object.entries(tools).map(([name, tool]) => [name, one(tool, name)]),
    ) as Tools;
  };
}
