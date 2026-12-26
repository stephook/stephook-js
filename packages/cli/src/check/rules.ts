import {
  exposeOf,
  isSecret,
  isStopped,
  locatorOf,
  markersOf,
  originOf,
  stepId,
  variableNamePattern,
  variablesOf,
  walkSteps,
  type DocumentPath,
  type JourneyData,
  type SiteBundle,
} from '@stephook/protocol';
import { validateBundle } from '@stephook/protocol/validate';
import { briefSite, DEFAULT_BRIEF_PREFIX } from '../briefs';
import { compareLlms, llmsEntries, llmsLine, secretTest } from '../llms';
import type { Place, ScanResult } from '../markers/scan';

export type Level = 'off' | 'warn' | 'error';

/** Every check, its id, and how serious it is unless the config says otherwise. */
export const CHECKS = {
  'bundle-invalid': {
    level: 'error',
    summary: 'A journey, catalog, brief or setting in the file is not valid.',
  },
  'bundle-advice': { level: 'warn', summary: 'Something in the file is valid but worth fixing.' },
  'marker-missing': {
    level: 'error',
    summary: 'A live journey or catalog uses a data-stephook that is not in the source.',
  },
  'draft-marker-missing': {
    level: 'warn',
    summary: 'A draft or switched-off journey uses a data-stephook that is not in the source.',
  },
  'marker-unused': {
    level: 'warn',
    summary: 'A data-stephook in the source that no journey or catalog uses.',
  },
  'marker-old-name': {
    level: 'warn',
    summary: 'The source uses data-stephook-key or data-stephook-value, the old attribute names.',
  },
  'variable-missing': {
    level: 'error',
    summary: 'A live journey fills in a variable that the source does not set.',
  },
  'draft-variable-missing': {
    level: 'warn',
    summary: 'A draft or switched-off journey fills in a variable that the source does not set.',
  },
  'variable-name': {
    level: 'warn',
    summary: 'The source sets a variable with a name that no journey can use.',
  },
  'value-on-field': {
    level: 'warn',
    summary: 'data-stephook-id on a form field, where the value is what the user types.',
  },
  'value-personal': {
    level: 'warn',
    summary: 'A data-stephook-id that looks like an email address or a long number.',
  },
  'link-secret-field': {
    level: 'error',
    summary: 'A journey offered by link takes a password, payment detail or one-time code.',
  },
  'link-click-before-confirm': {
    level: 'warn',
    summary: 'A journey offered by link clicks something before its first confirm.',
  },
  'link-hash-routing': {
    level: 'warn',
    summary: 'The site routes with #, but settings say links are written as fragments.',
  },
  'llms-missing': {
    level: 'warn',
    summary: 'The site serves a brief that its llms.txt does not link to.',
  },
  'llms-outdated': {
    level: 'warn',
    summary: "A line of llms.txt links to a brief but doesn't match its title or summary.",
  },
  'llms-gone': {
    level: 'warn',
    summary: 'A line of llms.txt links to a brief the site does not serve.',
  },
  'llms-secret-argument': {
    level: 'error',
    summary:
      'llms.txt has a journey link that carries a password, payment detail or one-time code.',
  },
} as const satisfies Record<string, { level: Level; summary: string }>;

export type CheckId = keyof typeof CHECKS;

export interface Finding {
  check: CheckId;
  level: 'warn' | 'error';
  message: string;
  journey?: string;
  step?: string;
  key?: string;
  /** Where in the file that was checked, as `$.journeys[0].steps[2]`. */
  path?: string;
  /** Where in the source. */
  place?: Place;
  /** What to change, in words a coding agent can act on. */
  fix?: string;
}

interface Use {
  key: string;
  journey?: string;
  catalog?: string;
  step?: string;
  live: boolean;
}

