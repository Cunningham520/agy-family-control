#!/usr/bin/env node
/**
 * Production Bundler for `@agy-family-control/mcp-app`
 * Produces:
 *   1) `dist/mcp-app/app.html` (< 10 MiB self-contained single-file MCP App UI, 0 external CDN/font/script requests)
 *   2) `dist/mcp-app/server.mjs` (Self-contained ESM stdio MCP server with Node built-ins externalized)
 */

import fs from "node:fs";
import { builtinModules, createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");
const outDir = path.join(repoRoot, "dist", "mcp-app");

const rootRequire = createRequire(path.join(repoRoot, "package.json"));
const esbuild = rootRequire("esbuild");

const MAX_APP_HTML_BYTES = 10 * 1024 * 1024;

const NODE_EXTERNALS = Array.from(
  new Set([
    "node:*",
    ...builtinModules,
    ...builtinModules.map((m) => (m.startsWith("node:") ? m : `node:${m}`)),
  ]),
);

async function buildUiSingleFileHtml() {
  const uiEntry = path.join(__dirname, "src", "ui", "app.ts");
  const stylesEntry = path.join(__dirname, "src", "ui", "styles.ts");

  const [uiBundle, cssBundle] = await Promise.all([
    esbuild.build({
      entryPoints: [uiEntry],
      bundle: true,
      platform: "browser",
      format: "iife",
      target: ["es2022"],
      charset: "utf8",
      minify: true,
      sourcemap: false,
      legalComments: "none",
      write: false,
      define: {
        "process.env.NODE_ENV": '"production"',
      },
    }),
    esbuild.build({
      entryPoints: [stylesEntry],
      bundle: true,
      platform: "neutral",
      format: "cjs",
      target: ["es2022"],
      write: false,
    }),
  ]);

  const rawJs = uiBundle.outputFiles[0].text;
  // Escape any "</script" sequence inside JS literals so HTML parser never terminates <script> early
  const safeInlineJs = rawJs.replace(/<\/script/gi, "<\\/script");

  // Extract APP_CSS from styles module for zero-flash <head> injection
  let inlineCss = "";
  try {
    const mod = { exports: {} };
    const fn = new Function("module", "exports", cssBundle.outputFiles[0].text);
    fn(mod, mod.exports);
    inlineCss = typeof mod.exports.APP_CSS === "string" ? mod.exports.APP_CSS : "";
  } catch {
    inlineCss = "";
  }

  // Remove source-only annotations and indentation while keeping the inline sheet readable.
  inlineCss = inlineCss.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^[ \t]+/gm, "").replace(/\n{2,}/g, "\n");

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
  <title>家庭配额与护栏控制 · Family Control</title>
  <style id="fc-app-inline-styles">${inlineCss}</style>
</head>
<body>
  <div id="app"></div>
  <script>${safeInlineJs}</script>
</body>
</html>
`;

  const htmlBytes = Buffer.byteLength(html, "utf8");
  if (htmlBytes >= MAX_APP_HTML_BYTES) {
    throw new Error(
      `dist/mcp-app/app.html size (${htmlBytes} bytes) exceeds 10 MiB MCP App cap`,
    );
  }

  fs.mkdirSync(outDir, { recursive: true });
  const outHtmlPath = path.join(outDir, "app.html");
  fs.writeFileSync(outHtmlPath, html, "utf8");
  return { outHtmlPath, htmlBytes };
}

async function buildMcpServerEsm() {
  const serverEntry = path.join(__dirname, "src", "server.ts");
  const outServerPath = path.join(outDir, "server.mjs");

  await esbuild.build({
    entryPoints: [serverEntry],
    outfile: outServerPath,
    bundle: true,
    platform: "node",
    format: "esm",
    target: ["node22"],
    charset: "utf8",
    minify: true,
    sourcemap: false,
    keepNames: true,
    legalComments: "none",
    external: NODE_EXTERNALS,
    banner: {
      js: [
        'import { createRequire as __agyFcCreateRequire } from "node:module";',
        "const require = __agyFcCreateRequire(import.meta.url);",
      ].join(" "),
    },
  });

  const serverBytes = fs.statSync(outServerPath).size;
  return { outServerPath, serverBytes };
}

export async function runBuild() {
  const [{ outHtmlPath, htmlBytes }, { outServerPath, serverBytes }] =
    await Promise.all([buildUiSingleFileHtml(), buildMcpServerEsm()]);

  console.log(
    `[mcp-app/build] Built app.html (${(htmlBytes / 1024).toFixed(1)} KiB) -> ${path.relative(repoRoot, outHtmlPath)}`,
  );
  console.log(
    `[mcp-app/build] Built server.mjs (${(serverBytes / 1024).toFixed(1)} KiB) -> ${path.relative(repoRoot, outServerPath)}`,
  );
  return { htmlBytes, serverBytes };
}

const isDirectCli =
  process.argv[1] &&
  path.resolve(fileURLToPath(import.meta.url)).toLowerCase() ===
    path.resolve(process.argv[1]).toLowerCase();

if (isDirectCli) {
  runBuild().catch((err) => {
    console.error("[mcp-app/build] Build failed:", err);
    process.exit(1);
  });
}
