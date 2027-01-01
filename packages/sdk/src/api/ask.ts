/** Asks the user for a yes, through the function the site gave. */
import type { Sent } from './call';
import type { ApiOptions } from './options';

/** How long the user has to answer. */
const PATIENCE = 300_000;

export interface Asked {
  /** `abandoned` when they never answered, and `failed` when they could not be asked. */
  verdict: Promise<'yes' | 'declined' | 'abandoned' | 'failed'>;
}

/**
 * On one line, and as it is read: no value can add a line of its own to the question, or turn its
 * text around.
 */
const flat = (value: unknown) =>
  String(value)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .trim();

export function ask(
  confirm: NonNullable<ApiOptions['confirm']>,
  title: string,
  sent: readonly Sent[],
): Asked {
  const over = new AbortController();
  const values = sent.map(({ label, value }) => ({ label: flat(label), value: flat(value) }));
  const text = [flat(title), ...values.map(({ label, value }) => `${label}: ${value}`)].join('\n');
  const verdict = new Promise<Awaited<Asked['verdict']>>((resolve) => {
    const timer = setTimeout(() => resolve('abandoned'), PATIENCE);
    // Only `true` is a yes.
    Promise.resolve()
      .then(() => confirm({ title: flat(title), values, text, signal: over.signal }))
      .then(
        (answer) => resolve(answer === true ? 'yes' : 'declined'),
        (error: unknown) => {
          console.error('[stephook] confirm:', error);
          resolve('failed');
        },
      )
      .finally(() => clearTimeout(timer));
  });
  // The site closes its question, also when nobody answered it.
  void verdict.then(() => over.abort());
  return { verdict };
}
