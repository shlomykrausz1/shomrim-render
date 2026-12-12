// bundle the order form (React + Remotion Player + the same video code) into form-dist/
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "form-dist");
fs.mkdirSync(out, { recursive: true });
await build({
  entryPoints: [path.join(root, "form-src", "main.tsx")], bundle: true, minify: true, format: "iife", target: "es2020",
  outfile: path.join(out, "app.js"), jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, legalComments: "none", logLevel: "warning",
});
const v = Date.now().toString(36);
fs.writeFileSync(path.join(out, "index.html"), fs.readFileSync(path.join(root, "form-src", "index.html"), "utf8").replace("__V__", v));
console.log("form built", (fs.statSync(path.join(out, "app.js")).size / 1024).toFixed(0) + " KB");
