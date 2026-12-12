// tiny static server for testing the built form locally: node scripts/serve.mjs [port]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "form-dist");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
http.createServer((q, r) => {
  const p = path.join(dir, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  if (!p.startsWith(dir) || !fs.existsSync(p)) { r.writeHead(404); return r.end("not found"); }
  r.writeHead(200, { "content-type": T[path.extname(p)] || "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(p).pipe(r);
}).listen(Number(process.argv[2] || 5177), () => console.log("serving on " + (process.argv[2] || 5177)));
