# Public releases on Modrinth

The release catalog uses the public Modrinth project in `assets/js/data/site-config.js`. Each Paper download opens the matching Modrinth version. The browser never downloads JARs to populate the page. A failed or empty refresh preserves the last valid data.

Run `node tools/build-releases.mjs .` and then `node tools/build-sitemap.mjs .` to refresh the bundled catalog and its HTML. The scheduled GitHub Actions workflow runs the same steps daily. Publishing a plugin version is a separate operation.
