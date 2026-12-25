import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FakeStepHook, harness, ORIGIN } from './fake';

interface DoctorCheck {
  status: 'ok' | 'warn' | 'fail';
  message: string;
}

describe('stephook doctor --json', () => {
  it('prints the checks as a JSON array, with no colour and nothing else on stdout', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run('doctor', '--json');
    expect(result.code).toBe(0);
    const checks = JSON.parse(result.out) as DoctorCheck[];
    expect(Array.isArray(checks)).toBe(true);
    expect(checks.length).toBeGreaterThan(0);
    for (const check of checks) {
      expect(Object.keys(check).sort()).toEqual(['message', 'status']);
      expect(['ok', 'warn', 'fail']).toContain(check.status);
      expect(typeof check.message).toBe('string');
      expect(check.message.length).toBeGreaterThan(0);
    }
    expect(checks).toContainEqual({
      status: 'warn',
      message: 'No stephook.config.ts: run `stephook init`',
    });
    expect(result.out).not.toContain('\u001b[');
    expect(result.err).toBe('');
  });

  it('keeps the exit code for a failed check, and never prints the token', async () => {
    const h = await harness(new FakeStepHook());
    h.credentials.tokens.set(ORIGIN, 'shu_user');
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    await mkdir(join(h.cwd, '.stephook'));
    await writeFile(join(h.cwd, '.stephook/bundle.json'), '{');
    const result = await h.run('doctor', '--json');
    expect(result.code).toBe(1);
    const checks = JSON.parse(result.out) as DoctorCheck[];
    expect(
      checks.some((check) => check.status === 'fail' && /is not JSON/.test(check.message)),
    ).toBe(true);
    expect(
      checks.some((check) => check.status === 'ok' && check.message.includes('Signed in')),
    ).toBe(true);
    expect(result.out).not.toContain('shu_user');
    expect(result.err).toBe('');
  });

  it('prints the same checks as the text output, in the same order', async () => {
    const h = await harness(new FakeStepHook());
    const text = await h.run('doctor');
    const json = await h.run('doctor', '--json');
    expect(json.code).toBe(text.code);
    const checks = JSON.parse(json.out) as DoctorCheck[];
    const lines = text.out.split('\n').filter((line) => /^[✔▲✖] /.test(line));
    expect(checks.map((check) => check.message)).toEqual(
      lines.map((line) => line.slice(2).replace(/`stephook ([^`]+)`/g, '`stephook $1`')),
    );
  });
});
