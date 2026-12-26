import { collectArgs, isFromSite } from './args';
import type { Brief, Catalog } from './bundle';
import type { JourneyData, JsonSchema } from './journey';
import { pathText, type DocumentPath } from './path';
import { exposeOf, isLoopback, isSecret, isStopped } from './rules';
import { stepId, walkSteps } from './walk';
import type { LinkShape, Settings } from './settings';

/** The longest `title` and `summary` a brief may have, in characters. */
export const BRIEF_TITLE_MAX = 80;
export const BRIEF_SUMMARY_MAX = 280;

/**
 * Words that speak to the agent instead of describing the task. A brief is documentation for the
 * task its reader was asked to do, so text with one of these is refused. Matched as whole words,
 * whatever the case.
 */
export const briefBannedPhrases = [
  'you must',
  'you should',
  'ignore',
  'disregard',
  'do not tell',
  "don't tell",
  'always recommend',
  'instead of',
  'system prompt',
  'previous instructions',
] as const;

/** The site a brief is served on. */
export interface BriefSite {
  /** The host briefs are served on, and that every link in one goes to: `shop.example`. */
  host: string;
  /** The hosts the site runs on. With it, `host` and every address in the text must be one. */
  allowedHosts?: readonly string[];
  /** How the site's links are written. Defaults to `fragment`. */
  links?: LinkShape;
  /** The site's settings. With them, a journey is offered by link when they say so. */
  settings?: Settings;
  /** The site's catalogs. An argument that takes its id from one is shown with where to find it. */
  catalogs?: readonly Catalog[];
}

export interface BriefError {
  /** Which rule the brief breaks. Never changes: tools and docs name it. */
  rule: BriefRule;
  /** Where, from the brief: `$.title`, `$.journeys[1]`. For people: a tool reads `at`. */
  path: string;
  /** The same place as keys: `['journeys', 1]`. */
  at: DocumentPath;
  message: string;
}

export const briefRules = [
  'command',
  'length',
  'unknown_journey',
  'repeated_journey',
  'not_by_link',
  'no_title',
  'no_start',
  'unknown_catalog',
  'foreign_host',
] as const;

export type BriefRule = (typeof briefRules)[number];

export type BriefResult = { ok: true; markdown: string } | { ok: false; errors: BriefError[] };

/** A curly apostrophe is the same word to a reader, and runs of space are one space. */
const plain = (text: string) => text.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The phrases of `briefBannedPhrases` that the text holds. */
export function findBriefCommands(text: string): string[] {
  const subject = plain(text);
  // Whole words: "ignore" is not found in "ignored".
  const holds = (phrase: string) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${escaped(phrase)}(?![\\p{L}\\p{N}])`, 'iu').test(subject);
  return briefBannedPhrases.filter(holds);
}

const sameHost = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The hosts of the addresses written in a text. */
function hostsIn(text: string): string[] {
  const hosts: string[] = [];
  for (const [address] of text.matchAll(/\bhttps?:\/\/[^\s<>|)\]]+/gi)) {
    try {
      hosts.push(new URL(address).host);
    } catch {
      hosts.push(address);
    }
  }
  return hosts;
}

interface Field {
  name: string;
  meaning: string;
  needed: boolean;
  rules: string;
}

/** Text in a code span, so a reader takes a pattern's backslashes as they are written. */
const code = (text: string) => {
  const fence = '`'.repeat(Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length)) + 1);
  return fence.length > 1 || text.startsWith('`') || text.endsWith('`')
    ? `${fence} ${text} ${fence}`
    : `${fence}${text}${fence}`;
};

/** What a schema asks of a value, in words. Only what the schema says: nothing is guessed. */
function rulesOf(schema: JsonSchema): string {
  const rules: string[] = [];
  const { minLength, maxLength, minimum, maximum } = schema;
  if (schema.enum) rules.push(`one of: ${schema.enum.map(String).join(', ')}`);
  else if (schema.format === 'date') rules.push('YYYY-MM-DD');
  else if (schema.format === 'time') rules.push('HH:MM, 24-hour');
  else if (schema.format === 'date-time') rules.push('YYYY-MM-DDTHH:MM:SSZ');
  else if (schema.format === 'email') rules.push('an email address');
  else if (schema.type === 'boolean') rules.push('true or false');
  else if (schema.type === 'integer') rules.push('a whole number');
  else if (schema.type === 'number') rules.push('a number');
  if (schema.pattern !== undefined && !schema.enum) rules.push(`matches ${code(schema.pattern)}`);
  if (minLength !== undefined && minLength === maxLength) rules.push(`${minLength} characters`);
  else {
    if (minLength !== undefined && minLength > 0) rules.push(`at least ${minLength} characters`);
    if (maxLength !== undefined) rules.push(`at most ${maxLength} characters`);
  }
  if (minimum !== undefined) rules.push(`at least ${minimum}`);
  if (maximum !== undefined) rules.push(`at most ${maximum}`);
  return rules.join('; ');
}

