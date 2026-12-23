import { MARK, paint, wrap } from '../ui';
import { CHECKS, type Finding } from './rules';

export const FORMATS = ['text', 'json', 'sarif', 'prompt'] as const;
export type Format = (typeof FORMATS)[number];

const where = (finding: Finding) =>
  finding.place ? `${finding.place.file}:${finding.place.line}` : (finding.path ?? '');

function count(findings: Finding[]) {
  const errors = findings.filter((f) => f.level === 'error').length;
  return { errors, warnings: findings.length - errors };
}

/**
 * For a person: errors first, each with a red or yellow mark, where it is and the check's id. With a
 * terminal width the message wraps under itself; without one each finding keeps to its lines.
 */
export function text(
  findings: Finding[],
  checked: string,
  style: { color: boolean; columns?: number | undefined } = { color: false },
): string {
  const p = paint(style);
  const { errors, warnings } = count(findings);
  const sorted = [...findings].sort(
    (a, b) => Number(a.level === 'warn') - Number(b.level === 'warn'),
  );
  const lines = sorted.map((finding) => {
    const mark = finding.level === 'error' ? p.red(MARK.fail) : p.yellow(MARK.warn);
    const at = where(finding);
    const detail = [at ? p.cyan(at) : '', p.dim(finding.check)].filter(Boolean).join('  ');
    return `${mark} ${wrap(finding.message, style.columns, 2)}\n  ${detail}`;
  });
  if (findings.length === 0) return `${p.green(MARK.ok)} No problems in ${checked}.`;
  const tally = [
    errors ? p.red(`${errors} error${errors === 1 ? '' : 's'}`) : '0 errors',
    warnings ? p.yellow(`${warnings} warning${warnings === 1 ? '' : 's'}`) : '0 warnings',
  ].join(', ');
  const summary = `${errors ? p.red(MARK.fail) : p.yellow(MARK.warn)} ${tally} in ${checked}.`;
  const tip = errors
    ? [p.dim('  To hand them to your coding agent: stephook check --format prompt')]
    : [];
  return [...lines, '', summary, ...tip].join('\n');
}

export function json(findings: Finding[]): string {
  return JSON.stringify({ findings, summary: count(findings) }, null, 2);
}

/** SARIF 2.1.0, which code scanning tools read. */
export function sarif(findings: Finding[], version: string): string {
  const ids = Object.keys(CHECKS) as (keyof typeof CHECKS)[];
  return JSON.stringify(
    {
      $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
      version: '2.1.0',
      runs: [
        {
          tool: {
            driver: {
              name: 'stephook',
              version,
              informationUri: 'https://docs.stephook.com/cli/check/',
              rules: ids.map((id) => ({
                id,
                shortDescription: { text: CHECKS[id].summary },
                defaultConfiguration: { level: CHECKS[id].level === 'warn' ? 'warning' : 'error' },
              })),
            },
          },
          results: findings.map((finding) => ({
            ruleId: finding.check,
            ruleIndex: ids.indexOf(finding.check),
            level: finding.level === 'warn' ? 'warning' : 'error',
            message: { text: finding.fix ? `${finding.message} ${finding.fix}` : finding.message },
            ...(finding.place
              ? {
                  locations: [
                    {
                      physicalLocation: {
                        artifactLocation: { uri: finding.place.file },
                        region: { startLine: finding.place.line },
                      },
                    },
                  ],
                }
              : {}),
          })),
        },
      ],
    },
    null,
    2,
  );
}

/**
 * A request to paste into a coding agent. A fixed template filled with the findings: nothing here
 * is written by a model.
 */
export function prompt(findings: Finding[]): string {
  if (findings.length === 0) return 'StepHook check found nothing to fix.';
  const items = findings.map((finding, index) => {
    const parts = [`${index + 1}. ${finding.message}`];
    if (finding.place) parts.push(`   Where: ${finding.place.file}, line ${finding.place.line}.`);
    if (finding.fix) parts.push(`   Fix: ${finding.fix}`);
    return parts.join('\n');
  });
  return [
    'Fix these findings from `stephook check` in this repository.',
    '',
    'StepHook journeys are written in the StepHook dashboard, not in this repository. They find',
    'elements by their data-stephook-key attribute, so each key a journey uses must be on the right',
    'element, written out in full. A variable a journey fills in is set by the page, with',
    'stephook.setVariable. Change only what the findings name. Do not add journey files, do not',
    'change visible text, and do not add hidden text.',
    '',
    ...items,
    '',
    'Then run `npx stephook check` again until it reports no errors.',
  ].join('\n');
}
