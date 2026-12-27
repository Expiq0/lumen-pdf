"""Temporary localhost bridge for Cargo on Windows hosts with broken Schannel TLS."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import re
import time
import urllib.error
import urllib.request

PORT = 8765
CACHE = Path(__file__).resolve().parent.parent / ".cargo-proxy-cache"
CRATE = re.compile(r"^/crates/([a-zA-Z0-9_-]+)/([0-9][a-zA-Z0-9_.+-]*)/download$")


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/index/config.json":
            body = json.dumps({"dl": f"http://127.0.0.1:{PORT}/crates/{{crate}}/{{version}}/download"}).encode()
            return self.send(body)
        if self.path.startswith("/index/") and re.fullmatch(r"/index/[a-zA-Z0-9_/-]+", self.path):
            url = "https://index.crates.io/" + self.path.removeprefix("/index/")
            cache = CACHE / self.path.removeprefix("/index/")
        elif match := CRATE.fullmatch(self.path):
            name, version = match.groups()
            url = f"https://static.crates.io/crates/{name}/{name}-{version}.crate"
            cache = CACHE / "crates" / name / f"{name}-{version}.crate"
        else:
            self.send_error(404)
            return
        try:
            if cache.is_file():
                body = cache.read_bytes()
            else:
                for attempt in range(3):
                    try:
                        with urllib.request.urlopen(url, timeout=30) as response:
                            body = response.read()
                        break
                    except (OSError, urllib.error.URLError):
                        if attempt == 2:
                            raise
                        time.sleep(1 + attempt)
                cache.parent.mkdir(parents=True, exist_ok=True)
                cache.write_bytes(body)
            self.send(body)
        except urllib.error.HTTPError as error:
            self.send_error(error.code, error.reason)
        except Exception as error:
            self.send_error(502, str(error))

    def send(self, body: bytes):
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
