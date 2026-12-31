/** A random id. `randomUUID` is only there on a secure page: elsewhere any random id will do. */
export const newId = () =>
  crypto.randomUUID?.() ?? String(crypto.getRandomValues(new Uint32Array(4))).replaceAll(',', '-');
