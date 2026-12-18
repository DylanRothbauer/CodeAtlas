# CodeAtlas — MVP Development Plan

**Status:** Proposed | **Target:** 4–6 weeks of part-time development | **Version:** 0.3 — public-only, no Firebase

## 1. Product vision

CodeAtlas helps developers understand, navigate and maintain software architecture by converting GitHub repositories into interactive, evidence-backed dependency maps.

**MVP goal:** A developer can enter a GitHub username, browse its public repositories, select a branch, analyze it in the browser, explore dependencies and cycles, and inspect the potential impact of changing a file.

**Target audience:** Individual developers and small engineering teams working with JavaScript, TypeScript and Vue repositories.

**Value proposition:** Understand your codebase before changing it.

## 2. Scope

### Must have

- Public repositories only; browse by GitHub username without sign-in or credentials.
- Manual public pull request preview: compare base/head commits, changed dependencies, newly introduced cycles and potential dependents.
- Repository and branch selection; manual analysis and reanalysis.
- Run source retrieval and analysis in the browser; keep graph state in memory only.
- Static analysis of `.js`, `.jsx`, `.ts`, `.tsx` and `.vue` source files.
- Import resolution, internal/external dependency distinction and unresolved-import reporting.
- Interactive file graph with directory-based module grouping, search, zoom, filtering and drill-down.
- Node inspector showing file path, incoming/outgoing dependencies and source evidence.
- Circular dependency detection and potential change-impact analysis.
- Clear progress and error states, commit metadata and visible source limits.

### Explicitly out of scope

Private repositories, user accounts, OAuth, persistent snapshots, backend jobs, AI chat, semantic architecture inference, runtime call graphs, automated PR review bots/comments, webhooks, architecture enforcement, multi-language support beyond the stated scope, team billing, subscriptions, IDE extensions and multi-repository system maps. Do not build these before validating the MVP.

## 3. Technology decisions

| Layer | Technology | Reason |
|---|---|---|
| Frontend | Vue 3, JavaScript, Vite | Familiar development stack |
| Data contracts | JSDoc, optional checkJs | Type guidance without TypeScript syntax |
| Styling | Tailwind CSS | Consistent design |
| Routing/state | Vue Router, Pinia | Navigation and UI state |
| Graph UI | Vue Flow | Interactive custom nodes and edges |
| Layout | ELK.js | Hierarchical layout |
| Identity | None | Public data requires no login |
| Backend | None | Fetch and analyze in the browser |
| Parsing | TypeScript Compiler API, @vue/compiler-sfc | Parse JS, TS and Vue in-browser |
| GitHub | Unauthenticated REST API and raw.githubusercontent.com | Browse public repos and source |
| Persistence | None for source/graphs; opt-in local metadata | Graph lives for the current browser session |
| Jobs | None | Synchronous, bounded client-side work |
| Deployment | Static hosting | No cloud backend or billing project |
| Testing | Vitest, Playwright | Unit and browser verification |
| Package manager | npm | Single root install |

Use JavaScript ES modules and JSDoc for public contracts. The `typescript` npm dependency is a parser, not a requirement to write TypeScript. No cloud project, backend service, PostgreSQL, Docker, Fastify or workspace tooling is required. GitHub public API limits apply per originating IP.

## 4. Architecture

```mermaid
flowchart LR
  U[Vue application] --> GH[GitHub public REST API]
  U --> RAW[raw.githubusercontent.com]
  U --> E[In-browser analyzer]
  E --> G[Temporary graph state]
```

The analyzer accepts a virtual file tree and configuration and returns graph data. Never execute repository code or install repository dependencies. Keep UI, GitHub reads and graph algorithms separate. Do not upload source or graph data.

```text
codeatlas/
  src/
    components/{graph,repository,analysis,layout}/
    views/
    composables/
    stores/
    services/
    router/
    analyzer/{parsers,resolution,graph}/
    analyzer/contracts.js
    App.vue
    main.js
  fixtures/
  tests/e2e/
  docs/
  .gitignore
  package.json
  plan.md
```

Use one npm install from the repository root. Keep fixtures synthetic and free of private code. Do not provision cloud resources or request credentials.

## 5. Analysis engine

### Pipeline

