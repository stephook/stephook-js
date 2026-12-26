import type { JourneyRun } from './run';

const PROBLEMS: Record<string, string> = {
  missing: 'no element on the page has it',
  wrong_kind: 'the element that has it is not one this step can use',
  repeated: 'more than one element has it, and the step names no value to tell them apart',
};

/** Why the run stopped, in the words of whoever has to fix the page. */
function why(run: JourneyRun): string {
  const at = run.stoppedAt ? ` at step "${run.stoppedAt}"` : '';
  const { marker, error } = run;
  if (marker) {
    const key = `data-stephook="${marker.key}"${marker.value ? ` data-stephook-id="${marker.value}"` : ''}`;
    const problem = marker.problem ? `: ${PROBLEMS[marker.problem] ?? marker.problem}` : '';
    const found = marker.found ? ` (found: ${marker.found})` : '';
    return `${at}, which looks for ${key}${problem}${found}`;
  }
  if (error) return `${at}: ${error.message} [${error.kind}]`;
  return at;
}

const ended = (run: JourneyRun) =>
  `ended ${run.path}${run.path === 'completed' && run.goal ? `, goal ${run.goal}` : ''}`;

/** Thrown by a failed expectation. A test runner shows its message as it is. */
export class JourneyExpectationError extends Error {
  override name = 'JourneyExpectationError';
}

export interface JourneyExpectation {
  /** The run went to its end: the path is `completed`. */
  toComplete(): void;
  /** The run completed and the journey's goal was met. */
  toMeetGoal(): void;
  /** The run ended `declined`: the user said no at a confirmation. */
  toBeDeclined(): void;
  /**
   * Each confirmation the run met needs the person at the level the journey declares: a `passkey`
   * step's control asks for a passkey with user verification, and an `out-of-band` step waits for
   * its `approved` marker. A passkey step outside Chromium can't be checked and passes.
   */
  toGuardConfirmations(): void;
}

const FINDINGS: Record<string, string> = {
  no_user_verification:
    "is declared `passkey`, but pressing its control didn't ask for a passkey with user verification (navigator.credentials.get with userVerification: 'required')",
  no_approved_marker:
    'is declared `out-of-band` but names no `approved` marker, so pressing its control passes it',
};

/**
 * Expectations on a run, with failures that name the journey, the step and the `data-stephook`
 * that was missing or of the wrong kind.
 */
export function expectJourney(run: JourneyRun): JourneyExpectation {
  const fail = (wanted: string): never => {
    throw new JourneyExpectationError(
      `Journey "${run.journey}" was expected to ${wanted}, but ${ended(run)}${why(run)}.`,
    );
  };
  const complete = () => {
    if (run.path !== 'completed') fail('complete');
  };
  return {
    toComplete: complete,
    toMeetGoal() {
      complete();
      if (run.goal !== 'met') fail('meet its goal');
    },
    toBeDeclined() {
      if (run.path !== 'declined') fail('end declined');
    },
    toGuardConfirmations() {
      const found = run.confirmations.filter(({ result }) => FINDINGS[result] !== undefined);
      if (found.length === 0) return;
      throw new JourneyExpectationError(
        `Journey "${run.journey}" has a confirmation an agent could pass without the person: ${found
          .map(
            ({ step, marker, result }) =>
              `step "${step}" (data-stephook="${marker}") ${FINDINGS[result]}`,
          )
          .join('; ')}.`,
      );
    },
  };
}
