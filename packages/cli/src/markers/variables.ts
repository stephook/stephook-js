/**
 * Finds the variables a page gives StepHook, by the names written in `stephook.init`:
 *
 * ```js
 * stephook.init({ variables: { phone: async () => (await getCurrentUser())?.phone } });
 * ```
 *
 * It reads the text, not the program. The object may be written in the call, or be a constant of the
 * same file. A name that is computed, spread in or imported can't be found.
 */

const INIT = /\bstephook\w*\s*[?!]?\.\s*init\s*\(\s*/g;
const NAME = /[A-Za-z_$][\w$]*/y;
/** A key of an object: `phone:`, `'phone':`, `phone,`, `phone()` or `async phone()`. */
const KEY = /(?:async\s+)?(["'`]?)([^"'`\s:(){},.[\]]{1,100})\1\s*(?=[:(,}])/y;
/** What `/` follows where it starts a regular expression and doesn't divide. */
const BEFORE_REGEX = /(?:^|[(,=:[!&|?{};>+]|\breturn)\s*$/;

/** The index after a string, a comment or a regular expression that starts at `at`, or `at`. */
function past(text: string, at: number): number {
  const rest = (pattern: RegExp) => {
    pattern.lastIndex = at;
    return pattern.exec(text)?.[0].length ?? 0;
  };
  const char = text[at];
  if (char === '"') return at + rest(/"(?:\\[\s\S]|[^"\\\n])*"?/y);
  if (char === "'") return at + rest(/'(?:\\[\s\S]|[^'\\\n])*'?/y);
  if (char === '`') return at + rest(/`(?:\\[\s\S]|[^`\\])*`?/y);
  if (char !== '/') return at;
  const comment = rest(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y);
  if (comment > 0) return at + comment;
  return BEFORE_REGEX.test(text.slice(Math.max(0, at - 20), at))
    ? at + rest(/\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/\w*/y)
    : at;
}

/** The index of the next thing that is no space and no comment. */
function next(text: string, at: number): number {
  for (;;) {
    while (/\s/.test(text[at] ?? '')) at += 1;
    const after = text[at] === '/' ? past(text, at) : at;
    if (after === at) return at;
    at = after;
  }
}

interface Entry {
  name: string;
  at: number;
  /** Where its value starts. For `{ phone }` and `phone() {}` that is the name itself. */
  value: number;
}

/** The keys of the object whose `{` is at `open`. Calls `onSpread` for each `...other` in it. */
function entriesOf(text: string, open: number, onSpread?: () => void): Entry[] {
  const entries: Entry[] = [];
  let depth = 0;
  let isKey = false;
  for (let at = open; at < text.length;) {
    if (isKey) {
      isKey = false;
      at = next(text, at);
      KEY.lastIndex = at;
      const match = KEY.exec(text);
      if (match) {
        const end = at + match[0].length;
        const value = text[end] === ':' ? next(text, end + 1) : at;
        entries.push({ name: match[2]!, at, value });
        at = end;
        continue;
      }
      if (text.startsWith('...', at)) onSpread?.();
    }
    const after = past(text, at);
    if (after > at) {
      at = after;
      continue;
    }
    const char = text[at]!;
    if ('{[('.includes(char)) depth += 1;
    else if ('}])'.includes(char)) depth -= 1;
    if (depth === 0) break;
    isKey = depth === 1 && (char === ',' || at === open);
    at += 1;
  }
  return entries;
}

/** Where the object at `at` opens: there, or at the constant of this file that is named there. */
function objectAt(text: string, at: number): number | undefined {
  if (text[at] === '{') return at;
  NAME.lastIndex = at;
  const name = NAME.exec(text)?.[0].replaceAll('$', '\\$');
  if (name === undefined) return undefined;
  const made = new RegExp(`\\b(?:const|let|var)\\s+${name}(?![\\w$])[^=;]*=\\s*(?=\\{)`).exec(text);
  return made ? made.index + made[0].length : undefined;
}

/** What each call of `init` in one file's text is given. */
const optionsIn = (text: string): Entry[] =>
  [...text.matchAll(INIT)].flatMap((call) => {
    const options = objectAt(text, next(text, call.index + call[0].length));
    return options === undefined ? [] : entriesOf(text, options);
  });

/** What `init` takes: `InitOptions` in the SDK. */
const OPTIONS = ['siteKey', 'variables', 'identify', 'journeys', 'bundleUrl', 'debug'];

/** The names `init` is given and doesn't have, and where each is written. The SDK ignores them. */
export const unknownOptionsIn = (text: string): { name: string; at: number }[] =>
  optionsIn(text)
    .filter(({ name }) => !OPTIONS.includes(name))
    .map(({ name, at }) => ({ name, at }));

/**
 * Where `init` is called without a site key, so that the page loads nothing from StepHook. Left out
 * where it can't be told: options from another file, or spread in, and a page with its own journeys.
 */
export const keylessInitsIn = (text: string): number[] =>
  [...text.matchAll(INIT)].flatMap((call) => {
    const at = next(text, call.index + call[0].length);
    if (text[at] === ')') return [call.index];
    const open = objectAt(text, at);
    if (open === undefined) return [];
    let isSpread = false;
    const names = entriesOf(text, open, () => (isSpread = true)).map(({ name }) => name);
    return isSpread || names.some((name) => ['siteKey', 'journeys', 'bundleUrl'].includes(name))
      ? []
      : [call.index];
  });

/** The variables one file's text gives, and where each is written. */
export function variablesIn(text: string): { name: string; at: number }[] {
  return optionsIn(text).flatMap((given) => {
    const open = given.name === 'variables' ? objectAt(text, given.value) : undefined;
    return open === undefined ? [] : entriesOf(text, open).map(({ name, at }) => ({ name, at }));
  });
}
