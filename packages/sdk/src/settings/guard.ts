import type { Settings } from '@stephook/protocol';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFlag = (value: unknown) => value === undefined || typeof value === 'boolean';

const isMap = (value: unknown, each: (item: unknown) => boolean) =>
  value === undefined || (isObject(value) && Object.values(value).every(each));

/**
 * The page's own check: only that reading the file can't go wrong. `validateSettings` in
 * `@stephook/protocol/validate` is the full one. Unknown fields pass, so a newer file still works.
 */
export function isSettings(value: unknown): value is Settings {
  return (
    isObject(value) &&
    typeof value.site === 'string' &&
    typeof value.environment === 'string' &&
    Number.isSafeInteger(value.version) &&
    (value.version as number) > 0 &&
    isFlag(value.paused) &&
    isObject(value.journeys) &&
    Object.values(value.journeys).every(
      (journey) =>
        isObject(journey) &&
        isFlag(journey.enabled) &&
        (journey.toolName === undefined || typeof journey.toolName === 'string') &&
        isMap(journey.text, (text) => typeof text === 'string') &&
        isMap(journey.confirm, (confirm) => isObject(confirm) && isFlag(confirm.required)),
    )
  );
}
