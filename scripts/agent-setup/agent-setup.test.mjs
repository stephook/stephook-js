import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { approveBrowser } from './agents.mjs';
import { changedMoments, isSetupWarning, valuesFor, withVariable } from './checks.mjs';
import { JOURNEY } from './reference.mjs';
import { median, table } from './report.mjs';
import { environment, tarballs } from './run.mjs';
import {
  hasCompletedTry,
  lacksNpm,
  measure,
  namesInTmp,
  readClaude,
  readCodex,
  redact,
  stephookCalls,
} from './transcript.mjs';

const uses = (id, name, input) => ({
  type: 'assistant',
  message: { content: [{ type: 'tool_use', id, name, input }] },
});
const got = (id, content, is_error = false) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] },
});

const COMPLETED = '{\n  "ok": true,\n  "journey": "book-visit",\n  "path": "completed"\n}';
const REFUSED =
  '{\n  "saved": false,\n  "issues": [\n    { "path": "$.id", "message": "Missing \\"id\\"." }\n  ]\n}';

test('measures a Claude Code run, by commands and by MCP tools', () => {
  const did = readClaude([
    { type: 'system', subtype: 'init', model: 'a-model' },
    uses('1', 'Bash', { command: 'cat x.json | npx stephook@latest drafts save - --json | cat' }),
    got('1', REFUSED),
    uses('2', 'mcp__stephook__save_draft', {}),
    got('2', [{ type: 'text', text: REFUSED }], true),
    uses('3', 'Bash', { command: 'ls nowhere' }),
    got('3', 'Exit code 2\nls: nowhere', true),
    uses('4', 'Bash', { command: 'npx stephook check && env' }),
    got('4', 'The following part requires approval: env', true),
    { type: 'result', total_cost_usd: 0.1, modelUsage: {} },
    uses('5', 'mcp__stephook__try', {}),
    got('5', [{ type: 'text', text: COMPLETED }]),
    {
      type: 'result',
      total_cost_usd: 0.25,
      modelUsage: {
        a: {
          inputTokens: 1,
          outputTokens: 2,
          cacheReadInputTokens: 3,
          cacheCreationInputTokens: 4,
        },
        b: { inputTokens: 10, outputTokens: 20 },
      },
    },
  ]);
  expect(hasCompletedTry(did.calls)).toBe(true);
  expect(measure(did)).toEqual({
    model: 'a-model',
    toolCalls: 5,
    stephookCalls: 3,
    wrongTurns: [
      { command: 'drafts save', said: 'Missing "id".' },
      { command: 'drafts save', said: 'Missing "id".' },
    ],
    otherFailures: 1,
    blocked: 1,
    tokens: { input: 11, cacheRead: 3, cacheWrite: 4, output: 22 },
    costUsd: 0.25,
  });
});

test('counts only what the SDK warns the developer of', () => {
  expect(isSetupWarning('warning', '[stephook] init has no option "config", so')).toBe(true);
  expect(isSetupWarning('info', '[stephook] Using local drafts.')).toBe(false);
  expect(isSetupWarning('warning', 'Something else')).toBe(false);
});

test('measures a Codex run, whose last turn counts the whole conversation', () => {
  const done = (item) => ({ type: 'item.completed', item });
  const turn = (input_tokens, cached_input_tokens, output_tokens) => ({
    type: 'turn.completed',
    usage: { input_tokens, cached_input_tokens, output_tokens },
  });
  const did = readCodex([
    done({
      type: 'command_execution',
      command: "/bin/bash -lc 'npx stephook try book-visit'",
      aggregated_output: '✖ No drafts are saved yet.',
      exit_code: 1,
      status: 'failed',
    }),
    turn(1000, 600, 50),
    done({
      type: 'mcp_tool_call',
      server: 'stephook',
      tool: 'try',
      result: { content: [{ type: 'text', text: COMPLETED }] },
      status: 'completed',
    }),
    turn(3000, 1800, 150),
  ]);
  expect(hasCompletedTry(did.calls)).toBe(true);
  expect(measure(did)).toMatchObject({
    toolCalls: 2,
    wrongTurns: [{ command: 'try', said: 'No drafts are saved yet.' }],
    tokens: { input: 1200, cacheRead: 1800, cacheWrite: 0, output: 150 },
  });
  expect(measure(did)).not.toHaveProperty('costUsd');
});

test('finds each StepHook command in a command line, and blames the last for a failure', () => {
  const [first, second, ...rest] = stephookCalls([
    {
      command: 'npx stephook check; ./node_modules/.bin/stephook try book-visit',
      output: 'Exit code 1\nBroken',
      failed: true,
    },
    // It runs until it is stopped.
    { command: 'npx stephook dev', output: '', failed: true },
    { command: 'npm install @stephook/sdk && cat stephook.config.ts', output: '', failed: false },
  ]);
  expect(first).toMatchObject({ name: 'check', failed: false });
  expect(second).toMatchObject({ name: 'try', failed: true });
  expect(rest).toEqual([{ name: 'dev', output: '', failed: false }]);
});

