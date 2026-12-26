import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client, InMemoryTransport, type CallToolResult } from '@modelcontextprotocol/client';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { afterEach, describe, expect, it } from 'vitest';
import { compareLlms, llmsLine, type LlmsEntry } from '../src/llms';
import { createServer } from '../src/mcp/server';
import { FakeStepHook, harness } from './fake';

const BOOK = {
  id: 'book-visit',
  title: 'Book a visit',
  intent: 'create.appointment',
  expose: ['url'],
  start: '/visit',
  tool: { name: 'book_visit', description: 'Book a visit to the shop.' },
  goal: { start: { marker: 'day' }, done: { marker: 'visit-confirm' } },
  steps: [
    {
      fill: 'day',
      schema: { type: 'string', format: 'date', description: 'The day of the visit' },
    },
    { confirm: 'visit-confirm' },
  ],
};

/** A journey that takes a password, a card number and a one-time code, besides an email. */
const SIGN_IN = {
  id: 'pay',
  title: 'Pay',
  intent: 'pay.order',
  expose: ['url'],
  start: '/pay',
  tool: { name: 'pay', description: 'Pay for a visit.' },
  goal: { start: { marker: 'email' }, done: { marker: 'pay-confirm' } },
  steps: [
    { fill: 'email', schema: { type: 'string', description: 'Your email' } },
    { fill: 'password', schema: { type: 'string', format: 'password' } },
    { fill: 'card', schema: { type: 'string' } },
    { fill: 'code', schema: { type: 'string' } },
    { confirm: 'pay-confirm' },
  ],
};

const BRIEF = {
  slug: 'visit',
  title: 'Visit the shop',
  summary: 'How to book a visit to the shop.',
  journeys: ['book-visit'],
};

function bundle(overrides: Record<string, unknown> = {}) {
  return {
    site: 'us1_abc',
    environment: 'production',
    version: 3,
    configHash: 'h1',
    allowedHosts: ['shop.example'],
    killed: { site: false, journeys: [] },
    journeys: [BOOK],
    catalogs: [],
    briefs: [BRIEF],
    settings: { journeys: {} },
    ...overrides,
  };
}

const PAGE = `<input data-stephook="day" type="date" />
<button data-stephook="visit-confirm">Book</button>
`;

const PAY_PAGE = `<input data-stephook="email" type="email" />
<input data-stephook="password" type="password" />
<input data-stephook="card" autocomplete="cc-number" />
<input data-stephook="code" autocomplete="one-time-code" />
<button data-stephook="pay-confirm">Pay</button>
`;

const LINE =
  '- [Visit the shop](https://shop.example/steps/visit): How to book a visit to the shop.';

/** A site's own llms.txt, written with care, before StepHook. */
const OWN = `# Shop

> A small shop that sells bicycles.

## Docs

- [Opening hours](https://shop.example/hours): When we are open.
- [Returns](https://shop.example/returns): How to send something back.
`;

async function project(
  options: { content?: unknown; llms?: string; config?: string; page?: string } = {},
) {
  const h = await harness(new FakeStepHook());
  await mkdir(join(h.cwd, '.stephook'));
  await writeFile(
    join(h.cwd, '.stephook/bundle.json'),
    JSON.stringify(options.content ?? bundle()),
  );
  await writeFile(join(h.cwd, 'index.html'), options.page ?? PAGE);
  if (options.llms !== undefined) {
    await mkdir(join(h.cwd, 'public'));
    await writeFile(join(h.cwd, 'public/llms.txt'), options.llms);
  }
  if (options.config) await writeFile(join(h.cwd, 'stephook.config.ts'), options.config);
  return h;
}

const entry: LlmsEntry = {
  slug: 'visit',
  title: 'Visit the shop',
  summary: 'How to book a visit to the shop.',
  path: '/steps/visit',
};

