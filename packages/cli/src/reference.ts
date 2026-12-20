// What the CLI reference in the docs is generated from. It holds data only: the commands and their
// flags, the exit codes, the environment variables and the checks.
import { CHECKS } from './check/rules';
import { DEFINITIONS, ENVIRONMENT, EXIT_CODES } from './definitions';

export const reference = {
  commands: DEFINITIONS,
  exitCodes: EXIT_CODES,
  environment: ENVIRONMENT,
  checks: CHECKS,
};
