import type { SiteBundle } from '@stephook/protocol';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFlag = (value: unknown) => value === undefined || typeof value === 'boolean';

const isText = (value: unknown) => value === undefined || typeof value === 'string';

const isList = (value: unknown, each: (item: unknown) => boolean = () => true) =>
  Array.isArray(value) && value.every(each);

const isMap = (value: unknown, each: (item: unknown) => boolean) =>
  value === undefined || (isObject(value) && Object.values(value).every(each));

const isName = (value: unknown) => typeof value === 'string';

/**
 * The page's own check: only that reading the bundle can't go wrong. `validateBundle` in
 * `@stephook/protocol/validate` is the full one, and StepHook runs it before it signs. Unknown
 * fields pass, so a newer bundle still works.
 */
export function isBundle(value: unknown): value is SiteBundle {
  return (
    isObject(value) &&
    typeof value.site === 'string' &&
    Number.isSafeInteger(value.version) &&
    (value.version as number) > 0 &&
    isText(value.configHash) &&
    isText(value.ingest) &&
    // A text here would make the host check a search inside it.
    (value.allowedHosts === undefined || isList(value.allowedHosts, isName)) &&
    isList(
      value.journeys,
      (journey) => isObject(journey) && isName(journey.id) && Array.isArray(journey.steps),
    ) &&
    isObject(value.killed) &&
    isFlag(value.killed.site) &&
    isList(value.killed.journeys, isName) &&
    isObject(value.settings) &&
    isObject(value.settings.journeys) &&
    Object.values(value.settings.journeys).every(
      (journey) =>
        isObject(journey) &&
        isFlag(journey.enabled) &&
        (journey.expose === undefined || isList(journey.expose, isName)) &&
        (journey.tool === undefined ||
          (isObject(journey.tool) &&
            isText(journey.tool.name) &&
            isText(journey.tool.description))) &&
        isMap(journey.confirm, (confirm) => isObject(confirm) && isFlag(confirm.required)),
    )
  );
}
