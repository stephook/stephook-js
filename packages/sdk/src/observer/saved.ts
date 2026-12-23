/**
 * A run in progress, kept in `sessionStorage` so it goes on after a page load. One per journey and
 * per tab. It holds the run's state and no value anyone typed. A run a link started also holds the
 * link's values that are still to fill on a later page, never a secret one, for at most
 * `LINK_KEEP`. Nothing here ever throws into the page: storage that is full, blocked or holds
 * something else is treated as empty.
 */
import type { PerformChannel } from '@stephook/protocol';
import type { RunSnapshot } from '../engine';
import type { RunKeep } from '../seams';

const PREFIX = 'stephook.run.';
/** A saved run is dropped after a day, or after the journey's longest gap if that is longer. */
const KEEP = 86_400_000;
/** A link's values cross to the next pages for 10 minutes. After that the user fills the rest. */
const LINK_KEEP = 600_000;

/** A click that may have taken the visitor to the next page before the page could show it. */
export interface SavedClick {
  step: string;
  url: string;
  at: number;
  isTrusted: boolean;
  actor?: PerformChannel | undefined;
}

/** The user's answer at a confirmation, given just before they left the page. */
export interface SavedAnswer {
  step: string;
  url: string;
  at: number;
  isTrusted: boolean;
  verdict: 'approve' | 'decline';
}

export interface SavedRun {
  runId: string;
  /** When the run started, in ms since the epoch. */
  startedAt?: number;
  snapshot: RunSnapshot;
  keep: RunKeep;
  click?: SavedClick | undefined;
  answer?: SavedAnswer | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function saveRun(journeyId: string, run: SavedRun): void {
  try {
    // The site's words on a refused value can quote it, and nobody asks for them on a later page.
    const context = { ...run.snapshot.context, rejected: undefined };
    const snapshot = { ...run.snapshot, context };
    sessionStorage.setItem(PREFIX + journeyId, JSON.stringify({ ...run, snapshot }));
  } catch {
    // No storage: the run ends with the page, as it did before.
  }
}

export function clearRun(journeyId: string): void {
  try {
    sessionStorage.removeItem(PREFIX + journeyId);
  } catch {
    // Nothing was kept.
  }
}

/** The journey's saved run, if it is one this code wrote and it has not expired. */
export function loadRun(journeyId: string, longestGap: number): SavedRun | undefined {
  try {
    const text = sessionStorage.getItem(PREFIX + journeyId);
    if (text === null) return undefined;
    const saved = JSON.parse(text) as SavedRun;
    const { runId, snapshot, keep } = saved;
    const isWhole =
      typeof runId === 'string' &&
      isRecord(snapshot) &&
      isRecord(snapshot.context) &&
      isRecord(keep) &&
      isRecord(keep.confirm) &&
      typeof snapshot.activeAt === 'number' &&
      snapshot.status === 'active';
    if (isWhole && Date.now() - snapshot.activeAt < Math.max(KEEP, longestGap)) {
      if (keep.link !== undefined && Date.now() - snapshot.activeAt >= LINK_KEEP) {
        delete keep.link;
        saveRun(journeyId, saved);
      }
      return saved;
    }
  } catch {
    // Not ours, or cut short.
  }
  clearRun(journeyId);
  return undefined;
}
