# Website architecture

`index.html` and `reference.html` are generic shells. Product identity comes from `site-config.js`, landing prose from `landing-content.js`, interface wording from `ui-text.js`, and wiki metadata from `docs-content.js`. Readable article bodies under `assets/content/docs/` are compiled into `assets/js/generated/docs-bodies.js` for offline use.

Public YAML flows from the private plugin checkout through the strict `config-sync-map.mjs` allowlist into `synced-configs/paper/` and the generated offline config bundle. Credentials, private source and the separate resource-pack tree never enter config sync. Root compatibility pages retain previous bookmarks through `legacy-routes.js`.

## Public routes and offline use

Run `node tools/build-sitemap.mjs .` after rebuilding bundles. The public page generator writes static HTML under `docs/`, `features/` and `releases/` and refreshes the landing and reference markup. Commit these outputs for root-based GitHub Pages. The deployment artifact includes only generated directory indexes, never internal Markdown.

The browser maps known wiki hashes to the corresponding directory and heading on HTTP. Local file previews retain hash routing from `index.html`. The reference combines all articles offline. The interactive Releases page reads public Modrinth versions and uses the latest valid cached or bundled catalog on failure.
