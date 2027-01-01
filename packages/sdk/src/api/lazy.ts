/** The API tools as the shell holds them. Their code loads once a page gives `apis`. */
import type { ApiTools } from '../seams';
import type { createApiTools } from './tools';
import type { ApiOptions } from './options';

const FUNCTIONS = ['user', 'confirm'] as const;

type Create = typeof createApiTools;

export const lazyApi =
  (load: () => Promise<Create>) =>
  (inside: Parameters<Create>[0]): ApiTools => {
    const given: ApiOptions = {};
    let made: ReturnType<Create> | undefined;
    let loading: Promise<unknown> | undefined;
    return {
      options: ['apis', ...FUNCTIONS],
      init(input) {
        for (const name of FUNCTIONS) {
          if (typeof input[name] === 'function') Object.assign(given, { [name]: input[name] });
        }
        if (input.apis) given.apis = input.apis;
        if (!given.apis) return;
        if (made) void made.refresh();
        loading ??= load()
          .then((create) => (made = create(inside, given)).refresh())
          .catch((error: unknown) => {
            // The next one who asks tries again.
            loading = undefined;
            inside.bus.report('api.load', error);
          });
      },
      async tools() {
        if (given.apis && !loading) this.init({});
        await loading;
        return made?.tools() ?? [];
      },
      isAsking: () => made?.isAsking() ?? false,
    };
  };
