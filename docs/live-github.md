# Browse public GitHub repositories

CodeAtlas's simple GitHub flow uses no Firebase, login, OAuth, GitHub App, or server credentials. Enter a GitHub username to list its public repositories, choose a repository and branch, and analyze that public snapshot in the browser. Results are held in memory and disappear when the page is refreshed or closed.

## Run locally

```powershell
npm ci
npm run dev
```

Open the Vite URL and go to **Repositories**. Enter a GitHub username, search the returned public repository list, select a branch and choose **Analyze public branch**. No `.env` file or GitHub account is required.

## How public access works

- Repository lists, branch names and commit trees are read from `api.github.com`.
- Source files are fetched from `raw.githubusercontent.com` at the selected commit SHA.
- Requests are unauthenticated and subject to GitHub's public API rate limit (typically 60 API requests per hour per originating IP). CodeAtlas reports rate-limit errors and the available reset time.
- Analysis is bounded to 2,000 supported files, 25 MB total source, and 1 MB per file. Symlinks and incomplete Git trees are rejected. Repository code and configuration are never executed.
- The analyzer supports JavaScript, JSX, TypeScript, TSX, and Vue script blocks. See [analysis limitations](analysis.md).
- The parser is loaded only when analysis starts. In the current production build its lazy chunk is about 4.1 MB (1.18 MB gzip), so the first analysis downloads a sizable parser bundle.
- Repository lists can be searched by name/description, filtered by primary language, and sorted by update time, stars, or name.
- Branch comparison analyzes both selected commits and reports added/removed files and dependency edges. It consumes requests and browser resources for both branches.
- Public PR preview accepts a canonical `github.com/{owner}/{repo}/pull/{number}` URL, reads changed-file metadata, then analyzes the public base and head commits (including a public fork when present). It reports dependency changes, newly formed cycle groups, and nearest dependents of changed supported files.
- Fetch progress reports supported, ignored, and unsupported source-file counts. JSON export downloads the graph and evidence, not source contents.

## Privacy and limitations

Only public repositories can be listed or fetched. Typing a username is not authentication and does not prove that the visitor owns that account. Private repositories are never exposed. No repository source or graph is uploaded to CodeAtlas. The browser fetches public source directly from GitHub and computes the graph locally.

Users can explicitly save recent repository names, branches, and commit SHAs in browser local storage. This does not save source or graph data and can be removed from the recent list. A copied analysis link contains the public repository, branch, and pinned commit SHA; opening it fetches and analyzes that public commit again. Downloaded JSON contains graph nodes, edges, evidence, and diagnostics.

PR previews require both base and head repositories to be publicly accessible. GitHub's changed-file API is capped at 300 files; a PR that reaches that cap is rejected rather than shown as a potentially incomplete preview. Both commits use the normal per-branch source limits. PR source and graphs stay in the browser and are not submitted to GitHub or CodeAtlas.

This design intentionally avoids user accounts, tokens, a backend, cloud storage, background jobs and operating costs. Large repositories may be slower because analysis runs in the visitor's browser. Private-repository access or saved cross-device analyses would require a separately designed secure backend and explicit GitHub authorization; neither is part of this version.

## Validation and release

Run `npm run check` for lint, formatting, unit tests and production build. Run `npm run test:e2e` after installing the Playwright browser with `npx playwright install chromium`.

The app is a static Vite site and can be deployed to any static hosting provider. Configure the provider's SPA fallback to serve `index.html` for app routes. No Firebase project, secrets, or GitHub OAuth callback is needed.
