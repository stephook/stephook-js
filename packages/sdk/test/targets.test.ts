/**
 * Both targets feed the interpreter the same step events: `markup` from what happens on the
 * page, `webmcp` from performing the steps of a tool call. The same sequence must end the same
 * way; only `webmcp` carries `read` values, because there the agent gets them in the result.
 */
import { compileJourney } from '@stephook/protocol';
import { describe, expect, it } from 'vitest';
import { createMachine } from '../src/engine';
import { scenarios, type Target } from './sequences';

const run = (scenario: (typeof scenarios)[number], target: Target) => {
  const machine = createMachine(compileJourney(scenario.journey));
  for (const event of scenario.events(target)) machine.send(event);
  return machine.snapshot();
};

describe('markup and webmcp', () => {
  it.each(scenarios)('end $name the same way', (scenario) => {
    const markup = run(scenario, 'markup');
    const webmcp = run(scenario, 'webmcp');
    expect(markup.value).toBe(scenario.value);
    expect(webmcp.value).toBe(markup.value);
    expect({ ...webmcp.context, results: {} }).toEqual({ ...markup.context, results: {} });
  });

  it('return read values on webmcp only', () => {
    const [quote] = scenarios;
    expect(run(quote!, 'webmcp').context.results).toEqual({ 'quote-total': '$82.10' });
    expect(run(quote!, 'markup').context.results).toEqual({});
  });
});
