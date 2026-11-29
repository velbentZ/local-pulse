# LocalPulse architecture

LocalPulse is a local API workbench for developers who want to keep request
collections beside their code, review changes in Git, and work without an
account. The browser edits drafts; a local Node service owns disk access
and outbound HTTP. There is no database or mandatory remote service.

## Boundaries

| Package | Owns | Depends on |
| --- | --- | --- |
| `@localpulse/shared` | Versioned data validation, variable resolution, cURL import and snippet generation, response type inference | No filesystem, network, or React |
| `@localpulse/server` | Local HTTP API, outbound request execution, YAML workspace, local history, optional diagnosis | Shared contracts and Node |
| `@localpulse/web` | Collection tree and environment selector, request editor, response inspector | Shared contracts and same-origin `/api` |

Use npm workspaces, TypeScript, Vitest, React, Vite and Tailwind. The
development server binds to loopback and Vite forwards `/api` locally.
In production, Node serves the built workbench and API on one loopback
origin. The same access gate runs before either route. Only the root
document and flat JavaScript and CSS build assets are served; unknown
API paths still return JSON 404s. Example mode also starts a separate
loopback HTTP fixture and loads the checked-in sample workspace. Packages remain private; Vite and
the server bundler consume the shared TypeScript entry directly.

## Workspace format

Under a locally configured workspace root, a collection is a directory
with `collection.yaml` metadata. Nested directories group request files.
Environment documents live in `environments/`; history and secret values
are separate local data, excluded from Git. Collection metadata does not
duplicate the filesystem tree. Use UTF-8, ordered arrays for editable
headers and query parameters, and no generated timestamps in tracked
documents. Use stable key order and atomic replacement when writing YAML.

The first contract is version 1. A request includes `version`, `name`,
`method`, `url`, `query`, `headers`, `auth`, and `body`; an environment
has named string variables or secret references. Disabled rows and
duplicate keys round-trip. Auth and body use discriminated variants. JSON
body source remains text so invalid drafts can be edited and reported
before sending. YAML parsing and HTTP execution are separate from this
shape validation. Real credentials belong in local secret values; share
placeholders such as `{{token}}` in tracked requests.

## Request flow and trust boundary

1. The workbench loads YAML documents through the local API and edits
   the resulting draft.
2. Send validates input, resolves the selected environment, and materializes
   auth, query, headers, and body. Missing variables and cycles are errors.
3. The local runner executes one explicit HTTP(S) request, allows the user
   to reach their local development services, and reports response status,
   headers, elapsed time and received body bytes. Bound request and response
   sizes and time; default to manual redirects.
4. The inspector shows text or formatted JSON and can generate code and
   types locally. History stores bounded metadata with credentials, query
   values, and bodies omitted.
5. Optional diagnosis requires an explicit provider configuration and
   a separate opt-in before automatic 4xx/5xx diagnosis. Show what is sent:
   only an allowlisted method and the numeric response status.

Keep the service loopback-only. Before exposing workspace or outbound
routes, restrict Host and Origin, require a per-process token for API
actions, and avoid wildcard CORS. Workspace paths must be relative;
validate containment and reject symlinks, traversal and conflicting
renames. Test against ephemeral local servers and temporary directories.

## Request import and snippets

Import accepts one POSIX-style pasted HTTP(S) cURL command. It supports
`--url`, `-X/--request`, `-H/--header`, `-u/--user`, `--basic`,
`-G/--get`, `-I/--head`, `-d/--data`, `--data-ascii`, `--data-raw`,
`--data-binary`, `--data-urlencode`, and `--json` with inline values.
`--disable`, `--globoff` and presentation flags such as `-sS` are
accepted. The importer never executes commands or reads files. It
rejects expansion syntax and unsupported options, including redirects,
multipart and transport settings. Query strings and form bodies become
editable rows when they can be serialized back without changing bytes;
otherwise their encoding stays in the URL or raw body.

