# Agent Instructions

Scope: `maikershq/fogless-sdk-ts` (public MIT SDK).

## Rules

- Keep zero runtime dependencies (`package.json` has no `dependencies`).
- Never commit secrets, real `fgl_...` API keys, internal server IPs, or private repo paths.
- Keep `src/` files strictly typed, under 420 LOC, and covered by `tests/sdk.test.ts`.
- Verify with `npm run typecheck && npm test` before committing.
- Use single-line conventional commits signed with `Soona <code@chainsona.dev>`.
