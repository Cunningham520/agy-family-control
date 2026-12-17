import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Only the explicit LAN profile loads these optional dependencies. Never fetch code at runtime.
export async function buildLanDashboard() {
  const notices = await Promise.all(["hashes", "ciphers", "curves"].map(name =>
    readFile(new URL("./node_modules/@noble/" + name + "/LICENSE", import.meta.url), "utf8")));
  const result = await build({
    banner: { js: "/*!\n" + notices.join("\n") + "\n*/" },
    entryPoints: [fileURLToPath(new URL("./crypto.mjs", import.meta.url))],
    bundle: true, write: false, format: "iife", globalName: "lanCrypto", minify: true,
  });
  // app.js is an ES module. This binding does not patch the browser's crypto object.
  const prelude = result.outputFiles[0].text + "\nconst crypto = lanCrypto.default;\n";
  return source => prelude + source.replaceAll("端到端加密", "客户端加密（HTTP 明文传输）")
    .replace(/end-to-end encrypted/gi, "client-side encrypted (HTTP transport)");
}
