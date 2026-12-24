# CoreToolsX website

Primary site: <https://wiki-coretoolsx.icewolf23x.dev/>. This repository contains the CoreToolsX 2026.1.2 landing page, offline-capable wiki, synchronized public configuration reference and public Modrinth release catalog.

The site has no backend and can open directly from `index.html`. Product identity and links live in `assets/js/data/site-config.js`; landing copy in `landing-content.js`; wiki metadata in `docs-content.js`; each article body is independently editable under `assets/content/docs/`. Root `features.html`, `installation.html`, `configuration.html`, `docs.html`, `faq.html` and `support-policy.html` preserve previous URLs/bookmarks through `assets/js/legacy-routes.js`.

## Configuration defaults

Only four public resources are allow-listed from private `IceWolf23X/CoreToolsX-plugin` on `main`: `config.yml`, `tool-upgrades.yml`, `tool-skins.yml` and `messages.yml`. `plugin.yml`, sources, tests, secrets, runtime data and the separate resource-pack tree are excluded. LF-normalized text snapshots live in `synced-configs/paper/`; the generated JavaScript bundle exists for offline `file://` use.

```powershell
node tools/sync-plugin-configs.mjs ..\plugin .
node tools/build-config-bundle.mjs .
node tools/build-docs-bundle.mjs .
node tools/build-page-meta.mjs .
node tools/build-privacy-page.mjs .
node tools/build-sitemap.mjs .
node tools/build-docs-bundle.mjs . --check
node --test
node tests/validate-theme.mjs
```

The GitHub sync workflow does nothing without the later `COREX_PLUGIN_READ_TOKEN`. That secret needs read-only Contents access to the private plugin repository. Credentials never belong in browser assets or synchronized state.

## Resource pack and downloads

The optional REAL_TIER pack is a separate client asset and is not a generated configuration file. Review the [release notes](https://wiki-coretoolsx.icewolf23x.dev/releases/) for the build that matches your server.

See [SETUP.md](SETUP.md) for local work. Local preparation does not authorize a commit, push, release or deployment.

## Public pages and search indexing

The homepage, feature guides, wiki articles, privacy notice and release catalog have individual URLs and initial HTML. The sitemap builder regenerates the directory indexes and lists canonical pages only. Keep the generated HTML alongside the data files for branch-based Pages.

The [release catalog](https://wiki-coretoolsx.icewolf23x.dev/releases/) reads public Modrinth metadata. Each download opens the version on Modrinth. An unavailable or empty response keeps the last valid catalog. See [SETUP.md](SETUP.md) for snapshot refreshes, the privacy notice and verification.
