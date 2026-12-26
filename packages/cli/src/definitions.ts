/**
 * What each command is, in words. `main.ts` adds the code that runs it, `stephook --help` prints
 * the summaries, and the CLI reference in the docs is generated from this file, so a flag added
 * here shows up there. Every flag needs a `description`, and a test fails without one.
 */

export interface OptionDefinition {
  type: 'boolean' | 'string';
  short?: string;
  /** What a value looks like, for a flag that takes one. */
  value?: string;
  /** Whether the flag may be given more than once. */
  multiple?: boolean;
  /** What the flag does, as a sentence that ends in a full stop. */
  description: string;
}

/** The headings `stephook --help` lists the commands under, in order. */
export const GROUPS = ['Set up', 'Journeys', 'Account', 'Coding agents'] as const;

export interface CommandDefinition {
  /** Which heading of `stephook --help` the command is listed under. */
  group: (typeof GROUPS)[number];
  summary: string;
  usage: string;
  /** What the command does, for the reference page. One or two paragraphs. */
  description: string;
  /** Arguments that are not flags, in the order they are written. */
  arguments?: { name: string; description: string }[];
  options?: Record<string, OptionDefinition>;
  /** What the command reads, writes and calls. */
  touches: { reads: string; writes: string; network: string };
}

const JSON_FLAG = {
  type: 'boolean',
  description:
    'Print the answer as JSON, for a script or a coding agent. A failure is `{ "ok": false, "error": { "code", "message" } }`.',
} as const satisfies OptionDefinition;

const DATA_FOLDER = "the project's folder in your home folder";

