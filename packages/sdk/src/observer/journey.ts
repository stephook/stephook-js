/** Follows one journey: starts its runs, and turns what happens on the page into step events. */
import {
  compileJourney,
  type JourneyData,
  type PerformChannel,
  type StepEvent,
  type StepState,
} from '@stephook/protocol';
import type { Run, RunSnapshot } from '../engine';
import type { EventInput } from '../events';
import {
  hasValue,
  describeMark,
  find,
  isAmbiguous,
  isVisible,
  markedAround,
  problemWith,
  type Mark,
} from '../markers';
import type { ObserverContext } from '../seams';
import {
  answersField,
  boxOf,
  isButton,
  isMarkerVisible,
  isOptionOf,
  isUsable,
  rejectionOf,
  textOf,
  within,
} from './dom';
import type { Page } from './page';
import { newId } from '../id';
import { isAt } from '../path';
import { clearRun, loadRun, saveRun, type SavedAnswer } from './saved';
import { watchResponses, type GoalEvent } from './responses';

/** After an input, how long the page gets to react before it is judged. */
const SETTLE = 50;
/** How often a run looks at the page when nothing on it changes. */
const POLL = 500;
/** How long an element may be missing or unusable before the step fails. */
const PATIENCE = 10_000;
/** A step fails with its own error this long before its timeout, which would say only `timeout`. */
const MARGIN = 250;
/** How long a click may take to show its effect, and a goal waits for the steps that only look. */
const HOLD = 2_000;
/** How long a step nobody has to do waits for someone to do it, when no action comes after it. */
const LINGER = 1_000;

/** Who did something, as far as the page can tell. */
interface Act {
  actor?: PerformChannel | undefined;
  /** The browser's own word that it was real input, not a script's. */
  isTrusted: boolean;
}

interface Click extends Act {
  /** The click step it is for. The run may still be at a field before it. */
  step: string;
  url: string;
  at: number;
}

interface Answer extends Act {
  verdict?: 'approve' | 'decline';
}

/** What is known about the step the run is at. */
interface Visit {
  step: string;
  since: number;
  /** Its element has been usable. */
  seen: boolean;
  /** Since when the element has been missing or unusable. */
  badSince?: number | undefined;
  /** The next step's element was already there. */
  nextWasVisible: boolean;
  rejected?: { cause: object; message: string };
}

type Status = 'done' | 'skipped' | 'rejected' | 'approved' | 'declined';

/** The mark of a step's element. Only for a step that has one: a `branch` does not. */
const markOf = ({ marker, value }: StepState): Mark => ({ marker: marker!, value });
/** Names a mark in a map. */
const token = describeMark;

const isField = ({ kind }: StepState) => kind === 'fill' || kind === 'choose';
const isPassive = ({ kind }: StepState) =>
  kind === 'waitFor' || kind === 'read' || kind === 'branch';

