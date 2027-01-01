/** What a page gives `stephook.init` so that its product team can build tools from its own API. */

/**
 * Who may make a call: `anyone`, or only a user who is signed in. A call other than a `GET` is taken to
 * change something, so the user is asked first. `reads: true` says that this one doesn't, such as a
 * search that is a `POST`.
 */
export type ApiCallAccess =
  'anyone' | 'signed-in' | { who: 'anyone' | 'signed-in'; reads?: boolean };

/** A request as it is about to be sent. */
export interface ApiRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  /** JSON text or a form. Absent where there is no body. */
  body?: string | URLSearchParams | FormData;
}

/** What a client of your own may answer with: a `Response`, or what axios gives. */
export type ApiAnswer = Response | { status: number; data?: unknown };

/** One of your own services. */
export interface Api {
  /** Its address, such as `https://api.shop.com` or `/api`. */
  url: string;
  /**
   * Every call a tool may make, such as `{ 'GET /orders/:id': 'signed-in' }`. Nothing else can be
   * reached, whatever is published in StepHook. Your service still checks each call, as it does today.
   */
  calls: Record<string, ApiCallAccess>;
  /**
   * The headers your page sends, such as `Authorization`. It is asked at each call, and StepHook keeps
   * nothing of the answer. Leave it out when cookies are enough. Return nothing when nobody is signed in.
   */
  headers?: (
    request: ApiRequest,
  ) => ApiHeaders | null | undefined | Promise<ApiHeaders | null | undefined>;
  /** `include` when the service is on another origin and reads a cookie. */
  credentials?: 'same-origin' | 'include' | 'omit';
  /**
   * Your own client in place of the browser's `fetch`, for one that refreshes a token or tries again:
   * `(url, { method, headers, body, signal }) => axios({ url, method, headers, data: body, signal })`.
   */
  fetch?: (
    url: string,
    request: Omit<ApiRequest, 'url'> & { signal: AbortSignal },
  ) => Promise<ApiAnswer>;
}

export type ApiHeaders = Record<string, string> | Headers;

/** A question for the user, before a tool changes something. */
export interface Confirmation {
  /** What is about to happen, such as "Cancel an order". */
  title: string;
  /** Everything that is sent, each with what your product team calls it. */
  values: { label: string; value: string }[];
  /** All of it as text, ready to show. */
  text: string;
  /** Aborts when the question is no longer needed: close it. */
  signal: AbortSignal;
}

export interface ApiOptions {
  /**
   * Your own services, by a name of your choice, for the tools your product team builds from them. Only
   * in the npm package: the script tag has no room for it.
   */
  apis?: Record<string, Api>;
  /**
   * Who is signed in: anything that differs from user to user, such as an id, and nothing when nobody
   * is. It is asked each time and never leaves the page. Without it, no tool is offered whose call needs
   * a user who is signed in.
   */
  user?: () => string | number | null | undefined | Promise<string | number | null | undefined>;
  /**
   * Asks the user before a tool of `apis` changes something, and answers whether they said yes. Only
   * `true` is a yes. `({ text }) => window.confirm(text)` is enough to start with. Without it, tools
   * that change something aren't offered.
   */
  confirm?: (question: Confirmation) => boolean | Promise<boolean>;
}
