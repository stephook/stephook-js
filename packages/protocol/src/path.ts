/** A place in a document, as the keys that lead to it: `['steps', 3, 'fill']`. Empty for all of it. */
export type DocumentPath = readonly (string | number)[];

/** Writes a place as text: `$.steps[3].fill`. A key that isn't a plain name is quoted: `$["a b"]`. */
export const pathText = (at: DocumentPath): string =>
  at.reduce<string>((out, key) => {
    if (typeof key === 'number') return `${out}[${key}]`;
    return out + (/^[A-Za-z_$][\w$-]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`);
  }, '$');
