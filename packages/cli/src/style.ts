import { styleText } from 'node:util';

type Format = Parameters<typeof styleText>[0];

/**
 * Colour for a person at a terminal, and plain text everywhere else. Node's own `styleText` checks
 * the stream: no colour when output is piped, in CI logs that don't ask for it, or with `NO_COLOR`.
 * Words never depend on colour: every line reads the same without it.
 */
const paint =
  (format: Format, stream: NodeJS.WriteStream = process.stdout) =>
  (text: string) =>
    styleText(format, text, { stream });

export const style = {
  bold: paint('bold'),
  dim: paint('dim'),
  /** A command, a file or a value to copy: the things a person types or looks for. */
  code: paint('cyan'),
  ok: paint('green'),
  warn: paint('yellow'),
  bad: paint('red'),
  /** A heading in help and in the menu. */
  heading: paint(['bold', 'underline']),
};

/** Error lines go to stderr, so their colour is decided by stderr. */
export const errStyle = {
  bad: paint('red', process.stderr),
  dim: paint('dim', process.stderr),
  code: paint('cyan', process.stderr),
};

/** The marks a line starts with, as Angular's and npm's CLIs use them. */
export const mark = {
  ok: () => style.ok('✔'),
  warn: () => style.warn('!'),
  bad: () => style.bad('✖'),
  created: () => style.ok('CREATE'),
  kept: () => style.dim('KEEP  '),
};

/** Backticked words in a message become code-coloured; the backticks stay off a coloured line. */
export function inline(text: string, paintCode = style.code): string {
  return text.replace(/`([^`]+)`/g, (whole, inner: string) => {
    const painted = paintCode(inner);
    return painted === inner ? whole : painted;
  });
}

/** A command in a sentence: coloured at a terminal, in backticks in plain text. */
export const cmd = (text: string) => inline(`\`${text}\``);
