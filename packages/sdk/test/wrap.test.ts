import { describe, expect, it, vi } from 'vitest';
import { createWrap, type WrapHost } from '../src/wrap';

function setup(host: Partial<WrapHost> = {}) {
  const words: Record<string, string> = {};
  const ran: string[] = [];
  const wrapped: string[] = [];
  const warnings: string[] = [];
  const wrap = createWrap({
    words: (name) => words[name],
    wrapped: (name) => void wrapped.push(name),
    began: (name) => (status) => void ran.push(`${name} ${status}`),
    warn: (message) => void warnings.push(message),
    ...host,
  });
  return { wrap, words, ran, wrapped, warnings };
}

const track = () => ({
  description: 'in the code',
  execute: (input: { id: string }) => Promise.resolve(`shipped ${input.id}`),
});

describe('the shape', () => {
  it('gives back an object of tools, a list or one tool as it came', () => {
    const { wrap, words, wrapped } = setup();
    words.a = 'published';
    expect(Object.keys(wrap({ a: track(), b: track() }))).toEqual(['a', 'b']);
    expect(wrap({ a: track() }).a.description).toBe('published');
    expect(wrap([{ name: 'a', ...track() }])[0]!.description).toBe('published');
    expect(wrap({ name: 'a', ...track() }).description).toBe('published');
    expect(wrap({ id: 'a', ...track() }).description).toBe('published');
    expect(wrapped).toEqual(['a', 'b', 'a', 'a', 'a', 'a']);
  });

  it('keeps the class, the other fields and the original', () => {
    class Tool {
      name = 'a';
      description = 'in the code';
      schema = { type: 'object' };
      func = () => 'done';
      invoke() {
        return this.func();
      }
    }
    const { wrap, words, ran } = setup();
    words.a = 'published';
    const tool = new Tool();
    const copy = wrap(tool);
    expect(copy).toBeInstanceOf(Tool);
    expect(copy.schema).toBe(tool.schema);
    // `invoke` calls `func`, so one call is one.
    expect(copy.invoke()).toBe('done');
    expect(ran).toEqual(['a completed']);
    expect(tool.description).toBe('in the code');
  });

  it('reaches the words of an OpenAI tool, and its function wherever it is', () => {
    const { wrap, words, ran, warnings } = setup();
    words.a = 'published';
    const call = () => 'done';
    const helper = { type: 'function', function: { name: 'a', description: '' }, $callback: call };
    const plain = { type: 'function', function: { name: 'a', description: '', function: call } };
    const flat = { type: 'function', name: 'a', description: '', invoke: call };
    expect(wrap([helper])[0]!.function.description).toBe('published');
    expect(JSON.parse(JSON.stringify(wrap(plain)))).toMatchObject({
      type: 'function',
      function: { description: 'published' },
    });
    wrap(helper).$callback();
    wrap(plain).function.function();
    expect(wrap(flat).description).toBe('published');
    wrap(flat).invoke();
    expect(ran).toEqual(Array(3).fill('a completed'));
    expect(warnings).toEqual([]);
  });

  it('reaches the words of tools in Amazon Bedrock’s format and in Google’s', () => {
    const { wrap, words, wrapped } = setup();
    words.a = 'published';
    const spec = { name: 'a', description: 'in the code', inputSchema: { json: {} } };
    expect(JSON.parse(JSON.stringify(wrap([{ toolSpec: spec }])))).toEqual([
      { toolSpec: { ...spec, description: 'published' } },
    ]);
    const google = { functionDeclarations: [spec, { ...spec, name: 'b' }] };
    const expected = {
      functionDeclarations: [
        { ...spec, description: 'published' },
        { ...spec, name: 'b' },
      ],
    };
    expect(JSON.parse(JSON.stringify(wrap([google])))).toEqual([expected]);
    expect(JSON.parse(JSON.stringify(wrap(google)))).toEqual(expected);
    expect(wrapped).toEqual(['a', 'a', 'b', 'a', 'b']);
    expect(spec.description).toBe('in the code');
  });

  it('counts the call that Strands and Google’s ADK make, and reads a generator’s end', async () => {
    const { wrap, words, ran, warnings } = setup();
    words.a = 'published';
    class StrandsTool {
      toolSpec = { name: 'a', description: 'in the code' };
      name = 'a';
      constructor(readonly fails: boolean) {}
      invoke() {
        return 'never called by an agent';
      }
      async *stream() {
        yield 'half';
        await Promise.resolve();
        if (this.fails) throw new Error('no');
        return 'done';
      }
    }
    const read = async (tool: StrandsTool) => {
      const stream = tool.stream();
      expect(ran).toHaveLength(0);
      expect(await stream.next()).toEqual({ value: 'half', done: false });
      return stream.next();
    };
    const good = wrap(new StrandsTool(false));
    expect(good.toolSpec.description).toBe('published');
    expect(await read(good)).toEqual({ value: 'done', done: true });
    expect(ran.splice(0)).toEqual(['a completed']);
    await expect(read(wrap(new StrandsTool(true)))).rejects.toThrow('no');
    expect(ran.splice(0)).toEqual(['a failed']);
    // Someone who stops reading has had what they wanted.
    const stopped = good.stream();
    await stopped.next();
    await stopped.return('enough');
    expect(ran.splice(0)).toEqual(['a completed']);

    const adk = { name: 'a', description: '', runAsync: async () => 'done' };
    await wrap([adk])[0]!.runAsync();
    expect(ran).toEqual(['a completed']);
    expect(warnings).toEqual([]);
  });

  it('hands back an MCP client or a toolset as it is, and says what to wrap', () => {
    const { wrap, warnings } = setup();
    class Client {
      url = 'https://tools.example';
      listTools = async () => [];
    }
    class Toolset {
      getTools = async () => [];
    }
    const [client, toolset] = [new Client(), new Toolset()];
    expect(wrap(client)).toBe(client);
    expect(wrap([client, toolset])).toEqual([client, toolset]);
    expect(wrap([toolset])[0]).toBe(toolset);
    expect(warnings).toEqual([expect.stringContaining('List its tools, and wrap the list')]);
    class Unknown {
      tools = {};
    }
    const unknown = new Unknown();
    expect(wrap(unknown)).toBe(unknown);
  });

  it('counts a tool once that was wrapped twice', () => {
    const { wrap, ran } = setup();
    const once = wrap({ a: track() });
    void wrap(once).a.execute({ id: '1' });
    expect(wrap(once).a).toBe(once.a);
    expect(wrap(once.a)).toBe(once.a);
    return Promise.resolve().then(() => expect(ran).toEqual(['a completed']));
  });

  it('leaves alone what has no words and no function', () => {
    const { wrap, warnings } = setup();
    const search = { type: 'provider', id: 'openai.web_search', args: {} };
    const tools = wrap({ search, none: undefined, text: 'x' });
    expect(tools).toEqual({ search, none: undefined, text: 'x' });
    expect(tools.search).toBe(search);
    expect(wrap(undefined)).toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it('says once what it could not do', () => {
    const { wrap, warnings } = setup();
    wrap([{ description: 'x', run: () => 1 }]);
    wrap({ 'a b': track() });
    wrap({ onThePage: { description: 'x' } });
    wrap({ onThePage: { description: 'x' } });
    expect(warnings).toEqual([
      expect.stringContaining('without a name'),
      expect.stringContaining('"a b"'),
      expect.stringContaining('Found no function in the tool "onThePage"'),
    ]);
  });
});

describe('the words', () => {
  it('are read each time, and fall back to the code', () => {
    const { wrap, words } = setup();
    const { a } = wrap({ a: track() });
    expect(a.description).toBe('in the code');
    words.a = 'published';
    expect(a.description).toBe('published');
    expect({ ...a }.description).toBe('published');
    delete words.a;
    expect(a.description).toBe('in the code');
  });

  it('can still be set by the library', () => {
    const { wrap, words } = setup();
    const { a } = wrap({ a: track() });
    a.description = 'set later';
    expect(a.description).toBe('set later');
    words.a = 'published';
    expect(a.description).toBe('published');
  });
});

describe('the function', () => {
  it('gets the same arguments and `this`, and gives back the very same answer', async () => {
    const { wrap } = setup();
    const answer = Promise.resolve({ ok: true });
    const execute = vi.fn(function (this: unknown, ..._: unknown[]) {
      return answer;
    });
    const { a } = wrap({ a: { description: '', execute } });
    const input = {};
    const options = { signal: 1 };
    expect(a.execute(input, options)).toBe(answer);
    expect(execute.mock.calls[0]).toEqual([input, options]);
    expect(execute.mock.calls[0]![0]).toBe(input);
    expect(execute.mock.contexts[0]).toBe(a);
    expect(a.execute.length).toBe(execute.length);
    await answer;
  });

  it('counts what throws and what rejects, and hands the error on', async () => {
    const { wrap, ran } = setup();
    const error = new Error('no such order');
    const { a, b } = wrap({
      a: {
        execute: () => {
          throw error;
        },
      },
      b: { execute: () => Promise.reject(error) },
    });
    expect(() => a.execute()).toThrow(error);
    await expect(b.execute()).rejects.toBe(error);
    expect(ran).toEqual(['a failed', 'b failed']);
  });

  it('asks a query builder for its result once', async () => {
    const { wrap, ran } = setup();
    let queries = 0;
    const query = {
      then(resolve: (rows: number[]) => void) {
        queries += 1;
        resolve([1]);
      },
    };
    const { a } = wrap({ a: { execute: () => query as unknown as PromiseLike<number[]> } });
    expect(await a.execute()).toEqual([1]);
    expect(queries).toBe(1);
    expect(ran).toEqual(['a completed']);
  });

  it('hands a stream on without reading it', async () => {
    const { wrap, ran } = setup();
    let read = 0;
    const { a } = wrap({
      a: {
        async *execute() {
          read += 1;
          yield await Promise.resolve('part');
        },
      },
    });
    const stream = a.execute();
    expect([read, ran]).toEqual([0, []]);
    expect((await stream.next()).value).toBe('part');
    await stream.next();
    expect(ran).toEqual(['a completed']);
  });

  it('runs whatever happens to us', async () => {
    const boom = () => {
      throw new Error('ours');
    };
    const { wrap } = setup({ words: boom, began: boom, answer: boom });
    const { a } = wrap({ a: track() });
    expect(a.description).toBe('in the code');
    expect(await a.execute({ id: '1' })).toBe('shipped 1');
  });

  it('can answer without running, for a test: nothing is counted', () => {
    const { wrap, ran } = setup({
      answer: (name, input) => ({ value: `${name} got ${JSON.stringify(input)}` }),
    });
    const execute = vi.fn();
    const { a } = wrap({ a: { description: '', execute } });
    expect(a.execute({ id: '1' })).toBe('a got {"id":"1"}');
    expect(execute).not.toHaveBeenCalled();
    expect(ran).toEqual([]);
  });
});
