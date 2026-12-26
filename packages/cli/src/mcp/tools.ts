import type { CommandName } from '../definitions';

/** How a tool's argument is written on the command line. */
type Written =
  /** The command's next plain argument. */
  | 'argument'
  /** Standard input, as JSON. */
  | 'stdin'
  /** A flag, with its value unless the value is `true`. */
  | `--${string}`
  /** A flag repeated for each `name=value`. */
  | { each: `--${string}` };

interface ToolCommand {
  /** The command the tool runs, and what always follows it. */
  command: readonly [CommandName, ...string[]];
  args?: Record<string, Written>;
}

/**
 * Every MCP tool, as the command it stands for. The MCP server is a strict part of the CLI: a tool
 * can do nothing that a command can't, so a new one starts as a command. A test compares the
 * answers of the two.
 */
export const TOOLS = {
  login: { command: ['login'] },
  whoami: { command: ['whoami'] },
  sites: { command: ['sites'] },
  create_site: { command: ['sites', 'add'], args: { name: '--name', host: '--host' } },
  link: { command: ['link'], args: { siteKey: 'argument', confirmed: '--yes' } },
  context: { command: ['context'] },
  register: { command: ['register'], args: { dryRun: '--dry-run' } },
  save_draft: {
    command: ['drafts', 'save', '-'],
    args: { kind: '--kind', document: 'stdin' },
  },
  drafts: { command: ['drafts'] },
  read_draft: { command: ['drafts', 'show'], args: { id: 'argument', kind: '--kind' } },
  pull_drafts: { command: ['pull', '--drafts'] },
  check: { command: ['check'], args: { file: '--file' } },
  look: { command: ['look'], args: { address: 'argument' } },
  try: {
    command: ['try'],
    args: {
      journey: 'argument',
      all: '--all',
      url: '--url',
      values: { each: '--value' },
      confirm: '--confirm',
    },
  },
  llms_txt: { command: ['brief', '--llms'], args: { file: '--file', host: '--host' } },
  setup_guide: { command: ['guide'] },
} as const satisfies Record<string, ToolCommand>;

export type ToolName = keyof typeof TOOLS;

/** The command line that a tool call stands for, and what goes to its standard input. */
export function argvOf(
  name: ToolName,
  args: Record<string, unknown> = {},
): { argv: string[]; stdin?: string } {
  const { command, args: written = {} }: ToolCommand = TOOLS[name];
  const flags: string[] = [];
  const plain: string[] = [];
  let stdin: string | undefined;
  for (const [key, value] of Object.entries(args)) {
    const how = written[key];
    if (value === undefined || value === false || how === undefined) continue;
    if (how === 'stdin') stdin = JSON.stringify(value);
    else if (how === 'argument') plain.push(String(value));
    else if (typeof how === 'object') {
      for (const [field, each] of Object.entries(value as Record<string, unknown>)) {
        flags.push(`${how.each}=${field}=${String(each)}`);
      }
    } else flags.push(value === true ? how : `${how}=${String(value)}`);
  }
  // After `--`, an argument that starts with a dash is still an argument.
  const argv = [...command, '--json', ...flags, ...(plain.length > 0 ? ['--', ...plain] : [])];
  return { argv, ...(stdin === undefined ? {} : { stdin }) };
}
