export interface GateEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  GATE_PASSWORD?: string;
}

const COOKIE_NAME = 'nh_gate';
const LOGIN_PATH = '/__gate_login';
const LOGOUT_PATH = '/__gate_logout';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const MAX_LOGIN_BODY_BYTES = 4096;

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    out += arr[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeDigestEqual(aBuf: ArrayBuffer, bBuf: ArrayBuffer): boolean {
  const subtleWithTiming = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView) => boolean;
  };
  if (typeof subtleWithTiming.timingSafeEqual === 'function') {
    return subtleWithTiming.timingSafeEqual(aBuf, bBuf);
  }
  const a = new Uint8Array(aBuf);
  const b = new Uint8Array(bBuf);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

async function verifyPassword(provided: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  return constantTimeDigestEqual(a, b);
}

async function deriveHmacKey(secret: string): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`nh-gate-v1:${secret}`),
  );
  return crypto.subtle.importKey(
    'raw',
    keyMaterial,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function createSessionToken(secret: string, nowMs: number): Promise<string> {
  const nonce = new Uint8Array(16);
  crypto.getRandomValues(nonce);
  const payload = `${nowMs}.${toHex(nonce)}`;
  const key = await deriveHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return `${payload}.${toHex(sig)}`;
}

async function verifySessionToken(
  token: string | undefined,
  secret: string,
  nowMs: number,
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [issuedRaw, nonceHex, sigHex] = parts;
  if (!issuedRaw || !nonceHex || !sigHex) return false;

  const issuedMs = Number(issuedRaw);
  if (!Number.isFinite(issuedMs) || issuedMs > nowMs + 60_000) {
    return false;
  }
  if (nowMs - issuedMs > SESSION_TTL_SECONDS * 1000) {
    return false;
  }

  const sigBytes = fromHex(sigHex);
  if (!sigBytes) return false;

  const key = await deriveHmacKey(secret);
  const payload = `${issuedRaw}.${nonceHex}`;
  return crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes as BufferSource,
    encoder.encode(payload),
  );
}

function getCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('Cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}

function renderLoginHtml(errorMsg?: string): string {
  const errorBlock = errorMsg
    ? `<p class="err">${errorMsg}</p>`
    : '';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0e1116" />
    <title>Nine Heavens — Sanctum Gate</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: #0e1116;
        color: #e6dfd3;
        font-family: system-ui, -apple-system, sans-serif;
        padding: 1rem;
      }
      .card {
        width: 100%;
        max-width: 360px;
        background: #161b22;
        border: 1px solid #262e3a;
        border-radius: 10px;
        padding: 1.5rem;
      }
      h1 {
        margin: 0 0 0.25rem;
        font-size: 1.15rem;
        color: #d4a853;
      }
      p {
        margin: 0 0 1rem;
        font-size: 0.85rem;
        color: #9b9384;
      }
      .err {
        color: #c94a4a;
        margin-bottom: 0.75rem;
      }
      input {
        width: 100%;
        padding: 0.65rem 0.75rem;
        border-radius: 6px;
        border: 1px solid #262e3a;
        background: #0e1116;
        color: #e6dfd3;
        font-size: 1rem;
        margin-bottom: 0.75rem;
      }
      button {
        width: 100%;
        padding: 0.65rem;
        border-radius: 6px;
        border: 1px solid #4fa889;
        background: rgba(79, 168, 137, 0.16);
        color: #4fa889;
        font-weight: 600;
        font-size: 0.95rem;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <form class="card" method="POST" action="${LOGIN_PATH}">
      <h1>Nine Heavens</h1>
      <p>Enter your sanctum passphrase to enter.</p>
      ${errorBlock}
      <input type="password" name="password" placeholder="Passphrase" autocomplete="current-password" required autofocus />
      <button type="submit">Enter Sanctum</button>
    </form>
  </body>
</html>`;
}

function loginResponse(status: number, errorMsg?: string): Response {
  return new Response(renderLoginHtml(errorMsg), {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

async function readSmallTextBody(request: Request, maxBytes: number): Promise<string | null> {
  const lenHeader = request.headers.get('Content-Length');
  if (lenHeader !== null) {
    const len = Number(lenHeader);
    if (!Number.isFinite(len) || len > maxBytes) {
      return null;
    }
  }
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export default {
  async fetch(request: Request, env: GateEnv): Promise<Response> {
    try {
      const secret = env.GATE_PASSWORD;
      if (!secret) {
        return new Response('Gate password is not configured.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }

      const url = new URL(request.url);
      const secureFlag = url.protocol === 'https:' ? '; Secure' : '';

      if (url.pathname === LOGIN_PATH && request.method === 'POST') {
        const rawBody = await readSmallTextBody(request, MAX_LOGIN_BODY_BYTES);
        if (rawBody === null) {
          return loginResponse(413, 'Request body too large.');
        }
        const form = new URLSearchParams(rawBody);
        const password = form.get('password') ?? '';
        const ok = await verifyPassword(password, secret);
        if (!ok) {
          return loginResponse(401, 'Incorrect passphrase.');
        }

        const token = await createSessionToken(secret, Date.now());
        return new Response(null, {
          status: 303,
          headers: {
            Location: '/',
            'Set-Cookie': `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secureFlag}`,
            'Cache-Control': 'no-store',
          },
        });
      }

      if (url.pathname === LOGOUT_PATH && request.method === 'POST') {
        return new Response(null, {
          status: 303,
          headers: {
            Location: '/',
            'Set-Cookie': `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`,
            'Cache-Control': 'no-store',
          },
        });
      }

      const sessionCookie = getCookie(request, COOKIE_NAME);
      const authenticated = await verifySessionToken(sessionCookie, secret, Date.now());
      if (!authenticated) {
        return loginResponse(401);
      }

      return await env.ASSETS.fetch(request);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(JSON.stringify({ message: 'worker gate error', error: message }));
      return new Response('Internal server error', { status: 500 });
    }
  },
};
