# CodeAtlas

## Interactive demo

Use Node 24.12+ within major 24 and npm 11. From the repository root run:

```sh
npm ci
npm run dev
```

Open the Vite URL (normally http://localhost:5173). The fictional orbit-labs/storefront repository runs entirely in the browser. No sign-in or cloud services are needed.

1. In Architecture, select **services** and open **client.ts** in the inspector. Inspect the importer paths and line numbers.
2. Choose **View impact** and select a multi-hop dependent to highlight a shortest path. Change the file to **src/types/order.ts** and toggle type-only imports.
3. Open **Health** to inspect the reciprocal imports between auth.ts and client.ts. Return to **Architecture** to continue exploring. Use the list button for keyboard or narrow-screen navigation.

Run `npm run demo:refresh` after changing fixtures/storefront. This uses the local analyzer. Only synthetic files belong in the demo. The JSON snapshot ships in the browser bundle.

Run `npm run check` after the root `npm ci`. For browser tests, install Chromium once with `npx playwright install chromium`, then run `npm run test:e2e` after building. The tests preview dist on 127.0.0.1:5184. To use installed Chrome instead, set `$env:PW_CHANNEL='chrome'` in PowerShell.

## Local dependency analysis

Use Node 24.12+ within major 24 and npm 11. Run from the CodeAtlas root.

```sh
npm ci
npm run analyze -- fixtures/cycle
npm run analyze -- .
npm test
```

The CLI prints one JSON snapshot to stdout. Pass a local directory as the only argument. See [analysis behavior and limitations](docs/analysis.md) for diagnostics and the impact API.

## Public GitHub repositories

Run `npm run dev`, open [Repositories](http://127.0.0.1:5173/repositories), enter a GitHub username, and search its public repositories. Filter by language, sort by activity/stars/name, and select a repository and branch to analyze. Paste a public pull request URL to compare its base/head dependency graphs, changed files, new cycles, and potential impact. The graph supports search, directional focus, JSON export, branch comparison, pinned-commit links, and optional local recent-history metadata. No login, GitHub token, Firebase project, or environment file is required. GitHub API rate limits apply; analysis is bounded and runs in your browser. Graph results are temporary unless exported.

See [public GitHub setup](docs/live-github.md) for how repository lookup and source fetching work, their limits, privacy details, and static deployment instructions.

See [release and operations](docs/release.md) for static deployment and privacy details.

See [architecture decisions](docs/architecture.md) and the [plan](plan.md).
