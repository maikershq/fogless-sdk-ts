# Changelog

## 0.1.0 - 2026-12-27

- Initial release of `@maikers/fogless-sdk` with zero runtime dependencies.
- Added all 24 History, Effects & DAS JSON-RPC 2.0 methods (`/api/rpc`) plus batching (1..10) and credit header parsing.
- Added Streamable HTTP MCP `2026-07-28` client (`/mcp`) with `?toolset=` profiles, SEP-2663 tasks, sync & rate-limit header parsing, and cryptographic Ed25519 receipt verification.
- Added Encoded Archive SQL client (`/api/encoded/sql`) and unauthenticated public REST helpers.
