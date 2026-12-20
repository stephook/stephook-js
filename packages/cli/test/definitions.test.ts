import { expect, test } from 'vitest';
import { COMMANDS } from '../src/main';

test('every command and every flag says what it does', () => {
  for (const [name, command] of Object.entries(COMMANDS)) {
    expect(command.description, name).toMatch(/\.$/);
    for (const [flag, option] of Object.entries(command.options ?? {})) {
      expect(option.description, `${name} --${flag}`).toMatch(/\.$/);
      if (option.type === 'string') expect(option.value, `${name} --${flag}`).toBeTruthy();
    }
  }
});

test('the usage line of a command names every flag it takes', () => {
  for (const [name, command] of Object.entries(COMMANDS)) {
    for (const flag of Object.keys(command.options ?? {})) {
      expect(command.usage, name).toContain(`--${flag}`);
    }
  }
});
