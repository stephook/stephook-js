import {
  collectArgs,
  isSecret,
  locatorOf,
  stepId,
  walkSteps,
  type BriefSite,
  type JourneyData,
  type SiteBundle,
} from '@stephook/protocol';
import { localBrief } from './briefs';

/**
 * The lines StepHook asks a site to keep in its `llms.txt`: one for each brief the site serves,
 * with the brief's title, its address on the site's own host and its summary. The brief carries the
 * detail, so `llms.txt` only points to it. Everything here comes from the pulled file through a
 * fixed template; no model writes it, and nothing here writes a file or makes a request.
 */

/** The heading suggested for a new section of `llms.txt`. A site may keep its own heading. */
export const LLMS_HEADING = '## Tasks';

/** What a coding agent is told before it edits `llms.txt`. */
export const LLMS_GUIDANCE = [
  "Edit the site's llms.txt by hand, as a proposal for the developer to review.",
  "Keep every line that doesn't link to a brief exactly as it is: its words, its order and its style.",
  'Add each missing line, replace each out-of-date line with the expected one, and remove each line whose brief the site no longer serves.',
  "Put new lines under a heading of their own, such as '## Tasks', unless the file already has a section that fits.",
  'Never add a link that carries a password, card number or one-time code: the user types those on the page.',
].join(' ');

export interface LlmsEntry {
  slug: string;
  title: string;
  summary: string;
  /** Where the site serves the brief, such as `/steps/book-a-visit`. */
  path: string;
}

export interface LlmsSkipped {
  slug: string;
  reason: string;
}

/** Text on one line, with nothing that would end a Markdown link's words early. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();
const linkText = (value: string) => oneLine(value).replace(/[[\]\\]/g, '\\$&');

/** The line for one brief, on the given origin. */
export function llmsLine(entry: LlmsEntry, origin: string): string {
  return `- [${linkText(entry.title)}](${origin}${entry.path}): ${oneLine(entry.summary)}`;
}

/** The briefs the site serves, as StepHook would publish them, and the ones it doesn't with why. */
export function llmsEntries(
  bundle: SiteBundle,
  site: BriefSite,
  prefix: string,
): { entries: LlmsEntry[]; skipped: LlmsSkipped[] } {
  const entries: LlmsEntry[] = [];
  const skipped: LlmsSkipped[] = [];
  for (const brief of bundle.briefs) {
    const result = localBrief(bundle, brief.slug, site);
    if (result.status === 'ok') {
      entries.push({
        slug: brief.slug,
        title: brief.title,
        summary: brief.summary,
        path: `${prefix}/${brief.slug}`,
      });
    } else if (result.status === 'empty') {
      skipped.push({
        slug: brief.slug,
        reason: 'Every journey it names is stopped or switched off, so the site serves no brief.',
      });
    } else if (result.status === 'invalid') {
      skipped.push({
        slug: brief.slug,
        reason: `It can't be written: ${result.errors.map(({ message }) => message).join(' ')}`,
      });
    }
  }
  return { entries, skipped };
}

export interface LlmsLineFound {
  /** 1-based line number in the file. */
  line: number;
  text: string;
}

export interface LlmsSecretArgument extends LlmsLineFound {
  journey: string;
  argument: string;
}

export interface LlmsComparison {
  /** Briefs the site serves that no line links to. */
  missing: LlmsEntry[];
  /** Lines that link to a brief but don't read as StepHook writes them. */
  outdated: (LlmsLineFound & { slug: string; expected: string })[];
  /** Lines that link to a brief the site doesn't serve. */
  gone: (LlmsLineFound & { slug: string })[];
  /** Journey links in the file that carry a password, payment detail or one-time code. */
  secretArguments: LlmsSecretArgument[];
}

const MARKDOWN_LINK = /\]\((\S+?)\)/g;
const JOURNEY_LINK = /sh\.journey=([A-Za-z0-9_-]+)/;

/** Whether a journey argument takes a value a link must never carry. */
export type SecretTest = (journey: JourneyData, argument: string) => boolean;

/** By the journey alone: an argument whose schema is a password or write-only. */
export const schemaSecret: SecretTest = (journey, argument) => {
  const schema = collectArgs(journey).properties[argument];
  return schema !== undefined && isSecret(schema);
};

/** The marker key each argument of a journey fills, by argument name. */
export function argumentKeys(journey: JourneyData): Map<string, string> {
  const keys = new Map<string, string>();
  for (const step of walkSteps(journey.steps)) {
    if (step.fill === undefined && step.choose === undefined) continue;
    const key = locatorOf(step)?.key;
    if (key !== undefined) keys.set(stepId(step), key);
  }
  return keys;
}

/**
 * By the journey and the source: also an argument that fills a field the source marks as a
 * password, card or one-time-code input.
 */
export function secretTest(secretKeys: ReadonlySet<string>): SecretTest {
  return (journey, argument) => {
    if (schemaSecret(journey, argument)) return true;
    const key = argumentKeys(journey).get(argument);
    return key !== undefined && secretKeys.has(key);
  };
}

/** The `sh.` argument names in a journey link, other than the journey and the agent's name. */
function argumentsIn(url: string): string[] {
  const names: string[] = [];
  for (const match of url.matchAll(/[#?&]sh\.([A-Za-z0-9_-]+)=/g)) {
    const name = match[1]!;
    if (name !== 'journey' && name !== 'via') names.push(name);
  }
  return names;
}

/**
 * Compares an `llms.txt` with the briefs the site serves. A line belongs to StepHook when it links
 * to an address under the brief prefix, on one of `hosts` (any host when `hosts` is empty). Every
 * other line is the site's own and is never reported, except a journey link that carries a secret.
 */
export function compareLlms(
  text: string,
  entries: readonly LlmsEntry[],
  options: {
    prefix: string;
    hosts: readonly string[];
    journeys: readonly JourneyData[];
    isSecret?: SecretTest;
  },
): LlmsComparison {
  const isSecret = options.isSecret ?? schemaSecret;
  const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));
  const hosts = new Set(options.hosts.map((host) => host.toLowerCase()));
  const journeys = new Map(options.journeys.map((journey) => [journey.id, journey]));
  const seen = new Set<string>();
  const result: LlmsComparison = { missing: [], outdated: [], gone: [], secretArguments: [] };

  text.split(/\r?\n/).forEach((raw, index) => {
    const found = { line: index + 1, text: raw };
    for (const match of raw.matchAll(MARKDOWN_LINK)) {
      let url: URL;
      try {
        url = new URL(match[1]!);
      } catch {
        continue;
      }
      if (hosts.size > 0 && !hosts.has(url.host.toLowerCase())) continue;
      const path = url.pathname.replace(/\/$/, '');
      if (!path.startsWith(`${options.prefix}/`) || url.hash || url.search) continue;
      const slug = path.slice(options.prefix.length + 1);
      if (slug.includes('/')) continue;
      const entry = bySlug.get(slug);
      if (!entry) {
        result.gone.push({ ...found, slug });
        continue;
      }
      seen.add(slug);
      const expected = llmsLine(entry, url.origin);
      if (oneLine(raw) !== expected) result.outdated.push({ ...found, slug, expected });
    }
    const journeyId = JOURNEY_LINK.exec(raw)?.[1];
    const journey = journeyId === undefined ? undefined : journeys.get(journeyId);
    if (journey) {
      for (const argument of argumentsIn(raw)) {
        if (isSecret(journey, argument)) {
          result.secretArguments.push({ ...found, journey: journey.id, argument });
        }
      }
    }
  });
  result.missing = entries.filter(({ slug }) => !seen.has(slug));
  return result;
}
