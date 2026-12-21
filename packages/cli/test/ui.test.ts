import { describe, expect, it } from 'vitest';
import { clean, closest, colorEnabled, paint, strip, wrap } from '../src/ui';
import { FakeStepHook, harness, ORIGIN } from './fake';

describe('terminal output', () => {
  it('colours only a terminal, and never with NO_COLOR', () => {
    expect(colorEnabled({}, true)).toBe(true);
    expect(colorEnabled({}, false)).toBe(false);
    expect(colorEnabled({ NO_COLOR: '1' }, true)).toBe(false);
    expect(colorEnabled({ TERM: 'dumb' }, true)).toBe(false);
    expect(colorEnabled({ FORCE_COLOR: '1' }, false)).toBe(true);
    expect(colorEnabled({ FORCE_COLOR: '0' }, true)).toBe(false);
    expect(paint({ color: false }).red('x')).toBe('x');
    expect(strip(paint({ color: true }).red('x'))).toBe('x');
  });

  it('drops control characters from text StepHook sends, keeping tabs and new lines', () => {
    expect(clean('Shop\x1b]0;pwned\x07 site\tA\nB\u009b')).toBe('Shop]0;pwned site\tA\nB');
  });

  it('wraps under a hanging indent only when it knows the width', () => {
    const text = 'one two three four five six seven eight nine ten eleven twelve';
    expect(wrap(text, undefined, 2)).toBe(text);
    const wrapped = wrap(text, 30, 2);
    expect(wrapped.split('\n').length).toBeGreaterThan(1);
    expect(
      wrapped
        .split('\n')
        .slice(1)
        .every((line) => line.startsWith('  ')),
    ).toBe(true);
  });

  it('suggests the command a typo meant', () => {
    const names = ['init', 'login', 'link', 'pull', 'register', 'check', 'doctor'];
    expect(closest('pul', names)).toBe('pull');
    expect(closest('chek', names)).toBe('check');
    expect(closest('regsiter', names)).toBe('register');
    expect(closest('deploy', names)).toBeUndefined();
  });
});

describe('the command line', () => {
  it('says which command a typo meant, with exit code 2', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('pul');
    expect(result.code).toBe(2);
    expect(result.err).toContain('✖ Unknown command: pul. Did you mean `stephook pull`?');
  });

  it("lists a command's arguments and flags in its help", async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('link', '--help');
    expect(result.out).toContain('Usage  stephook link [site key] [--yes]');
    expect(result.out).toContain('<site key>');
    expect(result.out).toContain('-y, --yes');
    expect(result.out).toContain('-h, --help');
  });

  it('groups the commands in the help, with no colour codes off a terminal', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run();
    expect(result.out).toContain('Set up\n  init');
    expect(result.out).toContain('Work locally\n  pull');
    // eslint-disable-next-line no-control-regex
    expect(result.out).not.toMatch(/\x1b\[/);
  });

  it('offers the commands as a menu at a terminal, and runs the one picked', async () => {
    const h = await harness(new FakeStepHook(), { interactive: true });
    h.answers.push('logout');
    const result = await h.run();
    expect(result.out).toContain('? What do you want to do? logout');
    expect(result.out).toContain('Not signed in here.');
  });

  it('adds the first site from flags, with no question', async () => {
    const api = new FakeStepHook();
    const h = await harness(api);
    const result = await h.run('login', '--name', 'My shop', '--host', 'shop.example');
    expect(result.code).toBe(0);
    expect(h.credentials.tokens.get(ORIGIN)).toBe('shu_user');
    const created = api.requests.find((r) => r.method === 'POST' && r.path === '/api/v1/sites');
    expect(JSON.parse(created!.body!)).toEqual({ name: 'My shop', allowedHosts: ['shop.example'] });
    expect(result.out).toContain('Its site key is');
  });
});
