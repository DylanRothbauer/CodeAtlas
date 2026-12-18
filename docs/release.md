# Release and operations

## Static deployment

The app is a static Vite site. Build with `npm run build`, then publish `dist/` to a static host such as GitHub Pages or Cloudflare Pages. Configure single-page-app fallback routing to serve `index.html`. No Firebase project, GitHub OAuth callback, backend secret, or billing-enabled cloud project is required.

Before release, run `npm run check` and browser E2E tests. Test public-user lookup, empty and large repo lists, API rate-limit errors, truncated trees, source size caps, and a full analysis of a public repository. Verify no private repository content or GitHub credentials are requested or stored.

## Bounds and availability

Unauthenticated GitHub API calls are rate-limited per originating IP. The analyzer bounds each scan to 2,000 supported files, 25 MB total source and 1 MB per file. Larger repositories or rate-limited requests fail visibly; the user can retry after GitHub's reset time. Repository downloads and parsing run in the browser and depend on the visitor's device and connection.

## Privacy

The browser fetches publicly accessible repository source from GitHub and builds a temporary graph locally. No account, token, repository source, or graph is uploaded or persisted by CodeAtlas. Private repositories are not supported.
