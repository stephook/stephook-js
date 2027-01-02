/** The prompts a product team manages in StepHook for the company's own servers. */

/** The name of a prompt, which the company's developers choose. */
export const promptNamePattern = /^[A-Za-z0-9_.-]{1,64}$/;

/** The longest text of a prompt, with its marks and without the values. */
export const PROMPT_TEXT_MAX = 20_000;

/** The most prompts of a site. */
export const PROMPTS_MAX = 50;

/** The most values one prompt can take. */
export const PROMPT_VALUES_MAX = 50;

/** The name of a value inside `{{ }}`. */
export const promptValuePattern = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

/** A mark for a value: `{{today}}`, also with spaces inside. Anything else in braces is only text. */
const MARK = /\{\{\s*([A-Za-z][A-Za-z0-9_]{0,63})\s*\}\}/g;

/** The names of the values a text takes, each once, in the order they come. */
export const promptValues = (text: string): string[] => [
  ...new Set([...text.matchAll(MARK)].map((mark) => mark[1]!)),
];

/** Puts the values in. A value is never searched for marks itself: a customer can type one. */
export const fillPrompt = (text: string, value: (name: string) => string): string =>
  text.replace(MARK, (_, name: string) => value(name));

/** A prompt as it is published. */
export interface PromptWords {
  name: string;
  /** With a mark such as `{{today}}` where the server puts a value in. */
  text: string;
}

/** A prompt as a server's code has it. */
export interface PromptInCode {
  name: string;
  /** Whether the code has a text of its own, for when there is none from StepHook. */
  hasDefault: boolean;
  /** The names of the values the code gives. Never a value. */
  values: string[];
  /** The developer lets StepHook have that text. */
  upload?: true;
  /** That text with its marks. Sent when it is new, and left out once StepHook has it. */
  text?: string;
}
