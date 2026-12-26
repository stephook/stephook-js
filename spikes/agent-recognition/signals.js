// Records cooperative signals for one visit to the spike page. Nothing here blocks, traps or
// changes what a visitor sees: it only watches, then posts what it saw to the spike server.
(() => {
  const started = performance.now();
  const record = {
    label: new URLSearchParams(location.search).get('label') ?? 'unlabelled',
    userAgent: navigator.userAgent,
    webdriver: navigator.webdriver === true,
    automationGlobals: Object.keys(window).filter((key) =>
      /^(cdc_|__playwright|__pw|__selenium|__webdriver|_phantom|callPhantom|domAutomation)/.test(
        key,
      ),
    ),
    webmcpCalls: 0,
    events: { trusted: 0, untrusted: 0 },
    pointerMoves: 0,
    clicks: [],
    fields: {},
    keyIntervals: [],
    completed: false,
    ms: 0,
  };

  let lastMove = -Infinity;
  let lastKey;
  const now = () => performance.now() - started;
  const field = (target) =>
    target instanceof HTMLElement && target.dataset.stephook
      ? (record.fields[target.dataset.stephook] ??= {
          kind: target.localName,
          keys: 0,
          pastes: 0,
          inputs: 0,
          firstInput: null,
        })
      : undefined;

  const watch = (type, handle) =>
    addEventListener(
      type,
      (event) => {
        record.events[event.isTrusted ? 'trusted' : 'untrusted'] += 1;
        handle?.(event);
      },
      { capture: true, passive: true },
    );

  watch('pointermove', () => {
    record.pointerMoves += 1;
    lastMove = now();
  });
  watch('click', (event) => {
    const at = now();
    record.clicks.push({
      trusted: event.isTrusted,
      // A click with no pointer movement just before it: keyboard, assistive tech or automation.
      movedBefore: at - lastMove < 1000,
      detail: event.detail,
      // A keyboard or screen-reader activation reports (0, 0).
      atOrigin: event.clientX === 0 && event.clientY === 0,
    });
  });
  watch('keydown', (event) => {
    const at = now();
    if (lastKey !== undefined && event.key.length === 1) record.keyIntervals.push(at - lastKey);
    if (event.key.length === 1) lastKey = at;
    const each = field(event.target);
    if (each) each.keys += 1;
  });
  watch('paste', (event) => {
    const each = field(event.target);
    if (each) each.pastes += 1;
  });
  watch('input', (event) => {
    const each = field(event.target);
    if (!each) return;
    each.inputs += 1;
    each.firstInput ??= now();
  });

  // A WebMCP call is exact: only an agent makes one.
  const context = document.modelContext ?? navigator.modelContext;
  context?.registerTool?.({
    name: 'get_quote',
    description: 'Get a car insurance quote',
    inputSchema: {
      type: 'object',
      properties: { zip: { type: 'string' }, make: { type: 'string' } },
      required: ['zip', 'make'],
    },
    execute: async ({ zip, make }) => {
      record.webmcpCalls += 1;
      document.querySelector('[data-stephook=zip]').value = zip;
      document.querySelector('[data-stephook=make]').value = make;
      document.querySelector('[data-stephook=send]').click();
      return { status: 'succeeded' };
    },
  });

  const send = () => {
    record.ms = Math.round(now());
    navigator.sendBeacon('/record', JSON.stringify(record));
  };
  document.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    record.completed = true;
    document.querySelector('[data-stephook=result]').hidden = false;
    send();
  });
  addEventListener('pagehide', () => record.completed || send());
})();
