import { describe, it, expect, vi } from 'vitest';
import worker, { type GateEnv } from '../../worker/index';

function makeEnv(password?: string): GateEnv {
  return {
    GATE_PASSWORD: password,
    ASSETS: {
      fetch: vi.fn(async (req: Request) => {
        const url = new URL(req.url);
        return new Response(`asset:${url.pathname}`, { status: 200 });
      }),
    },
  };
}

describe('Worker built-in password gate', () => {
  it('fails closed with 503 when GATE_PASSWORD is not configured', async () => {
    const env = makeEnv(undefined);
    const res = await worker.fetch(new Request('https://example.workers.dev/'), env);
    expect(res.status).toBe(503);
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('returns 401 login page for unauthenticated requests without hitting ASSETS', async () => {
    const env = makeEnv('secret-dao-123');
    const res = await worker.fetch(new Request('https://example.workers.dev/'), env);
    expect(res.status).toBe(401);
    const html = await res.text();
    expect(html).toContain('Nine Heavens');
    expect(html).toContain('action="/__gate_login"');
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('rejects wrong password on POST /__gate_login with 401', async () => {
    const env = makeEnv('secret-dao-123');
    const body = new URLSearchParams({ password: 'wrong-password' });
    const res = await worker.fetch(
      new Request('https://example.workers.dev/__gate_login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      }),
      env,
    );
    expect(res.status).toBe(401);
    expect(res.headers.get('Set-Cookie')).toBeNull();
  });

  it('sets signed HttpOnly Secure cookie on valid login and grants access to ASSETS', async () => {
    const env = makeEnv('secret-dao-123');
    const body = new URLSearchParams({ password: 'secret-dao-123' });
    const loginRes = await worker.fetch(
      new Request('https://example.workers.dev/__gate_login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      }),
      env,
    );
    expect(loginRes.status).toBe(303);
    const setCookie = loginRes.headers.get('Set-Cookie');
    expect(setCookie).toBeTruthy();
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');

    const cookiePair = setCookie!.split(';')[0]!;
    const assetRes = await worker.fetch(
      new Request('https://example.workers.dev/index.html', {
        headers: { Cookie: cookiePair },
      }),
      env,
    );
    expect(assetRes.status).toBe(200);
    expect(await assetRes.text()).toBe('asset:/index.html');
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
  });

  it('rejects tampered or forged cookies', async () => {
    const env = makeEnv('secret-dao-123');
    const res = await worker.fetch(
      new Request('https://example.workers.dev/', {
        headers: { Cookie: 'nh_gate=9999999999999.deadbeef.00000000' },
      }),
      env,
    );
    expect(res.status).toBe(401);
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });
});