export function observeJourney(
  journey: JourneyData,
  context: ObserverContext,
  page: Page,
): () => void {
  const machine = compileJourney(journey);
  const { goal } = journey;
  const steps = new Map<string, StepState>();
  for (const [id, state] of Object.entries(machine.states)) {
    if (state.type === 'step') steps.set(id, state);
  }
  const markers: Mark[] = [...steps.values()].flatMap((state) => [
    ...(state.marker === undefined ? [] : [markOf(state)]),
    ...(state.cases ?? []).map(({ marker }) => ({ marker })),
  ]);
  const initial = steps.get(machine.initial)!;
  /** Nobody can start the journey by doing its first step, so it starts by itself. */
  const startsAlone = isPassive(initial) || initial.kind === 'confirm';

  const doneMark: Mark | undefined =
    goal.done.marker === undefined ? undefined : { marker: goal.done.marker };

  let run: Run | undefined;
  let runId = '';
  /** When the run in progress started, on this page or an earlier one. */
  let startedAt = 0;
  let visit: Visit | undefined;
  let click: Click | undefined;
  /** The fields and confirmations answered in this run, by mark, in whatever order. */
  let answers = new Map<string, Answer>();
  /** The latest answer at a confirmation. Its button may be what leads to the next page. */
  let lastAnswer: SavedAnswer | undefined;
  /** The answer that led to this page from the one before. */
  let ledHere: SavedAnswer | undefined;
  /**
   * The field being typed in. Leaving it, or acting on another, finishes its answer: a field that
   * reformats what is typed often gets no `change`.
   */
  let typing: { element: Element; act: Act } | undefined;
  /**
   * What the goal last said, already sent to the run. It also tells a click that the page reacted.
   */
  let held: { event: GoalEvent; at: number } | undefined;
  /**
   * The goal's marker shows from before, so it says nothing about this run until the page takes it
   * off, or sets it again.
   */
  let goalWasVisible = false;
  let startWasVisible = false;
  let lastInput = 0;
  /**
   * The run came from another page and nothing of the journey has shown on this one: the visitor
   * may be on a detour. The run's gap says when they are not coming back.
   */
  let away = false;
  let settlesAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unwatch: (() => void) | undefined;

  /** The step after one, when only one can follow. `undefined` for the goal. */
  const after = (id: string) => {
    const { on } = steps.get(id)!;
    const next = on?.approve ?? on?.done;
    return next !== undefined && steps.has(next) ? next : undefined;
  };

  /** Whether the step may be left undone. */
  const isFree = (id: string) => {
    const state = steps.get(id)!;
    return state.kind === 'confirm' ? !context.confirmRequired(id).value : state.optional === true;
  };

  /** The steps from `id` on, in order, up to a branch or the end. */
  function* path(id: string): Generator<[id: string, state: StepState]> {
    for (let each: string | undefined = id; each !== undefined; each = after(each)) {
      const state = steps.get(each);
      if (state === undefined) return;
      yield [each, state];
      if (state.kind === 'branch') return;
    }
  }

  /** While a step event is being sent: what it sets off waits here, so the step is told first. */
  let later: EventInput[] | undefined;

  const emit = (type: string, fields: Record<string, unknown>) => {
    const event: EventInput = {
      type,
      journeyVersion: machine.hash,
      runId,
      channel: context.channel(),
      ...fields,
    };
    if (later) later.push(event);
    else context.emit(event);
  };

  /** A fatal error of the run in progress that `step_error` has already told. */
  let told = false;

  const send = (event: StepEvent, status?: Status, act?: Act) => {
    const current = run!;
    const sent =
      act?.actor && 'step' in event ? ({ ...event, actor: act.actor } as StepEvent) : event;
    if (status === undefined) return current.send(sent);

    const { step } = event as { step: string };
    const state = steps.get(step);
    const before = current.snapshot();
    const queue: EventInput[] = (later = []);
    try {
      current.send(sent);
    } finally {
      later = undefined;
    }
    const after = current.snapshot();
    const about = {
      stepId: step,
      ...(state && { stepKind: state.kind }),
      // Whether the browser saw a person's own input. What drove the run is its channel.
      ...(act && { isTrusted: act.isTrusted }),
    };
    if (status === 'rejected') {
      // The kind only: the site's message can quote what the person typed.
      emit('step_error', {
        ...about,
        errorKind: 'rejected',
        ...(state?.marker !== undefined && { marker: state.marker }),
      });
    } else {
      if (status === 'approved' || status === 'declined') {
        emit('confirm', {
          ...about,
          level: state?.level ?? 'ask',
          answer: status === 'approved' ? 'confirmed' : 'declined',
        });
      }
      emit('transition', {
        ...about,
        from: before.value,
        to: after.value,
        cause: status,
        // The run was not at this step: nothing moved.
        ...((after.context.offPath ?? 0) > (before.context.offPath ?? 0) && { offPath: true }),
      });
    }
    for (const each of queue) context.emit(each);
  };

  /**
   * Records what the goal says. The run goes on from a step: the goal only verifies, and may still
   * change, such as when a corrected form is sent again.
   */
  const noteGoal = (event: GoalEvent) => {
    held = { event, at: Date.now() };
    send(event);
  };

  /**
   * Keeps the run for the next page: its state, and a click or an answer at a confirmation that may
   * be what leads there.
   */
  const save = () => {
    if (run?.snapshot().status !== 'active') return;
    saveRun(journey.id, {
      runId,
      startedAt,
      snapshot: run.snapshot(),
      keep: context.keep(),
      click,
      answer: lastAnswer && Date.now() - lastAnswer.at < HOLD ? lastAnswer : undefined,
    });
  };

  /** Follows a run until it ends. */
  const follow = (started: Run) => {
    started.subscribe((snapshot) => {
      if (run !== started) return;
      if (snapshot.status === 'done') ended(snapshot);
      else {
        save();
        soon(0);
      }
    });
    watch();
    soon(0);
  };

  /**
   * Goes on with the run the page before this one left, if it left one. Whether it is stale is the
   * run's own to say, from when something last happened.
   */
  const resume = () => {
    const gaps = [...steps.values()].map(({ maxGap = 0 }) => maxGap);
    const saved = loadRun(journey.id, Math.max(...gaps));
    if (saved === undefined) return;
    const { snapshot, keep } = saved;
    runId = saved.runId;
    startedAt = saved.startedAt ?? snapshot.activeAt;
    told = false;
    if (snapshot.hash !== machine.hash) {
      // The journey changed between two pages. A run never goes on on another version.
      clearRun(journey.id);
      context.emit({
        type: 'run_ended',
        journeyVersion: snapshot.hash,
        runId,
        channel: keep.channel,
        path: 'abandoned',
        goal: snapshot.context.goal,
        stepId: snapshot.value,
        reason: 'journey_changed',
        ms: Date.now() - (saved.startedAt ?? snapshot.activeAt),
      });
      return;
    }
    // The steps' own timeouts start again: a page load is not the page being slow.
    const restored = context.startRun({ ...snapshot, enteredAt: Date.now() }, keep);
    if (restored === undefined) return clearRun(journey.id);
    run = restored;
    context.keep().id = runId;
    away = true;
    click = saved.click;
    ledHere = saved.answer;
    if (ledHere) answers.set(token(markOf(steps.get(ledHere.step)!)), ledHere);
    lastInput = snapshot.activeAt;
    follow(restored);
  };

  const ended = ({ value, context: { goal: met, step, error, reason, report } }: RunSnapshot) => {
    clearTimeout(timer);
    clearRun(journey.id);
    run = visit = click = held = undefined;
    const state = step === undefined ? undefined : steps.get(step);
    const at = {
      ...(step !== undefined && { stepId: step }),
      ...(state && { stepKind: state.kind }),
    };
    if (error && !told) {
      // An error the run met by itself, such as a step that waited too long.
      emit('step_error', {
        ...at,
        errorKind: error.kind,
        ...(error.marker !== undefined && { marker: error.marker }),
      });
    }
    // Nobody answered: the question went stale with the run.
    if (reason === 'stale' && state?.kind === 'confirm') {
      emit('confirm', { ...at, level: state.level ?? 'ask', answer: 'stale' });
    }
    emit('run_ended', {
      // Two facts: how the journey went, and whether its goal was met.
      path: value,
      goal: met,
      ...(step !== undefined && { stepId: step }),
      ...(reason && { reason }),
      ...(error && {
        errorKind: error.kind,
        ...(error.marker !== undefined && { marker: error.marker }),
      }),
      ms: Date.now() - startedAt,
      // Only the fields the journey's goal names.
      ...(report !== undefined && { report }),
    });
    startWasVisible = isMarkerVisible(goal.start);
    watch();
  };

  const begin = () => {
    const started = context.startRun();
    if (started === undefined) return;
    run = started;
    runId = newId();
    context.keep().id = runId;
    startedAt = Date.now();
    told = false;
    visit = click = held = lastAnswer = ledHere = undefined;
    answers = new Map();
    typing = undefined;
    goalWasVisible = doneMark !== undefined && isMarkerVisible(doneMark);
    lastInput = Date.now();
    emit('run_started', {});
    save();
    follow(started);
  };

  /** Judges the fields that the run is past or at for a message from the site. */
  const refusal = () => {
    for (const state of steps.values()) {
      if (!isField(state)) continue;
      const element = find(markOf(state));
      const message = element && isVisible(element) ? rejectionOf(element) : undefined;
      if (message !== undefined) return message;
    }
    return undefined;
  };

  /** Whether the page went on after the click: it left, or took the clicked element away. */
  const movedOn = ({ step, url }: { step: string; url: string }) =>
    location.href !== url || !isMarkerVisible(markOf(steps.get(step)!));

  /** Whether something was done that comes after the step, so the step was passed over. */
  const passedBy = (id: string): Act | undefined => {
    for (const [later, state] of path(id)) {
      const { kind } = state;
      if (later === id) continue;
      if (click?.step === later) return click;
      const answer = state.marker !== undefined && answers.get(token(markOf(state)));
      if (answer && (kind === 'confirm' || isFree(id))) return answer;
      // A field that must be answered, and isn't, is where the run goes next.
      if (kind === 'click' && isMarkerVisible(markOf(state))) return undefined;
    }
    return undefined;
  };

  /** Whether no one has to act for the run to go on from the step after this one. */
  const nextLooks = (id: string) => {
    const next = after(id);
    return next === undefined || isPassive(steps.get(next)!);
  };

  const nextIsUsable = (id: string) => {
    const next = after(id);
    const state = next === undefined ? undefined : steps.get(next)!;
    const element = state?.marker === undefined ? undefined : find(markOf(state));
    return element !== undefined && isUsable(element);
  };

  const reject = (step: string, cause: Act, message: string) => {
    visit!.rejected = { cause, message };
    // The page refused: the response to that input says nothing about the next one.
    held = undefined;
    send({ type: 'error', kind: 'rejected', step, message }, 'rejected', cause);
  };

  /** How long until a step whose element isn't usable has to say why. */
  const timeLeft = (timeout: number) =>
    run!.snapshot().enteredAt + timeout - Math.min(MARGIN, timeout / 4) - Date.now();

  /** Keeps the step's timer from running out while the step waits for someone, not for the page. */
  const hold = (timeout: number) => {
    const snapshot = run!.snapshot();
    if (Date.now() - snapshot.enteredAt < timeout / 4) return;
    run!.restore({ ...snapshot, enteredAt: Date.now() });
  };

  /** An agent waits for the text, and it could be a copy's. */
  const isUnsafeRead = (state: StepState) =>
    context.caller() !== undefined && isAmbiguous(markOf(state));

  /** Fails the step when its element has been missing or unusable for too long. */
  const checkElement = (id: string, state: StepState, here: Visit) => {
    const now = Date.now();
    const mark = markOf(state);
    const element = find(mark);
    const visible = element !== undefined && isVisible(element);
    if (away) {
      if (!markers.some(isMarkerVisible)) return hold(state.timeout);
      away = false;
    }
    // An element of the wrong kind, or one of two with the mark, is never used in another's place.
    const mismarked = () => (problemWith(state.kind, mark)?.problem ?? 'missing') !== 'missing';
    const usable =
      visible && (state.kind === 'read' ? !isUnsafeRead(state) : isUsable(element) && !mismarked());
    // Back at an earlier page of the journey, or at a later part of it: they are still at it.
    const elsewhere = here.seen && !visible && markers.some(isMarkerVisible);
    if (usable || elsewhere) {
      here.seen ||= usable;
      here.badSince = undefined;
      // The step waits for someone, not for the page: its timeout stands still, and the run's own
      // gap says when nobody is coming.
      if (state.kind !== 'read') hold(state.timeout);
      return;
    }
    here.badSince ??= now;
    const patience = state.kind === 'read' ? Infinity : PATIENCE;
    const waited = now - Math.max(here.badSince, lastInput);
    if (waited < patience && timeLeft(state.timeout) > 0) return;
    const kind = element !== undefined ? 'not_operable' : here.seen ? 'unexpected' : 'not_found';
    const problem = kind === 'unexpected' ? undefined : problemWith(state.kind, mark);
    if (problem) {
      // For whoever fixes the page: what the step looked for, and what was there.
      told = true;
      emit('step_error', {
        stepId: id,
        stepKind: state.kind,
        errorKind: kind,
        marker: mark.marker,
        ...(mark.value !== undefined && { value: mark.value }),
        ...problem,
      });
    }
    send({ type: 'error', kind, step: id });
  };

  /** Sends what the page shows about the step. Returns whether it sent anything. */
  const judge = (id: string, state: StepState, here: Visit): boolean => {
    const now = Date.now();

    switch (state.kind) {
      case 'branch': {
        const visible = state.cases!.filter(isMarkerVisible).map((each) => each.marker);
        if (visible.length === 0) return false;
        send({ type: 'seen', step: id, markers: visible }, 'done');
        return true;
      }
      case 'waitFor':
      case 'read': {
        if (state.url !== undefined) {
          if (!isAt(state.url)) return false;
          send({ type: 'done', step: id }, 'done');
          return true;
        }
        const element = find(markOf(state));
        const isUnsafe = state.kind === 'read' && isUnsafeRead(state);
        if (element && isVisible(element) && !isUnsafe) {
          // The value is for the agent that asked. Without one it is not read at all.
          const value = state.kind === 'read' && context.caller() !== undefined;
          send({ type: 'done', step: id, ...(value && { value: textOf(element) }) }, 'done');
          return true;
        }
        if (state.kind !== 'read') return false;
        // A read the journey can do without is passed over once the page has moved on without
        // it, or the step's time is up.
        const left = timeLeft(state.timeout);
        const movedOn = run!.snapshot().context.goal !== 'unknown' || nextShows(id);
        if (state.optional && (left <= 0 || (movedOn && now - here.since > LINGER))) {
          send({ type: 'done', step: id }, 'skipped');
          return true;
        }
        checkElement(id, state, here);
        return false;
      }
    }

    if (now < settlesAt) return false;
    const mark = markOf(state);
    const marker = token(mark);
    const element = find(mark);
    const answer = answers.get(marker);
    const passed = passedBy(id);
    const lingered = isFree(id) && nextLooks(id) && now - Math.max(lastInput, here.since) > LINGER;

    if (state.kind === 'confirm') {
      // Approved somewhere else, such as on the user's phone: the site says so on the page.
      if (state.approved !== undefined && isMarkerVisible({ marker: state.approved })) {
        send({ type: 'approve', step: id }, 'approved');
        return true;
      }
      if (answer?.verdict) {
        answers.delete(marker);
        const { verdict } = answer;
        // Out of band, pressing the control only asks for approval elsewhere.
        if (verdict === 'approve' && state.approved !== undefined) return false;
        send({ type: verdict, step: id }, verdict === 'approve' ? 'approved' : 'declined', answer);
        return true;
      }
      if (isFree(id) && (passed || lingered)) {
        send({ type: 'approve', step: id }, 'skipped');
        return true;
      }
    } else if (state.kind === 'click') {
      const clicked = click?.step === id ? click : undefined;
      if (clicked && movedOn(clicked)) {
        click = undefined;
        send({ type: 'done', step: id }, 'done', clicked);
        return true;
      }
      if (clicked) {
        const message = refusal();
        if (message !== undefined) {
          if (here.rejected?.cause === clicked) return false;
          reject(id, clicked, message);
          return true;
        }
        const waited = held !== undefined || now - clicked.at > HOLD;
        // Something after it was answered: a dialog can open and close between two looks.
        if (passed || nextIsUsable(id) || (nextLooks(id) && (waited || nextShows(id)))) {
          click = undefined;
          send({ type: 'done', step: id }, 'done', clicked);
          return true;
        }
        return false;
      }
      // The page went on without the button, such as by a key of its own.
      if (!here.nextWasVisible && nextIsUsable(id)) {
        send({ type: 'done', step: id }, 'done');
        return true;
      }
    } else {
      const cause = answer ?? passed;
      const message = cause && element && isVisible(element) ? rejectionOf(element) : undefined;
      if (cause && message !== undefined) {
        const before = here.rejected;
        if (before?.cause === cause) return false;
        // The same message after a new answer: many pages only look again at the next submit.
        if (before?.message !== message) {
          click = undefined;
          reject(id, cause, message);
          return true;
        }
      }
      if (answer) {
        answers.delete(marker);
        send({ type: 'done', step: id }, 'done', answer);
        return true;
      }
      if (passed) {
        const full = element !== undefined && hasValue(element, mark);
        if (full || isFree(id) || passed === ledHere || (click !== undefined && movedOn(click))) {
          send({ type: 'done', step: id }, isFree(id) ? 'skipped' : 'done', passed);
          return true;
        }
      } else if (lingered) {
        send({ type: 'done', step: id }, 'skipped');
        return true;
      }
    }
    // While approval is on its way, the site may show something else in place of its control.
    if (state.approved !== undefined && !(element && isVisible(element))) {
      hold(state.timeout);
      return false;
    }
    checkElement(id, state, here);
    return false;
  };

  /** Whether the thing the next step looks for already shows. */
  const nextShows = (id: string) => {
    const next = after(id);
    if (next === undefined) return false;
    const state = steps.get(next)!;
    const marks: Mark[] = [
      ...(state.marker === undefined ? [] : [markOf(state)]),
      ...(state.cases ?? []),
    ];
    return marks.some(isMarkerVisible);
  };

  const look = (marked?: ReadonlySet<Node>) => {
    if (run === undefined) return lookForStart();
    if (doneMark !== undefined) {
      const visible = isMarkerVisible(doneMark);
      // A page may take it off and set it again at once, too fast to see it gone.
      if (visible && marked?.has(find(doneMark)!)) goalWasVisible = false;
      if (visible && !goalWasVisible) noteGoal({ type: 'goal.met' });
      goalWasVisible = visible;
    }
    if (ledHere && !movedOn(ledHere)) {
      // The same page again, such as a reload or a form the site sent back: nothing was approved.
      answers.delete(token(markOf(steps.get(ledHere.step)!)));
      ledHere = undefined;
    }
    // Each step sends at most once here, plus its rejection.
    for (let i = 0; i <= steps.size * 2; i++) {
      const snapshot = run?.snapshot();
      if (run === undefined || snapshot?.status !== 'active') return;
      const id = snapshot.value;
      const state = steps.get(id);
      if (state === undefined) break;
      if (visit?.step !== id) {
        visit = { step: id, since: Date.now(), seen: false, nextWasVisible: nextIsUsable(id) };
      }
      if (judge(id, state, visit)) continue;
      break;
    }
    if (run === undefined) return;
    const now = Date.now();
    const state = steps.get(run.snapshot().value);
    const left = state === undefined ? POLL : timeLeft(state.timeout);
    soon(Math.min(...[POLL, settlesAt - now, left].filter((wait) => wait > 0)));
  };

  /** A journey that starts by waiting starts when its start marker appears. */
  const lookForStart = () => {
    const visible = isMarkerVisible(goal.start);
    if (visible && !startWasVisible && startsAlone) begin();
    startWasVisible = visible;
  };

  const safely = (body: () => void) => {
    try {
      body();
    } catch (error) {
      context.report(error);
    }
  };

  const soon = (wait: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => safely(look), wait);
  };

  /** Watches the page for changes only while there is something to see. */
  const watch = () => {
    const needed = run !== undefined || startsAlone;
    if (needed) unwatch ??= page.onChange((marked) => safely(() => look(marked)));
    else {
      unwatch?.();
      unwatch = undefined;
    }
  };

  /** The answer an event gives at a confirmation. `retract` when a box is unticked again. */
  const verdictOf = (event: Event, target: Element, mark: Mark) => {
    const { type } = event;
    // Only inside the one marked confirmation: a copy elsewhere on the page must not approve.
    const marked = markedAround(target, mark);
    if (marked === null || isAmbiguous(mark)) return undefined;
    if (type === 'click') {
      if (within(target, { marker: `${mark.marker}-decline` })) return 'decline';
      if (within(target, { marker: `${mark.marker}-approve` })) return 'approve';
    }
    // Escape, or anything else that cancels a `<dialog>`.
    if (type === 'cancel') return 'decline';
    const box = boxOf(target);
    if (box) return type === box.event ? (box.ticks ? 'approve' : 'retract') : undefined;
    // A click in a dialog is an answer only on a button with its own marker.
    return type === 'click' && isButton(marked) ? 'approve' : undefined;
  };

  const onInput = (event: Event, target: Element) => {
    const act: Act = { actor: context.actor(), isTrusted: event.isTrusted };
    if (run === undefined) {
      const starts =
        event.type !== 'focusout' &&
        event.type !== 'cancel' &&
        !startsAlone &&
        (within(target, goal.start) ||
          (initial.marker !== undefined && within(target, markOf(initial))));
      if (starts) begin();
      if (run === undefined) return;
    }
    if (event.type !== 'focusout') {
      lastInput = Date.now();
      // Anything done on the page, part of the journey or not, says the visit is alive.
      run.send({ type: 'activity' });
    }

    let matters = false;
    if (
      typing &&
      (typing.element === target ? event.type !== 'input' : event.type !== 'focusout')
    ) {
      const { element, act: typist } = typing;
      // A click in the field being typed in only moves the cursor.
      if (element !== target || event.type !== 'click') {
        for (const state of steps.values()) {
          if (state.kind !== 'fill' || !within(element, markOf(state))) continue;
          answers.set(token(markOf(state)), typist);
          matters = true;
        }
        typing = undefined;
      }
    }
    if (event.type === 'input') typing = { element: target, act };

    for (const [step, state] of steps) {
      if (state.marker === undefined) continue;
      const mark = markOf(state);
      const marker = token(mark);
      if (isField(state)) {
        const element = markedAround(target, mark) ?? find(mark);
        if (element === undefined) continue;
        if (!element.contains(target) && !isOptionOf(target, element)) continue;
        if (!answersField(event, target, element)) continue;
        answers.set(marker, act);
        // What the user puts in after a call joined the run stands when the agent calls again.
        if (act.actor === undefined && context.channel() !== 'page') {
          const keep = context.keep();
          keep.changed = [...(keep.changed ?? []), step];
        }
        matters = true;
      } else if (state.kind === 'confirm' && act.actor === undefined) {
        // Only the person can answer. An adapter that clicks here has answered nothing.
        const verdict = verdictOf(event, target, mark);
        if (verdict === undefined) continue;
        lastAnswer = undefined;
        if (verdict === 'retract') answers.delete(marker);
        else {
          const { isTrusted } = act;
          lastAnswer = { step, url: location.href, at: Date.now(), isTrusted, verdict };
          answers.set(marker, lastAnswer);
        }
        matters = true;
      }
    }

    if (event.type === 'click' && target.closest(':disabled, [aria-disabled=true]') === null) {
      for (const [id, state] of path(run.snapshot().value)) {
        if (state.kind !== 'click') continue;
        if (within(target, markOf(state))) {
          click = { ...act, step: id, url: location.href, at: Date.now() };
          matters = true;
          break;
        }
        // A button before it that is still there has yet to be clicked.
        if (isMarkerVisible(markOf(state))) break;
      }
    }
    if (matters) {
      settlesAt = Date.now() + SETTLE;
      soon(SETTLE);
    }
  };

  const remove = page.add({
    input: (event, target) => safely(() => onInput(event, target)),
    // Leaving ends nothing: the visitor may be on their way to the journey's next page. The page
    // that loads next decides, from when something last happened.
    leave: () => safely(save),
    // What this page remembers is from before the visitor left. The pages after it may have moved
    // the run, or ended it: what they kept is what counts.
    back: () =>
      safely(() => {
        const old = run;
        run = visit = click = held = typing = lastAnswer = ledHere = undefined;
        answers = new Map();
        resume();
        if (run === undefined) {
          old?.stop();
          delete context.keep().owed;
        }
        watch();
      }),
  });
  const { response } = goal.done;
  const unwatchResponses =
    response &&
    watchResponses({
      goal: response,
      report: context.report,
      found(event) {
        if (run === undefined) return;
        noteGoal(event);
        if (run === undefined) return;
        // The page has yet to show what the response means, such as the fields it refuses.
        settlesAt = Date.now() + SETTLE;
        soon(SETTLE);
      },
    });
  watch();
  safely(resume);
  safely(() => run === undefined && lookForStart());

  return () => {
    clearTimeout(timer);
    clearRun(journey.id);
    remove();
    unwatch?.();
    unwatchResponses?.();
    run = undefined;
  };
}
