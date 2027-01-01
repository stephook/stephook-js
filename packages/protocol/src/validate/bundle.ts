import { z } from 'zod';
import { API_TOOLS_MAX } from '../api-tool';
import type { SiteBundle } from '../bundle';
import type { JourneyData } from '../journey';
import { agentClasses } from '../event';
import { statusToolName } from '../identity';
import type { Settings } from '../settings';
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
import { apiToolSchema, checkApiTool, explainApiTool } from './api-tool';
import { pageToolsSchema } from './server';
import { journeySchema, NAME, registry, toolDescription, toolName, toPublished } from './schema';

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
            "Tries descriptions of the journey's tool against each other.",
          ).optional(),
        })
        .superRefine(checkTargeting),
    ),
    'By journey id.',
  ),
});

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
  tools: described(
    pageToolsSchema,
    "What the company's own tools on its pages say, by stephook.wrap in the browser. Public. Absent when there are none.",
  ).optional(),
  apiTools: described(
    z.array(apiToolSchema).max(API_TOOLS_MAX),
    "The tools that make one call to the company's own service. Absent when there are none.",
  ).optional(),
  settings: settingsSchema,
  killed: described(
    z.strictObject({
      site: described(z.boolean(), 'Stops every journey on the site.'),
      journeys: described(z.array(journeyId), 'The ids of the journeys that are stopped.'),
      apiTools: described(
        z.array(toolName),
        'The names of the API tools that are stopped.',
      ).optional(),
    }),
    'What is stopped at once, whatever the settings say.',
  ),
  catalogs: described(z.array(z.unknown()), 'No longer used.').optional(),
  briefs: described(z.array(z.unknown()), 'No longer used.').optional(),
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
    if (first === 'settings' && issue.path.length === 1 && issue.keys.includes('links')) {
      return say('Settings have no `links`: a journey is no longer opened by a link.');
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
  if (first === 'apiTools') return say(explainApiTool(issue));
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

/** The name of each journey's tool, and of its status tool, by name. */
function toolNamesOf({ journeys, settings }: SiteBundle) {
  const names = new Map<string, string>();
  for (const { id, tool } of journeys) {
    const name = own(settings.journeys, id)?.tool?.name ?? tool?.name;
    if (name === undefined) continue;
    names.set(name, id);
    names.set(statusToolName(name), id);
  }
  return names;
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
  const apiTools = bundle.apiTools ?? [];
  apiTools.forEach((tool, index) => {
    errors.push(...checkApiTool(tool).map((each) => within(['apiTools', index], each)));
  });
  for (const { index, id } of repeats(apiTools, ({ name }) => name)) {
    fail(['apiTools', index, 'name'], 'duplicate', `Two tools have the name "${id}".`);
  }
  const names = toolNamesOf(bundle);
  apiTools.forEach(({ name }, index) => {
    const journey = names.get(name);
    if (journey === undefined) return;
    fail(
      ['apiTools', index, 'name'],
      'duplicate',
      `The journey "${journey}" has the tool name "${name}" already.`,
    );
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
