import { describe, expect, it } from 'vitest';
import { browserError } from '../src/browser';

describe('a browser that does not start', () => {
  it("names a coding agent's sandbox when the system refused the browser", () => {
    // What Playwright says on a Mac, inside Codex's sandbox.
    const error = browserError(
      [
        'browserType.launch: Target page, context or browser has been closed',
        'Browser logs:',
        '[FATAL:base/apple/mach_port_rendezvous_mac.cc:159] Check failed: kr == KERN_SUCCESS. bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer.84830: Permission denied (1100)',
      ].join('\n'),
    );
    expect(error.code).toBe('browser_blocked');
    expect(error.message).toContain('outside the sandbox');
    expect(error.message).not.toContain('has been closed');
  });

  it('says how to install a browser when there is none', () => {
    const error = browserError("browserType.launch: Executable doesn't exist at /x/chrome");
    expect(error.code).toBe('browser_missing');
  });

  it('gives the reason it was given for anything else', () => {
    const error = browserError('browserType.launch: Timeout 180000ms exceeded.\nCall log:');
    expect(error.code).toBe('browser_failed');
    expect(error.message).toContain('Timeout 180000ms exceeded.');
  });
});
