import { BATCH_MAX_BYTES, BATCH_MAX_EVENTS, isLoopback } from '@stephook/protocol';
import type { SentEvent } from './events';

export interface Beacon {
  /** Takes an event to send. It leaves with the next batch. */
  add(event: SentEvent): void;
  /** Sends what is waiting, if there is somewhere to send it. */
  flush(): void;
}

/** The most events kept while there is nowhere to send them yet. The oldest go first. */
const WAITING = 200;
/** The longest an event waits for others to leave with. */
const DELAY = 5_000;

/** An event as it is sent: without what was thrown, which stays on the page. */
export function toWire(event: SentEvent): Record<string, unknown> {
  if (!('error' in event)) return event;
  const sent: Record<string, unknown> = { ...event };
  delete sent.error;
  return sent;
}

/**
 * Hands the browser one batch, to send even if the page goes. A string leaves as `text/plain`, which
 * needs no preflight request.
 *
 * StepHook keeps a batch only from one of the site's own hosts, which it reads from `Origin`. On a
 * page whose referrer policy is `no-referrer` or `same-origin`, Firefox and Safari send `sendBeacon`
 * with `Origin: null`; a CORS request always says the origin. Firefox before 133 has no `keepalive`.
 */
function send(url: string, body: string): void {
  if ('keepalive' in Request.prototype) {
    fetch(url, { method: 'POST', body, keepalive: true, credentials: 'omit' }).catch(() => {
      // Offline or blocked: those events are lost.
    });
  } else navigator.sendBeacon(url, body);
}

const size = (text: string) => new TextEncoder().encode(text).length;

/**
 * Sends events to StepHook in batches: when a run ends, when a batch fills, some seconds after an
 * event, and when the page is left. Leaving is the last resort, not the plan: on a site whose
 * service worker lets the request pass, the browser drops it with the page.
 *
 * `target` is the address the site's checked bundle names: until there is one, events wait and
 * nothing is sent. It never throws into the page, and it never asks twice.
 */
export function createBeacon(target: () => string | undefined): Beacon {
  let waiting: { text: string; bytes: number }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    try {
      const url = target();
      if (url === undefined) return;
      // Plain HTTP only to this machine, where event ingest runs in development.
      if (!url.startsWith('https://') && !isLoopback(new URL(url).hostname)) return;
      while (waiting.length > 0) {
        const batch: string[] = [];
        // The brackets and the name around the events.
        let bytes = 16;
        while (
          waiting.length > 0 &&
          batch.length < BATCH_MAX_EVENTS &&
          bytes + waiting[0]!.bytes + 1 <= BATCH_MAX_BYTES
        ) {
          const next = waiting.shift()!;
          batch.push(next.text);
          bytes += next.bytes + 1;
        }
        // One event too big to send alone: it goes, or it would block the rest for good.
        if (batch.length === 0) waiting.shift();
        else send(url, `{"events":[${batch.join(',')}]}`);
      }
    } catch {
      // Events that can't be sent are lost. The page carries on.
    }
  };

  const onHide = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  addEventListener('pagehide', flush);
  // A page on a phone is often frozen without `pagehide`.
  document.addEventListener('visibilitychange', onHide);

  return {
    add(event) {
      try {
        const text = JSON.stringify(toWire(event));
        waiting.push({ text, bytes: size(text) });
        if (waiting.length > WAITING) waiting = waiting.slice(-WAITING);
        const bytes = waiting.reduce((sum, each) => sum + each.bytes + 1, 16);
        if (waiting.length >= BATCH_MAX_EVENTS || bytes >= BATCH_MAX_BYTES) flush();
        else if (event.type === 'run_ended') {
          // The visitor often leaves next. What the same moment still adds goes along.
          clearTimeout(timer);
          timer = setTimeout(flush);
        } else timer ??= setTimeout(flush, DELAY);
      } catch {
        // An event that can't be written down is not sent.
      }
    },
    flush,
  };
}
