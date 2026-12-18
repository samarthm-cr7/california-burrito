"""Run the Lambda handler locally: python api/local.py  (Vite proxies /api here)."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, urlsplit

from handler import handler


class Adapter(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        res = handler({"rawPath": url.path, "queryStringParameters": dict(parse_qsl(url.query))})
        self.send_response(res["statusCode"])
        for key, value in res["headers"].items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(res["body"].encode())


if __name__ == "__main__":
    print("API on http://127.0.0.1:8787")
    ThreadingHTTPServer(("127.0.0.1", 8787), Adapter).serve_forever()
