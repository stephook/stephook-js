// Reads what an agent did from the events it prints, and measures it. Claude Code and Codex print
// different events, so each has a reader that turns them into the same list of calls.

/**
 * @typedef {object} Call One tool call of the agent.
 * @property {string} [command] The shell command, when it was one.
 * @property {string} [mcp] The StepHook MCP tool, when it was one.
 * @property {string} output What came back, as text.
 * @property {boolean} failed Whether the agent was told that it failed.
 * @property {boolean} [blocked] Whether it never ran, because this test didn't allow it.
 */

/** What Claude Code answers when nobody is there to allow a tool. */
const BLOCKED = /requires? approval|haven't granted|Permission to use .* denied/;

/** How Claude Code starts the output of a command that ran and failed. Without it, none ran. */
const RAN = /^(?:Exit code \d+|Command timed out)/;

const textOf = (content) =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part) => part.text ?? '').join('\n')
      : '';

/** @returns {{ calls: Call[], tokens: object, costUsd?: number, model?: string }} */
export function readClaude(events) {
  const calls = new Map();
  let model;
  let last;
  for (const event of events) {
    if (event.type === 'system' && event.subtype === 'init') model ??= event.model;
    if (event.type === 'result') last = event;
    for (const part of Array.isArray(event.message?.content) ? event.message.content : []) {
      if (part.type === 'tool_use') {
        const mcp = part.name.match(/^mcp__stephook__(.+)/)?.[1];
        calls.set(part.id, {
          ...(part.name === 'Bash' ? { command: String(part.input?.command ?? '') } : {}),
          ...(mcp ? { mcp } : {}),
          output: '',
          failed: false,
        });
      } else if (part.type === 'tool_result' && calls.has(part.tool_use_id)) {
        const call = calls.get(part.tool_use_id);
        call.output = textOf(part.content);
        call.failed = part.is_error === true;
        const never = call.command !== undefined && !RAN.test(call.output.trim());
        if (call.failed && (never || BLOCKED.test(call.output))) call.blocked = true;
      }
    }
  }
  // One process holds the whole conversation, so its last result has the totals.
  const tokens = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
  for (const used of Object.values(last?.modelUsage ?? {})) {
    tokens.input += used.inputTokens ?? 0;
    tokens.cacheRead += used.cacheReadInputTokens ?? 0;
    tokens.cacheWrite += used.cacheCreationInputTokens ?? 0;
    tokens.output += used.outputTokens ?? 0;
  }
  return {
    calls: [...calls.values()],
    tokens,
    ...(last?.total_cost_usd === undefined ? {} : { costUsd: last.total_cost_usd }),
    ...(model ? { model } : {}),
  };
}

/** Codex reports tokens and no price, so a run of it has no `costUsd`. */
export function readCodex(events) {
  const calls = [];
  // Each answer resumes the conversation, and Codex then counts all of it again: the last is the total.
  const used = events.findLast(({ type }) => type === 'turn.completed')?.usage;
  const cached = used?.cached_input_tokens ?? 0;
  const tokens = {
    // Codex counts cached tokens as input too.
    input: (used?.input_tokens ?? 0) - cached,
    cacheRead: cached,
    cacheWrite: used?.cache_write_input_tokens ?? 0,
    output: used?.output_tokens ?? 0,
  };
  for (const { type, item } of events) {
    if (type !== 'item.completed') continue;
    if (item.type === 'command_execution') {
      calls.push({
        command: item.command,
        output: item.aggregated_output ?? '',
        failed: item.status === 'failed' || (item.exit_code ?? 0) !== 0,
      });
    } else if (item.type === 'mcp_tool_call') {
      const output = item.error?.message ?? textOf(item.result?.content);
      calls.push({
        ...(item.server === 'stephook' ? { mcp: item.tool } : {}),
        output,
        failed: item.status === 'failed' || isRefusal(output),
      });
    } else if (item.type === 'file_change') {
      calls.push({ output: '', failed: item.status === 'failed' });
    }
  }
  return { calls, tokens };
}

/** What each MCP tool is called on the command line, where the two differ. */
const COMMAND_OF = {
  save_draft: 'drafts save',
  read_draft: 'drafts show',
  setup_guide: 'guide',
  create_site: 'sites add',
  pull_drafts: 'pull',
};

