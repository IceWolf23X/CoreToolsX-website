"""Run against the prepared _site artifact or pass --live for production checks.
Requires Chromium, Python Playwright, and access to public charts, GIFs and Modrinth.
"""

from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import json, sys, re, shutil

repo = Path(__file__).resolve().parents[1]
domain = (repo / "CNAME").read_text().strip()
live = "--live" in sys.argv
base = "https://" + domain + "/" if live else "http://corex.test/"
name = domain.split(".")[0].removeprefix("wiki-")
root = repo / "_site"
urls = [
    u.removeprefix("https://" + domain + "/")
    for u in re.findall(r"<loc>(.*?)</loc>", (root / "sitemap.xml").read_text())
]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=shutil.which("chromium") or None)
    for width in [390, 1440]:
        p = b.new_page(
            viewport={"width": width, "height": 860},
            is_mobile=width < 500,
            has_touch=width < 500,
            reduced_motion="reduce",
        )
        p.set_default_timeout(30000)
        errors = []
        req = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("request", lambda r: req.append(r.url))
        p.on(
            "response",
            lambda r: (
                errors.append(str(r.status) + " " + r.url) if r.status >= 400 else None
            ),
        )
        if not live:

            def proxy(route):
                path = root / route.request.url[len(base) :].split("?")[0]
                if path.is_dir():
                    path = path / "index.html"
                if path.is_file():
                    return route.fulfill(path=path)
                print("missing", path)
                route.abort()

            p.route(base + "**", proxy)

        def visit(path):
            p.goto(base + path, wait_until="domcontentloaded")
            assert p.locator("h1").count() == 1, (
                path,
                p.locator("h1").all_text_contents(),
                errors,
            )
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), (
                path,
                p.viewport_size,
            )
            assert not errors, errors

        visit("")
        p.locator("[data-chart]").scroll_into_view_if_needed()
        p.wait_for_function('document.querySelector("[data-chart]").naturalWidth>0')
        if width < 500:
            p.locator(".chart-actions button").click()
            p.wait_for_function('document.querySelector(".chart-scroll").scrollLeft>0')
            p.locator(".chart-actions button").click()
            p.locator("[data-menu-toggle]").click()
        p.locator("#header-nav [data-nav=features]").click()
        expect(p).to_have_url(base + "features/")
        p.wait_for_function('document.querySelector("#demo-image").naturalWidth===960')
        assert not any(".gif" in u for u in req)
        p.locator("[data-play-demo]").click()
        p.wait_for_function(
            'document.querySelector("#demo-image").src.endsWith(".gif") && document.querySelector("#demo-image").naturalWidth===960'
        )
        p.locator("[data-play-demo]").click()
        p.locator("[data-theme-toggle]").click()
        print(name, width, "chart, GIF, nav PASS", flush=True)
        for path in urls[1:]:
            visit(path)
            if path.startswith("features/") and path != "features/":
                p.wait_for_function(
                    'document.querySelector(".demo img").naturalWidth>0'
                )
            if path.startswith("docs/"):
                assert p.locator("#article-body").inner_text().strip(), path
                expect(p.locator("html")).to_have_attribute("data-theme", "dark")
            if path == "releases/":
                p.wait_for_function('COREX_RELEASES_UI.getState().source==="live"')
                assert (
                    p.locator(".release-file a")
                    .first.get_attribute("href")
                    .startswith(
                        "https://modrinth.com/plugin/" + name.lower() + "/version/"
                    )
                )
        print(name, width, "PASS", len(urls), "pages", flush=True)
        p.keyboard.press("Control+k")
        p.locator("#search-input").fill("config.yml")
        p.locator(".search-result").first.click()
        p.wait_for_url("**/docs/**")
        p.goto(base + "#/docs/paper/config-yml")
        expect(p).to_have_url(base + "docs/paper/config-yml/")
        expect(p.locator(".config-synced-file")).to_be_visible()
        for path in json.loads((repo / "tests/legacy-contract.json").read_text()):
            p.goto(base + path, wait_until="domcontentloaded")
            p.wait_for_url("**/docs/**")
            expect(p.locator("#article-body")).to_be_visible()
        for w in [320, 3440]:
            p.set_viewport_size({"width": w, "height": 920})
            for u in [
                "",
                "features/",
                "privacy.html",
                "reference.html",
                "docs/paper/config-yml/",
                "releases/",
            ]:
                visit(u)
        print(name, width, "PASS legacy, search, 320px, 3440px", flush=True)
        assert not errors, errors
        p.close()
    b.close()
