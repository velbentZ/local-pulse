# LocalPulse implementation plan

**Goal:** Deliver a local workbench that loads, edits, runs and saves API requests.

**Architecture:** Three npm workspaces, with pure contracts and engines in
shared, filesystem and HTTP in server, and workbench state and interaction
in web. See [architecture](ARCHITECTURE.md).

**Stack:** Node 22.12+, npm, TypeScript, Vitest, React, Vite, Tailwind,
Zod and YAML. Keep files below roughly 300–400 lines and split by responsibility.

For each item: write failing unit and integration tests where the feature
crosses a boundary; implement; run `npm run verify` (full Vitest suite,
all workspace `tsc --noEmit` checks, production builds); update
[progress](PROGRESS.md), commit, and push. Roughly every two items, push a
precise handoff and launch the next top-level T3 thread.

| Done | ID | Module and boundary | Acceptance evidence |
| --- | --- | --- | --- |
| [x] | 01 | Workspace: root scripts, server `createApp()`, React entry | Real local HTTP health endpoint; React root renders; production artifacts build |
| [x] | 02 | Shared version 1 request, collection and environment schemas | Reject unknown versions and malformed variants; read and write YAML with templated URLs and ordered duplicate rows |
| [x] | 03 | Shared variable resolver and request materialization | Resolve nested references across URL/rows/auth/body; report missing and cyclic variables; preserve encoded duplicate query keys and reject malformed JSON at send resolution |
| [x] | 04 | Shared shell-free cURL import and cURL/fetch/axios export | Parse quotes, multiline input, flags, query and bodies; reject unsupported file/substitution flags; representative round trips preserve materialized requests |
| [x] | 05 | Shared JSON inference and TS/Go/Pydantic emitters | Nested arrays/objects, null, optional fields, invalid identifiers and name collisions; generated outputs checked with language tooling where available |
| [x] | 06 | Local API boundary and single-request HTTP runner | Real local upstream validates auth/body/query, metrics, timeouts and size limits; reject bad origin/host, unsafe schemes and automatic redirects |
| [x] | 07 | Collection/request YAML file store and CRUD API | Temp workspace CRUD/rename, stable serialization, collision, traversal, symlink and corrupt YAML cases |
| [x] | 08 | Environment storage, secret resolution and local history | Temp workspace environment selection; secret resolution without exposing values in reads or history; bounded history across restart |
| [x] | 09 | Workbench shell, collection tree, environment picker and history | Interactions against real or integration test API, selection and loading/error/empty states |
| [x] | 10 | Request builder and import/export dialogs | Edit method, URL, query, headers, auth and JSON/form/raw; import cURL and export snippets; save and send local request |
| [x] | 11 | Response inspector and JSONPath | Status/time/size, headers, expandable and highlighted JSON, raw fallback, safe filtering and type export |
| [x] | 12 | Optional AI diagnosis | Disabled startup remains local; mocked local provider validates opt-in, redaction, error handling and 4xx/5xx triggers |
| [x] | 13 | Distribution, example workspace, README and regression | Clean checkout installs, starts both packages, loads the example and sends a request to a local fixture without a cloud account |

### First handoff interfaces

- Item 01: `createApp(): http.Server` handles `GET /api/health` with
  `{status: "ok"}`; default development addresses are
  `127.0.0.1:5173` and `127.0.0.1:4310`. Vitest exercises the HTTP
  handler and renderable React shell; check that production builds both.
- Item 02: export `requestSchema`, `collectionSchema`,
  `environmentSchema` and inferred document types from
  `@localpulse/shared`. Keep schema modules in `packages/shared/src`;
  put unit and YAML round-trip tests in `packages/shared/test`.
- Item 03: accept the request and string variable map produced by selected
  environment and secret lookup; remain pure and separate interpolation
  from wire formatting. Before implementation record exact public
  signatures and targeted RED cases in the checkpoint.
- Item 04: no shell subprocess, filesystem reads or network. Snippet
  generation consumes the same materialized request the server will send.

### Phase 2 implementation details

03. Implement `interpolateTemplate(template: string, variables: Readonly<Record<string, string>>): string`
    and `materializeRequest(request: RequestDocument, variables?: Readonly<Record<string, string>>): MaterializedRequest`
    in separate shared modules. The wire shape is `{ method, url, headers, body }`
    with ordered header tuples and a string or null body. Share the schema's
    identifier pattern; bound recursion and expansion, report missing names
    and cycles, and leave non-placeholder text intact. Test these failures,
    own-property lookup, and a YAML-to-wire fixture with all editable fields,
    duplicate keys, disabled rows and invalid JSON. Use URL parsing and
    percent encoding for query/form rows; preserve explicit content type,
    give auth precedence over the same header name, and reject invalid
    request targets or header characters before sending. Verify, commit and push.

