import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FakeStepHook, harness } from './fake';

const JOURNEY = {
  id: 'book-visit',
  intent: 'create.appointment',
  tool: { name: 'book_visit', description: 'Book a visit to the shop.' },
  start: '/',
  goal: { start: { marker: 'visit-form' }, done: { marker: 'booked' } },
  steps: [
    { fill: 'day', schema: { type: 'string' } },
    { click: 'review' },
    { confirm: 'visit-confirm' },
  ],
};

function bundle(overrides: Record<string, unknown> = {}) {
  return {
    site: 'us1_abc',
    environment: 'production',
    version: 3,
    configHash: 'h1',
    killed: { site: false, journeys: [] },
    draft: false,
    journeys: [JOURNEY],
    settings: { journeys: {} },
    ...overrides,
  };
}

const PAGE = `<form data-stephook="visit-form">
  <input data-stephook="day" type="date" />
  <button data-stephook="review">Review</button>
</form>
<script>
  dialog.dataset.stephook = 'visit-confirm';
  done.dataset.stephook = 'booked';
</script>
`;

async function project(page = PAGE, content: unknown = bundle(), config?: string) {
  const h = await harness(new FakeStepHook());
  await mkdir(join(h.cwd, '.stephook'));
  await writeFile(join(h.cwd, '.stephook/bundle.json'), JSON.stringify(content));
  await writeFile(join(h.cwd, 'index.html'), page);
  if (config) await writeFile(join(h.cwd, 'stephook.config.ts'), config);
  return h;
}

