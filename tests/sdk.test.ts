import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FoglessAuthError,
  FoglessClient,
  FoglessMethodNotSupportedError,
  FoglessRateLimitError,
  FoglessTierError,
  canonicalJson,
  verifyReceipt,
  verifyToolResultReceipt,
  type McpReceipt,
} from '../src/index.js';

const VECTOR_PEM = `-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAwOmKXueN/zmyka5RUS3Km8VFebBNQpa4G5JGYdSewI0=\n-----END PUBLIC KEY-----\n`;
const VECTOR_RECEIPT: McpReceipt = {
  v: 1,
  alg: 'Ed25519',
  keyId: 'fgl-ed25519-4be46d60d6d9e7f9',
  tool: 'price_check',
  argsHash: '6cda80e346b6771e2530a675dc347bece2d72e5dabcb3b66dbc68024f9229c12',
  slotWatermark: 486481447,
  coverageHash: 'ccbc6726842d83aea07933c211d212d83713fd67442f8d13bd743ad93fb89bc3',
  resultSha256: 'c51857d29b203dc6492f711ed550a2991ef30c99c2f290c2a822823a62bbdde0',
  issuedAt: '2026-12-27T05:30:00.000Z',
  sig: 'hPD0VPoPUgfRJKAegDjh192FwTqLaFfv2xnhZlA8aVC5h4jehc6yU32h5rtUONxzqNPdS_4ZfHb7DsZ_oA_GAQ',
};

function mockResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return new Response(payload, {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

test('canonicalJson sorts keys recursively', () => {
  assert.equal(canonicalJson({ b: 2, a: { d: 4, c: 3 } }), '{"a":{"c":3,"d":4},"b":2}');
});

test('verifyReceipt validates cross-language Ed25519 test vector and rejects tampering', async () => {
  assert.equal(await verifyReceipt(VECTOR_RECEIPT, VECTOR_PEM), true);
  assert.equal(await verifyReceipt({ ...VECTOR_RECEIPT, slotWatermark: 1 }, VECTOR_PEM), false);

  const ok = await verifyToolResultReceipt(
    {
      content: [{ type: 'text', text: 'SOL price ok' }],
      structuredContent: {
        ok: true,
        priceUsd: 182.5,
        coverage: { complete: true },
        receipt: VECTOR_RECEIPT,
      },
      isError: false,
    },
    VECTOR_PEM,
  );
  assert.equal(ok, true);
});

test('RPC single call, credit headers, batching, and error mapping', async () => {
  const seen: { url: string; auth: string | null; body: unknown }[] = [];
  const client = new FoglessClient({
    apiKey: 'fgl_testkey1234567890123456789012345678901234',
    baseUrl: 'https://fogless.example',
    maxRetries: 0,
    fetch: async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      seen.push({ url, auth: headers.get('authorization'), body });
      if (Array.isArray(body)) {
        return mockResponse(
          body.map((item: { id: number; method: string }) => ({
            jsonrpc: '2.0',
            id: item.id,
            result: { echoed: item.method },
          })),
          200,
          { 'X-Fogless-Credits-Cost': '3', 'X-Fogless-Credits-Remaining': '2497', 'X-Fogless-Credits-Limit': '2500' },
        );
      }
      if (body.method === 'getTransaction') {
        return mockResponse({
          jsonrpc: '2.0',
          id: body.id,
          error: {
            code: -32601,
            message: 'Method not supported on Fogless /api/rpc: getTransaction',
            data: { notValidatorRpc: true, hint: 'Use fogless_getSignatureEffects' },
          },
        });
      }
      if (body.method === 'fogless_sql') {
        return mockResponse({
          jsonrpc: '2.0',
          id: body.id,
          error: { code: -32004, message: 'Upgrade required', data: { requiredTier: 'api_or_desk' } },
        });
      }
      return mockResponse(
        { jsonrpc: '2.0', id: body.id, result: { tipSlot: 486481447 } },
        200,
        {
          'X-Fogless-Credits-Cost': '1',
          'X-Fogless-Credits-Remaining': '2499',
          'X-Fogless-Credits-Limit': '2500',
          'X-Fogless-Credits-Reset': '2027-01-01T00:00:00.000Z',
        },
      );
    },
  });

  const fresh = await client.rpc.getFreshness();
  assert.deepEqual(fresh.result, { tipSlot: 486481447 });
  assert.equal(fresh.credits?.cost, 1);
  assert.equal(fresh.credits?.remaining, 2499);
  assert.equal(seen[0]?.url, 'https://fogless.example/api/rpc');
  assert.match(seen[0]?.auth ?? '', /^Bearer fgl_/);

  const batch = await client.rpc.batch([
    { method: 'fogless_getFreshness' },
    { method: 'fogless_getOverview' },
  ]);
  assert.equal(batch.results.length, 2);
  assert.equal(batch.credits?.cost, 3);

  await assert.rejects(() => client.rpc.batch([]), /between 1 and 10/);
  await assert.rejects(() => client.rpc.call('getTransaction'), FoglessMethodNotSupportedError);
  await assert.rejects(() => client.rpc.sql({ sql: 'SELECT 1' }), FoglessTierError);
});

test('MCP 2026-07-28 headers, toolset query, sync/rate-limit metadata, and receipt check', async () => {
  let capturedHeaders: Headers | null = null;
  let capturedUrl = '';
  const client = new FoglessClient({
    apiKey: 'fgl_testkey1234567890123456789012345678901234',
    baseUrl: 'https://fogless.example',
    toolset: 'prices',
    maxRetries: 0,
    fetch: async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = new Headers(init?.headers);
      if (capturedUrl.endsWith('/.well-known/fogless-receipt-key.json')) {
        return mockResponse({
          issuer: 'https://fogless.example',
          format: 'fogless-mcp-receipt-v1',
          alg: 'Ed25519',
          keyId: VECTOR_RECEIPT.keyId,
          ephemeral: true,
          publicKeyPem: VECTOR_PEM,
          publicKeyJwk: { kty: 'OKP', crv: 'Ed25519', x: 'wOmKXueN_zmyka5RUS3Km8VFebBNQpa4G5JGYdSewI0' },
        });
      }
      return mockResponse(
        {
          jsonrpc: '2.0',
          id: 1,
          result: {
            resultType: 'complete',
            isError: false,
            content: [{ type: 'text', text: 'SOL price ok' }],
            structuredContent: {
              ok: true,
              priceUsd: 182.5,
              coverage: { complete: true },
              receipt: VECTOR_RECEIPT,
            },
          },
        },
        200,
        {
          'X-Fogless-Sync-State': 'live',
          'X-Fogless-Tip-Slot': '486481447',
          'X-Fogless-Indexed-Slot': '486481447',
          'X-Fogless-Lag-Slots': '0',
          'RateLimit-Limit': '60',
          'RateLimit-Remaining': '59',
          'X-Fogless-Tier': 'vip',
          'X-Fogless-Multiplier': '2',
        },
      );
    },
  });

  const res = await client.mcp.callTool('price_check', { mint: 'So11111111111111111111111111111111111111112' }, { verify: true });
  assert.equal(capturedUrl, 'https://fogless.example/.well-known/fogless-receipt-key.json');
  assert.equal(res.receiptVerified, true);
  assert.equal(res.sync?.state, 'live');
  assert.equal(res.sync?.lagSlots, 0);
  assert.equal(res.rateLimit?.tier, 'vip');
  assert.equal(res.rateLimit?.multiplier, 2);
  assert.ok(capturedHeaders);
});

