#!/usr/bin/env python3
"""Throwaway upload receiver for the capture spike (decl-blr.23).

Replaced by the Rails API (decl-blr.28). Debug only: plain HTTP, a random dev token,
files in a folder. Do not expose it beyond your own network.

  python stub-server.py                 # serve on 0.0.0.0:8787, print the token
  python stub-server.py --selftest      # upload one photo twice, expect one stored copy
"""
import argparse
import hashlib
import http.client
import json
import os
import re
import secrets
import socket
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BYTES = 25 * 1024 * 1024
KEY_RE = re.compile(r"^[0-9a-fA-F-]{8,64}$")


class Handler(BaseHTTPRequestHandler):
    server_version = "stub/0"

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self):
        return self.headers.get("Authorization") == f"Bearer {self.server.token}"

    def do_GET(self):
        if self.path == "/health":
            return self._json(200, {"service": "stub", "status": "ok"})
        if self.path == "/uploads":
            if not self._authorized():
                return self._json(401, {"error": "unauthorized"})
            files = sorted(os.listdir(self.server.store))
            return self._json(200, {"count": len(files), "files": files})
        self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/uploads":
            return self._json(404, {"error": "not found"})
        if not self._authorized():
            return self._json(401, {"error": "unauthorized"})
        key = self.headers.get("Idempotency-Key", "")
        if not KEY_RE.match(key):
            return self._json(400, {"error": "missing or bad Idempotency-Key"})
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BYTES:
            return self._json(413, {"error": "bad size"})
        body = self.rfile.read(length)
        sha = hashlib.sha256(body).hexdigest()
        claimed = self.headers.get("X-Content-SHA256")
        if claimed and claimed != sha:
            return self._json(422, {"error": "hash mismatch"})
        path = os.path.join(self.server.store, f"{key}.bin")
        with self.server.lock:
            duplicate = os.path.exists(path)
            if not duplicate:
                tmp = path + ".tmp"
                with open(tmp, "wb") as f:
                    f.write(body)
                os.replace(tmp, path)
        print(f"{'duplicate' if duplicate else 'stored   '} {key} {length} bytes", flush=True)
        if self.server.lose_first and not duplicate:
            # Simulate a lost response: the file is stored but the client never hears back.
            self.server.lose_first = False
            print("          (dropping this response on purpose)", flush=True)
            self.close_connection = True
            self.connection.shutdown(socket.SHUT_RDWR)
            return
        self._json(200, {"id": key, "sha256": sha, "duplicate": duplicate})

    def log_message(self, fmt, *args):  # quiet default access log
        pass


def make_server(host, port, store, token, lose_first=False):
    os.makedirs(store, exist_ok=True)
    srv = ThreadingHTTPServer((host, port), Handler)
    srv.store, srv.token, srv.lock = store, token, threading.Lock()
    srv.lose_first = lose_first
    return srv


def selftest():
    store = tempfile.mkdtemp(prefix="stub-selftest-")
    token = secrets.token_urlsafe(8)
    srv = make_server("127.0.0.1", 0, store, token)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    data = os.urandom(2048)
    sha = hashlib.sha256(data).hexdigest()
    key = "11111111-2222-3333-4444-555555555555"

    def post(tok=token, sha_header=sha):
        req = urllib.request.Request(f"{base}/uploads", data=data, method="POST")
        req.add_header("Authorization", f"Bearer {tok}")
        req.add_header("Idempotency-Key", key)
        req.add_header("X-Content-SHA256", sha_header)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, None

    assert post()[1]["duplicate"] is False
    assert post()[1]["duplicate"] is True, "second upload must be recognised as a duplicate"
    assert len(os.listdir(store)) == 1, "exactly one stored copy"
    assert post(tok="wrong")[0] == 401
    assert post(sha_header="0" * 64)[0] == 422
    srv.shutdown()

    # Lost response: the first reply is dropped after storing; the retry must not make a second copy.
    store2 = tempfile.mkdtemp(prefix="stub-selftest-")
    srv2 = make_server("127.0.0.1", 0, store2, token, lose_first=True)
    threading.Thread(target=srv2.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv2.server_address[1]}"
    try:
        post()
        raise AssertionError("first response should have been lost")
    except (urllib.error.URLError, ConnectionError, http.client.HTTPException):
        pass
    status, body = post()
    assert status == 200 and body["duplicate"] is True, "retry after a lost response is a duplicate"
    assert len(os.listdir(store2)) == 1, "still exactly one stored copy"
    srv2.shutdown()
    print("selftest OK: one stored copy after two uploads; bad token and bad hash rejected; "
          "retry after a lost response stays at one copy")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--host", default="0.0.0.0")
    p.add_argument("--port", type=int, default=8787)
    p.add_argument("--store", default=os.path.join(tempfile.gettempdir(), "cables-spike-uploads"))
    p.add_argument("--selftest", action="store_true")
    p.add_argument("--lose-first-response", action="store_true",
                   help="store the first upload but drop its response, to test retries")
    a = p.parse_args()
    if a.selftest:
        selftest()
    else:
        token = os.environ.get("STUB_TOKEN") or secrets.token_urlsafe(12)
        srv = make_server(a.host, a.port, a.store, token, lose_first=a.lose_first_response)
        print(f"listening on {a.host}:{a.port}, storing in {a.store}")
        print(f"dev token: {token}", flush=True)
        srv.serve_forever()