describe('stephook check', () => {
  it('passes when every marker a live journey uses is in the source', async () => {
    const h = await project();
    const result = await h.run('check');
    expect(result.out).toContain('No problems in .stephook/bundle.json.');
    expect(result.code).toBe(0);
  });

  it('finds a marker that only a script sets, in a file of its own', async () => {
    const h = await project(PAGE.replace("done.dataset.stephook = 'booked';", ''));
    expect((await h.run('check')).code).toBe(1);
    await writeFile(join(h.cwd, 'done.js'), "done.dataset.stephook = 'booked';");
    expect((await h.run('check')).code).toBe(0);
  });

  it.each([
    "done.dataset.stephook = isPaid.value === 'yes' ? 'booked' : 'unpaid';",
    "done.dataset.stephook =\n  isLate\n    ? 'late'\n    : 'booked'",
    "done.setAttribute('data-stephook', isLate ? 'late' : 'booked');",
    "const Done = () => <p data-stephook={isLate ? 'late' : 'booked'}>Done</p>;",
    `<p :data-stephook="isLate ? 'late' : 'booked'">Done</p>`,
  ])('finds a marker where code picks it: %s', async (code) => {
    const h = await project(PAGE.replace("done.dataset.stephook = 'booked';", ''));
    await writeFile(join(h.cwd, 'done.js'), code);
    const { out, code: exit } = await h.run('check');
    expect(exit).toBe(0);
    expect(out).not.toContain('"yes"');
  });

  it('takes no text for a marker that code only sets nearby', async () => {
    const h = await project(PAGE.replace("done.dataset.stephook = 'booked';", ''));
    await writeFile(
      join(h.cwd, 'done.js'),
      "done.dataset.stephook = key\nconst text = isLate ? 'late' : 'booked'",
    );
    expect((await h.run('check')).code).toBe(1);
  });

  it('fails with the journey, step and key when a live journey loses a marker', async () => {
    const h = await project(PAGE.replace(' data-stephook="day"', ''));
    const result = await h.run('check');
    expect(result.code).toBe(1);
    expect(result.out).toContain(
      'The journey "book-visit", step "day", uses data-stephook="day", which is not in the source.',
    );
    expect(result.out).toContain('  marker-missing');
  });

  it("fails when an out-of-band confirm's approved marker is not in the source", async () => {
    const steps = [
      { fill: 'day', schema: { type: 'string' } },
      { confirm: 'visit-confirm', level: 'out-of-band', approved: 'visit-approved' },
    ];
    const content = bundle({ journeys: [{ ...JOURNEY, steps }] });
    const h = await project(PAGE, content);
    const result = await h.run('check');
    expect(result.code).toBe(1);
    expect(result.out).toContain(
      'The journey "book-visit", step "visit-confirm", uses data-stephook="visit-approved", which is not in the source.',
    );
    const found = await project(
      PAGE.replace('</script>', "  ok.dataset.stephook = 'visit-approved';\n</script>"),
      content,
    );
    expect((await found.run('check')).code).toBe(0);
  });

  it('warns about an out-of-band confirm with no approved marker', async () => {
    const steps = [
      { fill: 'day', schema: { type: 'string' } },
      { confirm: 'visit-confirm', level: 'out-of-band' },
    ];
    const h = await project(PAGE, bundle({ journeys: [{ ...JOURNEY, steps }] }));
    const result = await h.run('check');
    expect(result.code).toBe(0);
    expect(result.out).toContain('no `approved` marker');
    expect(result.out).toContain('  bundle-advice');
  });

  it('only warns when the marker is used by a draft, a killed or a switched-off journey', async () => {
    const page = PAGE.replace(' data-stephook="day"', '');
    for (const content of [
      bundle({ draft: true, version: 0 }),
      bundle({ killed: { site: false, journeys: ['book-visit'] } }),
      bundle({ settings: { journeys: { 'book-visit': { enabled: false } } } }),
    ]) {
      const h = await project(page, content);
      const result = await h.run('check');
      expect(result.code).toBe(0);
      expect(result.out).toContain('  draft-marker-missing');
    }
  });

  describe('a journey that fills in a variable', () => {
    const [first, ...rest] = JOURNEY.steps;
    const journeys = [{ ...JOURNEY, steps: [{ ...first, variable: 'visitDay' }, ...rest] }];
    const set = (name: string) =>
      `${PAGE}<script>stephook.init({ variables: { '${name}': () => day } });</script>`;

    it('passes when the source gives it, and fails when it no longer does', async () => {
      const found = await project(set('visitDay'), bundle({ journeys }));
      expect((await found.run('check')).code).toBe(0);
      const gone = await (await project(PAGE, bundle({ journeys }))).run('check');
      expect(gone.code).toBe(1);
      expect(gone.out).toContain(
        'The journey "book-visit", step "day", fills in the variable "visitDay", which the source doesn\'t give.',
      );
      expect(gone.out).toContain('  variable-missing');
    });

    it('only warns for a draft, and about a name no journey can use', async () => {
      const h = await project(set('visit-day'), bundle({ journeys, draft: true, version: 0 }));
      const result = await h.run('check');
      expect(result.code).toBe(0);
      expect(result.out).toContain('  draft-variable-missing');
      expect(result.out).toContain('variable-name');
    });
  });

  it('reports invalid content with where it is', async () => {
    const h = await project(PAGE, bundle({ journeys: [{ ...JOURNEY, steps: [{ run: 'x' }] }] }));
    const result = await h.run('check', '--format', 'json');
    expect(result.code).toBe(1);
    const { findings } = JSON.parse(result.out) as {
      findings: { check: string; journey?: string }[];
    };
    expect(findings[0]).toMatchObject({ check: 'bundle-invalid', journey: 'book-visit' });
  });

  it('warns about unused keys, values on fields and values that look personal', async () => {
    const page = `${PAGE}
<span data-stephook="spare"></span>
<input name="q" data-stephook-id="x" />
<li data-stephook="row" data-stephook-id="ann@example.com"></li>`;
    const h = await project(page);
    const { findings } = JSON.parse((await h.run('check', '--format', 'json')).out) as {
      findings: { check: string; place?: { file: string; line: number } }[];
    };
    const checks = findings.map((f) => f.check);
    expect(checks).toContain('marker-unused');
    expect(checks).toContain('value-on-field');
    expect(checks).toContain('value-personal');
    expect(findings.find((f) => f.check === 'value-on-field')?.place).toEqual({
      file: 'index.html',
      line: 11,
    });
  });

  it('fails a journey that fills a secret field', async () => {
    const page = PAGE.replace('type="date"', 'type="password"');
    const h = await project(page);
    const result = await h.run('check');
    expect(result.code).toBe(1);
    expect(result.out).toContain('  secret-field');
  });

  it('takes levels from the config', async () => {
    const config =
      "export default { checks: { 'marker-unused': 'off', 'marker-missing': 'warn' } };\n";
    const page = `${PAGE.replace(' data-stephook="day"', '')}<b data-stephook="spare"></b>`;
    const h = await project(page, bundle(), config);
    const result = await h.run('check');
    expect(result.code).toBe(0);
    expect(result.out).not.toContain('marker-unused');
    expect(result.out).toContain('▲ The journey "book-visit"');
  });

  it('writes SARIF a code scanning tool can read', async () => {
    const h = await project(`${PAGE}<span data-stephook="spare"></span>`);
    const sarif = JSON.parse((await h.run('check', '--format', 'sarif')).out) as {
      version: string;
      runs: { tool: { driver: { rules: { id: string }[] } }; results: Record<string, unknown>[] }[];
    };
    expect(sarif.version).toBe('2.1.0');
    const run = sarif.runs[0]!;
    expect(run.tool.driver.rules.map((r) => r.id)).toContain('marker-unused');
    expect(run.results).toContainEqual(
      expect.objectContaining({
        ruleId: 'marker-unused',
        level: 'warning',
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: 'index.html' },
              region: { startLine: 9 },
            },
          },
        ],
      }),
    );
  });

  it('writes a prompt for a coding agent from a template', async () => {
    const h = await project(PAGE.replace(' data-stephook="day"', ''));
    const out = (await h.run('check', '--format', 'prompt')).out;
    expect(out).toContain('Fix these findings from `stephook check`');
    expect(out).toContain('Fix: Add data-stephook="day" to the element it names');
  });

  it('checks a file passed with --file and needs no sign-in or network', async () => {
    const fake = new FakeStepHook();
    const h = await harness(fake);
    await writeFile(join(h.cwd, 'index.html'), PAGE);
    await writeFile(join(h.cwd, 'journeys.json'), JSON.stringify(bundle()));
    expect((await h.run('check', '--file', 'journeys.json')).code).toBe(0);
    expect(fake.requests).toEqual([]);
  });

  it('says what to do when there is nothing to check, and refuses an unknown format', async () => {
    const h = await harness(new FakeStepHook());
    expect((await h.run('check')).err).toContain('stephook drafts save');
    await writeFile(join(h.cwd, 'stephook.config.ts'), "export default { siteKey: 'us1_abc' };\n");
    expect((await h.run('check')).err).toContain('stephook pull');
    await writeFile(join(h.cwd, 'b.json'), '{}');
    expect((await h.run('check', '--file', 'b.json', '--format', 'xml')).code).toBe(2);
  });
});
