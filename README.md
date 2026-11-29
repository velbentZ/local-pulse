<img src="assets/icon.svg" width="64" height="64" alt="">

# LocalPulse

A local API workbench that keeps request collections in YAML so you can
review and share them with Git. Edit and send HTTP requests, inspect JSON
with JSONPath, and generate cURL, Fetch, Axios, TypeScript, Go, and Pydantic
output. The workbench requires no account or AI configuration.

From the repository root, with Node 22.12+ (22.x), 24.x, or 26+:

```sh
npm ci
npm run build
npm start -- --example
```

Open <http://127.0.0.1:4310>. Expand **Local demo**, open **Fixture status**,
select **Loopback fixture** in the **Environment** menu, and click **Send**.
The fixture runs on `127.0.0.1:4311` and responds with HTTP 200 and a JSON
body containing both tags in order. Try `$.items[*].name` in the response
inspector. Ctrl+C stops the workbench and fixture together. If port 4310
is in use, set `LOCALPULSE_PORT` before starting and open that port instead.

For your own requests, run `npm start` without `--example`. This uses
`.localpulse/` from the launch directory, or the directory you set in
`LOCALPULSE_WORKSPACE` (for example,
`LOCALPULSE_WORKSPACE=./my-requests npm start`). Keep real credentials
in the workspace's ignored `secrets.local.yaml` and refer to them from
your [environment documents](docs/ARCHITECTURE.md#environments-local-secrets-and-history).

Optional diagnosis accepts an OpenAI-compatible provider: set
`LOCALPULSE_AI_BASE_URL` (e.g. `http://127.0.0.1:11434/v1`) and
`LOCALPULSE_AI_MODEL` in the server environment. Set
`LOCALPULSE_AI_API_KEY` only if the provider requires it. Diagnosis
starts off for each request. If you opt in and receive a 4xx or 5xx
response, the provider receives only the method and status code.

For development, `npm run dev` serves the web app at
`http://127.0.0.1:5173` and proxies `/api` to the loopback server.
Run `npm run verify` for tests, TypeScript checks, and builds. See the
[architecture](docs/ARCHITECTURE.md), [plan](docs/PLAN.md), and
[progress log](docs/PROGRESS.md).