1. Fetch public repository metadata and resolve the selected branch to an immutable commit SHA.
2. Retrieve a bounded source tree and source files from GitHub's public API/raw content host. Reject unsafe paths, symlinks and oversized inputs.
3. Inventory supported source files and configuration; exclude `.git`, `node_modules`, build output, generated files and binary assets.
4. Parse JS/TS using ASTs. Parse Vue SFC script and script setup blocks using the Vue compiler, then parse their JS/TS content.
5. Extract static imports, re-exports, literal dynamic imports and literal CommonJS `require` calls where supported. Record source file and line. Distinguish type-only imports.
6. Resolve relative paths, extensions, index files and supported tsconfig aliases. Support common Vue/Vite aliases via explicit configuration or safe static extraction; never execute Vite configuration. Report unsupported aliases and computed imports rather than guessing.
7. Construct a directed graph: importer → imported file/package. Deduplicate edges while retaining evidence.
8. Aggregate files into directory-based modules; aggregate inter-module edges and counts. Label this as inferred grouping, not verified semantic architecture.
9. Compute metrics, strongly connected components and diagnostics.
10. Keep the snapshot in browser memory and display the completed graph.

### Graph contract

```javascript
/**
 * @typedef {Object} GraphNode
 * @property {string} id - Stable repository-relative path or external package ID.
 * @property {'file'|'module'|'external'} kind
 * @property {string} label
 * @property {string} [path]
 * @property {string} [parentId]
 */
/**
 * @typedef {Object} GraphEdge
 * @property {string} source
 * @property {string} target
 * @property {'static'|'dynamic'|'reexport'|'require'|'type'} kind
 * @property {{path:string,line:number,specifier:string}[]} evidence
 */
/**
 * @typedef {Object} AnalysisSnapshot
 * @property {number} schemaVersion
 * @property {string} analyzerVersion
 * @property {string} commitSha
 * @property {GraphNode[]} nodes
 * @property {GraphEdge[]} edges
 * @property {{code:string,path?:string,message:string}[]} diagnostics
 * @property {{files:number,internalEdges:number,unresolvedImports:number,cyclicComponents:number}} metrics
 */
```

Validate the contract at API boundaries. Module-level graphs can be derived from file-level edges; avoid counting both as file dependencies. Preserve deterministic ordering and stable IDs.

### Algorithms

- Adjacency and reverse-adjacency maps: O(V + E) construction.
- Tarjan or Kosaraju SCC: O(V + E) cycle detection; include self-loops. Display SCC groups, not an unsupported count of every possible cycle.
- Reverse BFS: O(V + E) worst-case potential impact; report direct/transitive dependents, shortest distance and one evidence-backed path.
- Coupling: incoming and outgoing internal edge counts; avoid arbitrary health scores.
- Exclude type-only edges from runtime-oriented impact by default; allow toggling them. Static dependency impact is not proof of runtime breakage.

## 6. Public GitHub integration

The browser accepts a username and requests only public repositories through `GET /users/{username}/repos`. It requests branch and commit metadata through the GitHub REST API, then fetches public source at the immutable commit SHA from `raw.githubusercontent.com`. Usernames are identifiers for lookup, not credentials or proof of account ownership.

- Never request passwords, access tokens, OAuth credentials or private repository access.
- Use fixed GitHub API and raw-content origins. Encode every owner, repository, branch and path component; do not accept arbitrary fetch URLs.
- Handle pagination, 404s, CORS/network failures and the unauthenticated API rate limit. Show reset information on rate limiting; never retry indefinitely.
- Reject truncated trees, symlinks, unsafe source paths and oversized inputs. Never execute repository code, scripts, package managers or configuration.
- Bound input to 2,000 supported files, 25 MB total source, 1 MB per file and a 120-second request timeout.
- Do not upload or persist repository source, credentials or graph results. Keep graph data in memory and discard it on refresh/close.

Private repositories, user accounts, OAuth, background jobs and stored graphs are intentionally out of scope. Reconsider them only if public-only usage validates the product, and design secure backend access separately.

## 7. Persistence and backend

There is no backend, database, object storage or persistent account data in this MVP. GitHub public endpoints provide the remote data; parsing, graph construction, layout and interaction happen in the browser. Graph results are temporary; an explicit recent-history action stores only repository, branch and commit identifiers in browser local storage. Static hosting serves the built Vue application and needs a single-page-app route fallback.

## 8. UX and page design

Use the previously proposed dark developer-tool aesthetic: charcoal background, subtle grid, blue/violet accents, consistent typography and a contextual inspector. Desktop-first graph experience; mobile must still support repository selection and list-based inspection.