Snippets use the materialized URL, ordered headers and serialized body.
Generated cURL uses POSIX quoting. Fetch and Axios may apply their own
defaults or combine duplicate headers; browser Fetch also follows CORS
and browser header restrictions. The Axios snippet assumes Axios 1.x
in Node.js. Keep snippet generation local and treat the output as
sensitive when the input request includes resolved secrets.

## Response type generation

The shared package infers JSON shape from sample data without IO. It
merges array objects by key, treats an absent field separately from a
field present with null, widens numeric samples when needed, and
distinguishes an empty array's unknown element type from other observed
values. Shape inference is bounded by nesting depth and value count.

TypeScript emits interfaces and aliases. Go emits structs with JSON
tags, using pointers for simple nullable or optional fields and raw
JSON for unions or fields whose absence must be distinguished from
null. If standard Go tags cannot express a JSON key, the corresponding
object uses a raw-valued map. Pydantic targets v2 on Python 3.9+ and
uses aliases for renamed fields. Missing optional attributes default to
None; `model_dump(by_alias=True, exclude_unset=True)` preserves the
sample's original keys and distinguishes omissions from explicit null.

## Local API and runner

The server listens on `127.0.0.1` and validates the socket addresses and
exact local Host. If supplied, Origin must match that Host; cross-origin
Fetch Metadata is denied. Development explicitly allows the frontend
Host on port 5173, and the Vite proxy preserves the incoming Host and
does not add CORS headers. Forwarded headers do not establish trust.

`GET /api/health` stays available without a token inside the Host/Origin
boundary. `GET /api/session` requires `X-LocalPulse-Bootstrap: 1` and
returns a fresh token for each server startup. Clients retain it in
memory and send it as `X-LocalPulse-Token` for `POST /api/send` and
future workspace routes. API responses are not cached. The send route
accepts JSON matching the shared `SendRequest` contract (a v1 request
document, optional environment ID and optional timeout). It resolves the
selected environment and materializes the document before transport. An
upstream HTTP response is returned as data even when its status code is
a redirect or an error.

The runner issues one HTTP(S) exchange with no retries or redirect
following. It uses a 10-second default total timeout (up to 60 seconds
when specified), a 1 MiB outbound body limit, a 4 MiB upstream body
limit, and separate header and API JSON envelope limits. Body size is
measured in bytes before text decoding. UTF-8 text is returned directly;
binary or content-encoded bytes are returned in base64. Node manages
HTTP framing; tunnel/upgrade and hop-by-hop request headers are
unsupported.

## Collection API

Set `LOCALPULSE_WORKSPACE` to choose the workspace; it defaults to
`.localpulse/` in the directory the command was launched from. The
workspace stores collection metadata at `collections/<id>/collection.yaml`
and requests at `collections/<id>/<group...>/<request>.yaml`.
URLs omit the YAML extension. IDs use lowercase letters, digits, dashes
and underscores, start with a letter or digit and are at most 80
characters. A request path has at most 12 segments and 512 characters;
`collection` at the top of a collection is reserved for metadata.

- `GET /api/collections` returns `{ collections }`, where each entry has
  a collection `path`, sorted `groups` and `requests` paths, and its
  metadata in `document`. Unreadable metadata caused by invalid documents
  or unsafe files appears as `invalid: true` in place of `document`.
- `/api/collections/:id` addresses collection metadata.
  `/api/collections/:id/requests/:path` addresses one request, with
  slashes indicating nested groups.
- Both item routes support GET, POST to create with a v1 JSON document,
  PUT to replace, PATCH with `{ path }` to move, and DELETE. Collections
  must be empty aside from their metadata before deletion.
- `/api/collections/:id/groups/:path` supports POST to create a group,
  PATCH with `{ path }` to move the whole group, and DELETE for an empty
  group. Empty groups stay in the tree until deleted.

