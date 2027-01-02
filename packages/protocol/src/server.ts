/**
 * What StepHook keeps of a company's own tools, which `stephook.wrap` wraps, and what passes between
 * it and the company's server. The words of a server's tools are never in the site bundle, which is
 * public. Those of a page's tools are in it, because a page can keep nothing to itself.
 */

import type { PromptInCode, PromptWords } from './prompt';

/** The words published for one of a company's own tools. */
export interface ToolWords {
  /** The tool's name in the company's code. StepHook never changes it. */
  name: string;
  /** What a model reads in place of the description in the code. */
  description: string;
}

/**
 * The words published for the tools that run on a site's servers. It is signed as a site bundle is,
 * and sent only to whoever holds the environment's server key.
 */
export interface ServerBundle {
  /** Tells it from a site bundle, so neither can be served in place of the other. */
  for: 'server';
  /** The site key, the environment and the release, as in the site bundle of the same release. */
  site: string;
  environment: string;
  version: number;
  configHash: string;
  publishedAt: string;
  /** A server takes no file past this time. */
  expiresAt: string;
  /** Only the tools with words of their own. Any other keeps the description in its code. */
  tools: ToolWords[];
  /** The prompts managed in StepHook. Absent when there are none. */
  prompts?: PromptWords[];
  /**
   * The site is switched off. `tools` is then empty, and a prompt counts only for code that has no
   * text of its own.
   */
  off?: true;
}

/** What a server says when it asks for its words. */
export interface ServerSync {
  /** The release it has. StepHook answers `204` when there is no newer one. */
  version?: number;
  /** The names of the tools it wraps. Names only: never a description, a schema or a value. */
  tools?: string[];
  /** The prompts it asks for. */
  prompts?: PromptInCode[];
}

/** The most bytes of JSON in one `ServerSync`. Texts that don't fit together go one after the other. */
export const SERVER_SYNC_MAX_BYTES = 128 * 1024;

/** The header that carries an environment's server key. */
export const SERVER_KEY_HEADER = 'StepHook-Server-Key';

/** A server key: its own prefix, the site key it is for, and 32 random bytes in base64url. */
export const serverKeyPattern = /^shk_([A-Za-z0-9_-]{1,128})_([A-Za-z0-9_-]{43})$/;

/** The site key inside a server key. It is public: only the rest is secret. */
export const siteOfServerKey = (key: string): string | undefined => serverKeyPattern.exec(key)?.[1];

/**
 * The name of a company's own tool. Wider than a journey's, because the company chose it: what the
 * Model Context Protocol allows, which every model provider's rule fits in.
 */
export const wrappedToolNamePattern = /^[A-Za-z0-9_.-]{1,128}$/;

/** The longest description of a wrapped tool. Some models take less. */
export const TOOL_WORDS_MAX = 4_000;

/** The most tools one site's servers can have in StepHook. */
export const WRAPPED_TOOLS_MAX = 200;

/** The most tools of a site's pages that can have words in StepHook. Every visitor loads them. */
export const PAGE_TOOLS_MAX = 50;
