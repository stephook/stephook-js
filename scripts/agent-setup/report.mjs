// Puts the results of runs side by side, one line for each version, agent and way in.
//
//   node scripts/agent-setup/report.mjs before/results.jsonl after/results.jsonl
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function median(numbers) {
  if (numbers.length === 0) return undefined;
  const sorted = numbers.toSorted((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

const thousands = (count) => `${Math.round(count / 1000)}k`;

/** The results as a Markdown table, then what stopped agents and how often. */
export function table(results) {
  const groups = new Map();
  for (const result of results) {
    const key = [result.stephook, result.agent, result.with, result.model ?? '–'];
    const name = key.join(' | ');
    groups.set(name, [...(groups.get(name) ?? []), result]);
  }
  const middle = (runs, read) => median(runs.map(read).filter((value) => value !== undefined));
  const lines = [
    '| StepHook | Agent | With | Model | Passed | Minutes | Wrong turns | Answers | Tokens in | Tokens out | Cost |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const [name, runs] of groups) {
    const cost = middle(runs, ({ costUsd }) => costUsd);
    lines.push(
      `| ${[
        name,
        `${runs.filter(({ passed }) => passed).length} of ${runs.length}`,
        middle(runs, ({ minutes }) => minutes),
        middle(runs, ({ wrongTurns }) => wrongTurns.length),
        middle(runs, ({ answers }) => answers),
        thousands(middle(runs, ({ tokens: t }) => t.input + t.cacheRead + t.cacheWrite)),
        thousands(middle(runs, ({ tokens }) => tokens.output)),
        cost === undefined ? 'not given' : `$${cost.toFixed(2)}`,
      ].join(' | ')} |`,
    );
  }
  const turns = new Map();
  for (const { stephook, wrongTurns } of results) {
    for (const { command, said } of wrongTurns) {
      const line = `${stephook}, \`${command}\`: ${said}`;
      turns.set(line, (turns.get(line) ?? 0) + 1);
    }
  }
  if (turns.size > 0) {
    lines.push('', 'Wrong turns:', '');
    for (const [line, times] of [...turns].sort((a, b) => b[1] - a[1])) {
      lines.push(`- ${times}× ${line}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error('Give one or more results.jsonl files.');
    process.exitCode = 2;
  } else {
    const lines = files.flatMap((file) => readFileSync(file, 'utf8').split('\n').filter(Boolean));
    console.log(table(lines.map((line) => JSON.parse(line))));
  }
}
