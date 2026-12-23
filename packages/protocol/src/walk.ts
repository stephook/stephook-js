import {
  stepKinds,
  type BranchStep,
  type JsonSchema,
  type Locator,
  type MarkerRef,
  type PageRef,
  type StepKind,
  type StepOf,
} from './journey';
import type { DocumentPath } from './path';

/** The kinds a value has. A valid step has exactly one. */
export function kindsOf(step: object): StepKind[] {
  return stepKinds.filter((kind) => (step as Record<string, unknown>)[kind] !== undefined);
}

/** The path a `waitFor` step waits for, when it waits for a page and not for an element. */
export function pageOf<S>(step: StepOf<S>): string | undefined {
  const { waitFor } = step as { waitFor?: Locator | PageRef };
  return typeof waitFor === 'object' && 'url' in waitFor ? waitFor.url : undefined;
}

/** The key and value a step names its element by. A `branch` has none, nor a wait for a page. */
export function locatorOf<S>(step: StepOf<S>): MarkerRef | undefined {
  if (step.branch !== undefined) return undefined;
  const [kind] = kindsOf(step);
  const locator = (step as unknown as Record<string, Locator | PageRef>)[kind as StepKind];
  if (typeof locator === 'string') return { key: locator };
  // A step of no known kind, in a document not yet checked, names no element.
  if (typeof locator !== 'object' || locator === null) return undefined;
  // A `waitFor` that waits for a page names no element.
  return 'key' in locator && typeof locator.key === 'string' ? locator : undefined;
}

/**
 * A step's `id`, or else its key. Empty for a step of an unfinished draft that has neither, and for a
 * wait for a page with no `id`, which a valid journey doesn't have.
 */
export function stepId<S>(step: StepOf<S>): string {
  if (typeof step.id === 'string') return step.id;
  if (step.branch !== undefined) {
    // A branch has no marker of its own, so it is named after the first one it waits for.
    return `branch-${(step as BranchStep<S>).branch?.[0]?.when?.marker ?? ''}`;
  }
  return locatorOf(step)?.key ?? '';
}

/** A step, and where in its journey it is. */
export interface LocatedStep<S = JsonSchema> {
  step: StepOf<S>;
  /** From the journey: `['steps', 3, 'branch', 1, 'steps', 0]`. */
  at: DocumentPath;
  /** Whether it is inside a branch, which may not run. */
  inBranch: boolean;
}

/**
 * Every step in document order, those inside branches included, each with where it is. It takes an
 * unfinished draft too: what is no step or no list of them is passed over, never thrown on.
 */
export function* locateSteps<S>(
  steps: readonly StepOf<S>[] | undefined,
  at: DocumentPath = ['steps'],
  inBranch = false,
): Generator<LocatedStep<S>> {
  if (!Array.isArray(steps)) return;
  for (const [index, step] of (steps as readonly StepOf<S>[]).entries()) {
    if (typeof step !== 'object' || step === null) continue;
    const here = [...at, index];
    yield { step, at: here, inBranch };
    const { branch } = step as Partial<BranchStep<S>>;
    if (!Array.isArray(branch)) continue;
    for (const [each, value] of (
      branch as readonly (BranchStep<S>['branch'][number] | null)[]
    ).entries()) {
      yield* locateSteps(value?.steps, [...here, 'branch', each, 'steps'], true);
    }
  }
}

/**
 * Every step of a valid journey in document order, and whether it is inside a branch. It throws on
 * steps that are none, so a page never runs a broken journey. A page loads this one, so it is small.
 */
export function* stepsWithBranch<S>(
  steps: readonly StepOf<S>[],
  inBranch = false,
): Generator<[step: StepOf<S>, inBranch: boolean]> {
  for (const step of steps) {
    yield [step, inBranch];
    if (step.branch !== undefined) {
      for (const each of (step as BranchStep<S>).branch) yield* stepsWithBranch(each.steps, true);
    }
  }
}

/**
 * Every step of a valid journey in document order, those inside branches included. For an unfinished
 * draft, use `locateSteps`: this one throws on what is no journey.
 */
export function* walkSteps<S>(steps: readonly StepOf<S>[]): Generator<StepOf<S>> {
  for (const [step] of stepsWithBranch(steps)) yield step;
}