export const DEFINITIONS = {
  init: {
    group: 'Set up',
    summary: 'Install the SDK and write stephook.config.ts',
    usage: 'stephook init',
    description:
      'Installs the SDK with your package manager, writes `stephook.config.ts` if there is none, and prints the lines that start the SDK. It needs no account and asks nothing. Run it again and it keeps what is already set up. With no `package.json`, it prints the script tag instead.',
    touches: {
      reads: 'package.json and the lock file',
      writes: 'stephook.config.ts, and the SDK in your dependencies if it is missing',
      network: 'Only what your package manager does to install',
    },
  },
  login: {
    group: 'Set up',
    summary: 'Sign in or sign up in your browser, and add your first site',
    usage: 'stephook login [--name <site name>] [--host <host>]',
    description:
      'Opens your browser to sign in or sign up, then saves a token on this machine. If your organization has no site yet, it adds one: it asks for its name and host, or takes them from `--name` and `--host`. In CI, set `STEPHOOK_TOKEN` instead.',
    options: {
      name: {
        type: 'string',
        value: 'site name',
        description:
          "The name of your first site, if your organization has none yet. The default is the project folder's name.",
      },
      host: {
        type: 'string',
        value: 'host',
        description:
          'The host your first site runs on, such as `example.com`. You can add it later in the dashboard.',
      },
    },
    touches: {
      reads: 'Nothing in your project',
      writes: 'A token in your keychain, or a private file in your home folder',
      network: 'StepHook',
    },
  },
  link: {
    group: 'Set up',
    summary: 'Link a site, and upload the drafts kept on this machine',
    usage: 'stephook link [site key] [--yes] [--json]',
    description:
      'Writes the key of one of your sites to `stephook.config.ts`, so the other commands know which site you mean. With one site it uses that one. With more, name it. If drafts are kept on this machine, it uploads them to the site as well, switched off, with your marker keys, and then removes them here. It asks once before it does either, and it never replaces something the site already has.',
    arguments: [{ name: 'site key', description: 'The key of the site to link.' }],
    options: {
      yes: {
        type: 'boolean',
        short: 'y',
        description: 'Write the key and upload the drafts without asking, for scripts.',
      },
      json: JSON_FLAG,
    },
    touches: {
      reads: 'stephook.config.ts, your local drafts and the files git tracks',
      writes: `stephook.config.ts, and ${DATA_FOLDER}`,
      network: 'StepHook',
    },
  },
  sites: {
    group: 'Set up',
    summary: 'List your sites, or add one',
    usage: 'stephook sites [add] [--name <site name>] [--host <host>] [--json]',
    description:
      'Lists the sites you can see, with the site key of each environment. `stephook sites add --name <site name>` adds one, which only an admin can do.',
    arguments: [{ name: 'action', description: '`add`, or nothing to list the sites.' }],
    options: {
      name: {
        type: 'string',
        value: 'site name',
        description: 'What your team calls the new site.',
      },
      host: {
        type: 'string',
        value: 'host',
        description:
          'The host the new site runs on, such as `example.com`. You can add it later in the dashboard.',
      },
      json: JSON_FLAG,
    },
    touches: { reads: 'stephook.config.ts', writes: 'Nothing', network: 'StepHook' },
  },
  drafts: {
    group: 'Journeys',
    summary: 'List, read, save and remove draft journeys and catalogs',
    usage:
      'stephook drafts [show|save|remove|clear|adopt] [id, file or name] [--kind journey|catalog] [--yes] [--json]',
    description:
      'Works with draft journeys and catalogs. With no site linked they are kept on this machine, outside your repository, and need no account. With a site linked, `list`, `show` and `save` work with the drafts in StepHook. `save` checks the document first and says what is wrong with it. `show` reads a journey out in plain sentences, and with `--json` prints the document, ready to change and save again.',
    arguments: [
      {
        name: 'action',
        description:
          '`list` (the default), `show`, `save`, `remove`, `clear` to remove them all, or `adopt` to take over the drafts of a folder you moved.',
      },
      {
        name: 'id, file or name',
        description:
          'The id to show or remove, the JSON file to save (`-` reads standard input), or the name to adopt, from the list.',
      },
    ],
    options: {
      kind: {
        type: 'string',
        value: 'journey|catalog',
        description: 'Which kind you mean. Needed only when both have the same id.',
      },
      yes: {
        type: 'boolean',
        short: 'y',
        description: 'Remove every draft without asking, with `clear`.',
      },
      json: JSON_FLAG,
    },
    touches: {
      reads: `stephook.config.ts, ${DATA_FOLDER} and the files git tracks`,
      writes: DATA_FOLDER,
      network: 'StepHook, once a site is linked',
    },
  },
  look: {
    group: 'Journeys',
    summary: 'See what is marked on your running page, and what can start there',
    usage: 'stephook look [address] [--json]',
    description:
      'Opens a page of your app on localhost in a browser with no window, and lists every `data-stephook` on it: the element, whether a visitor could use it now, which kinds of step fit it and what it offers to choose from. It also says which of your journeys can start there, and which of their steps have nothing to use yet. It presses nothing, and never prints what a field holds. It uses the Playwright in your project, and works before the SDK is on the page.',
    arguments: [
      {
        name: 'address',
        description:
          'The page, such as `http://localhost:3000/visit`. Once the address of your app is remembered, a path such as `/visit` is enough. The default is `/`.',
      },
    ],
    options: { json: JSON_FLAG },
    touches: {
      reads: `stephook.config.ts and ${DATA_FOLDER}`,
      writes: `The address of your app, in ${DATA_FOLDER}`,
      network: 'Your page on localhost, and what it loads',
    },
  },
  try: {
    group: 'Journeys',
    summary: 'Run a journey on your own page, in a browser',
    usage:
      'stephook try [journey] [--all] [--url <address>] [--value <name=value>] [--confirm accept|decline] [--json]',
    description:
      'Opens your page on localhost in a browser with no window, runs one journey on it the way an agent would, and says which steps worked and what stopped it. When a step failed, it also lists what was marked on the page at that moment. It stops at the first confirmation, because that is for the visitor. It uses the Playwright in your project, and needs no `stephook dev`.',
    arguments: [
      { name: 'journey', description: 'The id of the journey. Not needed when there is only one.' },
    ],
    options: {
      all: {
        type: 'boolean',
        description:
          'Run every journey, with the examples in their schemas. They run side by side, or one at a time with `--confirm accept`.',
      },
      url: {
        type: 'string',
        value: 'address',
        description:
          'Where your app runs, such as `http://localhost:3000`. It is remembered for the next time. With a path, that page is opened instead of the one the journey starts on.',
      },
      value: {
        type: 'string',
        value: 'name=value',
        multiple: true,
        description:
          'A value for one of the arguments. Repeat it for more. The others take an example from their schema.',
      },
      confirm: {
        type: 'string',
        value: 'accept|decline',
        description:
          'Press the page’s own control at each confirmation, to say yes or no. This does what a visitor’s press does, so use test data.',
      },
      json: JSON_FLAG,
    },
    touches: {
      reads: `stephook.config.ts, ${DATA_FOLDER} and the files git tracks`,
      writes: `The address you passed, in ${DATA_FOLDER}`,
      network: 'Your page on localhost, and what it loads',
    },
  },
  pull: {
    group: 'Journeys',
    summary: "Copy the linked site's published journeys to this machine",
    usage: 'stephook pull [--drafts] [--out <file>] [--json]',
    description:
      "Copies the site's published journeys, catalogs, briefs and settings to this machine, for `check`, `dev`, `try` and your tests. The copy is kept in your home folder, outside your repository, and every other command finds it there.",
    options: {
      out: {
        type: 'string',
        value: 'file',
        description:
          'Write the copy to this file instead. The other commands then need `--file` to read it.',
      },
      json: JSON_FLAG,
      drafts: {
        type: 'boolean',
        description:
          'Pull the draft your product team is working on, instead of the published version.',
      },
    },
    touches: {
      reads: 'stephook.config.ts',
      writes: `${DATA_FOLDER}, or the file you name`,
      network: 'StepHook',
    },
  },
  register: {
    group: 'Set up',
    summary: "Report the repository's marker keys to the linked site",
    usage: 'stephook register [--dry-run] [--json]',
    description:
      'Finds every `data-stephook` written in the files git tracks and reports the keys to your site as elements, so your product team can build journeys on them. It also reports the names of the variables your code sets with `stephook.setVariable`, never their values.',
    options: {
      'dry-run': {
        type: 'boolean',
        description: 'Print the keys it would report and report nothing.',
      },
      json: JSON_FLAG,
    },
    touches: {
      reads: 'The files git tracks',
      writes: 'Nothing',
      network: 'StepHook, unless `--dry-run`',
    },
  },
  check: {
    group: 'Journeys',
    summary: 'Check the journeys against the markers in your code',
    usage: 'stephook check [--file <path>] [--format text|json|sarif|prompt] [--json]',
    description:
      'Checks your local drafts, or the journeys you pulled, against the markers in your code, and fails when a live journey uses a marker your code lacks, or a variable it never sets. See the [rules](#check-rules) below.',
    options: {
      file: {
        type: 'string',
        value: 'path',
        description: 'Check this file instead.',
      },
      format: {
        type: 'string',
        value: 'text|json|sarif|prompt',
        description: 'How to print the findings. The default is `text`.',
      },
      json: { type: 'boolean', description: 'The same as `--format json`.' },
    },
    touches: {
      reads: `stephook.config.ts, ${DATA_FOLDER} and the files git tracks`,
      writes: 'Nothing',
      network: 'None',
    },
  },
  dev: {
    group: 'Journeys',
    summary: 'Let your page on localhost run the drafts',
    usage: 'stephook dev [--file <path>] [--port <number>] [--host <host>]',
    description:
      'Serves your local drafts, or what you pulled, to pages on localhost, where the SDK finds them by itself, and lists a link for each brief. Start it before there is any draft if you like: a page shows each one as soon as it is saved and the page is loaded again. Only pages on localhost can read it. Stop it with Ctrl+C.',
    options: {
      file: {
        type: 'string',
        value: 'path',
        description: 'Serve this file instead.',
      },
      port: {
        type: 'string',
        value: 'number',
        description: 'The port to listen on. The default is 4319.',
      },
      host: {
        type: 'string',
        value: 'host',
        description:
          "The host and port your site runs on, such as `localhost:5173`. The briefs' links go there. The default is the first allowed host.",
      },
    },
    touches: {
      reads: `stephook.config.ts and ${DATA_FOLDER}`,
      writes: 'Nothing',
      network: 'Listens on 127.0.0.1 only',
    },
  },
  brief: {
    group: 'Journeys',
    summary: 'Print a brief as the site serves it, or list the briefs',
    usage: 'stephook brief [slug] [--file <path>] [--host <host>] [--llms] [--json]',
    description:
      "Prints one brief exactly as your site serves it to an agent. Without a slug, it lists the briefs in the file, or with `--llms` the lines to keep in your site's llms.txt.",
    arguments: [{ name: 'slug', description: 'Which brief to print.' }],
    options: {
      file: {
        type: 'string',
        value: 'path',
        description: 'Read this file instead.',
      },
      host: {
        type: 'string',
        value: 'host',
        description:
          "The host and port your site runs on, such as `localhost:5173`. The briefs' links go there. The default is the first allowed host.",
      },
      llms: {
        type: 'boolean',
        description:
          'Print a line for each brief the site serves, to add to your llms.txt by hand. `stephook check` says when the file and the briefs differ.',
      },
      json: JSON_FLAG,
    },
    touches: {
      reads: `stephook.config.ts and ${DATA_FOLDER}`,
      writes: 'Nothing',
      network: 'None',
    },
  },
  doctor: {
    group: 'Set up',
    summary: 'Show what is set up, for you or an issue report',
    usage: 'stephook doctor [--url <site>] [--json]',
    description:
      'Shows what is set up on this machine, one line per thing, marked as fine, still to set up, or failed. It also warns when your source holds a placeholder site key, or a key other than the linked one. Outside a project, with no config file and no git repository, it leaves your source alone and says so. It never prints a token, so the output is safe to paste into an issue. It exits with 1 when something failed.',
    options: {
      url: {
        type: 'string',
        value: 'site',
        description:
          "Also read this site's robots.txt and the page's Content-Security-Policy, and warn when they block your briefs or StepHook.",
      },
      json: {
        type: 'boolean',
        description:
          'Print the checks as a JSON array of `{ "status", "message" }` objects, for scripts and issue reports, with no colour and nothing else on stdout.',
      },
    },
    touches: {
      reads: `stephook.config.ts, ${DATA_FOLDER} and the files git tracks`,
      writes: 'Nothing',
      network: 'Your site, with `--url`',
    },
  },
  guide: {
    group: 'Coding agents',
    summary: 'Print the steps for setting StepHook up, for your agent to follow',
    usage: 'stephook guide [--json]',
    description:
      'Prints the guided setup: what a coding agent does, step by step and with you, from the markers in your source to journeys that run on your page. Ask your agent to run `npx stephook@latest guide` and follow it. It needs no account.',
    options: { json: JSON_FLAG },
    touches: { reads: 'Nothing', writes: 'Nothing', network: 'None' },
  },
  context: {
    group: 'Coding agents',
    summary: 'Print the journey format, the marker rules and what there is, as JSON',
    usage: 'stephook context [--json]',
    description:
      'Prints what a coding agent needs before it writes a journey: the format with an example, the marker rules, the keys in your source, and the journeys and catalogs there are. With no site linked it needs no account. The answer is always JSON.',
    options: {
      json: {
        type: 'boolean',
        description: 'The answer is JSON with or without it, as it is for every command with it.',
      },
    },
    touches: {
      reads: `stephook.config.ts, ${DATA_FOLDER} and the files git tracks`,
      writes: 'Nothing',
      network: 'StepHook, once a site is linked',
    },
  },
  mcp: {
    group: 'Coding agents',
    summary: 'Run a local MCP server for your coding agent',
    usage: 'stephook mcp',
    description:
      "Starts a local MCP server over stdin and stdout, for a coding agent that prefers tools to commands. Each tool runs one of the commands here and gives the same answer as it does with `--json`, so nothing can be done through a tool that you can't do in the terminal. Nothing it does publishes: a person does that in the dashboard. Your agent starts it: see [the MCP server](/cli/mcp/).",
    touches: {
      reads: `stephook.config.ts, ${DATA_FOLDER} and the files git tracks`,
      writes: `${DATA_FOLDER}, and stephook.config.ts when your agent links a site`,
      network: 'StepHook, once your agent signs in or a site is linked',
    },
  },
  whoami: {
    group: 'Account',
    summary: 'Show who the CLI acts as',
    usage: 'stephook whoami [--json]',
    description:
      'Shows the organization and the credential the CLI acts with: your sign-in, or the token in `STEPHOOK_TOKEN`.',
    options: { json: JSON_FLAG },
    touches: {
      reads: 'Nothing in your project',
      writes: 'Nothing',
      network: 'StepHook',
    },
  },
  telemetry: {
    group: 'Account',
    summary: 'See or change whether the CLI sends anonymous usage data',
    usage: 'stephook telemetry [status|enable|disable]',
    description:
      'The CLI sends anonymous usage data: the command, the names of the flags used, how long it took, how it ended, and the CLI, Node and OS versions. Never paths, code, site keys, tokens or flag values. `status` says whether it is on and why, `disable` turns it off on this machine and `enable` turns it back on. It is off in CI, and `STEPHOOK_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1` turn it off anywhere. See [telemetry](https://docs.stephook.com/cli/telemetry/).',
    arguments: [{ name: 'action', description: '`status` (the default), `enable` or `disable`.' }],
    touches: {
      reads: 'Your telemetry choice, in telemetry.json in your home folder',
      writes: 'telemetry.json in your home folder, for `enable` and `disable`',
      network: 'Nothing',
    },
  },
  logout: {
    group: 'Account',
    summary: 'Cancel the token that login saved, and remove it',
    usage: 'stephook logout',
    description:
      'Cancels the token that `login` saved, so it stops working, and removes it from this machine. If StepHook cannot be reached, it still removes the token here, says that the token was not cancelled and exits with 1. It leaves `STEPHOOK_TOKEN` alone, because that is set outside the CLI.',
    touches: {
      reads: 'Nothing in your project',
      writes: 'Removes the saved token',
      network: 'StepHook',
    },
  },
} as const satisfies Record<string, CommandDefinition>;

