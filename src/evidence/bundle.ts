// Tamper-evident evidence bundle: every file is hashed, the manifest is signed with Ed25519.
import { createHash, generateKeyPairSync, sign, verify, createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function sha256(buf: Buffer | string) { return createHash('sha256').update(buf).digest('hex'); }

export function loadOrCreateKey(keyFile: string) {
  if (!existsSync(keyFile)) {
    const { privateKey } = generateKeyPairSync('ed25519');
    writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  }
  const priv = createPrivateKey(readFileSync(keyFile));
  return { priv, pubPem: createPublicKey(priv).export({ type: 'spki', format: 'pem' }).toString() };
}

export function sealBundle(dir: string, evidence: object, keyFile: string) {
  writeFileSync(join(dir, 'evidence.json'), JSON.stringify(evidence, null, 1));
  const files = readdirSync(dir).filter(f => f !== 'manifest.json').sort();
  const hashes = Object.fromEntries(files.map(f => [f, sha256(readFileSync(join(dir, f)))]));
  const { priv, pubPem } = loadOrCreateKey(keyFile);
  const body = JSON.stringify(hashes);
  const manifest = { files: hashes, digest: sha256(body), publicKey: pubPem, signature: sign(null, Buffer.from(body), priv).toString('base64'), signedAt: new Date().toISOString() };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1));
  return manifest;
}

/** An auditor runs this to check that what the card showed is what ran. */
export function verifyBundle(dir: string, trustedPublicKey?: string): { ok: boolean; problems: string[] } {
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const problems: string[] = [];
  // Without a pinned key, anyone could re-sign an edited bundle with a key of their own.
  if (trustedPublicKey && trustedPublicKey.trim() !== String(m.publicKey).trim()) problems.push('signed with a different key than the trusted one');
  for (const f of readdirSync(dir)) if (f !== 'manifest.json' && !(f in m.files)) problems.push(`extra ${f}`);
  for (const [f, h] of Object.entries<string>(m.files)) {
    if (!existsSync(join(dir, f))) problems.push(`missing ${f}`);
    else if (sha256(readFileSync(join(dir, f))) !== h) problems.push(`changed ${f}`);
  }
  const ok = verify(null, Buffer.from(JSON.stringify(m.files)), createPublicKey(m.publicKey), Buffer.from(m.signature, 'base64'));
  if (!ok) problems.push('signature does not match');
  return { ok: problems.length === 0, problems };
}
