# CoreToolsX website setup

## Local edit loop

Edit public identity in `assets/js/data/site-config.js`, landing prose in `landing-content.js`, catalog metadata in `docs-content.js`, and article prose in `assets/content/docs/`. Then run:

```powershell
node tools/build-docs-bundle.mjs .
node tools/build-page-meta.mjs .
node tools/build-privacy-page.mjs .
node tools/build-sitemap.mjs .
node tools/build-docs-bundle.mjs . --check
node --test
node tests/validate-theme.mjs
```

Inspect both `index.html` and `reference.html` locally.

## Refresh public plugin defaults

```powershell
node tools/sync-plugin-configs.mjs ..\plugin .
node tools/build-config-bundle.mjs .
```

The allowlist contains only `config.yml`, `tool-upgrades.yml`, `tool-skins.yml` and `messages.yml`. Synced snapshots are LF-normalized text. Do not add `plugin.yml`, runtime data or `resource-pack/`; the pack is a separate distributable.

## Hero image

The local logo is configured in `site-config.js` under `assets.heroPreview.images`. Keep `objectFit: 'contain'` so the whole mark remains visible. One image stays static; add two or more local images only when a real gallery is available.

## Later GitHub configuration

Add `COREX_PLUGIN_READ_TOKEN` only when automated private-source sync is authorized. Grant read-only Contents access to `IceWolf23X/CoreToolsX-plugin`. The workflow is inert without it. `COREX_WEBSITE_WRITE_TOKEN` is optional only for bot commits when normal `GITHUB_TOKEN` permissions are insufficient.

Pages Actions additionally requires `COREX_PAGES_ENABLED=true`. Enabling, pushing and publishing are separate external actions.

## Public output

`node tools/prepare-pages.mjs .` builds ignored `_site/` from an allowlist. Verify CNAME, routes, assets, defaults and absence of secrets before publication.

## Downloads and releases

The public Modrinth API requires no key. The browser reuses a valid catalog for 15 minutes. A failed or empty refresh keeps the last valid data. Without a local cache the page starts from the bundled snapshot.

The daily release workflow updates the snapshot and static release page together. To refresh them manually, run both commands from the website root.

```powershell
node tools/build-releases.mjs .
node tools/build-sitemap.mjs .
```

## Privacy and search indexing

Edit `assets/content/privacy.json` for the controller, providers and storage notice. Update `assets/content/seo.json` for the homepage and reference metadata. The catalog in `assets/js/data/docs-content.js` supplies article names, summaries and stable routes. Use `assets/js/data/landing-content.js` for feature pages.

Run the build commands above after edits. Include regenerated HTML under `docs/`, `features/`, `releases/` and the repository root in a branch-based deployment. Keep the product domain in `CNAME` aligned with `links.official`. Check canonical URLs, the sitemap directive in `robots.txt` and a nested article URL served over HTTP. The standalone `reference.html` entry remains available with `noindex,follow`.

```powershell
node tests/validate-theme.mjs
node --test
node tools/prepare-pages.mjs .
```

The public artifact goes to `_site/`. Review it before publishing.
