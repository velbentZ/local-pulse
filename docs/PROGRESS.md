# LocalPulse progress

- Phase 1 started on `main` from `a799dcd`: initial project commit. No remote
  or implementation existed.
- Item 01 complete: npm workspace scaffold, React/Vite/Tailwind entry,
  Node HTTP health route, and root development and verification scripts.
- Verification: `npm run verify` passed (2 tests, 3 TypeScript checks,
  3 production builds). A local smoke check reached the web entry and
  `/api/health` through the Vite proxy.
- Item 02 complete: shared version 1 request, collection and environment
  schemas and TypeScript types. YAML integration tests verify that
  duplicate rows, disabled rows, templates and secret references survive
  serialization.
- Verification: `npm run verify` passed after item 02 (19 tests, 3
  TypeScript checks, 3 production builds).
- Next: item 03 (recursive interpolation and request materialization),
  then item 04 (cURL import and snippet export).

## Phase 1 handoff

- Branch: `main`, tracking `origin/main` at
  [velbentZ/local-pulse](https://github.com/velbentZ/local-pulse).
- Scaffold commit: `a1ba9f35d10f888dac5868d229c2b947f043f994`.
- Latest implementation commit: `d6db85a13edb0c64fe9c3cb4fbd8dc6073cfa4ad`. The
  next commit only records this handoff; use `git rev-parse HEAD` for its SHA.
- Completed: 01 and 02 in [PLAN.md](PLAN.md). Routes are limited to
  `GET /api/health`; the frontend is a minimal shell.
- Evidence: `npm run verify` passed all 19 tests across 4 files plus all
  3 TypeScript checks and 3 builds. The development smoke check passed
  HTML, transformed React entry and proxied health.
- Start Phase 2 with item 03. Keep the resolver pure and export
  `interpolateTemplate(template: string, variables: Readonly<Record<string, string>>): string`
  from `@localpulse/shared`. Resolve only own keys, allow whitespace inside
  the braces, reuse the schema's identifier rule, and carry a bounded
  recursion chain so missing variables and cycles report the involved keys.
  Test plain text, chained variables, missing names, a cycle, and inherited
  keys. Secret lookup belongs at the server boundary.
- In the same item, materialize a validated `RequestDocument` into a wire
  request using the selected string variables, preserve duplicate query
  values and disabled rows correctly, and surface JSON errors at send
  preparation. Keep interpolation separate from serialization. Item 04
  imports cURL to `RequestDocument` and emits cURL/fetch/axios for the
  materialized request. Accept pasted text only; do not invoke a shell
  or read files. Set the exact supported flags and regression cases in
  the item 04 plan before implementing.
- Validate, commit and push each item separately. After 03 and 04, update
  and push this checkpoint, then launch the next top-level session.

## Phase 2

- Item 03 contracts and intended failing cases are recorded under Phase 2
  implementation details in [PLAN.md](PLAN.md). Test own-key resolution and
  bounds, then test a parsed YAML request through to an ordered wire request.

- Item 03 complete: recursive interpolation with own-key lookup and bounded
  expansion; HTTP request materialization for all auth and body variants,
  ordered duplicate query/header rows, and JSON checks before send.
- Verification: `npm run verify` passed (33 tests across 6 files, 3
  TypeScript checks and 3 production builds).

- Item 04 complete: allowlisted, shell-free cURL import; cURL, Fetch and
  Axios snippet export from the shared materialized request.
- Verification: `npm run verify` passed (70 tests across 8 files, 3
  TypeScript checks, 3 production builds). Direct cURL requests to a
  temporary loopback fixture confirmed duplicate headers, inline @ data,
  query escaping, auth precedence, and repeated data behavior.
- Next: item 05 (response type inference and emitters), then item 06
  (local API boundary and one-request HTTP runner).

## Phase 2 handoff

- Repository: [velbentZ/local-pulse](https://github.com/velbentZ/local-pulse),
  checkout at the project root on `main` tracking `origin/main`.
- Completed: items 01–04. Item 03 implementation:
  `23c6f4b7357aa6e0b00ac4490d10c3cca956d462`.
  Latest implementation (item 04):
  `92dcd2e9158bc7f89ae5088e93c8de801b410dc0`.
  The commit after that is this documentation checkpoint; use
  `git rev-parse HEAD` and `git ls-remote origin refs/heads/main` to verify it.
- At the latest implementation commit, `npm run verify` passed all 70 tests
  across 8 files, all 3 `tsc --noEmit` checks and all 3 production builds.
  A direct loopback cURL probe also confirmed selected wire behaviors.
- Shared exports now include `interpolateTemplate`, `materializeRequest`,
  `importCurl` and `exportRequestSnippet`. `MaterializedRequest` has
  `method`, `url`, ordered `headers: HeaderPair[]` and `body: string | null`.
  Materialization validates absolute HTTP(S) targets without URL
  credentials and resolves values supplied by the caller; secret lookup
  and transport policy belong to the server. cURL and snippet limits are
  described in [ARCHITECTURE.md](ARCHITECTURE.md).
- Start item 05 in [PLAN.md](PLAN.md): infer a shared shape from response
  JSON, then emit TypeScript interfaces, Go structs and Pydantic models.
  Cover heterogeneous and empty arrays, absent versus null fields, invalid
  identifiers and collisions. Keep inference and emitters separate and
  use available language tooling to validate representative outputs.
- Then item 06: add the loopback API trust boundary and a single-request
  runner, with explicit redirect handling and bounded time and body sizes.
  Reuse the materialized request, keep ordered headers where the transport
  permits them, and test against local HTTP fixtures. The server still has
  only `GET /api/health`; the frontend is still the Phase 1 shell.
- For each item, test first, run full `npm run verify`, update the roadmap
  and this log, then commit and push the item separately. Continue 07–13
  from the roadmap; keep the app useful without configuring AI. Record
  and push the next precise checkpoint after items 05 and 06, then start
  the next top-level T3 thread in the same project root.

## Phase 3

- Item 05 complete: pure JSON shape inference and TypeScript, Go, and
  Pydantic v2 emitters. Inference separates optional and nullable fields,
  merges objects within arrays, and retains mixed kinds.
- Verification: `npm run verify` passed all 79 tests across 10 files,
  all 3 TypeScript checks and all 3 builds. The suite checked generated
  TypeScript with its compiler, exercised Go JSON round trips with
  Go 1.27.4, and compiled and validated generated Python with Python 3.9
  and Pydantic 2.13.5 using temporary tools.
- Next: item 06 (local API trust boundary and one-request HTTP runner).

- Item 06 complete: loopback Host and Origin checks, guarded token
  bootstrap, and a token-protected single-request HTTP API. The runner
  tracks ordered headers, elapsed time and actual body bytes, limits
  requests and responses, and returns redirects without following them.
- Verification: `npm run verify` passed all 102 tests across 13 files,
  all 3 TypeScript checks and all 3 builds, with Go and Pydantic checks
  enabled. An isolated Vite smoke check reached the health/token routes,
  rejected a foreign origin, and sent one request to a loopback fixture.
- Next: item 07 (collection and request YAML storage and CRUD), then
  item 08 (environments, local secrets and request history).

## Phase 3 handoff

- Repository: [velbentZ/local-pulse](https://github.com/velbentZ/local-pulse),
  in the project root on `main` tracking `origin/main`.
- Completed: 01–06. Item 05 implementation:
  `0a978ffb2f6466058b2b5d58ab5ffbe3784d1f16`. Latest implementation
  (item 06): `6f12de3195fbab42a0d35fb261ad3b9e84d53dfa`.
  This documentation checkpoint follows it; use `git rev-parse HEAD`
  and `git ls-remote origin refs/heads/main` to verify the checkpoint.
- At the latest implementation, `npm run verify` passed 102 tests in
  13 files, all 3 `tsc --noEmit` checks and all 3 builds. Go 1.27.4
  and Python 3.9 with Pydantic 2.13.5 were available in a temporary
  environment for this run. The generated TypeScript uses the repo's
  compiler. The Go runtime check skips if `go` is absent; use
  `LOCALPULSE_TEST_PYTHON` to select a Python with Pydantic v2 for its
  runtime check. Neither toolchain is a LocalPulse runtime dependency.
- Shared exports now include `inferJsonShape`, `generateResponseTypes`,
  `JsonValue`, `ResponseTypeFormat`, `sendRequestSchema`,
  `SendRequest` and `HttpRunResult`. Type formats are `typescript`,
  `go` and `pydantic`.
- The local API now has `GET /api/health`, `GET /api/session` with
  `X-LocalPulse-Bootstrap: 1`, and `POST /api/send` with
  `X-LocalPulse-Token`. All routes check the local socket and exact
  Host/Origin. Apply the same token gate to the storage and history
  routes. Vite explicitly preserves the development Host; the
  browser should use relative `/api` URLs. `runHttpRequest` accepts
  the shared wire request and returns the status, ordered response
  headers, timing, byte count, and a body with explicit encoding.
  Keep this runner independent of workspace and secret IO.
- Begin item 07 in [PLAN.md](PLAN.md): local collection/request YAML
  files and token-protected CRUD. Cover temp-directory operations,
  stable atomic writes, collisions, traversal, symlinks and corrupt
  YAML. Then 08: environments, secret resolution and durable bounded
  history, excluding resolved credentials, query values and bodies
  from history. Continue with items 09–13. Verify, update the plan and
  progress, commit and push each separately, and hand off after about
  two items. The web UI is still a shell and will consume the API in
  later items. No AI configuration should be needed for local use.

## Phase 4

- Item 07 complete: versioned collection and request YAML CRUD, nested
  group creation and moves, collision checks, and token-protected routes.
  Collection lists isolate invalid metadata. File replacement publishes the
  complete YAML in one rename; invalid documents cannot create groups.
- Verification: `npm run verify` passed 117 tests across 15 files, all
  3 TypeScript checks and all 3 production builds. Tests exercised real
  loopback HTTP, temporary files, symlink boundaries and untrusted YAML.
- Next: item 08 (environments, secret resolution and bounded history).

- Item 08 complete: token-protected environment YAML CRUD, server-only
  secret lookup during sends, and durable history limited to 100 HTTP
  response summaries. Local secrets are kept as opaque text. History
  persists no URL, headers, credential values, query values, or bodies.
- Verification: `npm run verify` passed 122 tests across 17 files, all
  3 TypeScript checks and all 3 production builds. The real loopback
  tests exercised CRUD, request materialization, non-2xx results, history
  across restart, malformed history and blocked secret symlinks.
- Next: item 09 (workbench shell, collection tree, environment picker
  and history), followed by 10 (request builder and import/export).

## Phase 4 handoff

- Repository: [velbentZ/local-pulse](https://github.com/velbentZ/local-pulse)
  in the project root on `main` tracking `origin/main`.
- Completed 01–08. Item 07 implementation:
  `1052e132bb636995be3976ccf5093c44c278c7ca`.
  Latest implementation (08): `1f150c6c231b56bf65a530990afcbcfb312f5d6d`.
  This documentation checkpoint follows it; verify `git rev-parse HEAD`
  against `git ls-remote origin refs/heads/main`.
- At item 08, `npm run verify` passed 122 tests across 17 files, all 3
  TypeScript checks and all 3 builds. This included the Go and Pydantic
  runtime checks. The storage tests cover real loopback HTTP, stable YAML,
  invalid/colliding paths, symlink handling, literal secret expansion and
  durable history with a cap of 100 entries.
- Begin item 09 and then 10 from [PLAN.md](PLAN.md). The frontend is still
  a shell. Use the API paths and JSON conventions in [ARCHITECTURE.md](ARCHITECTURE.md).
  The collection index provides sorted group paths (including empty
  groups) and request paths, with metadata or an invalid marker. The
  environment index provides IDs and names; the history index contains
  completed-response metrics only. A send accepts a v1 request draft,
  optional `environment` ID, and optional `timeoutMs`. The upstream
  result may include `historyRecorded: false` if local recording failed.
- Use relative `/api` URLs. Bootstrap the per-process token with
  `GET /api/session` and `X-LocalPulse-Bootstrap: 1`; keep it in memory
  and include `X-LocalPulse-Token` on protected requests. Keep Vite's
  Host preservation and disabled CORS. Collection/request/environment
  filenames are safe lowercase IDs; the document name is independent
  of its path. `LOCALPULSE_WORKSPACE` selects the workspace root.
- Preserve the shared/server/web split. Secret values stay in the ignored
  `secrets.local.yaml` file and are resolved on the server during sends.
  Use shared cURL import/export and interpolation; keep code export local
  and use unresolved placeholders for secret references. No AI setup is
  needed for local use. Continue 11–13 after 09 and 10. Test first, run the
  full verification, and commit/push each item before the next checkpoint.

## Phase 5

- Item 09 complete: the workbench loads nested collections, a selectable
  environment list and recent response metrics through one memory-only
  API session. Lists retry independently; opening a request cancels the
  obsolete read and displays its own loading and error states.
- Verification: `npm run verify` passed 124 tests across 19 files, all
  three TypeScript checks and all three production builds. New tests
  exercise DOM interactions and read a real temporary YAML workspace
  through the authenticated loopback API.
- Next: item 10 (request editing, sending, saving and cURL/snippets).

- Item 10 complete: edit method, URL, duplicate or disabled query/header
  rows, auth and body; import cURL, generate cURL/Fetch/Axios snippets,
  create or update a YAML request, and send the current draft separately.
  The response summary shows status, time, bytes and any history write
  failure. A failed transport send clears the prior response.
- Verification: `npm run verify` passed 128 tests across 20 files, all
  three TypeScript checks and all three production builds. Browser DOM
  tests use a mocked local API; real loopback integration covers create,
  update, send and history. The full run included Go and Pydantic checks.
- Next: item 11 (response inspector, JSONPath and type export).

## Phase 5 handoff

- Repository: [velbentZ/local-pulse](https://github.com/velbentZ/local-pulse),
  in the project root on `main` tracking `origin/main`.
- Completed: 01–10. Item 09 implementation:
  `fc51ad8d3cb98c63d283ebc82f3e6c4c13c9b4d3`.
  Latest implementation (10): `3ab7c4b7967b5735d91256e0fe61eede26b69781`.
  This documentation checkpoint follows it; compare `git rev-parse HEAD`
  with `git ls-remote origin refs/heads/main`.
- Latest implementation: `npm run verify` passed all 128 tests in 20
  files, three TypeScript checks and three production builds, with Go
  and Pydantic runtime checks. New tests exercise DOM interaction (jsdom)
  and real loopback HTTP with temporary YAML workspaces.
- Begin 11 from [PLAN.md](PLAN.md). `packages/web/src/request-editor.tsx`
  retains the full `SendResult` from the browser API client and currently
  renders a small response summary. Move it into a response inspector
  that handles status/time/size, ordered duplicate response headers,
  JSON expansion and highlighting, raw/base64 fallback, bounded safe
  JSONPath and type generation. Use the shared
  `generateResponseTypes(JsonValue, format)` rather than regenerating
  the language logic. No code evaluation in JSONPath.
- The single in-memory session and same-origin API client live in
  `packages/web/src/api.ts`. The editor's draft is independent of the
  saved file. The browser reads only stored environment definitions;
  actual secret values are resolved on the server at send time. An
  upstream HTTP error is still a response; a local API or transport
  error clears the old response. `historyRecorded:false` means sending
  succeeded but recording failed.
- Then 12: optional AI, disabled by default. Only enabled 4xx/5xx
  diagnosis should contact the configured provider, starting from
  a deliberately redacted payload. Verify with a loopback mock and
  preserve complete local use with AI disabled. Then 13: runnable
  distribution, example workspace, README and clean-checkout exercise.
  Test, verify, document, commit and push each item individually.

## Phase 6

- Item 11 complete: the response inspector shows status, elapsed time,
  bytes and ordered duplicate headers. It displays highlighted, expandable
  JSON, bounded JSONPath matches, raw UTF-8 or Base64, and shared TypeScript,
  Go and Pydantic type output. Inspector state resets for each exchange.
- Verification: `npm run verify` passed 132 tests in 22 files, all three
  TypeScript checks and all three production builds, with Go and Pydantic
  runtime checks. Coverage includes JSONPath grammar and limits, response
  rendering and all three export options.
- Next: item 12 (optional provider diagnosis for opted-in HTTP failures).

- Item 12 complete: optional OpenAI-compatible diagnosis is off in each
  editor until enabled. Only an opted-in HTTP 400–599 exchange can call
  the server-configured provider. The provider receives an allowlisted
  method and status code; advice or failure remains separate from the
  delivered response and is not persisted.
- Verification: `npm run verify` passed 136 tests in 24 files, all three
  TypeScript checks and all three production builds, including Go and
  Pydantic runtime checks. A real loopback provider fixture verifies
  opt-in, redaction, error handling and no redirect following.
- Next: item 13 (distribution, example workspace, README, clean-checkout
  regression against a local fixture).

## Phase 6 handoff

- Repository: [velbentZ/local-pulse](https://github.com/velbentZ/local-pulse),
  in the project root on `main` tracking `origin/main`.
- Completed: 01–12. Item 11: `faf1bc12a07acd3928e308c55d3b93467134f741`.
  Item 12: `66a5c426c07e49e3ce9e86eda179c82cc912e9d8`. This documentation
  checkpoint follows them; compare local HEAD to the live remote main.
- Latest verification: 136 tests in 24 files, three TypeScript checks
  and three production builds. For Go/Pydantic runtime checks, if still
  installed, add `/tmp/localpulse-qa.WD4sUV/go/bin` to PATH and set
  `LOCALPULSE_TEST_PYTHON=/tmp/localpulse-qa.WD4sUV/python/bin/python`.
- Begin item 13: serve the built browser workbench from Node on the same
  loopback origin, add a runnable example workspace and a local HTTP
  fixture, document one-command startup, and verify from a clean checkout.
  With no AI configuration or opt-in the full request workflow is local.
  Keep dev proxy behavior, the token and Host/Origin boundary, and same
  origin relative `/api` paths. Document optional provider configuration
  from [ARCHITECTURE.md](ARCHITECTURE.md); no credentials in examples.
  The API currently starts in `packages/server/src/main.ts` and uses
  `LOCALPULSE_WORKSPACE` relative to the npm invocation directory.
- Verify, document, commit, and push item 13 individually. Confirm the
  remote is current before final handoff. No new thread after item 13.

## Phase 7

- Item 13 complete: production Node serves the built workbench and the
  guarded API on one loopback origin. The development proxy remains
  separate. The example command starts a local HTTP fixture and loads a
  checked-in workspace, with no AI configuration or account required.
- Verification: `npm run verify` passed 139 tests in 26 files, all three
  TypeScript checks, and all three production builds. Go and Pydantic
  runtime tests ran. Static distribution tests cover asset selection,
  missing files, and the loopback access and token boundary.
- Clean-checkout regression: ran `npm ci`, `npm run build`, and
  `npm start -- --example` with an alternate app port because the default
  was occupied. Confirmed same-origin HTML, JavaScript and CSS, loaded
  the example through the API, sent to the loopback fixture, and verified
  HTTP 200, both ordered query tags, and recorded history. No provider
  configuration was present.
- All 13 roadmap items are complete. See [README.md](../README.md) for
  the local startup path.
