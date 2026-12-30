import { client, credential, enc } from './api';
import { loadProject } from './config';
import type { Context } from './context';
import { linkedSite } from './site';

/** How long an answer from StepHook stands before the next question. */
const EVERY = 60_000;
const TIMEOUT = 5_000;

/** Whether what was pulled is still what StepHook has. Empty when that isn't known. */
export interface Newest {
  newer?: boolean;
  /** When StepHook was asked. */
  checkedAt?: string;
}

interface Asked {
  of: string;
  at: number;
  answer: Promise<{ configHash?: unknown; version?: unknown } | undefined>;
}

/**
 * Compares a pulled bundle with what StepHook has now, for the dev overlay. It asks at most once a
 * minute, with the saved sign-in, also when the last answer was a failure. Signed out, offline or
 * refused, it knows nothing and says so. It never pulls.
 */
export function newestCheck(
  ctx: Context,
  now: () => number = Date.now,
): (raw: Record<string, unknown>, pulledAt: number) => Promise<Newest> {
  let asked: Asked | undefined;
  let path: { key: string; of: string } | undefined;
  const quick: Context = {
    ...ctx,
    fetch: (input, init) => ctx.fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT) }),
  };

  const ask = async (key: string, draft: boolean): Promise<Awaited<Asked['answer']>> => {
    try {
      const signedIn = await credential(quick);
      if (!signedIn) return undefined;
      const project = await loadProject(ctx.cwd);
      // A file pulled for another site than the one linked now says nothing about this one.
      if (project.config.siteKey !== key) return undefined;
      const api = client(quick, signedIn);
      if (path?.key !== key) {
        const { site, environment } = await linkedSite(api, project);
        path = {
          key,
          of: `/sites/${enc(site.id)}/environments/${enc(environment.name)}/bundle`,
        };
      }
      return await api.get(draft ? `${path.of}?draft=1` : path.of);
    } catch {
      return undefined;
    }
  };

  return async (raw, pulledAt) => {
    if (typeof raw.site !== 'string') return {};
    const draft = raw.draft === true;
    const of = `${raw.site} ${draft}`;
    if (!asked || asked.of !== of || now() - asked.at >= EVERY) {
      asked = { of, at: now(), answer: ask(raw.site, draft) };
    }
    const { at, answer } = asked;
    const there = await answer;
    // A draft has no number, and a release may put older content back under a higher one.
    const field = draft ? 'configHash' : 'version';
    if (there?.[field] === undefined || raw[field] === undefined) return {};
    const newer = there[field] !== raw[field];
    // Pulled after StepHook was asked: the difference is the pull's.
    if (newer && pulledAt > at) return {};
    return { newer, checkedAt: new Date(at).toISOString() };
  };
}