| Route | Screen | Essential behavior |
|---|---|---|
| / | Landing/demo | Explain value and offer sample graph without login |
| /repositories | Repository dashboard | Enter username, search public repos, choose branch and analyze |
| /repositories/:id/overview | Overview | Current in-memory snapshot, commit SHA, metrics and warnings |
| /repositories/:id/architecture | Architecture explorer | Grouped graph, expand/collapse, search, zoom, filters, inspector |
| /repositories/:id/impact | Impact analysis | Select file, highlight dependents, show paths and distance |
| /repositories/:id/health | Dependency health | Cyclic components and unresolved imports with evidence |

### Graph interaction requirements

- Default to grouped directory view; avoid rendering thousands of nodes at once.
- Expand selected groups into files; focus on immediate neighbors and optional depth.
- Use directional arrows and explicit legend; distinguish external, type-only and unresolved dependencies.
- Clicking a node opens inspector with path, incoming/outgoing links and source evidence.
- Link evidence to GitHub at the analyzed public commit SHA.
- Preserve selection/filter state when navigating within a snapshot.
- Provide keyboard-accessible list alternative, readable contrast, loading/empty/error states.
- Use Pinia for UI/session state; keep large graph data shallow/non-deep-reactive where practical. Compute layout outside rendering loops.

## 9. Implementation milestones

### Phase 0 — Foundation (1–2 sessions)
- [x] Initialize standard Vue 3/Vite JavaScript project, npm, Vue Router, Pinia and Tailwind.
- [ ] Configure JSDoc, linting, formatting, Vitest and CI; no backend configuration or credentials.
- [x] Create small fixture repositories with known imports and cycles.
- [x] Establish JSDoc graph contract and architecture decision notes.

**Exit gate:** Local development starts with documented commands; CI passes; fixtures are committed.

### Phase 1 — Local analysis engine (week 1)
- [x] Implement virtual file inventory and AST extraction.
- [x] Implement relative resolution, tsconfig aliases and Vue script parsing.
- [x] Build graph, diagnostics, SCC detection and reverse BFS.
- [x] Create CLI accepting a local directory and emitting graph JSON.
- [ ] Analyze Funkollection or a sanitized local copy; inspect results manually.

**Exit gate:** Fixture edges and cycles exactly match expected results; unsupported imports are visible; no source execution.

### Phase 2 — Interactive frontend (week 2)
- [x] Build app shell, repository overview and graph explorer.
- [x] Render fixture JSON with Vue Flow and ELK layout.
- [x] Add grouping, search, filtering, node inspector and dependency lists.
- [x] Implement impact highlighting and cycle view.
- [ ] Publish a sample demo with fictional or public data.

**Exit gate:** A developer can navigate a fixture from module view to file evidence and inspect potential impact without a backend.

### Phase 3 — Public GitHub browsing (week 3)
- [x] Browse a user's public repositories by username without sign-in.
- [x] List branches and pin analysis to a commit SHA using GitHub's public API.
- [x] Fetch bounded public source and analyze it in the browser.
- [x] Keep graph data ephemeral and handle API limits and retrieval failures.

**Exit gate:** A visitor can enter a username, choose a public repository and branch, and inspect its graph without credentials or a backend.

### Phase 4 — Hardening and release (weeks 4–6)
- [ ] Run public GitHub browser E2E tests and verify rate-limit, timeout and cleanup behavior.
- [x] Benchmark graph layout and analysis on representative repositories.
- [ ] Deploy the static application to a host with SPA fallback routing.
- [x] Document supported syntax, limitations, privacy and deletion policy.
- [ ] Recruit 5–10 external developers; observe usage and interview them.

**Exit gate:** Public browsing and analysis work; input bounds and rate-limit errors are visible; feedback is collected before expanding scope.

### Phase 5 — Review and architecture workflows

- [ ] Validate the public PR impact preview in a browser with representative same-repository and fork-based PRs.
- [ ] Add local architecture rules with evidence-backed dependency violations.
- [ ] Surface explainable dependency hotspots using coupling and cycle metrics.
- [ ] Add Vue route-to-component/store maps where static evidence is available.
- [ ] Export a concise commit/PR architecture report.

The PR preview implementation is in progress; keep its checkbox open until browser-level validation is complete. These extensions remain browser-local and public-data-only unless product validation justifies a separately reviewed design.

## 10. Testing and quality gates

