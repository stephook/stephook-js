import {
  stepId,
  walkSteps,
  type Adapter,
  type JourneyData,
  type SiteBundle,
  type TargetingRule,
} from '@stephook/protocol';
import type { Recognition } from './agent';

/** A value, and the layer it came from, for events. */
export interface Resolved<T> {
  value: T;
  source: 'variant' | 'rule' | 'settings' | 'default';
}

/** The only texts settings and experiments change: what agents read about the journey's tool. */
export type ToolText = 'name' | 'description';

export interface Resolver {
  /**
   * The visit's experiment variant, then the matching rule's variant (descriptions only), then
   * settings, then the journey's own. `undefined` if none has one.
   */
  tool(field: ToolText): Resolved<string | undefined>;
  /** The first targeting rule that matches the visitor, if any. */
  rule(): TargetingRule | undefined;
  /** Whether agents' ways in offer the journey to this visitor. Never when it is stopped. */
  offered(): boolean;
  /** The adapters that offer the journey: settings, then the journey's own, else none. */
  expose(): Resolved<readonly Adapter[]>;
  confirmRequired(stepId: string): Resolved<boolean>;
  /**
   * Whether the journey is stopped: a kill switch, everything halted, or switched off in settings
   * with no rule that switches it on for this visitor. A stopped journey is not observed either.
   */
  stopped(): boolean;
}

export interface Layers {
  /** This visit's experiment variant, by key: `<journey id>.tool.name` or `.tool.description`. */
  variant: (key: string) => string | undefined;
  /** The site bundle in use: its settings, and what it stops. */
  bundle: () => SiteBundle | undefined;
  /** Whether every journey is stopped, whatever the bundle says. */
  halted?: () => boolean | undefined;
  /** Who the visitor is taken to be, once that is known. */
  visitor?: () => Recognition | undefined;
}

/** Reads an own property: a journey may be called `constructor`. */
const own = <T>(record: Record<string, T> | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

/** Every lever of one journey. The observer and the adapters read levers only through this. */
export function createResolver(journey: JourneyData, layers: Layers): Resolver {
  const confirms = new Map<string, boolean>();
  /** Confirmations only the account holder can pass. Settings never make one optional. */
  const holderOnly = new Set<string>();
  for (const step of walkSteps(journey.steps)) {
    if (step.confirm === undefined) continue;
    confirms.set(stepId(step), step.required ?? true);
    if ((step.level ?? 'ask') !== 'ask') holderOnly.add(stepId(step));
  }
  const settings = () => own(layers.bundle()?.settings.journeys, journey.id);
  const rule = () => {
    const visitor = layers.visitor?.();
    if (!visitor) return undefined;
    // The page's check of a bundle passes fields it doesn't know, so nothing here is trusted.
    const rules: unknown = settings()?.targeting;
    return Array.isArray(rules)
      ? (rules as (TargetingRule | undefined)[]).find(
          (rule) =>
            rule?.agent === visitor.agent &&
            (rule.name === undefined || rule.name === visitor.name),
        )
      : undefined;
  };
  const stopped = () => {
    const bundle = layers.bundle();
    if (layers.halted?.()) return true;
    if (bundle?.killed.site || bundle?.killed.journeys.includes(journey.id)) return true;
    // A rule decides for the visitors it matches, so it can switch the journey on for them.
    return !rule()?.enabled && settings()?.enabled === false;
  };

  return {
    tool(field) {
      const variant = layers.variant(`${journey.id}.tool.${field}`);
      if (variant !== undefined) return { value: variant, source: 'variant' };
      const id = rule()?.variant;
      const text = field === 'description' && id ? own(settings()?.variants, id) : undefined;
      if (typeof text?.description === 'string') return { value: text.description, source: 'rule' };
      const set = settings()?.tool?.[field];
      if (set !== undefined) return { value: set, source: 'settings' };
      return { value: journey.tool?.[field], source: 'default' };
    },
    expose() {
      const set = settings()?.expose;
      if (set !== undefined) return { value: set, source: 'settings' };
      return { value: journey.expose ?? [], source: 'default' };
    },
    confirmRequired(step) {
      const set = own(settings()?.confirm, step)?.required;
      if (set !== undefined && !(set === false && holderOnly.has(step))) {
        return { value: set, source: 'settings' };
      }
      // A step the journey doesn't have: asking is the safe answer.
      return { value: confirms.get(step) ?? true, source: 'default' };
    },
    rule,
    offered: () => !stopped() && (rule()?.enabled ?? true),
    stopped,
  };
}
