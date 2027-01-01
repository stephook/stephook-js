/** What performing a journey answers with. Types and names only: the core holds no more of it. */
import type { ApiErrorKind, RunGoal, RunPath, StepErrorKind } from '@stephook/protocol';

/**
 * How a call ended.
 *
 * - A path (`completed`, `declined`, `abandoned` or `failed`): the run is over, and `goal` says
 *   whether its goal was met.
 * - `rejected`: the site refused a value. Call again with a corrected one.
 * - `not_run`: the call did nothing more than `error` says.
 */
export type PerformStatus = RunPath | 'rejected' | 'not_run';

/**
 * Beside the step errors: the arguments were wrong, the journey does not start on this page,
 * another call is running, the call was stopped, the journey is not registered, or it is turned
 * off. Events keep these: never rename one.
 */
export const performErrorKinds = [
  'invalid_arguments',
  'not_started',
  'busy',
  'cancelled',
  'not_registered',
  'turned_off',
] as const;

export type PerformErrorKind = StepErrorKind | (typeof performErrorKinds)[number];

export interface PerformError {
  /** An API tool has kinds of its own, such as `signed_out`. */
  kind: PerformErrorKind | ApiErrorKind;
  /** The step the run is at. */
  step?: string;
  /** The argument to correct. */
  argument?: string;
  /** For the caller. When the site refused a value, the site's own words. */
  message: string;
}

/**
 * How a call ended where it returns at a confirmation instead of waiting there:
 * `waiting_for_confirmation` says the run is at the site's own control, and the tool's status tool
 * says when the user has answered. Only a status tool says `ready_to_continue`: the user is done,
 * and a call of the tool goes on with the steps that are left. Only an API tool says
 * `may_have_happened`: a change was sent and no answer came, so nobody should send it again before
 * looking.
 */
export type CallStatus =
  PerformStatus | 'waiting_for_confirmation' | 'ready_to_continue' | 'may_have_happened';

/** What a call of a page tool answers with: plain data, to hand to the model as it is. */
export interface ToolResult {
  status: CallStatus;
  /** Whether the journey's goal was met, once the run is over. */
  goal?: RunGoal;
  /** What to do next, or what the user has to do. */
  message?: string;
  /** The `read` values so far, by step id. For an API tool, the fields chosen from the answer. */
  results?: Record<string, unknown>;
  /** The `report` fields of the goal's response. */
  report?: Record<string, unknown>;
  error?: PerformError;
  /**
   * The arguments whose field the user has changed on the page since the agent gave a value: never to
   * what. Theirs stands, unless a call names the argument in `replace`.
   */
  changedByUser?: string[];
  /** Every field the page marks as wrong, when there are several. */
  fields?: { argument: string; message: string }[];
}

/** What an adapter gets back. */
export interface CallResult extends ToolResult {
  status: Exclude<CallStatus, 'may_have_happened'>;
  error?: CallError;
  /** The run this call was part of, as in the run's events. None when no run had started. */
  runId?: string;
}

/** What performing resolves with for a call that waits at a confirmation. It never rejects. */
export interface PerformResult extends CallResult {
  status: PerformStatus;
}

export type CallErrorKind = PerformErrorKind;
export type CallError = PerformError & { kind: PerformErrorKind };
