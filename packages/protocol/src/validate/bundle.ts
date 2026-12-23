import { z } from 'zod';
import { BRIEF_SUMMARY_MAX, BRIEF_TITLE_MAX, checkBrief } from '../brief';
import type { Catalog, SiteBundle } from '../bundle';
import type { JourneyData } from '../journey';
import { agentClasses } from '../event';
import { linkShapes, type Settings } from '../settings';
import { stepId, walkSteps } from '../walk';
import {
  codeOf,
  pathOf,
  problem,
  reportTo,
  valueAt,
  within,
  type ValidationCode,
  type ValidationError,
} from './error';
import {
  journeySchema,
  KEY,
  NAME,
  registry,
  toolDescription,
  toolName,
  toPublished,
} from './schema';

export const BUNDLE_SCHEMA_ID = 'https://stephook.com/schemas/bundle/v0.json';

function described<T extends z.ZodType>(schema: T, description: string): T {
  registry.add(schema, { description });
  return schema;
}

const journeyId = journeySchema.shape.id;

const variantId = described(z.string().regex(NAME).max(64), 'A variant id.');

const targetingRule = z.strictObject({
  id: described(z.string().regex(NAME).max(64), "Unique in the journey's rules. Events carry it."),
  agent: described(
    z.enum(agentClasses),
    'The class of visitor it matches: signed, declared, likely_agent or human. An estimate.',
  ),
  name: described(
    z.string().min(1).max(64),
    'For signed and declared: only the agent with this name.',
  ).optional(),
  enabled: described(z.boolean(), 'Whether the journey is offered to the visitors it matches.'),
  variant: described(variantId, 'The variant whose description they read.').optional(),
});

const experiment = z.strictObject({
  variants: described(
    z.array(variantId).min(2).max(4),
    "Ids from the journey's variants. Each visit is given one at random and keeps it.",
  ),
  agents: described(
    z.array(z.string().min(1).max(64)).min(1).max(32),
    'Only the agents that give one of these names take part. Without it, every visit does.',
  ).optional(),
});

/** What the shape alone can't say about a journey's rules, experiment and variants. */
function checkTargeting(
  set: {
    variants?: Record<string, unknown> | undefined;
    targeting?: readonly z.infer<typeof targetingRule>[] | undefined;
    experiment?: z.infer<typeof experiment> | undefined;
  },
  context: z.core.$RefinementCtx,
) {
  const fail = (path: (string | number)[], code: ValidationCode, message: string) =>
    context.addIssue({ code: 'custom', path, message, params: { code } });
  set.experiment?.variants.forEach((id, index, all) => {
    const path = ['experiment', 'variants', index];
    if (all.indexOf(id) !== index) fail(path, 'duplicate', `"${id}" is in the experiment twice`);
    if (!Object.hasOwn(set.variants ?? {}, id)) {
      fail(path, 'unknown_reference', `The journey's settings have no variant "${id}"`);
    }
  });
  const ids = new Set<string>();
  set.targeting?.forEach((rule, index) => {
    const path = ['targeting', index];
    if (ids.has(rule.id)) {
      fail([...path, 'id'], 'duplicate', `Another rule has the id "${rule.id}"`);
    }
    ids.add(rule.id);
    if (rule.name !== undefined && rule.agent !== 'signed' && rule.agent !== 'declared') {
      fail(
        [...path, 'name'],
        'invalid_value',
        'Only a signed or declared agent has a name to match',
      );
    }
    if (rule.variant !== undefined && !Object.hasOwn(set.variants ?? {}, rule.variant)) {
      fail(
        [...path, 'variant'],
        'unknown_reference',
        `The journey's settings have no variant "${rule.variant}"`,
      );
    }
  });
}

