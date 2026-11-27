import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const uiRoot = await realpath(fileURLToPath(new URL("../", import.meta.url)));
const types = new Map([
  [".html", "text/html"], [".css", "text/css"], [".js", "text/javascript"],
  [".mjs", "text/javascript"], [".svg", "image/svg+xml"], [".png", "image/png"],
  [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".webp", "image/webp"],
  [".json", "application/json"],
]);

export function createDevServer({ useMockAdapter = true } = {}) {
  return createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    try {
      const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      const file = pathname === "/" ? "index.html" : pathname.slice(1);
      const type = types.get(extname(file));
      if (!type || !file.split("/").every((part) => /^[\w-][\w.-]*$/.test(part))) {
        response.writeHead(404).end();
        return;
      }
      const path = await realpath(resolve(uiRoot, file));
      const fromRoot = relative(uiRoot, path);
      if (fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) {
        response.writeHead(404).end();
        return;
      }
      let body = await readFile(path);
      if (file === "index.html" && useMockAdapter) {
        body = body.toString().replace('src="tauri.mjs"', 'src="dev/capture.mjs"');
      }
      const contentType = type.startsWith("text/") ? `${type}; charset=utf-8` : type;
      response.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch (error) {
      const missing = error instanceof URIError || ["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code);
      if (!missing) console.error(error);
      response.writeHead(missing ? 404 : 500).end();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  createDevServer().listen(port, "127.0.0.1", function () {
    console.log(`Cables UI: http://127.0.0.1:${this.address().port}/`);
    console.log(`Fixtures:  http://127.0.0.1:${this.address().port}/dev/fixtures.html`);
  });
}
