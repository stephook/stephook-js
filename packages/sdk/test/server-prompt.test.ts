/** `stephook.prompt` on a server: which text a model gets, and what StepHook is told. */
import type { PromptInCode, ServerBundle } from '@stephook/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStephook, serverKey, words } from './server.fakes';

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => void (warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const published = (text: string, rest: Partial<ServerBundle> = {}) =>
  words(1, 'x', { prompts: [{ name: 'chat', text }], ...rest });
const own = { default: 'In the code, {{today}}.', values: { today: 'Friday' } };

async function setup(bundle?: unknown) {
  const on = await fakeStephook();
  if (bundle) await on.serve(bundle);
  const server = on.server();
  const told = () => on.syncs().map(({ body }) => (body.prompts ?? []) as PromptInCode[]);
  return { on, server, told };
}

describe('the text', () => {
  it('is the code’s until one is published, each with the values in it', async () => {
    const { server } = await setup(published('Published, {{ today }}.'));
    expect(server.prompt('chat', own)).toBe('In the code, Friday.');
    await server.init({ serverKey });
    expect(server.prompt('chat', own)).toBe('Published, Friday.');
    expect(server.prompt('other', own)).toBe('In the code, Friday.');
  });

  it('is never filled from what a value says', async () => {
    const { server } = await setup(published('{{name}}: {{today}} {{count}}{{nothing}}'));
    await server.init({ serverKey });
    const values = { name: '{{today}} $&', today: 'Friday', count: 0, nothing: null };
    expect(server.prompt('chat', { values })).toBe('{{today}} $&: Friday 0');
  });

  it('is the code’s when the site is switched off, and the published one where there is none', async () => {
    const { server } = await setup(published('Published.', { off: true, tools: [] }));
    await server.init({ serverKey });
    expect(server.prompt('chat', own)).toBe('In the code, Friday.');
    expect(server.prompt('chat')).toBe('Published.');
  });

  it('is the code’s when the published one needs a value the code does not give', async () => {
    const { server } = await setup(published('Hello {{name}}.'));
    await server.init({ serverKey });
    expect(server.prompt('chat', own)).toBe('In the code, Friday.');
    expect(String(warn.mock.calls)).toContain('needs name');
    expect(() => server.prompt('chat', {})).toThrow('needs name');
  });

  it('is an error, and never empty, when there is none', async () => {
    const { server, on } = await setup();
    on.answerSync(() => new Response(null, { status: 500 }));
    await server.init({ serverKey });
    expect(() => server.prompt('chat')).toThrow('There is no prompt "chat"');
    expect(String(warn.mock.calls)).toContain('has no default');
  });

  it('stays the last one StepHook gave when it can’t be reached any more', async () => {
    const { server, on } = await setup(published('Published.'));
    await server.init({ serverKey });
    on.answerSync(() => Promise.reject(new Error('offline')));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    await server.init({ serverKey });
    expect(server.prompt('chat', own)).toBe('Published.');
  });

  it('stays the same inside a trace', async () => {
    const { server, on } = await setup(published('One.'));
    await server.init({ serverKey });
    await on.serve({ ...published('Two.'), version: 2 });
    await server.trace('chat', {}, async () => {
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
      await server.init({ serverKey });
      expect(server.prompt('chat')).toBe('One.');
    });
    expect(server.prompt('chat')).toBe('Two.');
  });
});

describe('what StepHook is told', () => {
  it('is the name and the names of the values, and never the text or a value', async () => {
    const { server, told, on } = await setup();
    server.prompt('chat', own);
    await server.init({ serverKey });
    expect(told()).toEqual([[{ name: 'chat', hasDefault: true, values: ['today'] }]]);
    expect(JSON.stringify(on.requests)).not.toMatch(/In the code|Friday/);
  });

  it('has the text with its marks once, where the developer allows it, and again when it changes', async () => {
    const { server, told, on } = await setup();
    const upload = { ...own, upload: true };
    server.prompt('chat', upload);
    await server.init({ serverKey });
    const first = {
      name: 'chat',
      hasDefault: true,
      values: ['today'],
      upload: true,
      text: own.default,
    };
    expect(told()).toEqual([[first]]);
    server.prompt('other', { default: 'x' });
    await server.flush();
    expect(told()[1]).toEqual([
      { name: 'chat', hasDefault: true, values: ['today'], upload: true },
      { name: 'other', hasDefault: true, values: [] },
    ]);
    expect(JSON.stringify(on.requests)).not.toContain('Friday');
  });

  it('leaves out a text that differs from call to call, which has something of a customer in it', async () => {
    const { server, told } = await setup();
    server.prompt('chat', { default: 'You help Dana.', upload: true });
    server.prompt('chat', { default: 'You help Kim.', upload: true });
    await server.init({ serverKey });
    expect(told()).toEqual([[{ name: 'chat', hasDefault: true, values: [] }]]);
    expect(String(warn.mock.calls)).toContain('differs from call to call');
    expect(String(warn.mock.calls)).not.toMatch(/Dana|Kim/);
  });

  it('comes in parts when the texts are long', async () => {
    const { server, told } = await setup();
    for (let i = 0; i < 9; i += 1) {
      server.prompt(`p${i}`, { default: String(i).repeat(19_000), upload: true });
    }
    await server.init({ serverKey });
    while (
      told()
        .flat()
        .filter(({ text }) => text).length < 9
    )
      await server.flush();
    expect(told().map((each) => each.filter(({ text }) => text).length)).toEqual([4, 4, 1]);
    expect(told().every((each) => each.length === 9)).toBe(true);
  });

  it('is nothing of a prompt it can’t name, which still runs', async () => {
    const { server, told } = await setup();
    expect(server.prompt('my prompt', own)).toBe('In the code, Friday.');
    await server.init({ serverKey });
    expect(told()).toEqual([[]]);
  });
});
