import type { McpReceipt, McpToolResult } from './types.js';

/** Deterministic canonical JSON serialization with lexicographically sorted object keys. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    let out = '[';
    for (let i = 0; i < value.length; i += 1) {
      if (i > 0) out += ',';
      const item = value[i];
      out += canonicalJson(item === undefined ? null : item);
    }
    return `${out}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length > 1) keys.sort();
  let out = '{';
  let first = true;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]!;
    const val = obj[key];
    if (val === undefined) continue;
    if (!first) out += ',';
    first = false;
    out += `${JSON.stringify(key)}:${canonicalJson(val)}`;
  }
  return `${out}}`;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(padded, 'base64'));
  }
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function pemToSpkiDer(pem: string): Uint8Array {
  const clean = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  return base64UrlToBytes(clean);
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const buf = new Uint8Array(data);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
  return bytesToHex(new Uint8Array(digest));
}

export async function verifyReceipt(receipt: McpReceipt, publicKeyPem: string): Promise<boolean> {
  try {
    if (!receipt || receipt.v !== 1 || receipt.alg !== 'Ed25519' || !receipt.sig) return false;
    const { sig, ...body } = receipt;
    const spki = pemToSpkiDer(publicKeyPem);
    const key = await globalThis.crypto.subtle.importKey(
      'spki',
      spki.buffer.slice(spki.byteOffset, spki.byteOffset + spki.byteLength) as ArrayBuffer,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const payload = new TextEncoder().encode(canonicalJson(body));
    const sigBytes = base64UrlToBytes(sig);
    return await globalThis.crypto.subtle.verify(
      'Ed25519',
      key,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      payload,
    );
  } catch {
    return false;
  }
}

export async function verifyToolResultReceipt(
  result: Pick<McpToolResult, 'content' | 'structuredContent' | 'isError'>,
  publicKeyPem: string,
): Promise<boolean> {
  if (result.isError || !result.structuredContent?.receipt) return false;
  const { receipt, ...rest } = result.structuredContent;
  const sigOk = await verifyReceipt(receipt, publicKeyPem);
  if (!sigOk) return false;
  const expected = await sha256Hex(canonicalJson({ content: result.content, structuredContent: rest }));
  return expected === receipt.resultSha256;
}