04. Add `importCurl(command: string): RequestDocument` and
    `exportRequestSnippet(request: MaterializedRequest, format: 'curl' | 'fetch' | 'axios'): string`.
    Scan pasted tokens as text, then parse a known option subset. Support
    URL, method, headers, Basic auth, query mode, HEAD, inline data
    (including raw/binary/URL-encoded forms) and JSON. Reject filesystem,
    expansion, redirect, transport and multi-request syntax we cannot model.
    Test quoting and multiline commands, repeated values, payload modes,
    unsupported inputs, an exact cURL round trip and JS snippet payloads
    received by an isolated capture. Verify, commit and push.

### Phase 3 implementation details

05. Export `inferJsonShape(value: JsonValue): JsonShape` and
    `generateResponseTypes(value: JsonValue, format: ResponseTypeFormat, rootName?: string): string`.
    Infer objects recursively across array samples with independent presence
    and nullability. Use unions for mixed kinds, widen integers with
    fractional numbers, and infer unknown for arrays with no elements.
    Keep output deterministic and bounded. Emit named TypeScript interfaces,
    Go structs, or Pydantic v2 classes, with top-level aliases or root
    models for non-objects. Use escaped keys, aliases, reserved names and
    unique identifiers; use raw JSON in Go wherever standard JSON struct
    tags or pointers cannot preserve the input. Test inference first and
    compile or exercise generated artifacts with installed language tools.

06. Gate the local API using exact loopback Host/Origin checks and a
    random token. Add a guarded token bootstrap and token-protected send
    endpoint. Execute one materialized HTTP(S) request with Node HTTP,
    explicit size and total time limits, ordered header tuples and no
    redirect following. Test real loopback traffic, rejected inputs and
    response metrics. Keep transport, trust checks and routes separate.

### Phase 4 implementation details

07. Store collection metadata at `collections/<id>/collection.yaml` and
    requests at `collections/<id>/<group...>/<id>.yaml`. Use slash-separated
    lowercase IDs, one segment for collections. `WorkspaceStore` lists
    collections and request paths and supports read, create, replace, move,
    and delete. Validate paths and documents separately from filesystem IO.
    Validate existing path components, bound YAML reads, publish complete
    files atomically, and serialize operations within the API process.
    Reject destination collisions and collection deletion while files remain.
    Exercise corrupt hand edits, unsafe paths, directory moves, collisions,
    stable bytes and real HTTP token enforcement in temporary workspaces.
08. Add environment CRUD to the same workspace and token boundary. Resolve
    references server-side only for send; keep secrets in an ignored local
    file and expose references in environment reads. Persist a capped history
    of safe, selected execution metadata, and test it across API restarts.

### Phase 5 implementation details

09. Load collection, environment and history indexes independently through
    one memory-only API session. Display a nested disclosure list with
    empty groups, an environment selector and latest response metrics.
    Keep the active request and its loading/error state separate from the
    indexes; cancel obsolete reads. Test selection, retries, empty states
    and the client against the real workspace API.

10. Extend the active request into a draft. Edit request fields and ordered
    rows, import pasted cURL, and export snippets using unresolved secret
    placeholders. New drafts save to a chosen collection and path;
    existing requests save back to their file. Send the current draft,
    refresh history and retain the HTTP result for item 11. Test saved
    payloads, selected environments and successful and failed sends.

### Phase 6 implementation details

11. Inspect the full response below the editor. Preserve ordered duplicate
    headers and display UTF-8 source or Base64 without rendering upstream
    markup. Make JSON a lazy disclosure tree; JSONPath is a bounded child
    selector and type generation uses the entire parsed response. Start
    each exchange with a fresh inspector.

12. Accept diagnosis opt-in on a send and check the completed HTTP
    status before contacting the configured provider. Build a payload
    from an allowlisted method and integer status, independent of the
    request URL, headers, environment and bodies. Keep the HTTP result
    and history independent of provider success.

### Phase 7 implementation details

13. Add a production-only static handler after the existing loopback
    access gate, keeping API dispatch separate. Serve the built entry
    document and its assets from the web distribution next to the server
    package. Cover file selection, missing assets, and same-origin API
    access with real HTTP tests. Add `npm start` and an optional
    `--example` mode that selects a bundled YAML workspace and starts
    a separate loopback fixture. Run full verification and exercise the
    documented install/build/start commands in a fresh checkout before
    pushing the item.
