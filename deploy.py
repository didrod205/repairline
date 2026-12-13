#!/usr/bin/env python3
"""Deploy RepairLine to Cloudflare Workers with the REST API (no wrangler needed).

Env: CLOUDFLARE_API_TOKEN (Workers Scripts Edit), CLOUDFLARE_ACCOUNT_ID, optional WORKER_NAME.
"""
import json, os, sys, uuid, urllib.request

TOKEN = os.environ['CLOUDFLARE_API_TOKEN']
ACC = os.environ['CLOUDFLARE_ACCOUNT_ID']
NAME = os.environ.get('WORKER_NAME', 'voice-agent-hack')
API = f'https://api.cloudflare.com/client/v4/accounts/{ACC}/workers/scripts/{NAME}'
HERE = os.path.dirname(os.path.abspath(__file__))


def req(method, url, body=None, ctype=None):
    r = urllib.request.Request(url, data=body, method=method, headers={'Authorization': 'Bearer ' + TOKEN})
    if ctype:
        r.add_header('Content-Type', ctype)
    try:
        with urllib.request.urlopen(r) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        return json.loads(e.read() or b'{}')


def current_migration_tag():
    r = req('GET', f'https://api.cloudflare.com/client/v4/accounts/{ACC}/workers/scripts')
    for s in r.get('result') or []:
        if s.get('id') == NAME:
            return s.get('migration_tag')
    return None


def main():
    meta = {
        'main_module': 'worker.js',
        'compatibility_date': '2025-09-01',
        'bindings': [
            {'type': 'ai', 'name': 'AI'},
            {'type': 'durable_object_namespace', 'name': 'CALLS', 'class_name': 'Call'},
            {'type': 'durable_object_namespace', 'name': 'BUDGET', 'class_name': 'Budget'},
        ],
        'keep_bindings': ['secret_text'],
        'observability': {'enabled': True},
    }
    if current_migration_tag() != 'v1':
        meta['migrations'] = {'new_tag': 'v1', 'new_sqlite_classes': ['Call', 'Budget']}
    b = uuid.uuid4().hex
    parts = [('metadata', 'metadata.json', 'application/json', json.dumps(meta).encode())]
    for f in ['worker.js', 'pages.js']:
        parts.append((f, f, 'application/javascript+module', open(os.path.join(HERE, 'src', f), 'rb').read()))
    body = b''
    for name, fn, ct, data in parts:
        body += f'--{b}\r\nContent-Disposition: form-data; name="{name}"; filename="{fn}"\r\nContent-Type: {ct}\r\n\r\n'.encode() + data + b'\r\n'
    body += f'--{b}--\r\n'.encode()
    r = req('PUT', API, body, f'multipart/form-data; boundary={b}')
    if not r.get('success'):
        print('deploy failed:', json.dumps(r.get('errors'))[:800])
        sys.exit(1)
    s = req('POST', API + '/subdomain', json.dumps({'enabled': True}).encode(), 'application/json')
    print('deployed', NAME, 'subdomain enabled:', s.get('success'))


if __name__ == '__main__':
    main()