describe('llms.txt lines', () => {
  it('writes one line per brief, on one line, with brackets escaped', () => {
    expect(llmsLine(entry, 'https://shop.example')).toBe(LINE);
    expect(
      llmsLine(
        { ...entry, title: 'Visit [the] shop', summary: 'Two\nlines.' },
        'https://shop.example',
      ),
    ).toBe('- [Visit \\[the\\] shop](https://shop.example/steps/visit): Two lines.');
  });

  it("reports only StepHook's lines, never the site's own", () => {
    const options = { prefix: '/steps', hosts: ['shop.example'], journeys: [] };
    expect(compareLlms(OWN, [entry], options)).toEqual({
      missing: [entry],
      outdated: [],
      gone: [],
      secretArguments: [],
    });
    const text = `${OWN}\n## Tasks\n\n${LINE}\n- [Old](https://shop.example/steps/old): Gone.\n`;
    const found = compareLlms(text, [{ ...entry, title: 'Book a visit' }], options);
    expect(found.missing).toEqual([]);
    expect(found.outdated).toEqual([
      {
        line: 12,
        text: LINE,
        slug: 'visit',
        expected:
          '- [Book a visit](https://shop.example/steps/visit): How to book a visit to the shop.',
      },
    ]);
    expect(found.gone).toMatchObject([{ line: 13, slug: 'old' }]);
  });

  it('leaves links on other hosts alone, and matches any host when the site lists none', () => {
    const text = '- [Visit](https://elsewhere.example/steps/visit): Theirs.\n';
    const options = { prefix: '/steps', journeys: [] };
    expect(compareLlms(text, [entry], { ...options, hosts: ['shop.example'] }).outdated).toEqual(
      [],
    );
    expect(compareLlms(text, [entry], { ...options, hosts: [] }).outdated).toHaveLength(1);
  });
});

describe('stephook brief --llms', () => {
  it('prints a line for each brief the site serves', async () => {
    const h = await project();
    const result = await h.run('brief', '--llms');
    expect(result.code).toBe(0);
    expect(result.out).toBe(`${LINE}\n`);
  });

  it('follows the brief prefix and the host given', async () => {
    const h = await project({ config: "export default { briefPrefix: '/for-agents' };\n" });
    const result = await h.run('brief', '--llms', '--host', 'localhost:5173');
    expect(result.out).toBe(
      '- [Visit the shop](http://localhost:5173/for-agents/visit): How to book a visit to the shop.\n',
    );
  });

  it('leaves out a brief whose journeys are all switched off, and says so', async () => {
    const h = await project({
      content: bundle({ settings: { journeys: { 'book-visit': { enabled: false } } } }),
    });
    const result = await h.run('brief', '--llms');
    expect(result.out).toContain('serves no brief yet');
    expect(result.err).toContain('Left out "visit"');
  });
});

describe('llms.txt in stephook check', () => {
  it("says nothing when the project has no llms.txt: it's the site's choice", async () => {
    const h = await project();
    const result = await h.run('check', '--format', 'json');
    expect(result.out).not.toContain('llms-');
  });

  it('warns when llms.txt has no line for a brief, and gives the line', async () => {
    const h = await project({ llms: OWN });
    const result = await h.run('check', '--format', 'json');
    expect(result.code).toBe(0);
    const findings = JSON.parse(result.out).findings as Record<string, unknown>[];
    expect(findings).toContainEqual(
      expect.objectContaining({
        check: 'llms-missing',
        level: 'warn',
        place: { file: 'public/llms.txt', line: 1 },
        fix: `Add this line, keeping the rest of the file as it is: ${LINE}`,
      }),
    );
  });

  it('warns when a line no longer matches the brief, or its brief is gone', async () => {
    const renamed = bundle({ briefs: [{ ...BRIEF, title: 'Book a visit' }] });
    const llms = `${OWN}\n${LINE}\n- [Old](https://shop.example/steps/old): Gone.\n`;
    const h = await project({ content: renamed, llms });
    const findings = JSON.parse((await h.run('check', '--format', 'json')).out).findings as Record<
      string,
      unknown
    >[];
    expect(
      findings.map(({ check }) => check).filter((id) => String(id).startsWith('llms-')),
    ).toEqual(['llms-outdated', 'llms-gone']);
  });

  it('passes a file in step with the briefs', async () => {
    const h = await project({ llms: `${OWN}\n## Tasks\n\n${LINE}\n` });
    const result = await h.run('check', '--format', 'json');
    expect(result.out).not.toContain('llms-');
  });

  it('fails when llms.txt has a link that carries a password, card number or one-time code', async () => {
    const pay = { ...SIGN_IN, expose: [] };
    const content = bundle({ journeys: [BOOK, pay] });
    const link = (name: string) =>
      `- [Pay](https://shop.example/pay#sh.journey=pay&sh.email=a%40b.example&sh.${name}=x)\n`;
    for (const name of ['password', 'card', 'code']) {
      const h = await project({
        content,
        page: PAGE + PAY_PAGE,
        llms: `${OWN}\n${LINE}\n${link(name)}`,
      });
      const result = await h.run('check', '--format', 'json');
      expect(result.code).toBe(1);
      const findings = JSON.parse(result.out).findings as Record<string, unknown>[];
      const secret = findings.filter(({ check }) => check === 'llms-secret-argument');
      expect(secret).toEqual([
        expect.objectContaining({
          level: 'error',
          journey: 'pay',
          place: { file: 'public/llms.txt', line: 11 },
        }),
      ]);
      expect(String(secret[0]!.message)).toContain(`sh.${name}`);
    }
  });
});