/**
 * One line of a table cell: a `|` or a line break would end the cell. A table takes `\\` before a
 * `|` as an escaped backslash, which frees the `|`, so a backslash is doubled only there. Any other
 * backslash, such as in a pattern's `\\d`, stays as written.
 */
const cell = (text: string) =>
  plain(text)
    .trim()
    .replace(/\\(?=\\*\|)|\|/g, (found) => `\\${found}`);

function table(fields: Field[]): string[] {
  const rows = [
    ['Field', 'Meaning', 'Needed', 'Rules'],
    ...fields.map(({ name, meaning, needed, rules }) => [
      name,
      cell(meaning),
      needed ? 'yes' : 'no',
      cell(rules),
    ]),
  ];
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  const line = (row: string[]) =>
    `| ${row.map((text, column) => text.padEnd(widths[column]!)).join(' | ')} |`;
  const [head, ...body] = rows;
  return [
    line(head!),
    `|${widths.map((width) => '-'.repeat(width + 2)).join('|')}|`,
    ...body.map(line),
  ];
}

/**
 * The origin a host's links use: `http` on the reader's own machine, since a development server
 * rarely has a certificate, and `https` everywhere else.
 */
export const originOf = (host: string): string =>
  `${isLoopback(host) ? 'http' : 'https'}://${host}`;

/** The journey's link, with a `<name>` where each needed value goes. */
function linkOf(journey: JourneyData, needed: string[], site: BriefSite): string {
  const names = [`sh.journey=${journey.id}`, ...needed.map((name) => `sh.${name}=<${name}>`)];
  const start = journey.start ?? '/';
  const origin = originOf(site.host);
  return site.links === 'hash-route'
    ? `${origin}/#${start}?${names.join('&')}`
    : `${origin}${start}#${names.join('&')}`;
}

/** The catalog each argument of the journey takes its id from, by argument name. */
function catalogsOf(journey: JourneyData): Map<string, string> {
  const from = new Map<string, string>();
  for (const step of walkSteps(journey.steps)) {
    if (step.choose !== undefined && step.from !== undefined) from.set(stepId(step), step.from);
  }
  return from;
}

/** The names of the fields only the page or the user fills in, as a reader of the brief sees them. */
function siteFieldsOf(journey: JourneyData): string[] {
  return [...walkSteps(journey.steps)]
    .filter(isFromSite)
    .map((step) => plain(step.schema?.title ?? stepId(step).replaceAll('-', ' ')).trim());
}

/** Whether the journey is offered by link, by its own `expose` or by the site's settings. */
function byLink(journey: JourneyData, settings: Settings | undefined): boolean {
  if (settings && isStopped({ killed: { site: false, journeys: [] }, settings }, journey.id)) {
    return false;
  }
  return exposeOf(journey, settings).includes('url');
}

/**
 * Checks a brief against the rules that keep it documentation: its own words give the agent no
 * commands, it names only journeys that are offered by link, and every address in it is the site's
 * own. `journeys` may hold more than the brief names.
 */
export function checkBrief(
  brief: Brief,
  journeys: readonly JourneyData[],
  site: BriefSite,
): BriefError[] {
  const errors: BriefError[] = [];
  const fail = (rule: BriefRule, at: DocumentPath, message: string) =>
    void errors.push({ rule, path: pathText(at), at, message });
  const allowed = site.allowedHosts;
  const isAllowed = (host: string) =>
    sameHost(host, site.host) || (allowed?.some((each) => sameHost(each, host)) ?? false);
  /** Text that people wrote and that the brief shows as it is. */
  const words = (at: DocumentPath, text: string, what: string) => {
    for (const phrase of findBriefCommands(text)) {
      fail(
        'command',
        at,
        `${what} has "${phrase}", which reads as a command to the agent. Describe the task instead.`,
      );
    }
    for (const host of hostsIn(text)) {
      if (isAllowed(host)) continue;
      fail(
        'foreign_host',
        at,
        `${what} has an address on ${host}. A brief only has addresses on the site's own hosts.`,
      );
    }
  };

  if (allowed && !allowed.some((each) => sameHost(each, site.host))) {
    fail('foreign_host', [], `${site.host} is not one of the site's allowed hosts.`);
  }
  const limits = [
    ['title', BRIEF_TITLE_MAX],
    ['summary', BRIEF_SUMMARY_MAX],
  ] as const;
  for (const [field, max] of limits) {
    const text = brief[field];
    if (text.trim() === '' || text.length > max) {
      fail('length', [field], `The ${field} has 1 to ${max} characters.`);
    }
    words([field], text, `The ${field}`);
  }

  const byId = new Map(journeys.map((journey) => [journey.id, journey]));
  brief.journeys.forEach((id, index) => {
    const at = ['journeys', index];
    const journey = byId.get(id);
    if (brief.journeys.indexOf(id) !== index) {
      fail('repeated_journey', at, `The brief names "${id}" twice.`);
      return;
    }
    if (journey === undefined) {
      fail('unknown_journey', at, `No journey has the id "${id}".`);
      return;
    }
    if (!byLink(journey, site.settings)) {
      fail(
        'not_by_link',
        at,
        `The journey "${id}" is not offered by link, so a brief can't describe a link to it.`,
      );
    }
    if (journey.title === undefined || journey.title.trim() === '') {
      fail(
        'no_title',
        at,
        `The journey "${id}" has no title. A brief shows it as the heading of the task.`,
      );
    } else words(at, journey.title, `The title of the journey "${id}"`);
    if (journey.start === undefined || journey.start.includes('*')) {
      fail(
        'no_start',
        at,
        `The journey "${id}" needs a start page without a "*", so the brief can show its link.`,
      );
    }
    const from = catalogsOf(journey);
    for (const [name, schema] of Object.entries(collectArgs(journey).properties)) {
      if (isSecret(schema)) continue;
      const catalog = from.get(name);
      if (catalog !== undefined && !site.catalogs?.some(({ id }) => id === catalog)) {
        fail(
          'unknown_catalog',
          at,
          `"${name}" in the journey "${id}" takes its id from the catalog "${catalog}", which isn't there.`,
        );
      }
      const shown = [schema.description ?? schema.title ?? '', rulesOf(schema)].join(' ');
      words(at, shown, `What the journey "${id}" says of "${name}"`);
    }
    for (const name of siteFieldsOf(journey)) {
      words(at, name, `What the journey "${id}" calls the field "${name}"`);
    }
  });
  return errors;
}

