const http = require("http");
const fs = require("fs");
const path = require("path");
const config = require("./src/config");
const { DataStore } = require("./src/store");
const { createApiHandler, SECURITY_HEADERS } = require("./src/routes");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function createApp(options = {}) {
  const frontendDir = path.resolve(options.frontendDir || config.FRONTEND_DIR);
  const dbFile = path.resolve(options.dbFile || config.DB_FILE);
  const seedFile = path.resolve(options.seedFile || config.SEED_FILE);
  const store = new DataStore({ dbFile, seedFile });
  const handleApi = createApiHandler(store, options);

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url, "http://localhost");
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname.startsWith("/api/")) {
      return handleApi(req, res, pathname);
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Method not allowed");
    }

    const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    if (!rel || rel.split("/").some(seg => seg.startsWith("."))) {
      res.writeHead(404, SECURITY_HEADERS);
      return res.end("Not found");
    }

    const resolved = path.resolve(frontendDir, rel);
    if (resolved !== frontendDir && !resolved.startsWith(frontendDir + path.sep)) {
      res.writeHead(403, SECURITY_HEADERS);
      return res.end("Forbidden");
    }

    fs.stat(resolved, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Not found");
      }

      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      const cacheControl = ext === ".html" ? "no-cache" : "public, max-age=3600";

      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": contentType,
        "Content-Length": stat.size,
        "Cache-Control": cacheControl
      });

      if (req.method === "HEAD") return res.end();
      const stream = fs.createReadStream(resolved);
      stream.on("error", () => {
        if (!res.headersSent) res.writeHead(500, SECURITY_HEADERS);
        res.end();
      });
      stream.pipe(res);
    });
  });

  return { server, store };
}

if (require.main === module) {
  const { server } = createApp();
  server.listen(config.PORT, () => {
    console.log(`Local Jobs running at http://localhost:${config.PORT} (frontend: ${config.FRONTEND_DIR})`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

module.exports = { createApp };
