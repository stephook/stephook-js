/** What performing a journey answers with. Types and names only: the core holds no more of it. */
import type { RunGoal, RunPath, StepErrorKind } from '@stephook/protocol';

/**
 * How a call of `perform` ended.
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
  kind: PerformErrorKind;
  /** The step the run is at. */
  step?: string;
  /** The argument to correct. */
  argument?: string;
  /** For the caller. When the site refused a value, the site's own words. */
  message: string;
}

/** What `perform` resolves with, for every call. It never rejects. */
export interface PerformResult {
  status: PerformStatus;
  /** The run this call was part of, as in the run's events. None when no run had started. */
  runId?: string;
  /** Whether the journey's goal was met, once the run is over. */
  goal?: RunGoal;
  /** What to do next, or what the user has to do. */
  message?: string;
  /** The `read` values so far, by step id. */
  results?: Record<string, unknown>;
  /** The `report` fields of the goal's response. */
  report?: Record<string, unknown>;
  error?: PerformError;
  /** Every field the page marks as wrong, when there are several. */
  fields?: { argument: string; message: string }[];
}

/**
 * How a call ended for an adapter that returns at a confirmation instead of waiting there:
 * `waiting_for_confirmation` says the run is at the site's own control. Call again to go on.
 */
export type CallStatus = PerformStatus | 'waiting_for_confirmation';

/** What an adapter gets back. */
export interface CallResult extends Omit<PerformResult, 'status'> {
  status: CallStatus;
}

/** What a call of a page tool answers with: plain data, to hand to the model as it is. */
export type ToolResult = Omit<CallResult, 'runId'>;

export type CallErrorKind = PerformErrorKind;
export type CallError = PerformError;