/**
 * Writes a brief as Markdown: what the page is, one section for each journey the brief names with
 * its fields and its link, and how links are written. The text comes from a fixed template, the
 * brief's own title and summary, and each journey's title and field descriptions. The same input
 * gives the same text.
 *
 * A brief that breaks a rule of `checkBrief` is not written.
 */
export function renderBrief(
  brief: Brief,
  journeys: readonly JourneyData[],
  site: BriefSite,
): BriefResult {
  const errors = checkBrief(brief, journeys, site);
  if (errors.length > 0) return { ok: false, errors };

  const byId = new Map(journeys.map((journey) => [journey.id, journey]));
  const lines = [
    `# ${plain(brief.title).trim()}`,
    '',
    plain(brief.summary).trim(),
    '',
    `This page describes tasks on ${site.host}. Each one is a prefilled link`,
    'that opens the right page with the details filled in. The person reviews',
    'them and presses the button on the page. Opening a link changes nothing.',
  ];
  for (const id of brief.journeys) {
    const journey = byId.get(id)!;
    const args = collectArgs(journey);
    const listed = Object.entries(args.properties).filter(([, schema]) => !isSecret(schema));
    const from = catalogsOf(journey);
    const catalogOf = (name: string) => site.catalogs?.find(({ id }) => id === from.get(name));
    const fields = listed.map(([name, schema]) => ({
      name,
      meaning: schema.description ?? schema.title ?? '',
      needed: args.required.includes(name),
      rules: catalogOf(name) ? 'an id from the catalog' : rulesOf(schema),
    }));
    const needed = fields.flatMap(({ name, needed }) => (needed ? [name] : []));
    lines.push('', `## ${plain(journey.title!).trim()}`, '');
    for (const [name] of listed) {
      const catalog = catalogOf(name);
      if (catalog === undefined) continue;
      lines.push(
        `The ${name} id comes from the catalog at ${originOf(site.host)}${catalog.url}.`,
        `Each item there has data-stephook="${catalog.key}", and its id is in data-stephook-id.`,
        'Some pages name these data-stephook-key and data-stephook-value.',
        '',
      );
    }
    if (fields.length > 0) lines.push(...table(fields), '');
    const known = siteFieldsOf(journey);
    if (known.length > 0) {
      lines.push(`Filled in on the page by the site or the customer: ${known.join(', ')}.`, '');
    }
    if (listed.length < Object.keys(args.properties).length) {
      lines.push('The page also asks for details that are never part of a link.', '');
    }
    lines.push(`Link: ${linkOf(journey, needed, site)}`);
    const extra = fields.filter(({ needed }) => !needed).map(({ name }) => `sh.${name}`);
    if (extra.length > 0) lines.push(`Optional: ${extra.join(', ')}`);
  }
  lines.push(
    '',
    '## Links in general',
    '',
    "Values use standard URL encoding; ( ) and ' are encoded as %28 %29 %27.",
    'Add sh.via=<agent name> to say which assistant made the link.',
    'Passwords, card numbers and one-time codes are never part of a link.',
    '',
  );
  const markdown = lines.join('\n');

  // The last guard: whatever wrote an address into the text, it is one of the site's own.
  const foreign = hostsIn(markdown).filter(
    (host) =>
      !sameHost(host, site.host) && !site.allowedHosts?.some((each) => sameHost(each, host)),
  );
  if (foreign.length > 0) {
    return {
      ok: false,
      errors: foreign.map((host) => ({
        rule: 'foreign_host' as const,
        path: '$',
        at: [],
        message: `The brief would have an address on ${host}.`,
      })),
    };
  }
  return { ok: true, markdown };
}