/** The settings in a bundle. */
export const settingsSchema = z.strictObject({
  links: described(
    z.enum(linkShapes),
    'How links to journeys are written: fragment (the default) or hash-route, for a site that routes with #.',
  ).optional(),
  journeys: described(
    z.record(
      journeyId,
      z
        .strictObject({
          enabled: described(z.boolean(), 'false switches the journey off.').optional(),
          expose: journeySchema.shape.expose,
          tool: described(
            z.strictObject({ name: toolName.optional(), description: toolDescription.optional() }),
            "Replaces either field of the journey's tool. The only text settings change.",
          ).optional(),
          confirm: described(
            z.record(z.string().regex(NAME), z.strictObject({ required: z.boolean().optional() })),
            'By step id: whether the user must confirm.',
          ).optional(),
          variants: described(
            z.record(variantId, z.strictObject({ description: toolDescription })),
            "Other descriptions of the journey's tool, by variant id, for a targeting rule or an experiment to give. The name never varies.",
          ).optional(),
          targeting: described(
            z.array(targetingRule).max(32),
            "Who agents' ways in offer the journey to. The first rule that matches the visitor decides; with none, enabled does. Kill switches come first.",
          ).optional(),
          experiment: described(
            experiment,
            "Tries descriptions of the journey's tool against each other. Links and briefs always use the published one.",
          ).optional(),
        })
        .superRefine(checkTargeting),
    ),
    'By journey id.',
  ),
});

