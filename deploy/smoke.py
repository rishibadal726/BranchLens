"""Exercise a fresh release-mode container on loopback only. No external requests."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
import json
import time

host = 'branchlens-test.onrender.com'
headers = {'Host': host, 'Origin': 'https://' + host, 'X-Forwarded-Proto': 'https',
           'Content-Type': 'application/json'}


def request(path='/api/analyze', data=b'{}', extra=None):
    connection = HTTPConnection('127.0.0.1', 8196, timeout=65)
    try:
        connection.request('GET' if data is None else 'POST', path, data, {**headers, **(extra or {})})
        response = connection.getresponse()
        return response.status, response.read()
    finally:
        connection.close()


def run():
    for _ in range(150):
        try:
            status, body = request('/api/health', None)
            if status == 200 and json.loads(body)['status'] == 'ok':
                break
        except OSError:
            pass
        time.sleep(1)
    else:
        raise RuntimeError('Service still locked. Check Docker logs.')
    assert request('/', None)[0] == 200
    assert json.loads(request('/api/features', None)[1]) == {'gemini': False}
    assert request('/api/explain')[0] == 403
    for header in ('X-Forwarded-For', 'X-Real-IP', 'CF-Connecting-IP', 'Forwarded', 'Cookie'):
        status, error = request('/api/explain', b'{"consent":true,"kind":"FILE","facts":["USES"]}',
                                {header: '192.0.2.12', 'Sec-Fetch-Site': 'same-origin'})
        assert status == 403 and json.loads(error)['code'] == 'DISABLED'
    assert request('/api/analyze', extra={'Sec-Fetch-Site': 'cross-site'})[0] == 403
    assert request('/api/analyze', extra={'Content-Encoding': 'gzip'})[0] == 415
    assert request('/api/analyze?source=bad')[0] == 400
    for header in ['Host', 'Origin', 'X-Forwarded-Proto']:
        assert request(extra={header: 'untrusted.invalid'})[0] == 403
    print('Health, homepage, Gemini lock and origin checks passed', flush=True)

    files = []
    for i in range(128):
        code = f"import './f{(i+1)%128}.js'\nexport function run{i}() {{}}\n//"
        files.append(dict(path=f'src/f{i}.js', text=code.ljust(16384, 'a'), mode='100644'))
    body = json.dumps(dict(repository='test/sample', revision='b'*40, files=files)).encode()
    start = time.monotonic()
    with ThreadPoolExecutor(2) as pool:
        replies = sorted(pool.map(lambda _: request(data=body), range(2)))
    print('Concurrent response codes', [s for s, _ in replies], 'seconds', round(time.monotonic()-start, 2))
    assert [s for s, _ in replies] == [200, 429]
    result = json.loads(replies[0][1])
    assert len(result['cycles'][0]) == 128 and not result['partial']
    assert request(data=b' ' * (4194304 + 1))[0] == 413
    # The large request can span a minute boundary. Test a fresh burst independently.
    codes = [request(extra={'X-Forwarded-For': '192.0.2.' + str(i)})[0] for i in range(1, 18)]
    assert set(codes) == {400, 429}, codes
    assert request('/api/health', None)[0] == 200
    print('Capacity, cycle, body size, invalid input, shared quota and recovery checks passed')


def check_systems():
    """Repeat the restricted-worker API fixture after the shared quota resets."""
    files = []

    def add(path, text):
        files.append(dict(path=path, text=text, mode='100644'))

    add('go.mod', 'module shop')
    add('Cargo.toml', '[package]\nname="shop"')
    add('main.go', 'package main\nimport "shop/p0"')
    add('src/lib.rs', 'pub mod cart;')
    add('src/cart.rs', 'pub fn total() {}')
    for i in range(123):
        dependency = '' if i == 122 else f'import "shop/p{i+1}"\n'
        add(f'p{i}/price.go', 'package price\n' + dependency + '//' + 'x' * 16000)
    data = json.dumps(dict(repository='test/project', revision='a'*40, files=files)).encode()
    start = time.monotonic()
    status, response = request(data=data)
    print('Go and Rust', status, 'seconds', round(time.monotonic()-start, 2), 'bytes', len(response))
    assert status == 200, 'Wait a minute after the quota test before running --systems' if status == 429 else status
    result = json.loads(response)
    assert len(result['graph']['coverage']) == 128 and not result['partial']
    assert result['routes']['module:main.go']['uses']['module:p122/price.go']['distance'] == 123
    assert result['routes']['module:src/lib.rs']['uses']['module:src/cart.rs']['distance'] == 1
    print('128-file Go and Rust fixture passed')


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument('--systems', action='store_true', help='Check Go and Rust on a ready instance')
    if parser.parse_args().systems:
        check_systems()
    else:
        run()
