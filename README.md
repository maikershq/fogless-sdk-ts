# Fogless TypeScript SDK (`@maikers/fogless-sdk`)

[![CI](https://github.com/maikershq/fogless-sdk-ts/actions/workflows/ci.yml/badge.svg)](https://github.com/maikershq/fogless-sdk-ts/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-E8B84A.svg?style=flat-square)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6.svg?style=flat-square)](https://www.typescriptlang.org/)
[![Zero Dependencies](https://img.shields.io/badge/Runtime%20Deps-0-48B06E.svg?style=flat-square)](./package.json)

Official zero-dependency TypeScript and JavaScript SDK for [Fogless](https://fogless.xyz) by Maikers.
Covers the History & DAS JSON-RPC 2.0 API (`/api/rpc`), Streamable HTTP MCP `2026-07-28` (`/mcp`), Encoded Archive SQL (`/api/encoded/sql`), public REST endpoints, and cryptographic Ed25519 receipt verification.

> **Scope note:** Fogless `/api/rpc` is a read-only Solana History, Effects & DAS API, not a validator RPC. Methods such as `sendTransaction` and `getAccountInfo` return JSON-RPC `-32601` (`FoglessMethodNotSupportedError`) with replacement hints.

## Install

```bash
npm install github:maikershq/fogless-sdk-ts#v0.1.0
```

Works on Node.js 20+, Bun, Deno, Cloudflare Workers, and modern browsers.

## Quickstart

### Public endpoints (no API key required)

```ts
import { FoglessClient } from '@maikers/fogless-sdk';

const fogless = new FoglessClient();

const health = await fogless.health();
const catalogue = await fogless.rpc.catalogue();
const receiptKey = await fogless.receiptKey();
const network = await fogless.network();
```

### History & DAS JSON-RPC (`/api/rpc`)

Create a personal API key (`fgl_...`) at [fogless.xyz/agents](https://fogless.xyz/agents) and set `FOGLESS_API_KEY` or pass `apiKey`:

```ts
import { FoglessClient } from '@maikers/fogless-sdk';

const fogless = new FoglessClient({ apiKey: process.env.FOGLESS_API_KEY });

const { result, credits } = await fogless.rpc.getSignatureEffects('5wHu...');
console.log(result, credits?.remaining);

// Up to 10 JSON-RPC requests in one HTTP call
const batch = await fogless.rpc.batch([
  { method: 'fogless_getFreshness' },
  { method: 'fogless_getWalletSummary', params: { address: '7ytz...' } },
]);
```

### Streamable HTTP MCP (`2026-07-28`) & Ed25519 Receipt Verification

```ts
const fogless = new FoglessClient({
  apiKey: process.env.FOGLESS_API_KEY,
  toolset: 'forensics', // all | core | discover | forensics | investigator | prices | sql
});

const res = await fogless.mcp.callTool(
  'price_check',
  { mint: 'So11111111111111111111111111111111111111112' },
  { verify: true },
);

console.log(res.receiptVerified, res.sync?.state, res.rateLimit?.remaining);
```

### Encoded Archive SQL (`/api/encoded/sql`)

Requires Builder API or Desk tier (see [fogless.xyz/pricing](https://fogless.xyz/pricing)):

```ts
const schema = await fogless.sql.schema();
const query = await fogless.sql.query({
  sql: 'SELECT COUNT(*) AS n FROM tx LIMIT 1',
  from: 800,
  to: 800,
});
```

## Error Handling

| Class | Trigger |
| --- | --- |
| `FoglessAuthError` | HTTP `401` or JSON-RPC `-32001` (missing, invalid, or revoked API key) |
| `FoglessTierError` | HTTP `403` or JSON-RPC `-32004` (`requiredTier` attached) |
| `FoglessRateLimitError` | HTTP `429` or JSON-RPC `-32029` (`retryAfterSec` / `retryAfterJitterSec`) |
| `FoglessMethodNotSupportedError` | JSON-RPC `-32601` (`hint` and `notValidatorRpc` attached) |
| `FoglessTimeoutError` | HTTP `504` or JSON-RPC `-32054` |
| `FoglessRpcError` | Other JSON-RPC errors (`-32700`, `-32600`, `-32602`, `-32052`) |

## Official Fogless SDKs

| Language | Repository |
| --- | --- |
| TypeScript / JS | [maikershq/fogless-sdk-ts](https://github.com/maikershq/fogless-sdk-ts) |
| Python | [maikershq/fogless-sdk-python](https://github.com/maikershq/fogless-sdk-python) |
| Go | [maikershq/fogless-sdk-go](https://github.com/maikershq/fogless-sdk-go) |
| Rust | [maikershq/fogless-sdk-rust](https://github.com/maikershq/fogless-sdk-rust) |
| Java / JVM | [maikershq/fogless-sdk-java](https://github.com/maikershq/fogless-sdk-java) |
| Swift | [maikershq/fogless-sdk-swift](https://github.com/maikershq/fogless-sdk-swift) |
| Ruby | [maikershq/fogless-sdk-ruby](https://github.com/maikershq/fogless-sdk-ruby) |

## Documentation & Verification

- Portal: [docs.maikers.com/sdk/fogless](https://docs.maikers.com/sdk/fogless)
- Agent reference: [fogless.xyz/llms.txt](https://fogless.xyz/llms.txt)
- Repository docs index: [docs/index.md](./docs/index.md)

```bash
npm install
npm run typecheck
npm test
```

## License

MIT. See [LICENSE](./LICENSE).
