// Webhook signature check and App JWT, kept apart from the evidence runner so the hosted
// webhook can use them without loading it.
import { createHmac, createSign, timingSafeEqual } from 'node:crypto';

export function verifySignature(secret: string, body: Buffer, header: string | undefined) {
  if (!header?.startsWith('sha256=')) return false;
  const want = Buffer.from('sha256=' + createHmac('sha256', secret).update(body).digest('hex'));
  const got = Buffer.from(header);
  return got.length === want.length && timingSafeEqual(got, want);
}

export function appJwt(appId: string, privateKeyPem: string, now = Math.floor(Date.now() / 1000)) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iat: now - 60, exp: now + 540, iss: appId });
  return head + '.' + createSign('RSA-SHA256').update(head).sign(privateKeyPem).toString('base64url');
}
