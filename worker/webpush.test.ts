// Verifies our WebCrypto encryption against the reference Node implementation
// (http_ece, used by the popular `web-push` package) by decrypting with it.
import { createECDH, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
// @ts-expect-error no types
import ece from 'http_ece';
import { b64urlEncode, encryptPayload } from './webpush';

describe('encryptPayload', () => {
  it('produces aes128gcm that a standard decoder can read', async () => {
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const auth = randomBytes(16);
    const sub = {
      endpoint: 'https://example.com/push/abc',
      keys: { p256dh: b64urlEncode(ua.getPublicKey()), auth: b64urlEncode(auth) },
    };
    const message = JSON.stringify({ title: 'Hei', body: 'Pikkulintu klo 18 ✨' });
    const body = await encryptPayload(sub, new TextEncoder().encode(message));
    const out = ece.decrypt(Buffer.from(body), {
      version: 'aes128gcm',
      privateKey: ua,
      authSecret: auth,
    });
    expect(out.toString('utf8')).toBe(message);
  });
});

import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { vi } from 'vitest';
import { b64urlDecode, sendPush } from './webpush';

describe('VAPID', () => {
  it('signs a valid ES256 JWT for the push service origin', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const pubJwk = publicKey.export({ format: 'jwk' }) as any;
    const privJwk = privateKey.export({ format: 'jwk' }) as any;
    const raw = Buffer.concat([Buffer.from([4]), b64urlDecode(pubJwk.x), b64urlDecode(pubJwk.y)]);
    const vapid = { publicKey: b64urlEncode(raw), privateKey: privJwk.d, subject: 'mailto:a@b.fi' };

    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const sub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/xyz',
      keys: { p256dh: b64urlEncode(ua.getPublicKey()), auth: b64urlEncode(randomBytes(16)) },
    };
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await sendPush(sub, { title: 't' }, vapid);
    expect(r).toEqual({ status: 201, expired: false });

    const [url, init] = fetchMock.mock.calls[0] as any;
    expect(url).toBe(sub.endpoint);
    const auth: string = init.headers.Authorization;
    const m = auth.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(m[2]).toBe(vapid.publicKey);
    const [h, p, s] = m[1].split('.');
    const claims = JSON.parse(Buffer.from(b64urlDecode(p)).toString());
    expect(claims.aud).toBe('https://fcm.googleapis.com');
    expect(claims.sub).toBe('mailto:a@b.fi');
    const ok = verify('sha256', Buffer.from(`${h}.${p}`), { key: createPublicKey({ key: pubJwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(b64urlDecode(s)));
    expect(ok).toBe(true);
    vi.unstubAllGlobals();
  });
});