const COMMAND =
  /(?:^|[\s;&|(`'"/])stephook(?:@[\w.^~-]+)?\s+(drafts\s+(?:show|save|remove|clear|list|adopt)|[a-z]+)/g;

/**
 * An answer in which StepHook says no, although the shell hid the exit code, as a pipe does. The
 * help shows what a failure looks like, with `"code"` and no value after it: that is not one.
 */
const isRefusal = (output) =>
  /"(?:ok|saved)":\s*false(?!,\s*"error":\s*\{\s*"code"\s*,)/.test(output) || /^✖/m.test(output);

/** The first thing a refusal says, on one line. */
export function reasonOf(output) {
  const said =
    output.match(/"issues":\s*\[[^\]]*?"message":\s*"((?:[^"\\]|\\.)*)"/)?.[1] ??
    output.match(/"message":\s*"((?:[^"\\]|\\.)*)"/)?.[1] ??
    output.match(/^\s*✖\s*(.+)/m)?.[1] ??
    output.split('\n').find((line) => line.trim() && !/^Exit code \d+$/.test(line.trim())) ??
    '';
  return said.replaceAll('\\"', '"').trim().slice(0, 300);
}

/** The calls to StepHook, by either way in, as the command each one stands for. */
export function stephookCalls(calls) {
  return calls.flatMap(({ command, mcp, output, failed }) => {
    if (mcp) return [{ name: COMMAND_OF[mcp] ?? mcp, output, failed: failed || isRefusal(output) }];
    const names = [...(command ?? '').matchAll(COMMAND)].map(([, name]) =>
      name.replace(/\s+/, ' '),
    );
    // A command line that ran several says once how it went. That is about the last.
    return names.map((name, index) => ({
      name,
      output: index === names.length - 1 ? output : '',
      failed:
        index === names.length - 1 &&
        // `dev` runs until it is stopped, which is no failure.
        name !== 'dev' &&
        (failed || isRefusal(output)),
    }));
  });
}

/**
 * Whether the agent saw a journey reach its end, by its own `try`. It reads the whole output of the
 * line: agents run `try` with other commands after it, and only `try` says this.
 */
export const hasCompletedTry = (calls) =>
  calls.some(
    (call) =>
      stephookCalls([call]).some(({ name }) => name === 'try') &&
      (/"path":\s*"completed"/.test(call.output) ||
        call.output.includes('It works. Show the developer')),
  );

/** Whether the agent's own shell had no npm: then it could not reach StepHook at all. */
export const lacksNpm = (calls) =>
  calls.some(({ output }) =>
    /np[mx]: (?:command )?not found|command not found: np[mx]/.test(output),
  ) && !stephookCalls(calls).some(({ failed }) => !failed);

/**
 * The names right under /tmp that the agent wrote in its commands and edits. All runs share that
 * folder, so what one leaves there can mislead the next.
 */
export function namesInTmp(events) {
  const inputs = events.flatMap((event) => [
    ...(Array.isArray(event.message?.content) ? event.message.content : [])
      .filter(({ type }) => type === 'tool_use')
      .map(({ input }) => input),
    ...(event.type === 'item.completed' ? [event.item.command, event.item.changes] : []),
  ]);
  // A line break is two characters in JSON, and the second would look like part of the path.
  const text = JSON.stringify(inputs).replaceAll(/\\[nrt]/g, ' ');
  const found = text.matchAll(/(?<![\w.-])(?:\/private)?\/tmp\/([A-Za-z0-9_][\w.-]*)/g);
  // The agents keep files of their own there.
  return [...new Set([...found].map(([, name]) => name))].filter(
    (name) => !/^(?:claude|codex)/i.test(name),
  );
}

/** The numbers of a run that come from its transcript. */
export function measure({ calls, tokens, costUsd, model }) {
  // A command that this test blocked says nothing about StepHook.
  const ran = calls.filter(({ blocked }) => !blocked);
  const ours = stephookCalls(ran);
  const wrongTurns = ours
    .filter(({ failed }) => failed)
    .map(({ name, output }) => ({ command: name, said: reasonOf(output) }));
  return {
    ...(model ? { model } : {}),
    toolCalls: calls.length,
    stephookCalls: ours.length,
    wrongTurns,
    otherFailures: ran.filter((call) => call.failed && stephookCalls([call]).length === 0).length,
    blocked: calls.length - ran.length,
    tokens,
    ...(costUsd === undefined ? {} : { costUsd: Math.round(costUsd * 10000) / 10000 }),
  };
}

/** Takes keys out of a text before it is written to disk. */
export function redact(text, env = process.env) {
  let clean = text;
  for (const [name, value] of Object.entries(env)) {
    if (/KEY|TOKEN|SECRET|PASSWORD/.test(name) && value && value.length >= 12) {
      clean = clean.replaceAll(value, `[${name}]`);
    }
  }
  return clean;
}
