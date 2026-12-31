import {
  isSecret,
  isStopped,
  locatorOf,
  markersOf,
  stepId,
  variableNamePattern,
  variablesOf,
  walkSteps,
  type DocumentPath,
  type JourneyData,
  type SiteBundle,
} from '@stephook/protocol';
import { validateBundle } from '@stephook/protocol/validate';
import type { Place, ScanResult } from '../markers/scan';

export type Level = 'off' | 'warn' | 'error';

/** Every check, its id, and how serious it is unless the config says otherwise. */
export const CHECKS = {
  'bundle-invalid': {
    level: 'error',
    summary: 'A journey or setting in the file is not valid.',
  },
  'bundle-advice': { level: 'warn', summary: 'Something in the file is valid but worth fixing.' },
  'marker-missing': {
    level: 'error',
    summary: 'A live journey uses a data-stephook that is not in the source.',
  },
  'draft-marker-missing': {
    level: 'warn',
    summary: 'A draft or switched-off journey uses a data-stephook that is not in the source.',
  },
  'marker-unused': {
    level: 'warn',
    summary: 'A data-stephook in the source that no journey uses.',
  },
  'variable-missing': {
    level: 'error',
    summary: 'A live journey fills in a variable that the source does not give.',
  },
  'draft-variable-missing': {
    level: 'warn',
    summary: 'A draft or switched-off journey fills in a variable that the source does not give.',
  },
  'variable-name': {
    level: 'warn',
    summary: 'The source gives a variable with a name that no journey can use.',
  },
  'value-on-field': {
    level: 'warn',
    summary: 'data-stephook-id on a form field, where the value is what the user types.',
  },
  'value-personal': {
    level: 'warn',
    summary: 'A data-stephook-id that looks like an email address or a long number.',
  },
  'secret-field': {
    level: 'error',
    summary: 'A journey takes a password, payment detail or one-time code.',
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
  journey: string;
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

export function runChecks(raw: unknown, scan: ScanResult): Finding[] {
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

  // Which keys the journeys use, and whether any use is live.
  const uses: Use[] = [];
  for (const journey of bundle.journeys) {
    const live = isLive(bundle, journey);
    for (const { key, step } of markersOf(journey)) {
      uses.push({ key, journey: journey.id, live, ...(step ? { step } : {}) });
    }
  }
  const inSource = new Map(scan.keys.map((found) => [found.key, found]));
  const reported = new Set<string>();
  const sortedUses = [...uses].sort((a, b) => Number(b.live) - Number(a.live));
  for (const use of sortedUses) {
    if (inSource.has(use.key)) continue;
    const anyLive = uses.some((u) => u.key === use.key && u.live);
    const id = `${use.key}|${use.journey}|${use.step ?? ''}`;
    if (reported.has(id) || (anyLive && !use.live)) continue;
    reported.add(id);
    const who = `The journey "${use.journey}"${use.step ? `, step "${use.step}",` : ''}`;
    findings.push({
      check: use.live ? 'marker-missing' : 'draft-marker-missing',
      message: `${who} uses data-stephook="${use.key}", which is not in the source.`,
      key: use.key,
      journey: use.journey,
      ...(use.step ? { step: use.step } : {}),
      fix: `Add data-stephook="${use.key}" to the element it names, written out in full so a text search finds it.`,
    });
  }
  const used = new Set(uses.map((use) => use.key));
  for (const found of scan.keys) {
    if (used.has(found.key)) continue;
    findings.push({
      check: 'marker-unused',
      message: `data-stephook="${found.key}" is in the source, but no journey uses it.`,
      key: found.key,
      ...(found.at[0] ? { place: found.at[0] } : {}),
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
        message: `The journey "${journey.id}", step "${step}", fills in the variable "${name}", which the source doesn't give. The user has to type it.`,
        fix: `Give stephook.init a function for it, with the name written out in the same file so a text search finds it: variables: { ${name}: () => … }. It has to read who is signed in now, never a stored copy.`,
      });
    }
  }
  for (const { name, at } of scan.variables) {
    if (variableNamePattern.test(name)) continue;
    findings.push({
      check: 'variable-name',
      ...(at[0] ? { place: at[0] } : {}),
      message: `The source gives the variable "${name}", which no journey can use. A name has 1 to 64 letters and digits and starts with a lowercase letter.`,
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

  for (const journey of bundle.journeys) {
    for (const step of walkSteps(journey.steps)) {
      if (step.fill === undefined && step.choose === undefined) continue;
      const key = locatorOf(step)?.key;
      const secretSchema = step.schema !== undefined && isSecret(step.schema);
      const secretField = key !== undefined && inSource.get(key)?.secret === true;
      if (!secretSchema && !secretField) continue;
      findings.push({
        check: 'secret-field',
        journey: journey.id,
        step: stepId(step),
        ...(key ? { key } : {}),
        ...(secretField && key ? { place: inSource.get(key)!.at[0]! } : {}),
        message: `The journey "${journey.id}" fills "${stepId(step)}", which takes a password, payment detail or one-time code. An agent never handles one.`,
        fix: 'Take the step out of the journey: the user types this themselves.',
      });
    }
  }

  return findings as Finding[];
}

/** Applies the config's levels: drops what is `off`, and sets each finding's level. */
export function applyLevels(findings: Finding[], levels: Record<string, Level> = {}): Finding[] {
  return findings.flatMap((finding) => {
    const level = levels[finding.check] ?? CHECKS[finding.check].level;
    return level === 'off' ? [] : [{ ...finding, level }];
  });
}