describe('the llms_txt tool of stephook mcp', () => {
  const servers: { close(): Promise<void> }[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.close()));
  });

  async function connect(h: Awaited<ReturnType<typeof project>>) {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    servers.push(serveStdio(() => createServer(h.ctx, '0.0.0-test'), { transport: serverSide }));
    const client = new Client({ name: 'test', version: '1' }, { capabilities: {} });
    await client.connect(clientSide);
    return async (args: Record<string, unknown> = {}) => {
      const result = (await client.callTool({
        name: 'llms_txt',
        arguments: args,
      })) as CallToolResult;
      // Results are checked field by field, so their parsed JSON is read loosely.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return result.structuredContent as Record<string, any>;
    };
  }

  /** Every file under a folder, with its size and last change, to show nothing was written. */
  async function snapshot(dir: string): Promise<string[]> {
    const out: string[] = [];
    for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const path = join(entry.parentPath, entry.name);
      const { size, mtimeMs } = await stat(path);
      out.push(`${path} ${size} ${mtimeMs}`);
    }
    return out.sort();
  }

  it('returns the lines, the differences and the guidance, and writes and sends nothing', async () => {
    const h = await project({ llms: OWN });
    const api = new FakeStepHook();
    h.ctx.fetch = api.fetch;
    const before = await snapshot(h.cwd);
    const call = await connect(h);
    const data = await call();
    expect(data.lines).toEqual([LINE]);
    expect(data.section).toBe(`## Tasks\n\n${LINE}`);
    expect(data.files).toEqual([
      { file: 'public/llms.txt', missing: [entry], outdated: [], gone: [], secretArguments: [] },
    ]);
    expect(data.guidance).toContain('Keep every line');
    expect(api.requests).toEqual([]);
    expect(await snapshot(h.cwd)).toEqual(before);
    expect(await readFile(join(h.cwd, 'public/llms.txt'), 'utf8')).toBe(OWN);
  });

  it('after a brief is renamed, reports only its line', async () => {
    const renamed = bundle({ briefs: [{ ...BRIEF, title: 'Book a visit' }] });
    const h = await project({ content: renamed, llms: `${OWN}\n## Tasks\n\n${LINE}\n` });
    const data = await (await connect(h))();
    expect(data.files[0]).toMatchObject({ missing: [], gone: [], secretArguments: [] });
    expect(data.files[0].outdated).toEqual([
      expect.objectContaining({ line: 12, text: LINE, expected: data.lines[0] }),
    ]);
  });

  it('never lists a password, card or one-time-code field', async () => {
    const brief = { slug: 'pay', title: 'Pay', summary: 'How to pay.', journeys: ['pay'] };
    const h = await project({
      content: bundle({ journeys: [SIGN_IN], briefs: [brief] }),
      page: PAY_PAGE,
    });
    const data = await (await connect(h))();
    const text = JSON.stringify(data);
    expect(data.lines).toEqual(['- [Pay](https://shop.example/steps/pay): How to pay.']);
    for (const name of ['password', 'card', 'code']) expect(text).not.toContain(`sh.${name}`);
  });
});
