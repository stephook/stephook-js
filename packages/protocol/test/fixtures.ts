import { readFileSync } from 'node:fs';
import buyPolicy from './fixtures/demo/buy-policy';
import chooseCover from './fixtures/demo/choose-cover';
import getQuote from './fixtures/demo/get-quote';
import { pathText, type DocumentPath } from '../src';

export { buyPolicy, chooseCover, getQuote };
export const demos = [getQuote, chooseCover, buyPolicy];

export const invalid = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/invalid/${name}.json`, import.meta.url), 'utf8'));

/** A copy of `value` without the given fields. */
export function omit<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  const copy = { ...value };
  for (const key of keys) delete copy[key];
  return copy;
}

/**
 * What a list of problems says, for people. On the way it holds each to its other half: `path` is
 * `at` as text.
 */
export const said = <T extends { path: string; at: DocumentPath; message: string }>(
  problems: readonly T[],
) =>
  problems.map(({ path, at, message }) => {
    if (path !== pathText(at)) throw new Error(`${path} is not ${JSON.stringify(at)}`);
    return { path, message };
  });