test('a try that stopped at the confirmation is not a completed one', () => {
  const output = '{ "ok": true, "path": "waiting_for_confirmation" }';
  expect(hasCompletedTry([{ command: 'npx stephook try x', output, failed: false }])).toBe(false);
});

test('gives a journey the values of one service, whatever its steps are called', () => {
  const fields = {
    'visit-day': ['day'],
    'visit-service': ['service'],
    'tyre-size': ['size'],
    mileage: ['mileage'],
    'visit-phone': ['phone'],
  };
  expect(valuesFor(JOURNEY, 'tyres', fields)).toEqual({
    'visit-day': '2027-03-01',
    'visit-service': 'tyres',
    'tyre-size': '205/55 R16',
  });
  expect(valuesFor(JOURNEY, 'full-service', fields)).toHaveProperty('mileage', '42000');
  // The page gives the phone number. A journey that asks the agent for it gets one, and shows.
  expect(withVariable([JOURNEY], fields)).toEqual([JOURNEY]);
  const asks = {
    steps: JOURNEY.steps.map((step) =>
      step.fill === 'visit-phone' ? { fill: 'visit-phone' } : step,
    ),
  };
  expect(valuesFor(asks, 'tyres', fields)).toHaveProperty('visit-phone');
  expect(withVariable([asks], fields)).toEqual([]);
  // One marker on both fields that a service swaps gets the value of the one that shows.
  const shared = { ...fields, 'visit-detail': ['size', 'mileage'] };
  const detail = {
    steps: [{ choose: 'visit-service' }, { id: 'detail', fill: 'visit-detail' }],
  };
  expect(valuesFor(detail, 'tyres', shared)).toHaveProperty('detail', '205/55 R16');
  expect(valuesFor(detail, 'full-service', shared)).toHaveProperty('detail', '42000');
  // A journey that does one service only does not let the visitor pick.
  const steps = JOURNEY.steps.filter(({ choose }) => !choose);
  expect(valuesFor({ steps }, 'tyres', fields)).toBeUndefined();
});

test('sees a change in the words or in the picture', () => {
  const before = { open: { text: 'a', picture: '1' }, booked: { text: 'b', picture: '2' } };
  expect(changedMoments(before, structuredClone(before))).toEqual([]);
  expect(changedMoments(before, { ...before, booked: { text: 'b', picture: '3' } })).toEqual([
    'booked',
  ]);
  expect(changedMoments(before, { open: { text: 'c', picture: '1' } })).toEqual(['open', 'booked']);
});

test('keeps keys out of what it writes, and the calling agent out of the run', () => {
  const env = { ANTHROPIC_API_KEY: 'sk-1234567890', SHORT_KEY: 'a', PATH: '/usr/bin/a/long/one' };
  expect(redact('a sk-1234567890 /usr/bin/a/long/one', env)).toBe(
    'a [ANTHROPIC_API_KEY] /usr/bin/a/long/one',
  );
  const made = environment('/work', '/work/run', {
    ...env,
    CLAUDECODE: '1',
    CLAUDE_CODE_SESSION_ID: 'x',
    CLAUDE_CODE_OAUTH_TOKEN: 'kept',
    STEPHOOK_TOKEN: 'x',
    npm_config_prefix: '/usr/local',
  });
  expect(made).toMatchObject({
    ANTHROPIC_API_KEY: 'sk-1234567890',
    CLAUDE_CODE_OAUTH_TOKEN: 'kept',
    STEPHOOK_DATA_DIR: join('/work/run', 'data'),
    npm_config_globalconfig: join('/work', 'npmrc'),
  });
  for (const name of [
    'CLAUDECODE',
    'CLAUDE_CODE_SESSION_ID',
    'STEPHOOK_TOKEN',
    // nvm refuses to work with it.
    'npm_config_prefix',
  ]) {
    expect(made).not.toHaveProperty(name);
  }
});

test('finds the four tarballs, and says which one is missing', () => {
  const folder = mkdtempSync(join(tmpdir(), 'tarballs-'));
  for (const name of ['stephook', 'stephook-cli', 'stephook-sdk']) {
    writeFileSync(join(folder, `${name}-1.0.0.tgz`), '');
  }
  expect(() => tarballs(folder)).toThrow('one tarball of @stephook/protocol, and has 0');
  writeFileSync(join(folder, 'stephook-protocol-1.0.0.tgz'), '');
  expect(tarballs(folder).stephook).toBe(`file:${join(folder, 'stephook-1.0.0.tgz')}`);
});

