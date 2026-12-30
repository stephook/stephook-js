import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { findBundle } from '@stephook/protocol/local';
import type { Page } from '@playwright/test';
import { LOCAL_BUNDLE } from '../bundle/client';
import { rememberServed } from './journeys';

export interface LocalBundleOptions {
  /**
   * The file to serve. Defaults to this project's local drafts, or to what `stephook pull` wrote,
   * which the CLI keeps in your home folder. The project is the one the tests run in.
   */
  file?: string;
}

/**
 * The pulled file as the SDK reads a local bundle: a draft has release number 0 and no publish time,
 * so those are filled in. The content is served as it is.
 */
function asLocal(text: string): string {
  const bundle = JSON.parse(text) as Record<string, unknown>;
  delete bundle.draft;
  if (typeof bundle.version !== 'number' || bundle.version < 1) bundle.version = 1;
  if (typeof bundle.publishedAt !== 'string') bundle.publishedAt = new Date().toISOString();
  // The test named this file or this project, so the page may run it whatever its site key is.
  return JSON.stringify({ ...bundle, servedFrom: { from: 'file' } });
}

/**
 * Serves the project's local drafts, or its pulled bundle, to the page under test where
 * `stephook dev` would, so that a page on this machine runs it, drafts included, with no dev server
 * and no change to the app. Call it before the page loads. The SDK takes a local bundle only on a page on this machine (`localhost`, a name
 * under `.localhost`, `127.0.0.0/8` or `::1`), and then asks StepHook for nothing.
 *
 * The file is read again for each request, so a test can pull or change it between page loads.
 */
export async function serveLocalBundle(
  page: Page,
  options: LocalBundleOptions = {},
): Promise<void> {
  const found = options.file === undefined ? findBundle(process.cwd())?.file : options.file;
  if (found === undefined) {
    throw new Error(
      'There are no local drafts and no pulled journeys for this project. Save a draft with `stephook drafts save`, run `stephook pull --drafts`, or pass `file`.',
    );
  }
  const file = resolve(found);
  // Fails here, in the test, rather than as a page with no journeys.
  asLocal(readFileSync(file, 'utf8'));
  rememberServed(page, file);
  await page.route(LOCAL_BUNDLE, (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: asLocal(readFileSync(file, 'utf8')),
    }),
  );
}
