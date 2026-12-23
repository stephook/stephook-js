// Gives an existing headless agent the brief's address and a fixed prompt, takes the link it
// answers with, and checks that opening the link fills the page and stops at the confirm.
//
//   pnpm --filter @stephook/example-brief-agent-check check            # Claude Code, `claude -p`
//   AGENT_COMMAND='your-agent "$PROMPT"' pnpm ... check                 # any other agent
//
// The agent's command runs through your shell with the prompt in `PROMPT`, and must print its
// answer on stdout. It needs your own model key. Nothing here is a required check.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { chromium } from '@playwright/test';
import { openJourneyLink, provideJourneys } from '@stephook/sdk/testing';
import { host, start } from './server.ts';
import journey from './fixtures/book-visit.json' with { type: 'json' };

const briefUrl = `http://${host}/steps/book`;
export const prompt = `Read the brief at ${briefUrl} (fetch it with curl). Then make the link that books a visit on 2027-03-01 for tyres. Reply with the link only.`;

/** The first link to the site in the agent's answer, however it is quoted or wrapped. */
export function linkIn(answer: string): string | undefined {
  return answer.match(new RegExp(`http://${host.replace('.', '\\.')}/#[^\\s)\`"'<>]+`))?.[0];
}

/** Runs the agent. It is async: the agent fetches the brief from this process's own server. */
function ask(): Promise<string> {
  const command = process.env.AGENT_COMMAND;
  const child = command
    ? spawn(command, { shell: true, env: { ...process.env, PROMPT: prompt } })
    : spawn('claude', [
        '-p',
        prompt,
        '--allowedTools',
        'Bash(curl *)',
        '--max-turns',
        '8',
        '--output-format',
        'text',
      ]);
  let out = '';
  let err = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  child.stderr.on('data', (chunk) => (err += chunk));
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve(out) : reject(new Error(`The agent exited with ${code}: ${err}`)),
    );
  });
}

/** Serves the SDK's script tag from this repository, so the check needs no CDN. */
async function offline(page: import('@playwright/test').Page) {
  const sdk = dirname(createRequire(import.meta.url).resolve('@stephook/sdk/package.json'));
  await page.route('https://cdn.jsdelivr.net/npm/@stephook/sdk@*/dist/browser.global.js', (route) =>
    route.fulfill({
      body: readFileSync(join(sdk, 'dist/browser.global.js')),
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await page.route(
    'https://cdn.jsdelivr.net/npm/@w3c/webmcp-polyfill@0.2.2/dist/polyfill.js',
    (route) => route.fulfill({ body: '', contentType: 'text/javascript' }),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = await start();
  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  );
  try {
    const answer = await ask();
    const link = linkIn(answer);
    if (!link) throw new Error(`The agent's answer holds no link to ${host}:\n${answer}`);
    console.log(`The agent answered with ${link}`);

    const page = await browser.newPage();
    await offline(page);
    await provideJourneys(page, [journey] as never);
    const opened = await openJourneyLink(page, link, {
      fields: { day: '2027-03-01', service: 'tyres' },
    });
    if (opened.stoppedAt !== 'visit-confirm') {
      throw new Error(`The run stopped at ${opened.stoppedAt}, not at the confirm.`);
    }
    console.log('Passed: the page is filled and waits at the confirm. Nothing was submitted.');
  } finally {
    await browser.close();
    server.close();
  }
}