| Area | Required coverage |
|---|---|
| Parsing | Static imports, reexports, literal dynamic imports, Vue scripts, type-only imports, malformed files |
| Resolution | Relative paths, extension/index resolution, aliases, missing modules, external packages |
| Graph | Duplicate evidence, disconnected nodes, self-loop, multiple SCCs, deterministic output |
| Impact | Direct/transitive dependents, cycles, unrelated nodes, type-edge toggle |
| GitHub | Pagination, 403/404/429, branch/commit SHA, CORS/network errors, truncated trees |
| Browser analysis | Bounds, timeout/cancellation, malformed source, symlinks, invalid UTF-8 |
| UI | Username search, public repository/branch selection, analysis, graph selection, errors |

Performance targets to validate on documented hardware: analyze a 500-file fixture within 30 seconds excluding GitHub network latency; grouped graph usable within 3 seconds after data receipt; no sustained main-thread freezes during normal interaction. Record actual results rather than claiming these targets are achieved.

## 11. Deployment and operations

Build the Vue application and deploy the static `dist/` output to any static hosting provider. Configure SPA fallback routing. There are no backend credentials, cloud billing, secrets, database, or task queue to operate. GitHub public API rate limits and client device performance are the principal operational constraints.

## 12. Validation and business milestones

Do not treat repository visualization alone as proof of product-market fit.

- Recruit 5–10 developers with real JS/TS repositories.
- Ask them to locate a dependency, explain a cycle and assess a proposed change using CodeAtlas.
- Measure successful analyses, time to first useful insight, return visits and repeat analyses over two weeks (with disclosed minimal analytics).
- Ask what existing tools they use and whether they would pay for automated architectural change checks.
- Initial success target: five external users complete analysis, three return for a second session or analysis, and at least two describe a concrete recurring use case. These are exploratory targets, not forecasts.
- If users enjoy graphs but do not return, prioritize validating PR architecture diffs or rule enforcement before adding features.

## 13. Definition of done

The MVP is complete when an external visitor can enter a username, select a public repository and branch, analyze a commit, inspect a grouped graph and file evidence, identify cycles and potential dependents, and understand that results are temporary. The product must clearly disclose unsupported syntax and distinguish static dependencies from inferred architecture and runtime behavior. CI, browser tests, static deployment instructions and a public demo must be in place.

## 14. Codex execution guidance

Implement one milestone at a time. Read this plan and existing code before modifying anything. Prefer small, reviewable changes with tests. Do not introduce dependencies, external services or features outside scope without documenting the reason. Update checklist items only when their exit criteria are verified. Record decisions and known limitations in `docs/`. Never commit credentials or private repository fixtures. Do not fabricate analysis results or silently suppress unresolved imports.

### First task to give Codex

> Read `plan.md` in its entirety and inspect the existing repository before making changes. Implement Phase 0 only.
>
> Initialize a standard Vue 3 + Vite project using JavaScript (not TypeScript), npm, Vue Router, Pinia and Tailwind CSS. Keep an independent analyzer module with JSDoc graph contracts. Configure linting, formatting, Vitest and CI. Add small synthetic fixture repositories with known dependencies and cycles, and document local setup and architectural decisions.
>
> Do not create a monorepo, use PostgreSQL, Fastify or Docker, add a backend, provision cloud resources, enable billing, deploy, request credentials, or implement parsing algorithms, production UI or later phases. Verify package compatibility and do not overwrite existing work without justification.
>
> Run the available checks and report the changed files, resulting directory structure, local startup commands, test results, blockers and outstanding decisions. Update Phase 0 checkboxes only for verified completion; leave unmet criteria unchecked. Stop after Phase 0 and wait for review.

## 15. Reference documentation

- Vue: https://vuejs.org/
- Vue Flow: https://vueflow.dev/
- ELK.js: https://github.com/kieler/elkjs
- TypeScript Compiler API: https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API
- Vue SFC compiler: https://github.com/vuejs/core/tree/main/packages/compiler-sfc
- GitHub REST API: https://docs.github.com/en/rest
- GitHub raw content: https://raw.githubusercontent.com/
- JSDoc type checking: https://www.typescriptlang.org/docs/handbook/jsdoc-supported-types.html

---

This is a proposed implementation plan, not an existing codebase audit. Package versions, hosting costs, market demand and performance targets remain to be validated. CodeAtlas is a working name; availability has not been checked.
