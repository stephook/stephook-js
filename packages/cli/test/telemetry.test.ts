import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { postHogSender, type TelemetryEvent, type TelemetrySender } from '../src/telemetry';
import { FakeStepHook, harness } from './fake';

/** A harness whose telemetry is recorded, with its own config folder. */
async function setup() {
  const h = await harness(new FakeStepHook());
  const sent: { installId: string; event: TelemetryEvent }[] = [];
  const sender: TelemetrySender = {
    send: async (installId, event) => void sent.push({ installId, event }),
  };
  h.ctx.telemetry = sender;
  h.env.XDG_CONFIG_HOME = await mkdtemp(join(tmpdir(), 'stephook-telemetry-'));
  const saved = async () =>
    JSON.parse(await readFile(join(h.env.XDG_CONFIG_HOME!, 'stephook', 'telemetry.json'), 'utf8'));
  return { ...h, sent, saved };
}

describe('telemetry', () => {
  it('prints the notice on the first run and sends nothing for it', async () => {
    const { run, sent, saved } = await setup();
    const first = await run('telemetry');
    expect(first.err).toContain('anonymous usage data');
    expect(first.err).toContain('stephook telemetry disable');
    expect(sent).toEqual([]);
    expect((await saved()).notified).toBe(true);

    const second = await run('telemetry', 'status');
    expect(second.err).not.toContain('anonymous usage data');
    expect(sent).toHaveLength(1);
  });

  it('sends the command, the flag names and how it ended, never values', async () => {
    const { run, sent, saved } = await setup();
    await run('telemetry');
    await run('pull', '--drafts');
    expect(sent).toHaveLength(1);
    const [{ installId, event }] = sent as [(typeof sent)[number]];
    expect(installId).toBe((await saved()).installId);
    expect(event).toMatchObject({
      command: 'pull',
      flags: ['drafts'],
      exitCode: 1,
      cliVersion: '0.0.0-test',
      ci: false,
    });
    expect(JSON.stringify(event)).not.toContain(process.cwd());
  });

  it('sends nothing after disable, and again after enable', async () => {
    const { run, sent } = await setup();
    expect((await run('telemetry', 'disable')).out).toContain('off');
    await run('whoami');
    await run('telemetry');
    expect(sent).toEqual([]);
    expect((await run('telemetry')).out).toContain('you turned it off');

    await run('telemetry', 'enable');
    await run('whoami');
    // The enable itself is the first event sent.
    expect(sent.map(({ event }) => event.command)).toEqual(['telemetry', 'whoami']);
  });

  it.each([
    [{ STEPHOOK_TELEMETRY_DISABLED: '1' }, 'STEPHOOK_TELEMETRY_DISABLED is set'],
    [{ DO_NOT_TRACK: '1' }, 'DO_NOT_TRACK is set'],
    [{ CI: 'true' }, 'off in CI'],
  ])('is off with %o', async (variables, why) => {
    const { run, sent, env } = await setup();
    Object.assign(env, variables);
    const status = await run('telemetry');
    expect(status.err).toBe('');
    expect(status.out).toContain(why);
    await run('whoami');
    expect(sent).toEqual([]);
  });

  it('runs in CI when STEPHOOK_TELEMETRY_DISABLED=0 asks for it', async () => {
    const { run, sent, env } = await setup();
    Object.assign(env, { CI: 'true', STEPHOOK_TELEMETRY_DISABLED: '0' });
    await run('telemetry');
    await run('whoami');
    expect(sent.map(({ event }) => [event.command, event.ci])).toEqual([['whoami', true]]);
  });

  it('says so when a build has no telemetry, and writes nothing', async () => {
    const h = await harness(new FakeStepHook());
    h.env.XDG_CONFIG_HOME = await mkdtemp(join(tmpdir(), 'stephook-telemetry-'));
    const status = await h.run('telemetry');
    expect(status.out).toContain('this build of the CLI sends no telemetry');
    expect(status.err).toBe('');
    await expect(
      readFile(join(h.env.XDG_CONFIG_HOME, 'stephook', 'telemetry.json')),
    ).rejects.toThrow();
  });

  it('never fails a command when sending fails', async () => {
    const { run, ctx } = await setup();
    await run('telemetry');
    ctx.telemetry = { send: async () => Promise.reject(new Error('offline')) };
    const result = await run('telemetry');
    expect(result.code).toBe(0);
    expect(result.err).toBe('');
  });

  it('refuses an unknown action', async () => {
    const { run } = await setup();
    const result = await run('telemetry', 'maybe');
    expect(result.code).toBe(2);
    expect(result.err).toContain('Use status, enable or disable');
  });
});

describe('the PostHog sender', () => {
  it('sends an anonymous event with only the fields the docs list', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const sender = postHogSender(
      async (input, init) => {
        calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
        return new Response(null, { status: 200 });
      },
      { host: 'https://ph.example', key: 'phc_test' },
    );
    await sender.send(
      'install-1',
      {
        command: 'check',
        flags: ['format'],
        durationMs: 12,
        exitCode: 0,
        cliVersion: '1.0.0',
        nodeVersion: '26.0.0',
        os: 'linux',
        arch: 'x64',
        ci: false,
      },
      new AbortController().signal,
    );
    const [{ url, body }] = calls as [(typeof calls)[number]];
    expect(url).toBe('https://ph.example/i/v0/e/');
    expect(body).toMatchObject({
      api_key: 'phc_test',
      event: 'cli_command',
      distinct_id: 'install-1',
    });

    // The docs page lists every field. A field added here without a row there fails this test.
    const page = await readFile(
      new URL('../../../apps/docs/src/content/docs/cli/telemetry.md', import.meta.url),
      'utf8',
    );
    const documented = [...page.matchAll(/^\| `([a-z_]+)`/gm)].map(([, field]) => field);
    const properties = Object.keys(body.properties as object).filter((key) => !key.startsWith('$'));
    expect(['distinct_id', ...properties].sort()).toEqual([...documented].sort());
    expect(body.properties).toMatchObject({ $process_person_profile: false, $geoip_disable: true });
  });
});
