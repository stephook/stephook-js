import { stephook } from '@stephook/sdk/browser';

/** Your own function that sends a message to your model and lets it answer. */
declare function tellModel(message: string): Promise<void>;

/** Set it when a call answers `waiting_for_confirmation`. */
export const chat = { isWaiting: false };

stephook.on('run_ended', () => {
  if (!chat.isWaiting) return;
  chat.isWaiting = false;
  void tellModel('The user has finished on the page. Call the status tool for the result.');
});
