import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectPlace, projectRoot } from '@stephook/protocol/local';
import { startDevServer } from '../src/commands/dev';
import type { Context } from '../src/context';
import type { CredentialStore } from '../src/credentials';
import { main } from '../src/main';
import { Cancelled } from '../src/prompt';

export interface Recorded {
  method: string;
  path: string;
  authorization: string | null;
  body: string | undefined;
  /** The `StepHook-Origin` header, which says a coding agent is writing. */
  origin: string | null;
}

export interface FakeSite {
  id: string;
  name: string;
  environments: { name: string; siteKey: string }[];
  bundle?: Record<string, unknown>;
  draft?: Record<string, unknown>;
}

/** StepHook's API as the CLI sees it, held in memory. Tokens: `shu_user` and `shs_<siteId>`. */
export class FakeStepHook {
  requests: Recorded[] = [];
  sites: FakeSite[] = [];
  role: 'admin' | 'editor' | 'viewer' = 'admin';
  /** What `/auth/device/token` answers, in turn, before it approves. */
  pending: string[] = ['authorization_pending'];
  deviceName: string | undefined;
  /** How many times `/me` still says there are terms to accept. Until then, all else is refused. */
  termsFor = 0;
  /** The page to accept them on, as the API gives it. */
  acceptUrl = 'https://app.stephook.com/accept-terms';
  /** Where the sign-in page is said to be. StepHook's own origin unless a test changes it. */
  verificationOrigin: string | undefined;
  /** Tokens `/auth/token/revoke` ended, and what that route answers. */
  revoked = new Set<string>();
  revokeStatus = 200;
  elements = new Map<string, { key: string; inLastReport: boolean }[]>();
  /** The variables StepHook knows. `undefined` for a StepHook that keeps none. */
  variables: string[] | undefined = [];
  /** Draft documents by `<siteId>/<kind>/<id>`, with their revision. */
  drafts = new Map<string, { body: unknown; revision: number; origin: string }>();
  /** Documents in a published version, by `<siteId>/<kind>/<id>`. */
  published = new Set<string>();
  /** A 400 answer the next draft save gets, as when the API's own check refuses it. */
  refuseSave: unknown;
  /** What `GET …/inventory` answers, by site id. */
  inventory = new Map<string, unknown>();
  /** Extra fields `GET …/elements` adds to each element, by key. */
  elementDetails = new Map<string, Record<string, unknown>>();

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === 'string' ? init.body : undefined;
    const method = init?.method ?? 'GET';
    this.requests.push({
      method,
      path: url.pathname + url.search,
      authorization: headers.get('authorization'),
      body,
      origin: headers.get('stephook-origin'),
    });
    return this.handle(method, url, headers.get('authorization'), body, headers);
  };

  private json(status: number, value: unknown) {
    return new Response(JSON.stringify(value), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }

  private handle(
    method: string,
    url: URL,
    authorization: string | null,
    body?: string,
    headers = new Headers(),
  ) {
    const path = url.pathname;
    if (path === '/auth/device/code' && method === 'POST') {
      this.deviceName = new URLSearchParams(body).get('device_name') ?? undefined;
      return this.json(200, {
        device_code: 'device-secret',
        user_code: 'BCDF-GHJK',
        verification_uri: `${this.verificationOrigin ?? url.origin}/auth/device`,
        verification_uri_complete: `${this.verificationOrigin ?? url.origin}/auth/device?user_code=BCDF-GHJK`,
        expires_in: 600,
        interval: 5,
      });
    }
    if (path === '/auth/device/token' && method === 'POST') {
      const next = this.pending.shift();
      if (next) return this.json(400, { error: next });
      return this.json(200, { access_token: 'shu_user', token_type: 'Bearer', expires_in: 100 });
    }
    if (path === '/auth/token/revoke' && method === 'POST') {
      if (this.revokeStatus !== 200) return this.json(this.revokeStatus, { error: 'server_error' });
      this.revoked.add(new URLSearchParams(body).get('token') ?? '');
      return this.json(200, {});
    }
    if (!path.startsWith('/api/v1/')) return this.json(404, { code: 'not_found', message: 'No' });
    const token = authorization?.replace(/^Bearer /, '');
    const siteToken = token?.startsWith('shs_') ? token.slice(4) : undefined;
    if (this.revoked.has(token ?? '')) {
      return this.json(401, { code: 'unauthenticated', message: 'Sign in' });
    }
    if (token !== 'shu_user' && !this.sites.some((s) => s.id === siteToken)) {
      return this.json(401, { code: 'unauthorized', message: 'Not signed in' });
    }
    const route = path.slice('/api/v1'.length);
    const organization = {
      id: 'org_1',
      name: 'Acme',
      region: 'us1',
      plan: 'free',
      limits: { members: 1, sites: 3, journeysPerSite: 20 },
    };
    const pendingTerms =
      this.termsFor > 0 && !siteToken ? { acceptUrl: this.acceptUrl } : undefined;
    if (pendingTerms && route !== '/me') {
      return this.json(403, {
        code: 'terms_required',
        message: `Accept the terms first, at ${this.acceptUrl}`,
      });
    }
    if (route === '/me') {
      if (pendingTerms) this.termsFor -= 1;
      return this.json(200, {
        principal: siteToken
          ? {
              credential: 'site_token',
              tokenId: 't1',
              organizationId: 'org_1',
              siteId: siteToken,
              scope: 'register',
              role: 'viewer',
            }
          : { credential: 'user_token', userId: 'u1', organizationId: 'org_1', role: this.role },
        permissions: ['read'],
        organization: { ...organization, ...(pendingTerms && { pendingTerms }) },
      });
    }
    const visible = siteToken ? this.sites.filter((s) => s.id === siteToken) : this.sites;
    if (route === '/sites' && method === 'GET') {
      return this.json(200, { sites: visible.map(({ id, name }) => ({ id, name })) });
    }
    if (route === '/sites' && method === 'POST') {
      const { name, allowedHosts } = JSON.parse(body ?? '{}') as {
        name: string;
        allowedHosts?: string[];
      };
      const site: FakeSite = {
        id: `site_${this.sites.length + 1}`,
        name,
        environments: [{ name: 'production', siteKey: `us1_new${this.sites.length + 1}` }],
      };
      this.sites.push(site);
      return this.json(201, {
        site: { id: site.id, name },
        environment: { ...site.environments[0], siteId: site.id, allowedHosts: allowedHosts ?? [] },
      });
    }
    const match = /^\/sites\/([^/]+)(\/.*)?$/.exec(route);
    const site = visible.find((s) => s.id === decodeURIComponent(match?.[1] ?? ''));
    if (!site) return this.json(404, { code: 'not_found', message: 'No such site' });
    const rest = match?.[2] ?? '';
    if (rest === '/environments') {
      return this.json(200, {
        environments: site.environments.map((env) => ({
          ...env,
          siteId: site.id,
          allowedHosts: [],
        })),
      });
    }
    const bundle = /^\/environments\/([^/]+)\/bundle$/.exec(rest);
    if (bundle && method === 'GET') {
      const content = url.searchParams.get('draft') ? site.draft : site.bundle;
      if (!content) {
        return this.json(404, {
          code: 'not_found',
          message: 'Nothing is published',
          issues: [
            { path: ['environment'], code: 'not_published', message: 'Nothing is published' },
          ],
        });
      }
      return this.json(200, content);
    }
    const draft = /^\/draft\/(journey|settings)\/([^/]+)$/.exec(rest);
    if (draft) {
      const key = `${site.id}/${draft[1]}/${decodeURIComponent(draft[2]!)}`;
      const stored = this.drafts.get(key);
      if (method === 'GET') {
        if (!stored) return this.json(404, { code: 'not_found', message: 'No such document' });
        return this.json(200, { kind: draft[1], id: draft[2], ...stored });
      }
      if (method === 'PUT') {
        if (this.refuseSave) {
          const refusal = this.refuseSave;
          this.refuseSave = undefined;
          return this.json(400, refusal);
        }
        const saved = JSON.parse(body ?? '{}') as { body: unknown; revision: number };
        const agent = headers.get('stephook-origin') === 'agent' || token === 'shu_user';
        if (agent && this.published.has(key)) {
          return this.json(409, {
            code: 'draft_published',
            message: 'A coding agent may not change a published document.',
          });
        }
        if ((stored?.revision ?? 0) !== saved.revision) {
          return this.json(409, { code: 'conflict', message: 'Stale', current: stored ?? null });
        }
        const next = {
          body: saved.body,
          revision: saved.revision + 1,
          origin: agent ? 'agent' : 'dashboard',
        };
        this.drafts.set(key, next);
        return this.json(200, { siteId: site.id, kind: draft[1], id: draft[2], ...next });
      }
    }
    const inventory = /^\/environments\/([^/]+)\/inventory$/.exec(rest);
    if (inventory && method === 'GET') {
      return this.json(
        200,
        this.inventory.get(site.id) ?? {
          environment: inventory[1],
          siteKilled: false,
          paused: false,
          journeys: [],
        },
      );
    }
    if (rest === '/elements' && method === 'GET') {
      return this.json(200, {
        elements: (this.elements.get(site.id) ?? []).map((element) => ({
          siteId: site.id,
          key: element.key,
          repeats: false,
          sources: [],
          addedBy: 'report',
          inLastReport: element.inLastReport,
          usedBy: { draft: [], live: [] },
          warnings: [],
          ...this.elementDetails.get(element.key),
        })),
      });
    }
    if (rest === '/elements' && method === 'PUT') {
      const report = JSON.parse(body ?? '{}') as { elements: { key: string }[] };
      const known = this.elements.get(site.id) ?? [];
      const keys = new Set(report.elements.map((e) => e.key));
      const added = [...keys].filter((key) => !known.some((e) => e.key === key));
      const missing = known.filter((e) => !keys.has(e.key)).map((e) => e.key);
      const seen = known.filter((e) => keys.has(e.key)).length;
      this.elements.set(site.id, [
        ...known.map((e) => ({ key: e.key, inLastReport: keys.has(e.key) })),
        ...added.map((key) => ({ key, inLastReport: true })),
      ]);
      return this.json(200, { added, seen, missing });
    }
    if (rest === '/variables' && method === 'PUT' && this.variables) {
      const { variables } = JSON.parse(body ?? '{}') as { variables: { name: string }[] };
      const names = variables.map(({ name }) => name);
      const known = this.variables;
      this.variables = [...new Set([...known, ...names])];
      return this.json(200, {
        added: names.filter((name) => !known.includes(name)),
        seen: names.filter((name) => known.includes(name)).length,
        missing: known.filter((name) => !names.includes(name)),
      });
    }
    return this.json(404, { code: 'not_found', message: 'No such route' });
  }
}

