# Foundation decisions

The Vue application is a static client. It talks directly to GitHub's public REST API and raw content host; there is no user account, backend, database, or cloud runtime in the app. One root npm install is sufficient.

Vue Router opens the demo architecture view and provides overview, impact and health routes. Pinia keeps selection, expansion and filters across views. The static snapshot stays outside reactive state. Tailwind runs through Vite.

Vue Flow uses the maintained @xyflow/vue package. ELK loads on demand and computes layered node positions when the visible graph changes. Layout results from superseded requests are discarded. The bundled ELK engine is relatively large and runs on the main thread for this small demo. Large graph performance remains unverified.

The demo snapshot comes from the local CLI. A test checks it against fresh output. Module links count file edges after projection onto visible folders. The inspector shows the full snapshot even when the canvas is filtered. Impact reuses the pure reverse BFS module. The impact graph shows a shortest-path tree, with type-only edges excluded by default. Health uses the snapshot's cyclic components including type edges.

The repository dashboard lists public repositories by username, supports filtering/sorting, and fetches branch/commit metadata from GitHub and source files from raw.githubusercontent.com. Its analyzer runs in-browser. Branch comparison and public PR previews analyze pinned commits locally, including public fork heads. Username entry is not authentication; private repositories are not accessible. Recent history is opt-in and stores identifiers only in local storage; graph JSON can be exported.

The analyzer accepts in-memory source strings and revision metadata. The CLI alone reads local files. The TypeScript compiler parses syntax and the Vue SFC compiler separates script blocks. See [local analysis](analysis.md).

Each fixture contains synthetic JavaScript and a hand-written expected.json. Edges run from importer to target. The chain has no cycle. In the cycle example main.js imports a.js, which imports b.js and is imported back by b.js. Unit tests compare CLI snapshots with both expected graphs.

The Phase 0 exit gate still needs a successful hosted CI run before advancing.
