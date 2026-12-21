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

export interface CommandDefinition {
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
    summary: 'Install the SDK and write stephook.config.ts',
    usage: 'stephook init',
    description:
      'Installs the SDK with your package manager, writes `stephook.config.ts` if there is none, and prints the lines that start the SDK. It needs no account. At a terminal it asks one thing, your framework, and only when `package.json` names none it knows; in a script it asks nothing. Run it again and it keeps what is already set up. With no `package.json`, it prints the script tag instead.',
    touches: {
      reads: 'package.json and the lock file',
      writes: 'stephook.config.ts, and the SDK in your dependencies if it is missing',
      network: 'Only what your package manager does to install',
    },
  },
  login: {
    summary: 'Sign in or sign up in your browser, and add your first site',
    usage: 'stephook login',
    description:
      'Opens your browser to sign in or sign up, then saves a token on this machine. If your organization has no site yet, it adds one. In CI, set `STEPHOOK_TOKEN` instead.',
    touches: {
      reads: 'Nothing in your project',
      writes: 'A token in your keychain, or a private file in your home folder',
      network: 'StepHook',
    },
  },
  link: {
    summary: "Write a site's key into stephook.config.ts",
    usage: 'stephook link [site key] [--yes]',
    description:
      'Writes the key of one of your sites to `stephook.config.ts`, so the other commands know which site you mean. With one site it uses that one. With more, name it.',
    arguments: [{ name: 'site key', description: 'The key of the site to link.' }],
    options: {
      yes: {
        type: 'boolean',
        short: 'y',
        description: 'Write the key without asking, for scripts.',
      },
    },
    touches: {
      reads: 'stephook.config.ts',
      writes: 'stephook.config.ts',
      network: 'StepHook',
    },
  },
  pull: {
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
    summary: "Report the repository's marker keys to the linked site",
    usage: 'stephook register [--dry-run]',
    description:
      'Finds every `data-stephook-key` written in the files git tracks and reports the keys to your site as elements, so your product team can build journeys on them.',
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
    summary: 'Check the pulled journeys against the markers in your code',
    usage: 'stephook check [--file <path>] [--format text|json|sarif|prompt]',
    description:
      'Checks the pulled journeys against the markers in your code and fails when a live journey uses a marker your code lacks. See the [rules](#check-rules) below.',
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
    summary: 'Show what is set up, for you or an issue report',
    usage: 'stephook doctor [--url <site>]',
    description:
      'Shows what is set up on this machine, one line per thing, marked as fine, worth a look, or failed. It never prints a token, so the output is safe to paste into an issue. It exits with 1 when something failed.',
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
      network: 'StepHook, and your site with `--url`',
    },
  },
  mcp: {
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
  logout: {
    summary: 'Remove the token that login saved on this machine',
    usage: 'stephook logout',
    description:
      'Removes the token that `login` saved on this machine. It leaves `STEPHOOK_TOKEN` alone, because that is set outside the CLI.',
    touches: {
      reads: 'Nothing in your project',
      writes: 'Removes the saved token',
      network: 'None',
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
] as const;
