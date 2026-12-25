#!/usr/bin/env python3
"""Deploy RepairLine to Cloudflare Workers with the REST API (no wrangler, no build step).

Env: CLOUDFLARE_API_TOKEN (Workers Scripts Edit), CLOUDFLARE_ACCOUNT_ID, optional WORKER_NAME.
Secrets are set once, see README.md. They survive later deploys.
"""
import base64, hashlib, json, mimetypes, os, sys, urllib.error, urllib.request, uuid

TOKEN = os.environ['CLOUDFLARE_API_TOKEN']
ACCOUNT = os.environ['CLOUDFLARE_ACCOUNT_ID']
NAME = os.environ.get('WORKER_NAME', 'voice-agent-hack')
HERE = os.path.dirname(os.path.abspath(__file__))
WORKERS = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/workers'
SCRIPT = f'{WORKERS}/scripts/{NAME}'


def call(method, url, body=None, ctype='application/json', token=TOKEN):
    if isinstance(body, dict):
        body = json.dumps(body).encode()
    req = urllib.request.Request(url, data=body, method=method, headers={'Authorization': f'Bearer {token}'})
    if body is not None:
        req.add_header('Content-Type', ctype)
    try:
        with urllib.request.urlopen(req) as res:
            out = json.load(res)
    except urllib.error.HTTPError as e:
        out = json.loads(e.read() or b'{}')
    if not out.get('success'):
        sys.exit(f'{method} {url.split("/workers/")[1]} failed: {json.dumps(out.get("errors"))[:600]}')
    return out.get('result') or {}


def multipart(parts):
    b = uuid.uuid4().hex
    body = b''.join(
        f'--{b}\r\nContent-Disposition: form-data; name="{n}"; filename="{n}"\r\nContent-Type: {t}\r\n\r\n'.encode() + d + b'\r\n'
        for n, t, d in parts)
    return body + f'--{b}--\r\n'.encode(), f'multipart/form-data; boundary={b}'


def upload_page():
    """Static files in public/. Cloudflare asks only for the ones it does not have yet."""
    files, manifest = {}, {}
    for name in sorted(os.listdir(f'{HERE}/public')):
        if name.startswith('.'):
            continue
        data = open(f'{HERE}/public/{name}', 'rb').read()
        ctype = mimetypes.guess_type(name)[0] or 'application/octet-stream'
        h = hashlib.sha256(data + name.encode()).hexdigest()[:32]
        files[h] = (data, ctype)
        manifest['/' + name] = {'hash': h, 'size': len(data)}
    session = call('POST', f'{SCRIPT}/assets-upload-session', {'manifest': manifest})
    done = session['jwt']
    for bucket in session.get('buckets') or []:
        body, ctype = multipart([(h, files[h][1], base64.b64encode(files[h][0])) for h in bucket])
        done = call('POST', f'{WORKERS}/assets/upload?base64=true', body, ctype, session['jwt']).get('jwt') or done
    return done


def main():
    known = {s['id']: s for s in call('GET', f'{WORKERS}/scripts')}
    meta = {
        'main_module': 'worker.js',
        'compatibility_date': '2025-09-01',
        'bindings': [
            {'type': 'ai', 'name': 'AI'},
            {'type': 'assets', 'name': 'ASSETS'},
            {'type': 'durable_object_namespace', 'name': 'CALLS', 'class_name': 'Call'},
            {'type': 'durable_object_namespace', 'name': 'BUDGET', 'class_name': 'Budget'},
        ],
        'keep_bindings': ['secret_text'],
        'observability': {'enabled': True},
        'assets': {'jwt': upload_page(), 'config': {'html_handling': 'auto-trailing-slash', 'not_found_handling': 'none'}},
    }
    if known.get(NAME, {}).get('migration_tag') != 'v1':
        meta['migrations'] = {'new_tag': 'v1', 'new_sqlite_classes': ['Call', 'Budget']}
    parts = [('metadata', 'application/json', json.dumps(meta).encode())]
    for name in sorted(os.listdir(f'{HERE}/src')):
        if name.endswith('.js'):
            parts.append((name, 'application/javascript+module', open(f'{HERE}/src/{name}', 'rb').read()))
    body, ctype = multipart(parts)
    call('PUT', SCRIPT, body, ctype)
    call('POST', f'{SCRIPT}/subdomain', {'enabled': True})
    print('deployed', NAME)


if __name__ == '__main__':
    main()
