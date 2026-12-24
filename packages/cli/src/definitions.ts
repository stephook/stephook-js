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
  /** What the flag does, as a sentence that ends in a full stop. */
  description: string;
}

/** The headings `stephook --help` lists the commands under, in order. */
export const GROUPS = ['Set up', 'Work locally', 'Account', 'Coding agents'] as const;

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
    summary: "Write a site's key into stephook.config.ts",
    usage: 'stephook link [site key] [--yes]',
    description:
      'Writes the key of one of your sites to `stephook.config.ts`, so the other commands know which site you mean. With one site it uses that one. With more, name it. If you are not signed in and no site is linked, it can start without an account: it makes a site that a person claims with [`claim`](#claim) within 72 hours. If that is not open right now, it signs you in instead. In CI it always needs a token.',
    arguments: [{ name: 'site key', description: 'The key of the site to link.' }],
    options: {
      yes: {
        type: 'boolean',
        short: 'y',
        description:
          'Write the key without asking, for scripts. If you are not signed in, start without an account.',
      },
    },
    touches: {
      reads: 'stephook.config.ts',
      writes:
        'stephook.config.ts, and for a site made without an account, its setup token in your keychain or a private file in your home folder',
      network: 'StepHook',
    },
  },
  claim: {
    group: 'Set up',
    summary: 'Print the link that claims a site made without an account',
    usage: 'stephook claim',
    description:
      'Prints a link for a site that `link` made without an account. A person opens it, signs in or signs up, sees everything the site holds, and claims it for their organization. The link works once, for an hour, and a new one ends the last. A site nobody claims is deleted 72 hours after it was made.',
    touches: {
      reads: 'stephook.config.ts, and the setup token `link` saved',
      writes: 'Nothing',
      network: 'StepHook',
    },
  },
  pull: {
    group: 'Work locally',
    summary: "Write the site's published journeys to .stephook/bundle.json",
    usage: 'stephook pull [--drafts]',
    description:
      "Writes the site's published journeys, catalogs, briefs and settings to `.stephook/bundle.json`. It is the only command that writes data from StepHook, and the files it writes are never committed.",
    options: {
      drafts: {
        type: 'boolean',
        description:
          'Pull the draft your product team is working on, instead of the published version.',
      },
    },
    touches: {
      reads: 'stephook.config.ts',
      writes: '.stephook/bundle.json, and a `.stephook/` line in .gitignore',
      network: 'StepHook',
    },
  },
  register: {
    group: 'Set up',
    summary: "Report the repository's marker keys to the linked site",
    usage: 'stephook register [--dry-run]',
    description:
      'Finds every `data-stephook-key` written in the files git tracks and reports the keys to your site as elements, so your product team can build journeys on them. It also reports the names of the variables your code sets with `stephook.setVariable`, never their values.',
    options: {
      'dry-run': {
        type: 'boolean',
        description: 'Print the keys it would report and report nothing.',
      },
    },
    touches: {
      reads: 'The files git tracks',
      writes: 'Nothing',
      network: 'StepHook, unless `--dry-run`',
    },
  },
  check: {
    group: 'Work locally',
    summary: 'Check the pulled journeys against the markers in your code',
    usage: 'stephook check [--file <path>] [--format text|json|sarif|prompt]',
    description:
      'Checks the pulled journeys against the markers in your code and fails when a live journey uses a marker your code lacks, or a variable it never sets. See the [rules](#check-rules) below.',
    options: {
      file: {
        type: 'string',
        value: 'path',
        description: 'Check this file instead of `.stephook/bundle.json`. No account is needed.',
      },
      format: {
        type: 'string',
        value: 'text|json|sarif|prompt',
        description: 'How to print the findings. The default is `text`.',
      },
    },
    touches: {
      reads: '.stephook/bundle.json and the files git tracks',
      writes: 'Nothing',
      network: 'None',
    },
  },
  dev: {
    group: 'Work locally',
    summary: 'Serve the pulled journeys and briefs on this machine',
    usage: 'stephook dev [--file <path>] [--port <number>] [--host <host>]',
    description:
      'Serves the pulled file on your own machine, so a page there can read it with the SDK in debug mode, and lists a link for each brief. Only pages on localhost can read it. Stop it with Ctrl+C.',
    options: {
      file: {
        type: 'string',
        value: 'path',
        description: 'Serve this file instead of `.stephook/bundle.json`.',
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
      reads: '.stephook/bundle.json',
      writes: 'Nothing',
      network: 'Listens on 127.0.0.1 only',
    },
  },
  brief: {
    group: 'Work locally',
    summary: 'Print a brief as the site serves it, or list the briefs',
    usage: 'stephook brief [slug] [--file <path>] [--host <host>] [--llms]',
    description:
      "Prints one brief exactly as your site serves it to an agent. Without a slug, it lists the briefs in the file, or with `--llms` the lines to keep in your site's llms.txt.",
    arguments: [{ name: 'slug', description: 'Which brief to print.' }],
    options: {
      file: {
        type: 'string',
        value: 'path',
        description: 'Read this file instead of `.stephook/bundle.json`.',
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
    },
    touches: {
      reads: '.stephook/bundle.json',
      writes: 'Nothing',
      network: 'None',
    },
  },
  doctor: {
    group: 'Set up',
    summary: 'Show what is set up, for you or an issue report',
    usage: 'stephook doctor [--url <site>]',
    description:
      'Shows what is set up on this machine, one line per thing, marked as fine, still to set up, or failed. It also warns when your source holds a placeholder site key, or a key other than the linked one. Outside a project, with no config file and no git repository, it leaves your source alone and says so. It never prints a token, so the output is safe to paste into an issue. It exits with 1 when something failed.',
    options: {
      url: {
        type: 'string',
        value: 'site',
        description:
          "Also read this site's robots.txt, and warn when it blocks your briefs from agents that follow it.",
      },
    },
    touches: {
      reads: 'stephook.config.ts and .stephook/bundle.json',
      writes: 'Nothing',
      network: 'Your site, with `--url`',
    },
  },
  mcp: {
    group: 'Coding agents',
    summary: 'Run a local MCP server for your coding agent',
    usage: 'stephook mcp',
    description:
      "Starts a local MCP server over stdin and stdout, so a coding agent can do StepHook's setup with you: sign in, link a site, register markers, save journeys and catalogs as drafts, pull them and check them. It runs the same code as the commands here. Nothing it does publishes: a person does that in the dashboard. Your agent starts it: see [the MCP server](/cli/mcp/).",
    touches: {
      reads: 'stephook.config.ts, .stephook/bundle.json and the files git tracks',
      writes:
        'stephook.config.ts and .stephook/bundle.json, only when your agent links a site or pulls the draft',
      network: 'StepHook',
    },
  },
  whoami: {
    group: 'Account',
    summary: 'Show who the CLI acts as',
    usage: 'stephook whoami',
    description:
      'Shows the organization and the credential the CLI acts with: your sign-in, or the token in `STEPHOOK_TOKEN`.',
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
      'It could not finish, or `check` found an error. The message says what to do. No stack is printed.',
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
