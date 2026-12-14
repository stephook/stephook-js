import { toJourneyData } from './data';
import type { Journey } from './journey';
import type { KeyedText } from './keyed-text';
import { stepId, walkSteps } from './walk';

export interface TextKey {
  key: string;
  /** The text in code, or `undefined` when the journey doesn't set one. */
  default: KeyedText | undefined;
}

/** Every text that settings and experiments can change, with its default, in journey order. */
export function listKeys(journey: Journey): TextKey[] {
  const data = toJourneyData(journey);
  const keys: TextKey[] = [
    { key: `${data.id}.description`, default: data.description },
    { key: `${data.id}.title`, default: data.title },
  ];
  for (const step of walkSteps(data.steps)) {
    const prefix = `${data.id}.${stepId(step)}`;
    if (step.confirm !== undefined || step.takeOver !== undefined) {
      keys.push({ key: `${prefix}.text`, default: step.text });
    } else if (step.fill !== undefined || step.choose !== undefined) {
      keys.push(
        { key: `${prefix}.label`, default: step.schema.title },
        { key: `${prefix}.description`, default: step.schema.description },
      );
    } else if (step.read !== undefined) {
      keys.push({ key: `${prefix}.description`, default: step.schema?.description });
    }
  }
  return keys;
}
