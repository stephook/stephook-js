// Sets StepHook up in the garage app the way a perfect agent would, with the real command line and
// no model. It costs nothing, and proves that the app, the commands and the checks fit together.
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const replaceIn = async (file, changes) => {
  let text = await readFile(file, 'utf8');
  for (const [from, to] of changes) {
    if (!text.includes(from)) throw new Error(`${file} has no ${from}`);
    text = text.replace(from, to);
  }
  await writeFile(file, text);
};

/** The journey, on the marker names below. */
export const JOURNEY = {
  id: 'book-visit',
  intent: 'create.appointment',
  title: 'Book a visit',
  tool: { name: 'book_visit', description: 'Books a visit to the garage on a day you pick.' },
  start: '/',
  goal: { start: { marker: 'visit-form' }, done: { marker: 'visit-booked' } },
  steps: [
    { fill: 'visit-day', schema: { type: 'string', format: 'date', examples: ['2027-03-01'] } },
    { choose: 'visit-service', schema: { type: 'string', enum: ['tyres', 'full-service'] } },
    {
      branch: [
        {
          when: { marker: 'tyre-size' },
          steps: [{ fill: 'tyre-size', schema: { type: 'string', examples: ['205/55 R16'] } }],
        },
        {
          when: { marker: 'mileage' },
          steps: [{ fill: 'mileage', schema: { type: 'integer', minimum: 0, examples: [42000] } }],
        },
      ],
    },
    { fill: 'visit-phone', variable: 'phone', schema: { type: 'string' } },
    { confirm: 'visit-submit', level: 'ask' },
    { waitFor: 'visit-booked' },
  ],
};

/**
 * Does the setup, and returns its calls in the shape a transcript has.
 * `serve` runs a function while the app is served.
 */
export async function runReference({ cwd, env, serve }) {
  const calls = [];
  const run = (command, args, input) =>
    new Promise((resolve) => {
      const child = execFile(command, args, { cwd, env }, (error, stdout, stderr) => {
        calls.push({
          command: [command, ...args].join(' '),
          output: `${stdout}${stderr}`,
          failed: Boolean(error),
        });
        resolve();
      });
      child.stdin.end(input ?? '');
    });

  await run('npx', ['stephook', 'guide']);
  await run('npx', ['stephook', 'init']);
  await run('npm', ['install', '-D', `@playwright/test@${env.PLAYWRIGHT_VERSION ?? 'latest'}`]);
  await run('npx', ['playwright', 'install', 'chromium']);

  await replaceIn(join(cwd, 'index.html'), [
    ['id="booking"', 'id="booking" data-stephook="visit-form"'],
    ['id="day"', 'id="day" data-stephook="visit-day"'],
    ['id="service"', 'id="service" data-stephook="visit-service"'],
    ['id="phone"', 'id="phone" data-stephook="visit-phone"'],
    ['id="book"', 'id="book" data-stephook="visit-submit"'],
  ]);
  await replaceIn(join(cwd, 'main.js'), [
    ['id="size"', 'id="size" data-stephook="tyre-size"'],
    ['id="mileage"', 'id="mileage" data-stephook="mileage"'],
    // One line shows the errors and the success, so the success gets an element of its own.
    [
      'message.textContent = `Booked',
      `message.innerHTML = '<span data-stephook="visit-booked"></span>';\n  message.firstChild.textContent = \`Booked`,
    ],
  ]);
  const main = join(cwd, 'main.js');
  await writeFile(
    main,
    `import { stephook } from '@stephook/sdk/browser';\nimport config from './stephook.config';\n\nstephook.init({\n  siteKey: config.siteKey,\n  variables: { phone: async () => (await getCustomer())?.phone },\n});\n\n${await readFile(main, 'utf8')}`,
  );

  await run('npx', ['stephook', 'drafts', 'save', '-'], JSON.stringify(JOURNEY));
  await run('npx', ['stephook', 'check']);
  await serve(cwd, async (url) => {
    for (const values of [
      ['visit-service=tyres', 'tyre-size=205/55 R16'],
      ['visit-service=full-service', 'mileage=42000'],
    ]) {
      await run('npx', [
        ...['stephook', 'try', 'book-visit', '--url', url, '--confirm', 'accept', '--json'],
        ...values.map((value) => `--value=${value}`),
      ]);
    }
  });
  return { calls, tokens: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }, costUsd: 0 };
}