test('puts versions side by side', () => {
  expect(median([3, 1, 2])).toBe(2);
  expect(median([4, 1, 2, 3])).toBe(2.5);
  const result = (stephook, minutes, passed, wrongTurns, costUsd) => ({
    ...{ stephook, agent: 'claude', with: 'mcp', model: 'm', passed, minutes, answers: 2 },
    tokens: { input: 1000, cacheRead: 98000, cacheWrite: 1000, output: 5000 },
    ...{ wrongTurns, costUsd },
  });
  const turn = { command: 'try', said: 'No.' };
  const text = table([
    result('0.7.0', 4, true, [turn, turn], 1),
    result('0.7.0', 6, false, [turn], 2),
    result('0.8.0', 2, true, []),
  ]);
  expect(text).toContain('| 0.7.0 | claude | mcp | m | 1 of 2 | 5 | 1.5 | 2 | 100k | 5k | $1.50 |');
  expect(text).toContain(
    '| 0.8.0 | claude | mcp | m | 1 of 1 | 2 | 0 | 2 | 100k | 5k | not given |',
  );
  expect(text).toContain('- 3× 0.7.0, `try`: No.');
});

test('approves only the browser commands for Codex, out of sight of the change', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'approve-'));
  mkdirSync(join(cwd, '.git/info'), { recursive: true });
  approveBrowser(cwd);
  expect(readFileSync(join(cwd, '.codex/rules/stephook.rules'), 'utf8')).toBe(
    'prefix_rule(pattern=["npx", "stephook", ["try", "look"]], decision="allow")\n',
  );
  expect(readFileSync(join(cwd, '.git/info/exclude'), 'utf8')).toContain('\n/.codex/\n');
});

test('knows an agent without npm from one that StepHook refused', () => {
  const missing = {
    command: 'npx stephook guide',
    output: 'zsh: command not found: npx',
    failed: true,
  };
  const worked = { command: 'npx stephook guide', output: 'Guide', failed: false };
  expect(lacksNpm([missing])).toBe(true);
  expect(lacksNpm([{ ...missing, output: '/bin/bash: line 1: npx: command not found' }])).toBe(
    true,
  );
  expect(lacksNpm([missing, worked])).toBe(false);
  expect(lacksNpm([{ ...missing, output: 'Unknown command.' }])).toBe(false);
});

test('does not take the example in the help for a refusal', () => {
  const help = 'A failure is { "ok": false, "error": { "code", "message" } }.';
  const refused = '{ "ok": false, "error": { "code": "no_browser", "message": "No browser." } }';
  const ours = (output) =>
    stephookCalls([{ command: 'npx stephook try --help | cat', output, failed: false }])[0].failed;
  expect(ours(help)).toBe(false);
  expect(ours(refused)).toBe(true);
  expect(ours(`${help}\n${refused}`)).toBe(true);
});

test('sees a try that reached the end, with other commands after it', () => {
  const line = (command, output, failed = false) => hasCompletedTry([{ command, output, failed }]);
  const several =
    'npx stephook try book-visit --confirm accept; npx stephook drafts show book-visit; git status';
  expect(line(several, 'It works. Show the developer what you made.\n{ "id": "book-visit" }')).toBe(
    true,
  );
  // What came after it failed. The try still reached the end.
  expect(line(several, `${COMPLETED}\nfatal: not a git repository`, true)).toBe(true);
  expect(line(several, '✖ The journey stopped.\n{ "id": "book-visit" }')).toBe(false);
  expect(line('npx stephook drafts show book-visit', COMPLETED)).toBe(false);
});

test('does not blame StepHook for a command that Claude Code never ran', () => {
  const run = (said) =>
    measure(
      readClaude([uses('1', 'Bash', { command: 'npx stephook try x' }), got('1', said, true)]),
    );
  expect(run('Command contains a quoted newline.')).toMatchObject({ blocked: 1, wrongTurns: [] });
  expect(run('Exit code 1\n✖ No drafts are saved yet.')).toMatchObject({
    blocked: 0,
    wrongTurns: [{ command: 'try', said: 'No drafts are saved yet.' }],
  });
});

test('knows what an agent put in the /tmp that all runs share', () => {
  const events = [
    uses('1', 'Write', { file_path: '/tmp/stephook-draft/journey.json', content: '' }),
    uses('2', 'Bash', {
      command: 'cat\n/private/tmp/a.json > /tmp/b; ls /tmp /var/tmp/c /tmp/../etc',
    }),
    got('2', 'made /tmp/not-by-the-agent'),
    { type: 'item.completed', item: { type: 'command_execution', command: "cat '/tmp/d.json'" } },
    { type: 'item.completed', item: { type: 'file_change', changes: [{ path: '/tmp/e.json' }] } },
    uses('3', 'Bash', { command: 'ls /tmp/claude-501/x' }),
  ];
  expect(namesInTmp(events)).toEqual(['stephook-draft', 'a.json', 'b', 'd.json', 'e.json']);
});
