/**
 * `stephook.prompt` on a server: the text the product team published, or the one in the code, with the
 * values put in here. StepHook gets the names of the values and never a value.
 */
import {
  fillPrompt,
  PROMPT_TEXT_MAX,
  PROMPT_VALUES_MAX,
  promptNamePattern,
  PROMPTS_MAX,
  promptValuePattern,
  promptValues,
  type PromptInCode,
} from '@stephook/protocol';

export type PromptValue = string | number | boolean | null | undefined;

export interface PromptOptions {
  /**
   * The prompt as you have it today, with `{{today}}` where a value goes. It is what runs until your
   * product team publishes one, and whenever StepHook can't be reached. Without it, `prompt` throws
   * when there is no text to give.
   */
  default?: string;
  /**
   * Lets StepHook have the text of `default`, so that your product team can start from it. Leave it out
   * and StepHook gets only the prompt's name and the names of its values. Put nothing of a customer
   * in the text itself: use a value.
   */
  upload?: boolean;
  /**
   * What goes in place of the marks, in both texts. It is put in here and never sent. `null` and
   * `undefined` leave nothing in the mark's place.
   */
  values?: Record<string, PromptValue>;
}

export interface PromptHost {
  /** What was published, and whether the site is switched off. */
  published(name: string): { text?: string | undefined; isOff: boolean };
  /** The code's side of a prompt is new, or has changed. */
  seen(prompt: PromptInCode): void;
  warn(message: string): void;
}

export function createPrompt(host: PromptHost) {
  /** What StepHook was told of each, as text to compare by. */
  const known = new Map<string, string>();
  /** The default each had first, and those whose default differs from call to call. */
  const first = new Map<string, string>();
  const changing = new Set<string>();

  const look = (name: string, { default: own, upload, values = {} }: PromptOptions) => {
    if (own === undefined && !known.has(name)) {
      host.warn(
        `The prompt "${name}" has no default, so it throws when StepHook can't be reached at the start.`,
      );
    }
    let text: string | undefined;
    if (upload && own?.trim()) {
      if (!first.has(name)) first.set(name, own);
      if (first.get(name) !== own) changing.add(name);
      if (changing.has(name)) {
        host.warn(
          `The default of the prompt "${name}" differs from call to call, so it is not uploaded. Use a mark such as {{today}} for what changes.`,
        );
      } else if (own.length > PROMPT_TEXT_MAX) {
        host.warn(
          `The default of the prompt "${name}" is over ${PROMPT_TEXT_MAX} characters, so it is not uploaded.`,
        );
      } else text = own;
    }
    const names = Object.keys(values).filter((each) => promptValuePattern.test(each));
    const prompt: PromptInCode = {
      name,
      hasDefault: own !== undefined,
      values: names.sort().slice(0, PROMPT_VALUES_MAX),
      ...(text !== undefined && { upload: true, text }),
    };
    const now = JSON.stringify(prompt);
    if (known.get(name) === now || (!known.has(name) && known.size >= PROMPTS_MAX)) return;
    known.set(name, now);
    host.seen(prompt);
  };

  return (name: string, options: PromptOptions = {}): string => {
    const { default: own, values = {} } = options;
    const isName = promptNamePattern.test(name);
    if (isName) look(name, options);
    else {
      host.warn(
        `${JSON.stringify(name)} can't name a prompt: use up to 64 letters, digits, "_", "-" and ".".`,
      );
    }
    const fill = (text: string) =>
      fillPrompt(text, (each) =>
        Object.hasOwn(values, each) ? String(values[each] ?? '') : `{{${each}}}`,
      );
    const missing = (text: string) =>
      promptValues(text).filter((each) => !Object.hasOwn(values, each));

    const { text, isOff } = isName ? host.published(name) : { isOff: false };
    let why = 'nothing is published for it, or StepHook could not be reached';
    if (text !== undefined && !(isOff && own !== undefined)) {
      const without = missing(text);
      if (without.length === 0) return fill(text);
      why = `the published text needs ${without.join(', ')}, which the code doesn't give`;
      host.warn(`The published prompt "${name}" was not used: ${why}.`);
    }
    // A model without its instructions can do anything, so an empty prompt is never given.
    if (own === undefined) {
      throw new Error(`[stephook] There is no prompt "${name}": ${why}. Give it a default.`);
    }
    const without = missing(own);
    if (without.length > 0) {
      host.warn(`The default of the prompt "${name}" has no value for ${without.join(', ')}.`);
    }
    return fill(own);
  };
}
