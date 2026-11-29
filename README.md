<img src="assets/icon.svg" width="64" height="64" alt="">

# LocalPulse

A local API workbench that keeps request collections in files you can
review and share with Git. This repository is in development.

Use Node 22.12+, 24.x, or 26+, then run:

```sh
npm ci
npm run dev
```

Open the workbench at `http://127.0.0.1:5173`. The local server listens on
`127.0.0.1:4310`, and the web dev server forwards `/api` to it.

Run `npm run verify` for the test suite, TypeScript checks, and production
builds. See the [architecture](docs/ARCHITECTURE.md),
[plan](docs/PLAN.md), and [progress log](docs/PROGRESS.md).