All routes require the session token. The store checks path components
for symlinks, rejects non-regular and hard-linked document files, bounds
YAML, and serializes operations within the server. YAML writes stage the
complete file beside its target and publish it atomically. The workspace
should be managed by one server at a time in a directory the user
controls.

## Environments, local secrets and history

- `GET /api/environments` returns `{ environments }`: sorted entries
  `{ path, name }`, or `{ path, invalid: true }` for invalid documents.
  `/api/environments/:id` uses the same GET, POST, PUT, PATCH and DELETE
  conventions as collection documents. Environments are stored at
  `environments/<id>.yaml` and use the version 1 environment schema.
- Choose an environment by adding `"environment": "<id>"` to a send.
  Literal environment strings may refer to other variables. To use a
  local secret, define the environment variable as, for example,
  `token: { secret: dev-token }`, and add a quoted `dev-token` string to
  the top-level mapping in `secrets.local.yaml` at the workspace root.
  Store values in that file with user-only permissions and keep it out
  of version control. Secret values are treated as literal text, even
  when they contain template braces. There is no secret management or
  resolved-variable route. A missing variable stops the send before any
  upstream request.
- `GET /api/history` returns `{ entries }` with the latest completed HTTP
  exchanges first, including non-2xx responses. Each entry contains only
  `id`, `at` (UTC), `status`, `elapsedMs`, and `sizeBytes`. It omits URLs,
  headers, query values, credentials and request and response bodies.
  The most recent 100 entries persist in `history.local.yaml`. If a
  history write fails after a send, the send returns the upstream result
  with `historyRecorded: false`, so the caller can distinguish it from a
  failed request. Both local files match the repository's
  `*.local.yaml` ignore rule; apply it to external workspaces too.

These routes use the same loopback and token checks as the collection
API. The send response still contains the upstream's actual body and
headers, including any values that upstream deliberately echoes.

## Browser workbench

The collection list is a nested disclosure list. Opening a file fetches
its document; changes remain in the current draft until the user saves.
New files use POST and existing files use PUT. Saving a new draft can
create its collection first. Sending a draft uses the selected environment
ID and leaves the file unchanged. The workbench refreshes history when
it receives an HTTP response, even for non-2xx status codes.

The browser parses pasted cURL as text and generates cURL, Fetch and
Axios snippets using the shared package. The selected environment is read
as a document: literal variables can be interpolated and secret references
become replaceable markers. Basic authentication uses one marker for the
encoded credentials when either field depends on a secret. The browser
never reads the secrets file. User-entered literal values may appear in
snippets, just as they do in the draft.

The response inspector preserves header order and duplicates. It displays
UTF-8 or Base64 source as text and creates a bounded disclosure preview
for parsed JSON. JSONPath supports root, direct fields, quoted property
names, nonnegative indices and wildcards. It uses own properties only,
limits paths to 32 steps and intermediate results to 1,000 matches, and
does not evaluate scripts or support recursive descent. Type export calls
the shared generator on the full response JSON, independent of filtering.

## Optional AI diagnosis

Set `LOCALPULSE_AI_BASE_URL` (e.g. `http://127.0.0.1:11434/v1`) and
`LOCALPULSE_AI_MODEL` on the server process. Set `LOCALPULSE_AI_API_KEY`
only if the provider requires bearer authentication. The server appends
`/chat/completions` to the base URL and permits HTTPS or loopback HTTP.
No provider is contacted until the workbench user enables diagnosis and
sends a request that receives an HTTP 400–599 response. The checkbox
starts off in each request editor and is not persisted.

Only a standard HTTP method (or `OTHER`) and the numeric status are sent
as diagnostics context. The provider never receives target URLs, request
or response headers and bodies, reason phrases, session tokens, or local
secrets. Advice is necessarily general with that limited context. The
provider call has an 8-second deadline, a bounded response, and no
redirects. Missing configuration or provider errors are reported beside
the preserved response. Diagnosis is not persisted to history.
