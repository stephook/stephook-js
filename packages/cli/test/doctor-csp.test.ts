import { describe, expect, it } from 'vitest';
import { cspBlocks } from '../src/commands/doctor';
import { FakeStepHook, harness } from './fake';

/** Runs `doctor --url https://shop.example/pricing` with a robots.txt that allows everything. */
async function doctorWith(csp: string | undefined, status = 200) {
  const h = await harness(new FakeStepHook());
  const asked: string[] = [];
  h.ctx.fetch = (async (input: string | URL) => {
    const url = new URL(String(input));
    asked.push(url.href);
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /\n');
    const headers = new Headers();
    if (csp !== undefined) headers.set('content-security-policy', csp);
    return new Response('<html></html>', { status, headers });
  }) as typeof fetch;
  const result = await h.run('doctor', '--url', 'https://shop.example/pricing');
  return { result, asked };
}

describe('stephook doctor --url and the Content-Security-Policy', () => {
  it('reads robots.txt and the page itself, and is fine when there is no policy', async () => {
    const { result, asked } = await doctorWith(undefined);
    expect(asked).toEqual(['https://shop.example/robots.txt', 'https://shop.example/pricing']);
    expect(result.out).toContain("shop.example's robots.txt lets agents read /steps");
    expect(result.out).toContain('shop.example sends no Content-Security-Policy header');
    expect(result.out).not.toContain('Content-Security-Policy leaves');
  });

  it('is fine when the policy allows both StepHook origins', async () => {
    const { result } = await doctorWith(
      "default-src 'self'; connect-src 'self' https://cdn.stephook.com https://e.stephook.com",
    );
    expect(result.out).toContain(
      "shop.example's Content-Security-Policy lets the page connect to StepHook",
    );
  });

  it('warns when connect-src leaves out the CDN', async () => {
    const { result } = await doctorWith("connect-src 'self' https://e.stephook.com");
    expect(result.out).toContain(
      "shop.example's Content-Security-Policy leaves https://cdn.stephook.com out of connect-src, so no journey loads",
    );
  });

  it('warns when connect-src leaves out the events endpoint', async () => {
    const { result } = await doctorWith("connect-src 'self' https://cdn.stephook.com");
    expect(result.out).toContain(
      "shop.example's Content-Security-Policy leaves https://e.stephook.com out of connect-src, so results never reach StepHook",
    );
  });

  it("does not judge an error page's own policy", async () => {
    const { result } = await doctorWith("default-src 'none'", 403);
    expect(result.out).toContain(
      '▲ Could not check the Content-Security-Policy: https://shop.example/pricing answered 403',
    );
    expect(result.out).not.toContain('Content-Security-Policy leaves');
  });

  it('falls back to default-src when there is no connect-src, and names both when both are missing', async () => {
    const { result } = await doctorWith("default-src 'self' https://cdn.stephook.com");
    expect(result.out).toContain(
      "shop.example's Content-Security-Policy leaves https://e.stephook.com out of default-src",
    );
    const none = await doctorWith("default-src 'none'");
    expect(none.result.out).toContain(
      "shop.example's Content-Security-Policy leaves https://cdn.stephook.com and https://e.stephook.com out of default-src, so no journey loads and results never reach StepHook",
    );
  });

  it('is fine when the policy has neither connect-src nor default-src', async () => {
    const { result } = await doctorWith("img-src 'self' data:");
    expect(result.out).toContain(
      "shop.example's Content-Security-Policy lets the page connect to StepHook",
    );
    expect(result.out).not.toContain('Content-Security-Policy leaves');
  });
});

describe('cspBlocks', () => {
  it('returns undefined when connections are not restricted', () => {
    expect(cspBlocks("img-src 'self'")).toBeUndefined();
    expect(
      cspBlocks("default-src 'none'; connect-src https://cdn.stephook.com https://e.stephook.com"),
    ).toBeUndefined();
    expect(cspBlocks('connect-src https://*.stephook.com')).toBeUndefined();
    expect(cspBlocks('connect-src https:')).toBeUndefined();
    expect(cspBlocks('connect-src *')).toBeUndefined();
  });

  it('matches a source with no scheme, or with http, as browsers do', () => {
    expect(cspBlocks('connect-src cdn.stephook.com e.stephook.com')).toBeUndefined();
    expect(cspBlocks('connect-src *.stephook.com:*')).toBeUndefined();
    expect(cspBlocks('connect-src http://cdn.stephook.com http://e.stephook.com')).toBeUndefined();
    expect(cspBlocks('connect-src http:')).toBeUndefined();
    expect(cspBlocks("connect-src 'self' data: stephook.com")).toEqual({
      directives: ['connect-src'],
      missing: ['https://cdn.stephook.com', 'https://e.stephook.com'],
    });
  });

  it('accepts the default https port and ignores other ports', () => {
    expect(
      cspBlocks('connect-src https://cdn.stephook.com:443 https://e.stephook.com:8443'),
    ).toEqual({ directives: ['connect-src'], missing: ['https://e.stephook.com'] });
  });

  it('reads directive names without caring about case', () => {
    expect(cspBlocks("Connect-Src 'self'")).toEqual({
      directives: ['connect-src'],
      missing: ['https://cdn.stephook.com', 'https://e.stephook.com'],
    });
  });

  it("treats an empty connect-src or 'none' as blocking everything", () => {
    expect(cspBlocks('connect-src')).toEqual({
      directives: ['connect-src'],
      missing: ['https://cdn.stephook.com', 'https://e.stephook.com'],
    });
    expect(cspBlocks("connect-src 'none'")).toEqual({
      directives: ['connect-src'],
      missing: ['https://cdn.stephook.com', 'https://e.stephook.com'],
    });
  });

  it('keeps the first of a repeated directive', () => {
    expect(
      cspBlocks("connect-src https://cdn.stephook.com https://e.stephook.com; connect-src 'none'"),
    ).toBeUndefined();
  });

  it('applies every policy in a header that holds more than one', () => {
    expect(
      cspBlocks(
        'connect-src https://cdn.stephook.com https://e.stephook.com, default-src https://cdn.stephook.com',
      ),
    ).toEqual({ directives: ['default-src'], missing: ['https://e.stephook.com'] });
  });
});
