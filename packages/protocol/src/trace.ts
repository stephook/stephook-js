/** What names a piece of work that calls tools, and which of its calls belong together. */

/** The name of a kind of work, such as `support-chat`. The company's developers choose it. */
export const workflowNamePattern = /^[A-Za-z0-9_.-]{1,64}$/;

/** An id with an `@` is taken for somebody's address, and StepHook takes none. */
export const traceIdPattern = /^[^@]{1,128}$/;
