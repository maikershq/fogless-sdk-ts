---
date: 2026-12-27
type: success
status: validated
related_specs:
  - ../specs/01a2b5fde66f79af-ts-sdk.md
evidence_links:
  - ../specs/01a2b5fde66f79af-ts-sdk.md
  - ../../tests/sdk.test.ts
---

# Initial Release of `@maikers/fogless-sdk` (`v0.1.0`)

## Context

External TypeScript, JavaScript, and agent developers needed a zero-dependency official SDK covering Fogless `/api/rpc`, MCP `2026-07-28`, `/api/encoded/sql`, and cryptographic Ed25519 receipt verification.

## What Worked

- Using native `fetch` and WebCrypto `crypto.subtle` Ed25519 verification kept runtime dependencies at zero while working across Node 20+, Bun, Deno, and edge runtimes.
- Testing against the deterministic Ed25519 receipt vector verified exact compatibility with Fogless's canonical JSON signing format.

## Follow-up Check

Re-run `npm run typecheck && npm test` whenever `/api/rpc` methods or MCP headers change on `fogless.xyz`.