test('Auth, rate-limit retry-after, SQL, and public endpoints', async () => {
  let attempts = 0;
  const client = new FoglessClient({
    apiKey: 'fgl_secret_value_should_never_leak_12345678901234',
    baseUrl: 'https://fogless.example',
    maxRetries: 1,
    sleep: async () => {},
    fetch: async (input) => {
      const url = String(input);
      if (url.endsWith('/api/health')) return mockResponse({ ok: true });
      if (url.endsWith('/api/encoded/sql')) {
        attempts += 1;
        if (attempts === 1) return mockResponse({ error: 'limited' }, 429, { 'Retry-After': '1' });
        return mockResponse({ columns: ['n'], rows: [[1]] });
      }
      return mockResponse({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized' } }, 401);
    },
  });

  assert.deepEqual(await client.health(), { ok: true });
  const sql = await client.sql.query({ sql: 'SELECT 1 AS n' });
  assert.equal(attempts, 2);
  assert.deepEqual(sql.rows, [[1]]);

  try {
    await client.rpc.getOverview();
    assert.fail('expected FoglessAuthError');
  } catch (err) {
    assert.ok(err instanceof FoglessAuthError);
    assert.ok(!String(err).includes('fgl_secret_value'));
  }

  const noRetry = new FoglessClient({
    apiKey: 'fgl_testkey1234567890123456789012345678901234',
    baseUrl: 'https://fogless.example',
    maxRetries: 0,
    fetch: async () => mockResponse({ error: 'rate limited' }, 429, { 'Retry-After': '5' }),
  });
  await assert.rejects(() => noRetry.sql.schema(), FoglessRateLimitError);
});
