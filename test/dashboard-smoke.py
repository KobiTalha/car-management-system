"""Browser smoke test for the dashboard with a deterministic same-origin API fixture."""

import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


CARS = [
    dict(
        id=str(i), year=2020, make='Acme', model=f'Model {i:02}', color='Silver',
        price=i * 1000, mileage=i * 50, fuelType='hybrid', transmission='automatic',
        status='available' if i % 2 else 'in_maintenance', vin=f'SMOKETEST{i:08}',
        description='Label: <maintenance> & records', photos=[],
        createdAt='2026-01-01T00:00:00Z', updatedAt='2026-03-01T00:00:00Z',
    )
    for i in range(1, 14)
]

PHOTO_ROOT = 'https://carblo.net/smoke-test'
CARS[2]['photos'] = [
    {'url': f'{PHOTO_ROOT}/cover.svg?size=small&fit=crop', 'isPrimary': True},
    {'url': '/uploads/smoke-test/alternate.svg', 'isPrimary': False},
    {'url': 'https://example.invalid/not-allowed.svg', 'isPrimary': False},
]
CARS[3]['photos'] = [{'url': f'{PHOTO_ROOT}/gone.svg', 'isPrimary': True}]


class Fixture(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def json_reply(self, value, status=200):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == '/api/health':
            self.json_reply({'info': {'database': {'status': 'up'}}})
        elif url.path == '/api/cars':
            q = parse_qs(url.query)
            rows = [
                car for car in CARS
                if q.get('search', [''])[0].lower() in car['model'].lower()
                and q.get('status', [car['status']])[0] == car['status']
            ]
            order = q.get('sort', ['-createdAt'])[0]
            if order.lstrip('-') == 'price':
                rows.sort(key=lambda car: car['price'], reverse=order.startswith('-'))
            page = int(q.get('page', [1])[0])
            limit = int(q.get('limit', [12])[0])
            self.json_reply(dict(data=rows[(page-1)*limit:page*limit], total=len(rows),
                                 totalPages=(len(rows)+limit-1)//limit))
        elif url.path.startswith('/api/cars/'):
            self.json_reply(next(car for car in CARS if car['id'] == url.path.rsplit('/', 1)[1]))
        else:
            super().do_GET()

    def do_POST(self):
        self.rfile.read(int(self.headers.get('Content-Length', 0)))
        if self.path == '/api/auth/login':
            self.json_reply({'accessToken': 'fixture', 'refreshToken': 'fixture',
                             'user': {'name': 'Fixture user', 'role': 'user'}})
        elif self.path == '/api/auth/logout':
            self.json_reply({})
        elif self.path == '/api/cars':
            self.json_reply({'id': 'fixture-new'}, status=201)
        else:
            self.json_reply({'message': 'Unsupported fixture request'}, status=404)


def main():
    public = Path(__file__).resolve().parents[1] / 'public'
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Fixture, directory=str(public))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
                                                  args=['--no-sandbox'])
            page = browser.new_page(viewport={'width': 1440, 'height': 900}, color_scheme='light')
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            image = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>'
            page.route(f'{PHOTO_ROOT}/cover.svg*',
                       lambda route: route.fulfill(content_type='image/svg+xml', body=image))
            page.route('**/uploads/smoke-test/alternate.svg',
                       lambda route: route.fulfill(content_type='image/svg+xml', body=image))
            page.route(f'{PHOTO_ROOT}/gone.svg', lambda route: route.fulfill(status=404))
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            expect(page.get_by_role('heading', name='Fleet overview.')).to_be_visible()
            expect(page.locator('#grid .card')).to_have_count(12)
            expect(page.locator('#resultText')).to_have_text('Showing 1–12 of 13')
            expect(page.get_by_text('API + database online')).to_be_visible()
            expect(page.get_by_role('button', name='2020 Acme Model 03', exact=False).locator('img')).to_have_attribute(
                'src', f'{PHOTO_ROOT}/cover.svg?size=small&fit=crop')
            expect(page.get_by_role('button', name='2020 Acme Model 04', exact=False).locator('img')).to_have_attribute(
                'src', '/car-photo-placeholder.svg')
            page.get_by_role('button', name='Next').click()
            expect(page.locator('#resultText')).to_have_text('Showing 13–13 of 13')
            expect(page.locator('#grid .card')).to_have_count(1)
            page.locator('#fSort').select_option('-price')
            expect(page.locator('#grid .card').first).to_contain_text('Model 13')
            page.get_by_role('searchbox').fill('model 03')
            expect(page.locator('#grid .card')).to_have_count(1)
            page.locator('#grid .card').first.focus()
            page.keyboard.press('Enter')
            expect(page.get_by_role('dialog')).to_be_visible()
            expect(page.get_by_text('Label: <maintenance> & records', exact=True)).to_be_visible()
            expect(page.get_by_text('Vehicle details updated')).to_be_visible()
            expect(page.locator('#gMain')).to_have_attribute('src', f'{PHOTO_ROOT}/cover.svg?size=small&fit=crop')
            page.wait_for_function("document.querySelector('#gMain').naturalWidth === 32")
            expect(page.locator('.gallery-photo')).to_have_count(2)
            page.get_by_role('button', name='Show photo 2').click()
            expect(page.locator('#gMain')).to_have_attribute('src', '/uploads/smoke-test/alternate.svg')
            expect(page.locator('#deleteBtn')).to_have_count(0)
            page.keyboard.press('Escape')
            page.get_by_role('button', name='Dark theme').click()
            expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
            page.reload()
            expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
            page.get_by_role('button', name='Sign in').click()
            page.get_by_role('textbox', name='Email').fill('fixture@example.test')
            page.get_by_label('Password').fill('not-a-real-password')
            page.locator('#loginForm [type=submit]').click()
            expect(page.get_by_role('button', name='Add vehicle')).to_be_visible()
            page.get_by_role('button', name='Add vehicle').click()
            expect(page.get_by_role('dialog')).to_be_visible()
            page.keyboard.press('Escape')
            page.locator('#grid .card').first.click()
            expect(page.get_by_role('button', name='Edit vehicle')).to_be_visible()
            expect(page.locator('#deleteBtn')).to_have_count(0)
            page.keyboard.press('Escape')
            page.get_by_role('button', name='Sign out').click()
            expect(page.get_by_role('button', name='Sign in')).to_be_visible()
            page.set_viewport_size({'width': 390, 'height': 844})
            expect(page.locator('#fleet-title')).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            assert not errors, errors
            browser.close()
        server.shutdown()
    print('Dashboard smoke passed: loading, filters, sort, pagination, detail, photos, theme, auth, mobile.')


if __name__ == '__main__':
    main()