const catalogSchema = z.strictObject({
  id: z.string().regex(NAME).max(63),
  url: described(
    z
      .string()
      .regex(/^\/[^#\s]*$/)
      .max(2048),
    'A path on the site. {name} stands for a value the reader supplies.',
  ),
  key: described(z.string().regex(KEY), 'The data-stephook-key of each row.'),
});

export const BRIEF_SCHEMA_ID = 'https://stephook.com/schemas/brief/v0.json';

/** The schema of a brief. `brief.v0.json` is generated from it. */
export const briefSchema = z.strictObject({
  slug: described(
    z.string().regex(/^[a-z0-9-]{1,64}$/),
    "The last part of the brief's address, after the prefix the site chose.",
  ),
  title: described(z.string().min(1).max(BRIEF_TITLE_MAX), 'The heading of the brief.'),
  summary: described(
    z.string().min(1).max(BRIEF_SUMMARY_MAX),
    'What the tasks are, in a sentence or two. It describes; it gives the reader no commands.',
  ),
  journeys: described(
    z.array(journeyId).min(1),
    'Journey ids, in the order to consider them. Each is offered by link.',
  ),
});

export function buildBriefJsonSchema(): Record<string, unknown> {
  return toPublished(
    briefSchema.extend({ $schema: z.string().optional() }),
    BRIEF_SCHEMA_ID,
    'StepHook brief',
  );
}

/** The schema of a site bundle. `bundle.v0.json` is generated from it. */
export const bundleSchema = z.strictObject({
  $schema: z.string().optional(),
  site: described(z.string().min(1), "The site's key."),
  environment: z.string().min(1),
  version: described(z.int().positive(), 'The number of the release. Only goes up.'),
  configHash: described(
    z.string().regex(/^[0-9a-f]{64}$/),
    'Names the content, whatever the release.',
  ),
  publishedAt: z.iso.datetime(),
  expiresAt: described(
    z.iso.datetime(),
    'When the bundle stops counting. Every signed bundle has one.',
  ).optional(),
  allowedHosts: described(z.array(z.string().min(1)), 'The hosts the site runs on.').optional(),
  ingest: described(z.url({ protocol: /^https$/ }), 'Where pages send their events.').optional(),
  journeys: z.array(journeySchema),
  catalogs: z.array(catalogSchema),
  briefs: z.array(briefSchema),
  settings: settingsSchema,
  killed: described(
    z.strictObject({
      site: described(z.boolean(), 'Stops every journey on the site.'),
      journeys: described(z.array(journeyId), 'The ids of the journeys that are stopped.'),
    }),
    'What is stopped at once, whatever the settings say.',
  ),
});

export function buildBundleJsonSchema(): Record<string, unknown> {
  return toPublished(bundleSchema, BUNDLE_SCHEMA_ID, 'StepHook site bundle');
}

export type BundleValidation =
  | {
      ok: true;
      bundle: SiteBundle;
      /** The bundle is valid, but these are worth fixing. */
      warnings: ValidationError[];
    }
  | { ok: false; errors: ValidationError[] };

/** What to use instead of a field that settings no longer have. */
const removedFields: Record<string, string> = {
  toolName: 'Settings have no `toolName`: use `tool.name`.',
  text: 'Settings change no text but `tool.name` and `tool.description`.',
};

function explain(issue: z.core.$ZodIssue, root: unknown): ValidationError {
  const at = pathOf(issue);
  const say = (message: string) => problem(at, codeOf(issue, root), message);
  const [first, , , third, fourth] = issue.path;
  if (issue.code === 'unrecognized_keys') {
    const inJourneySettings = first === 'settings' && issue.path.length === 3;
    const known = inJourneySettings ? issue.keys.map((key) => removedFields[key]) : [];
    if (known.length > 0 && known.every((message) => message !== undefined)) {
      return say(known.join(' '));
    }
    if (first === 'settings' && issue.path.length === 1 && issue.keys.includes('paused')) {
      return say('Settings have no `paused`: use `killed.site`.');
    }
    return say(`Unknown field: ${issue.keys.map((key) => `"${key}"`).join(', ')}.`);
  }
  if (issue.code === 'invalid_key') {
    return say('Use lowercase letters, numbers and hyphens, starting with a letter.');
  }
  if (first === 'settings' && third === 'tool' && fourth === 'name') {
    return say('Use up to 64 letters, numbers and underscores, starting with a letter.');
  }
  // Worded as the journey validator words it, so `check` and the MCP tools say the same thing.
  const field = at.at(-1);
  if (typeof field === 'string' && valueAt(root, at) === undefined) {
    return say(`Missing "${field}".`);
  }
  if (field === 'version') return say('Use a positive whole number.');
  if (field === 'configHash') {
    return say('Use the 64 lowercase hexadecimal characters of a SHA-256 hash.');
  }
  if (issue.code === 'too_big' && issue.origin === 'string') {
    return say(`Use at most ${String(issue.maximum)} characters.`);
  }
  if (issue.code === 'too_small' && issue.origin === 'string') {
    return say('Use a string of text.');
  }
  return say(`${issue.message}.`);
}

export type CatalogValidation =
  { ok: true; catalog: Catalog } | { ok: false; errors: ValidationError[] };

/** Checks one catalog on its own, as a tool that saves catalogs one at a time does. */
export function validateCatalog(value: unknown): CatalogValidation {
  const result = catalogSchema.safeParse(value);
  if (result.success) return { ok: true, catalog: result.data };
  return { ok: false, errors: result.error.issues.map((issue) => explain(issue, value)) };
}

/** The first of each value that appears twice. */
function repeats<T>(items: readonly T[], key: (item: T) => string) {
  const seen = new Set<string>();
  const twice: { index: number; id: string }[] = [];
  items.forEach((item, index) => {
    const id = key(item);
    if (seen.has(id)) twice.push({ index, id });
    seen.add(id);
  });
  return twice;
}

function checkSettings(settings: Settings, journeys: ReadonlyMap<string, JourneyData>) {
  const warnings: ValidationError[] = [];
  const warn = reportTo(warnings);
  for (const [id, set] of Object.entries(settings.journeys)) {
    const journey = journeys.get(id);
    if (!journey) {
      warn(['settings', 'journeys', id], 'unknown_reference', `No journey has the id "${id}".`);
      continue;
    }
    const expose = set.expose ?? journey.expose ?? [];
    const name = set.tool?.name ?? journey.tool?.name;
    const description = set.tool?.description ?? journey.tool?.description;
    if (expose.length > 0 && (name === undefined || description === undefined)) {
      warn(
        ['settings', 'journeys', id],
        'needs_tool',
        `The journey "${id}" is exposed, but neither it nor settings give its tool a ${name === undefined ? 'name' : 'description'}, so it is not offered to agents.`,
      );
    }
    const confirms = new Set(
      [...walkSteps(journey.steps)].filter((step) => step.confirm !== undefined).map(stepId),
    );
    for (const step of Object.keys(set.confirm ?? {})) {
      if (confirms.has(step)) continue;
      warn(
        ['settings', 'journeys', id, 'confirm', step],
        'unknown_reference',
        `The journey "${id}" has no confirm step with the id "${step}".`,
      );
    }
  }
  return warnings;
}

/**
 * Settings can make an `ask` confirmation optional, never one only the account holder can pass: a
 * passkey or an out-of-band approval stops every run, whatever settings say.
 */
/** Reads an own property: a step may be called `constructor`. */
const own = <T>(record: Record<string, T> | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

function checkConfirmLevels(settings: Settings, journeys: ReadonlyMap<string, JourneyData>) {
  const errors: ValidationError[] = [];
  const fail = reportTo(errors);
  for (const [id, set] of Object.entries(settings.journeys)) {
    const journey = journeys.get(id);
    if (!journey) continue;
    for (const step of walkSteps(journey.steps)) {
      if (step.confirm === undefined || (step.level ?? 'ask') === 'ask') continue;
      if (own(set.confirm, stepId(step))?.required !== false) continue;
      fail(
        ['settings', 'journeys', id, 'confirm', stepId(step)],
        'confirm_level',
        `The confirm step "${stepId(step)}" of "${id}" is ${step.level === 'passkey' ? 'a passkey' : 'an out-of-band approval'}, which only the account holder can pass. Settings can't make it optional.`,
      );
    }
  }
  return errors;
}

/**
 * Checks a whole site bundle: its shape, each journey with `validateJourney`, and that what names a
 * journey names one the bundle has. For tools and tests: a page uses a smaller check.
 */
export function validateBundle(
  value: unknown,
  validateJourney: (journey: unknown) => {
    ok: boolean;
    errors?: ValidationError[];
    warnings?: ValidationError[];
  },
): BundleValidation {
  const errors: ValidationError[] = [];
  const fail = reportTo(errors);
  const warnings: ValidationError[] = [];
  const warn = reportTo(warnings);
  const journeys = (value as { journeys?: unknown } | null)?.journeys;
  // Each journey is checked by the journey validator, whose messages say more than the schema's.
  const shape = bundleSchema.extend({ journeys: z.array(z.unknown()) }).safeParse(value);
  if (!shape.success) errors.push(...shape.error.issues.map((issue) => explain(issue, value)));
  if (Array.isArray(journeys)) {
    journeys.forEach((journey, index) => {
      const result = validateJourney(journey);
      const inBundle = (each: ValidationError) => within(['journeys', index], each);
      errors.push(...(result.errors ?? []).map(inBundle));
      warnings.push(...(result.warnings ?? []).map(inBundle));
    });
  }
  if (errors.length > 0) return { ok: false, errors };

  const bundle = value as SiteBundle;
  const byId = new Map(bundle.journeys.map((journey) => [journey.id, journey]));
  for (const { index, id } of repeats(bundle.journeys, ({ id }) => id)) {
    fail(['journeys', index, 'id'], 'duplicate', `Two journeys have the id "${id}".`);
  }
  for (const { index, id } of repeats(bundle.catalogs, ({ id }) => id)) {
    fail(['catalogs', index, 'id'], 'duplicate', `Two catalogs have the id "${id}".`);
  }
  for (const { index, id } of repeats(bundle.briefs, ({ slug }) => slug)) {
    fail(['briefs', index, 'slug'], 'duplicate', `Two briefs have the slug "${id}".`);
  }
  const catalogIds = new Set(bundle.catalogs.map(({ id }) => id));
  bundle.journeys.forEach((journey, index) => {
    for (const step of walkSteps(journey.steps)) {
      if (step.choose === undefined || step.from === undefined) continue;
      if (catalogIds.has(step.from)) continue;
      fail(
        ['journeys', index],
        'unknown_reference',
        `The step "${stepId(step)}" takes its ids from the catalog "${step.from}", and no catalog has that id.`,
      );
    }
  });
  // A brief is checked as it will be written, with the site's settings and hosts.
  const [host] = bundle.allowedHosts ?? [];
  bundle.briefs.forEach((brief, index) => {
    const site = {
      host: host ?? 'site.invalid',
      ...(host !== undefined && { allowedHosts: bundle.allowedHosts! }),
      settings: bundle.settings,
      catalogs: bundle.catalogs,
    };
    for (const { at, message, rule } of checkBrief(brief, bundle.journeys, site)) {
      // Without the site's hosts there is nothing to hold an address against.
      if (host === undefined && rule === 'foreign_host') continue;
      // A journey can be switched off after its brief was written. The brief is then not served.
      (rule === 'not_by_link' ? warnings : errors).push(
        within(['briefs', index], { at, code: rule, message }),
      );
    }
  });
  bundle.killed.journeys.forEach((id, index) => {
    if (byId.has(id)) return;
    warn(['killed', 'journeys', index], 'unknown_reference', `No journey has the id "${id}".`);
  });
  warnings.push(...checkSettings(bundle.settings, byId));
  errors.push(...checkConfirmLevels(bundle.settings, byId));

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, bundle, warnings };
}
