---
id: 01a2b5fde66f79af
date: 2026-12-27
type: spec
status: accepted
---

# Fogless TypeScript SDK (`@maikers/fogless-sdk`)

## Problem and Goal

TypeScript and JavaScript developers integrating Fogless need a zero-dependency, strictly typed client covering all Fogless programmatic surfaces: History & DAS JSON-RPC (`/api/rpc`), Streamable HTTP MCP `2026-07-28` (`/mcp`), Encoded Archive SQL (`/api/encoded/sql`), public REST endpoints, and cryptographic Ed25519 receipt verification.

## Scope and Non-Goals

- **In scope:** All 24 `/api/rpc` methods (single + 1..10 batching), MCP `2026-07-28` handshake-less transport and legacy `initialize`, `?toolset=` profiles, SEP-2663 async tasks, Ed25519 receipt verification against `/.well-known/fogless-receipt-key.json`, Encoded Archive SQL schema + query, public REST reads, response header parsing (credits, sync, rate limits), bounded retry-after backoff, and secret-safe error classes.
- **Non-goals:** General Solana validator RPC (`sendTransaction`, `getAccountInfo`), wallet signing, or private/internal Fogless admin endpoints.

### Diagram: Fogless TypeScript SDK Architecture

![Fogless TypeScript SDK Architecture](./diagrams/01a2b5fde66f79af/architecture.svg)

This diagram shows how `FoglessClient` routes developer and agent calls to Fogless HTTP surfaces and verifies Ed25519 MCP receipts. Read it before adding new endpoints or changing transport behavior.

- Main entities: `FoglessClient` owns configuration and public REST calls; `FoglessRpcClient` handles `/api/rpc` single and batch calls; `FoglessMcpClient` speaks MCP `2026-07-28` over `/mcp`; `FoglessSqlClient` calls `/api/encoded/sql`; `verifyReceipt` checks Ed25519 signatures over canonical JSON.
- Flow: 1. Caller invokes a typed method on `FoglessClient`. 2. Sub-client sends HTTP request with `Authorization: Bearer fgl_...` (when required) and parses credit/sync/rate-limit headers. 3. On `429`/`503`, transport backs off using `Retry-After` up to `maxRetries`. 4. Optional receipt verification checks `structuredContent.receipt` against `/.well-known/fogless-receipt-key.json`.
- Failure/edge paths: Missing or revoked keys throw `FoglessAuthError`; tier-locked methods throw `FoglessTierError` with `requiredTier`; validator RPC methods throw `FoglessMethodNotSupportedError` with server replacement `hint`; batch sizes outside `1..10` fail locally before network I/O.
- References: [client](../../src/client.ts), [rpc](../../src/rpc.ts), [mcp](../../src/mcp.ts), [canonical](../../src/canonical.ts), [tests](../../tests/sdk.test.ts), [docs](https://docs.maikers.com/sdk/fogless).

## Acceptance Criteria

1. Zero runtime dependencies; builds cleanly under strict TypeScript (`tsc`) targeting ES2022/NodeNext.
2. Offline test suite verifies all 24 RPC methods, batching, error classes, MCP `2026-07-28` headers/`_meta`, sync & rate-limit parsing, SQL API, public REST, retry backoff, and cross-language Ed25519 receipt vector.
3. API keys are never echoed in error messages or serialized diagnostics.