export function memoryStore(): CredentialStore & { tokens: Map<string, string> } {
  const tokens = new Map<string, string>();
  return {
    tokens,
    get: async (origin) => tokens.get(origin),
    set: async (origin, token) => {
      tokens.set(origin, token);
      return 'file';
    },
    delete: async (origin) => tokens.delete(origin),
  };
}

export interface Run {
  code: number;
  out: string;
  err: string;
}

/** Scripted answers: Escape, and a line that was emptied. */
export const ESCAPE = '(escape)';
export const NOTHING = '(nothing)';

/** A context in a new empty folder, talking to `api`, with scripted answers to questions. */
export async function harness(api: FakeStepHook, options: { interactive?: boolean } = {}) {
  const cwd = await mkdtemp(join(tmpdir(), 'stephook-cli-'));
  const credentials = memoryStore();
  // Outside the project, as the home folder is.
  const data = await mkdtemp(join(tmpdir(), 'stephook-data-'));
  const env: Record<string, string | undefined> = { STEPHOOK_DATA_DIR: data };
  let stdin = '';
  const answers: string[] = [];
  const opened: string[] = [];
  const executed: { command: string; args: string[]; cwd: string }[] = [];
  let out = '';
  let err = '';
  const next = (question: string) => {
    const answer = answers.shift();
    if (answer === undefined) throw new Error(`No answer scripted for: ${question}`);
    return answer;
  };
  const ctx: Context = {
    cwd,
    env,
    interactive: options.interactive ?? false,
    color: false,
    out: (line = '') => void (out += `${line}\n`),
    err: (line = '') => void (err += `${line}\n`),
    stdin: async () => stdin,
    prompt: {
      // A scripted answer per question: a choice's number or label, y or n, or the text typed.
      select: async (question, choices, { initial } = {}) => {
        const answer = next(question);
        if (answer === ESCAPE) throw new Cancelled();
        if (answer === '' && initial !== undefined) return initial;
        const chosen =
          choices[Number(answer) - 1] ??
          choices.find(({ label }) =>
            answer.startsWith('@') ? label.startsWith(answer.slice(1)) : label.trim() === answer,
          );
        if (!chosen) throw new Error(`No choice "${answer}" for: ${question}`);
        out += `? ${question} ${chosen.label}\n`;
        return chosen.value;
      },
      confirm: async (question, initial = false) => {
        const answer = next(question).toLowerCase();
        if (answer === ESCAPE) throw new Cancelled();
        out += `? ${question} ${answer}\n`;
        return answer === '' ? initial : answer === 'y' || answer === 'yes';
      },
      text: async (question, textOptions = {}) => {
        for (;;) {
          const answer = next(question);
          out += `? ${question} ${answer}\n`;
          // Enter keeps what is on the line, and NOTHING is an emptied line.
          const typed =
            answer === NOTHING ? '' : answer || textOptions.value || textOptions.initial || '';
          const wrong = textOptions.check?.(typed);
          if (wrong === undefined) return typed;
          out += `! ${wrong}\n`;
        }
      },
    },
    fetch: api.fetch,
    open: (url) => void opened.push(url),
    sleep: async () => {},
    credentials,
    hostname: 'test-host',
    exec: async (command, args, cwd) => {
      executed.push({ command, args, cwd });
      return { code: 0, output: '' };
    },
  };
  const run = async (...argv: string[]): Promise<Run> => {
    out = '';
    err = '';
    const code = await main(ctx, argv, '0.0.0-test');
    return { code, out, err };
  };
  /** The project's folder in the data folder, where drafts and what was pulled are. */
  const place = () => projectPlace(projectRoot(cwd), env);
  const type = (text: string) => void (stdin = text);
  return { ctx, cwd, env, credentials, answers, opened, executed, run, place, type };
}

/** A dev server that serves one file. */
export const serve = (file: string, options: Partial<Parameters<typeof startDevServer>[0]> = {}) =>
  startDevServer({
    source: async () => ({ file, shown: 'bundle.json' }),
    project: 'this project',
    port: 0,
    ...options,
  });

export const ORIGIN = 'https://app.stephook.com';
