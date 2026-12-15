import { cpSync, createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));
const workbenchDir = path.join(root, "QA Workbench");
const defectDir = path.join(root, "Defect Studio");
const vendorDir = path.join(root, "vendor");

const mounts = [
  { prefix: "/QA Workbench", dir: workbenchDir },
  { prefix: "/Defect Studio", dir: defectDir },
  { prefix: "/vendor", dir: vendorDir },
];

function contentType(file) {
  if (file.endsWith(".json")) return "application/json; charset=utf-8";
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".jpg") || file.endsWith(".jpeg")) return "image/jpeg";
  if (file.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

function fileFor(url) {
  const pathname = decodeURIComponent((url || "/").split("?")[0]);
  for (const mount of mounts) {
    if (pathname !== mount.prefix && !pathname.startsWith(`${mount.prefix}/`)) continue;
    const relative = pathname.slice(mount.prefix.length).replace(/^[/\\]+/, "");
    const file = path.resolve(mount.dir, relative);
    if (!file.startsWith(path.resolve(mount.dir))) return null;
    if (!existsSync(file) || !statSync(file).isFile()) return null;
    return file;
  }
  return null;
}

function repoAssets() {
  const middleware = (req, res, next) => {
    const file = fileFor(req.url);
    if (!file) {
      next();
      return;
    }
    res.setHeader("Content-Type", contentType(file));
    createReadStream(file).pipe(res);
  };
  return {
    name: "repo-assets",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
    closeBundle() {
      const out = path.resolve(root, "dist");
      mkdirSync(path.join(out, "QA Workbench"), { recursive: true });
      mkdirSync(path.join(out, "Defect Studio"), { recursive: true });
      for (const name of ["library.json", "queries.json", "Issuance_Dashboard-V11.html", "evidence"]) {
        cpSync(path.join(workbenchDir, name), path.join(out, "QA Workbench", name), { recursive: true });
      }
      cpSync(path.join(defectDir, "profiles.json"), path.join(out, "Defect Studio", "profiles.json"));
      cpSync(vendorDir, path.join(out, "vendor"), { recursive: true });
    },
  };
}

export default defineConfig({
  appType: "mpa",
  plugins: [react(), repoAssets()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(root, "index.html"),
        workbench: path.resolve(root, "workbench.html"),
        defects: path.resolve(root, "defects.html"),
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
});
