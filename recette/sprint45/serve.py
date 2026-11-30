# Serveur statique minimal pour la recette PWA (le contenu du dossier peut être remplacé à chaud pour simuler un déploiement). usage : serve.py <dossier> <port>
import http.server, mimetypes, os, sys
mimetypes.add_type("application/manifest+json", ".webmanifest"); mimetypes.add_type("text/javascript", ".js"); mimetypes.add_type("image/x-icon", ".ico")
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        p = self.path.split("?")[0]
        if p in ("/", "/index.html", "/sw.js", "/manifest.webmanifest"): self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, *a): pass
os.chdir(sys.argv[1]); http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[2])), H).serve_forever()
