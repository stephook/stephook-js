/** What each page does with its library: defines one tool, wraps it, and starts a chat with it. */
export type Wrap = <Tools>(tools: Tools) => Tools;
export type Work = (input: unknown) => Promise<string>;

/** Starts the chat. Returns what sends one message, and settles once the bot has answered. */
export type Library = (work: Work, wrap: Wrap) => Promise<() => Promise<unknown>>;

export const NAME = 'track_order';
export const CODE = 'In the code: finds an order.';
export const question = 'Where is order A1?';

/** Waits until `check` gives something. */
export async function until<T>(check: () => T | undefined | false): Promise<T> {
  for (;;) {
    const found = check();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
