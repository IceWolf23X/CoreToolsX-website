"""Check the real release UI against public metadata and offline fallback."""
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://corex.test/'
API = 'https://api.modrinth.com/v2/project/cjX62l2Z/version'

def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium') or None)
        for width, offline in [(320, False), (390, True), (1440, False), (1440, True)]:
            page = browser.new_page(viewport={'width': width, 'height': 850})
            calls, errors = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            def route(r):
                url = r.request.url
                if url.startswith(BASE):
                    name = url[len(BASE):]
                    path = ROOT / name
                    if path.is_dir():
                        path = path / 'index.html'
                    return r.fulfill(path=path)
                calls.append(url)
                if offline or url != API:
                    return r.abort()
                versions = [dict(id=loader+'123',project_id='cjX62l2Z',status='listed',
                    version_number='2027.1.0',loaders=[loader,'purpur'],version_type='release',
                    date_published='2027-01-01T10:00:00Z',changelog='**Live notes**',
                    files=[dict(filename=loader+'.jar',size=1234)]) for loader in ['paper']]
                r.fulfill(json=versions, headers={'Access-Control-Allow-Origin':'*'})
            page.route('**/*', route)
            page.goto(BASE+'releases/')
            expect(page.locator('.release-status')).to_have_attribute('data-status', 'error' if offline else 'ready')
            assert calls == [API], calls
            if not offline:
                expect(page.locator('.release-markdown strong')).to_have_text('Live notes')
                expect(page.locator('.release-file a')).to_have_count(1)
                for i, loader in enumerate(['paper']):
                    expect(page.locator('.release-file a').nth(i)).to_have_attribute('href',
                        'https://modrinth.com/plugin/coretoolsx/version/'+loader+'123')
            elif page.evaluate('COREX_RELEASES.releases.length'):
                expect(page.locator('.release-file a').first).to_be_visible()
            assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.close()
        browser.close()
        print('PASS Modrinth releases and offline fallback')

if __name__ == '__main__':
    run()