export type CommandName = keyof typeof DEFINITIONS;

/** What a command's exit code says. */
export const EXIT_CODES = [
  { code: 0, meaning: 'It did what you asked.' },
  {
    code: 1,
    meaning:
      'It could not finish, `check` found an error, a draft was not valid, or `try` did not reach the goal. The message says what to do. No stack is printed.',
  },
  { code: 2, meaning: 'The command line was wrong: an unknown command or flag, or a bad value.' },
] as const;

/** The variables the CLI reads. */
export const ENVIRONMENT = [
  {
    name: 'STEPHOOK_TOKEN',
    description:
      'A token from the dashboard. It wins over a saved sign-in, and it is how CI signs in.',
  },
  {
    name: 'STEPHOOK_API_URL',
    description:
      'Use another StepHook address, such as staging. It must be https, except on localhost.',
  },
  {
    name: 'STEPHOOK_DATA_DIR',
    description:
      'Keep local drafts and pulled files in this folder. The default is `stephook` in `XDG_DATA_HOME`, or `~/.local/share/stephook`, or `%LOCALAPPDATA%\\stephook` on Windows.',
  },
  {
    name: 'STEPHOOK_TELEMETRY_DISABLED',
    description:
      'Set to `1` to send no anonymous usage data. In CI, where it is off, set it to `0` to send it.',
  },
  {
    name: 'DO_NOT_TRACK',
    description:
      'Set to `1` to send no anonymous usage data, as with `STEPHOOK_TELEMETRY_DISABLED=1`.',
  },
] as const;