/** Whether a journey runs on pages now: published, not killed, not switched off. */
function isLive(bundle: SiteBundle & { draft?: boolean }, journey: JourneyData): boolean {
  return !bundle.draft && !isStopped(bundle, journey.id);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LONG_NUMBER = /^\+?[\d\s-]{9,}$/;

/**
 * A pulled file carries `draft`, and a draft has no release number or publish time. The check is of
 * content, so the envelope is filled in before the protocol's validator reads it.
 */
export function forValidation(raw: Record<string, unknown>) {
  const rest = { ...raw };
  delete rest.draft;
  return {
    ...rest,
    version: typeof raw.version === 'number' && raw.version > 0 ? raw.version : 1,
    configHash: '0'.repeat(64),
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : new Date(0).toISOString(),
  };
}

export interface CheckSettings {
  /** Where the site serves briefs, as `briefPrefix` in the config has it. */
  briefPrefix?: string | undefined;
}

export function runChecks(raw: unknown, scan: ScanResult, options: CheckSettings = {}): Finding[] {
  const findings: Omit<Finding, 'level'>[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return [{ check: 'bundle-invalid', level: 'error', message: 'The file is not a site bundle.' }];
  }
  const file = raw as Record<string, unknown>;
  const validation = validateBundle(forValidation(file));
  const journeys = Array.isArray(file.journeys) ? (file.journeys as JourneyData[]) : [];
  const named = ([list, index]: DocumentPath) => {
    const id = list === 'journeys' ? journeys[Number(index)]?.id : undefined;
    return typeof id === 'string' ? { journey: id } : {};
  };
  if (!validation.ok) {
    for (const error of validation.errors) {
      findings.push({
        check: 'bundle-invalid',
        message: error.message,
        path: error.path,
        ...named(error.at),
      });
    }
    // Markers can't be read reliably from content that isn't valid.
    return findings.map((f) => ({ ...f, level: 'error' as const }));
  }
  for (const warning of validation.warnings) {
    findings.push({
      check: 'bundle-advice',
      message: warning.message,
      path: warning.path,
      ...named(warning.at),
    });
  }
  const bundle = validation.bundle as SiteBundle & { draft?: boolean };
  bundle.draft = file.draft === true;

  // Which keys the journeys and catalogs use, and whether any use is live.
  const uses: Use[] = [];
  for (const journey of bundle.journeys) {
    const live = isLive(bundle, journey);
    for (const { key, step } of markersOf(journey)) {
      uses.push({ key, journey: journey.id, live, ...(step ? { step } : {}) });
    }
  }
  for (const catalog of bundle.catalogs) {
    uses.push({
      key: catalog.key,
      catalog: catalog.id,
      live: !bundle.draft && !bundle.killed.site,
    });
  }
  const inSource = new Map(scan.keys.map((found) => [found.key, found]));
  const reported = new Set<string>();
  const sortedUses = [...uses].sort((a, b) => Number(b.live) - Number(a.live));
  for (const use of sortedUses) {
    if (inSource.has(use.key)) continue;
    const anyLive = uses.some((u) => u.key === use.key && u.live);
    const id = `${use.key}|${use.journey ?? use.catalog}|${use.step ?? ''}`;
    if (reported.has(id) || (anyLive && !use.live)) continue;
    reported.add(id);
    const who = use.journey
      ? `The journey "${use.journey}"${use.step ? `, step "${use.step}",` : ''}`
      : `The catalog "${use.catalog}"`;
    findings.push({
      check: use.live ? 'marker-missing' : 'draft-marker-missing',
      message: `${who} uses data-stephook="${use.key}", which is not in the source.`,
      key: use.key,
      ...(use.journey ? { journey: use.journey } : {}),
      ...(use.step ? { step: use.step } : {}),
      fix: `Add data-stephook="${use.key}" to the element it names, written out in full so a text search finds it.`,
    });
  }
  const used = new Set(uses.map((use) => use.key));
  for (const found of scan.keys) {
    if (used.has(found.key)) continue;
    findings.push({
      check: 'marker-unused',
      message: `data-stephook="${found.key}" is in the source, but no journey or catalog uses it.`,
      key: found.key,
      ...(found.at[0] ? { place: found.at[0] } : {}),
    });
  }

  for (const place of scan.oldNames) {
    findings.push({
      check: 'marker-old-name',
      message:
        'This file uses the old attribute names. They still work, but a later release will stop reading them.',
      place,
      fix: 'Rename data-stephook-key to data-stephook and data-stephook-value to data-stephook-id, in this file and in any test, style or script that looks for them. What they hold stays the same. The new names need @stephook/sdk 0.9.0 or later.',
    });
  }

  const isSet = new Set(scan.variables.map(({ name }) => name));
  for (const journey of bundle.journeys) {
    for (const { name, step } of variablesOf(journey)) {
      if (isSet.has(name)) continue;
      findings.push({
        check: isLive(bundle, journey) ? 'variable-missing' : 'draft-variable-missing',
        journey: journey.id,
        step,
        message: `The journey "${journey.id}", step "${step}", fills in the variable "${name}", which the source doesn't set. The user has to type it.`,
        fix: `Call stephook.setVariable('${name}', …) where the page knows the value, with the name written out in full so a text search finds it.`,
      });
    }
  }
  for (const { name, at } of scan.variables) {
    if (variableNamePattern.test(name)) continue;
    findings.push({
      check: 'variable-name',
      ...(at[0] ? { place: at[0] } : {}),
      message: `The source sets the variable "${name}", which no journey can use. A name has 1 to 64 letters and digits and starts with a lowercase letter.`,
      fix: 'Rename the variable, such as `customerName` or `phone`.',
    });
  }

  for (const place of scan.valuesOnFields) {
    findings.push({
      check: 'value-on-field',
      message:
        'data-stephook-id is on a form field. A value names a row, never what the user types.',
      place,
      fix: 'Remove data-stephook-id from the field; put it on the row the user chooses.',
    });
  }
  for (const { value, ...place } of scan.values) {
    if (!EMAIL.test(value) && !LONG_NUMBER.test(value)) continue;
    findings.push({
      check: 'value-personal',
      message:
        'This data-stephook-id looks like an email address or a long number. A value is a public id, such as a URL slug.',
      place,
      fix: 'Use a public id that names the item, such as its URL slug, never personal data or an internal id.',
    });
  }

  const byLink = bundle.journeys.filter((journey) =>
    exposeOf(journey, bundle.settings).includes('url'),
  );
  for (const journey of byLink) {
    let confirmed = false;
    for (const step of walkSteps(journey.steps)) {
      if (step.confirm !== undefined) confirmed = true;
      if (step.click !== undefined && !confirmed) {
        findings.push({
          check: 'link-click-before-confirm',
          journey: journey.id,
          step: stepId(step),
          message: `The journey "${journey.id}" is offered by link and clicks "${stepId(step)}" before its first confirm. Check the click can't submit anything.`,
        });
      }
      if (step.fill === undefined && step.choose === undefined) continue;
      const key = locatorOf(step)?.key;
      const secretSchema = step.schema !== undefined && isSecret(step.schema);
      const secretField = key !== undefined && inSource.get(key)?.secret === true;
      if (!secretSchema && !secretField) continue;
      findings.push({
        check: 'link-secret-field',
        journey: journey.id,
        step: stepId(step),
        ...(key ? { key } : {}),
        ...(secretField && key ? { place: inSource.get(key)!.at[0]! } : {}),
        message: `The journey "${journey.id}" is offered by link and fills "${stepId(step)}", which takes a password, payment detail or one-time code. A link never carries one.`,
        fix: 'Take the step out of the journey, or stop offering the journey by link; the user types this themselves.',
      });
    }
  }
  if (byLink.length > 0 && (bundle.settings.links ?? 'fragment') === 'fragment') {
    const place = scan.hashRouting[0];
    if (place) {
      findings.push({
        check: 'link-hash-routing',
        place,
        message:
          'The site seems to route with #, but settings write links to journeys as fragments.',
        fix: "Set the site's links to hash-route in the dashboard's settings, so links keep your routes.",
      });
    }
  }

  findings.push(...llmsFindings(bundle, scan, options.briefPrefix ?? DEFAULT_BRIEF_PREFIX));

  return findings as Finding[];
}

/** Each llms.txt in the source, against the briefs the site serves. */
function llmsFindings(
  bundle: SiteBundle,
  scan: ScanResult,
  prefix: string,
): Omit<Finding, 'level'>[] {
  if (scan.llmsTxt.length === 0) return [];
  const hosts = bundle.allowedHosts ?? [];
  const { entries } = llmsEntries(bundle, briefSite(bundle, hosts[0] ?? 'localhost'), prefix);
  const isSecret = secretTest(
    new Set(scan.keys.filter(({ secret }) => secret).map(({ key }) => key)),
  );
  const out: Omit<Finding, 'level'>[] = [];
  for (const { file, text } of scan.llmsTxt) {
    const found = compareLlms(text, entries, {
      prefix,
      hosts,
      journeys: bundle.journeys,
      isSecret,
    });
    for (const entry of found.missing) {
      const line = llmsLine(entry, hosts[0] ? originOf(hosts[0]) : 'https://<your host>');
      out.push({
        check: 'llms-missing',
        place: { file, line: 1 },
        message: `${file} has no line for the brief "${entry.slug}".`,
        fix: `Add this line, keeping the rest of the file as it is: ${line}`,
      });
    }
    for (const each of found.outdated) {
      out.push({
        check: 'llms-outdated',
        place: { file, line: each.line },
        message: `This line of ${file} links to the brief "${each.slug}" but doesn't match its title or summary.`,
        fix: `Replace the line with: ${each.expected}`,
      });
    }
    for (const each of found.gone) {
      out.push({
        check: 'llms-gone',
        place: { file, line: each.line },
        message: `This line of ${file} links to the brief "${each.slug}", which the site doesn't serve.`,
        fix: 'Remove the line, or publish the brief again in the dashboard.',
      });
    }
    for (const each of found.secretArguments) {
      out.push({
        check: 'llms-secret-argument',
        journey: each.journey,
        place: { file, line: each.line },
        message: `This line of ${file} has a link to "${each.journey}" that carries sh.${each.argument}, a password, payment detail or one-time code. A link never carries one.`,
        fix: `Take sh.${each.argument} out of the link: the user types it on the page.`,
      });
    }
  }
  return out;
}

/** Applies the config's levels: drops what is `off`, and sets each finding's level. */
export function applyLevels(findings: Finding[], levels: Record<string, Level> = {}): Finding[] {
  return findings.flatMap((finding) => {
    const level = levels[finding.check] ?? CHECKS[finding.check].level;
    return level === 'off' ? [] : [{ ...finding, level }];
  });
}
