"""Opens the app in a headless browser with files served from disk and Supabase mocked. Used by the tests."""
import json, mimetypes, pathlib

MOCK = (pathlib.Path(__file__).resolve().parent / 'mock-supabase.js').read_bytes()
BASE = 'https://app.test/'

def opener(root, missing, at=None):
    """at: freeze the clock at this local time ('2027-01-04T16:00:00'), so a test sees the same day every time."""
    def serve(route):
        path = route.request.url.split('//', 1)[1].split('/', 1)[1].split('?')[0].split('#')[0] or 'index.html'
        if path.startswith('vendor/supabase'):
            return route.fulfill(body=MOCK, content_type='text/javascript')
        file = (root / path).resolve()
        if not str(file).startswith(str(root)) or not file.is_file():
            missing.append('missing file: ' + path)
            return route.fulfill(status=404, body='')
        kind = 'application/manifest+json' if file.suffix == '.webmanifest' else mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        route.fulfill(body=file.read_bytes(), content_type=kind)

    def open_app(browser, width, mock):
        ctx = browser.new_context(viewport={'width': width, 'height': 844}, service_workers='block')
        ctx.add_init_script('localStorage.setItem("mock", %s)' % json.dumps(json.dumps(mock)))
        ctx.route(BASE + '**', serve)
        page = ctx.new_page()
        if at: page.clock.set_fixed_time(at)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        page.goto(BASE)
        page.wait_for_selector('.shell, .ess, .signin h2, .signin form')
        return ctx, page, errors
    return open_app
