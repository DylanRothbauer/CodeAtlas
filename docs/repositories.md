# Public repository access

CodeAtlas accepts a GitHub username and displays only public repositories returned by GitHub's unauthenticated REST API. It does not collect or verify the visitor's identity. Private repositories are never listed or read.

The browser fetches repository and branch metadata from `api.github.com`, pins analysis to a commit SHA, retrieves the recursive Git tree, and downloads supported source files from `raw.githubusercontent.com`. Source inventory is bounded, symlinks and truncated trees are rejected, and repository files/configuration are never executed. Public API limits are per originating IP; repository source fetches can be lengthy.

Analysis and graph state stay in the current browser session. Refreshing or closing the page discards the result. CodeAtlas does not persist user data or source. Cross-device graph storage, private repository access, and background analysis are intentionally excluded; adding them would require a separately reviewed backend and explicit GitHub authorization.
