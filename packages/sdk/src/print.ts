/** Differs from page load to page load, so a print means nothing outside this page. */
export const SALT = Math.random() * 2 ** 32;

/** A number to compare a value by, instead of keeping it. */
export const print = (value: unknown, salt = SALT): number => {
  let hash = salt | 0;
  for (const each of String(value ?? '')) hash = Math.imul(hash ^ each.codePointAt(0)!, 16777619);
  return hash;
};
