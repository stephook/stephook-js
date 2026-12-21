import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Choice, Prompts } from '../src/context';
import { closest } from '../src/main';
import { FakeStepHook, harness } from './fake';

/** A terminal's prompts, answered from a script: the menu's value, yes or no, a line of text. */
function scripted(answers: (string | boolean)[]) {
  const asked: { message: string; choices?: string[] }[] = [];
  const prompts: Prompts = {
    select: async <T extends string>(message: string, choices: Choice<T>[]) => {
      asked.push({ message, choices: choices.map((c) => c.value) });
      return answers.shift() as T;
    },
    confirm: async (message) => {
      asked.push({ message });
      return answers.shift() as boolean;
    },
    input: async (message, initial) => {
      asked.push({ message });
      return (answers.shift() as string) || (initial ?? '');
    },
  };
  return { prompts, asked };
}

const twoSites = () => {
  const api = new FakeStepHook();
  api.sites = [
    { id: 's1', name: 'Shop', environments: [{ name: 'production', siteKey: 'us1_shop' }] },
    { id: 's2', name: 'Blog', environments: [{ name: 'production', siteKey: 'us1_blog' }] },
  ];
  return api;
};

describe('prompts at a terminal', () => {
  it('offers the commands as a menu when `stephook` runs alone, and runs the one picked', async () => {
    const h = await harness(new FakeStepHook(), { interactive: true });
    const { prompts, asked } = scripted(['--help']);
    h.ctx.prompts = prompts;
    const result = await h.run();
    expect(result.code).toBe(0);
    expect(asked[0]?.message).toBe('What do you want to do?');
    expect(asked[0]?.choices).toContain('init');
    // The MCP server is for a coding agent, not a person at a menu.
    expect(asked[0]?.choices).not.toContain('mcp');
    expect(result.out).toContain('Set up a project');
  });

  it('prints help and asks nothing in a script', async () => {
    const h = await harness(new FakeStepHook());
    const result = await h.run();
    expect(result.code).toBe(0);
    expect(result.out).toContain('Usage: stephook <command> [options]');
  });

  it('picks a site from a menu of its keys, and asks before writing', async () => {
    const h = await harness(twoSites(), { interactive: true });
    h.env.STEPHOOK_TOKEN = 'shu_user';
    const { prompts, asked } = scripted(['us1_blog', true]);
    h.ctx.prompts = prompts;
    const result = await h.run('link');
    expect(result.code).toBe(0);
    expect(asked[0]).toEqual({
      message: 'Which site is this project?',
      choices: ['us1_shop', 'us1_blog'],
    });
    expect(asked[1]?.message).toContain('to us1_blog?');
    expect(result.out).toContain('Linked Blog (production)');
  });

  it('asks which framework only when package.json names none it knows', async () => {
    const h = await harness(new FakeStepHook(), { interactive: true });
    await writeFile(join(h.cwd, 'package.json'), JSON.stringify({ dependencies: {} }));
    const { prompts, asked } = scripted(['Astro']);
    h.ctx.prompts = prompts;
    const result = await h.run('init');
    expect(result.code).toBe(0);
    expect(asked.map((a) => a.message)).toEqual(['Which framework does this site use?']);
    expect(result.out).toContain('src/pages/steps/[slug].ts');
  });

  it('says the command a typo was meant to be', async () => {
    expect(closest('lgin')).toBe('login');
    expect(closest('regster')).toBe('register');
    expect(closest('deploy')).toBeUndefined();
    const h = await harness(new FakeStepHook());
    const result = await h.run('lgin');
    expect(result.code).toBe(2);
    expect(result.err).toContain('Did you mean `stephook login`?');
  });
});
