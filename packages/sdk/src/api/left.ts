/**
 * What the next page is told of a change the user left this one in the middle of: the tool's name and
 * how far it got, never a value or an answer. It is written as the page goes and read once.
 */
import type { OfTrace, PerformChannel } from '@stephook/protocol';
import { SALT } from '../print';

const KEY = 'stephook.api';

export interface Left {
  name: string;
  /** A print of who was there, made with `salt`. */
  user: number;
  channel: PerformChannel;
  state: 'asking' | 'sent';
  /** The conversation the call belongs to, and its place there. */
  trace?: OfTrace | undefined;
}

interface Saved {
  salt: number;
  left: Left;
}

/** Storage that is full, blocked or holds something else is treated as empty. */
function quietly<T>(body: () => T): T | undefined {
  try {
    return body();
  } catch {
    return undefined;
  }
}

export const saveLeft = (left: Left): void =>
  quietly(() => sessionStorage.setItem(KEY, JSON.stringify({ salt: SALT, left } satisfies Saved)));

/** Whether this tab has not told StepHook of these calls yet. */
export function isNews(calls: string): boolean {
  const KNOWN = `${KEY}.calls`;
  if (quietly(() => sessionStorage.getItem(KNOWN)) === calls) return false;
  quietly(() => sessionStorage.setItem(KNOWN, calls));
  return true;
}

export const dropLeft = (): void => quietly(() => sessionStorage.removeItem(KEY));

export function takeLeft(): Saved | undefined {
  const saved = quietly(() => JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null);
  dropLeft();
  return typeof saved?.left?.name === 'string' ? saved : undefined;
}
