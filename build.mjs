import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(rootDir, "src");
const docsDir = path.join(rootDir, "docs");
const outPath = path.join(rootDir, "ChristmasGreetings_Rev01.1.html");
const docsOutPath = path.join(docsDir, "index.html");
const nojekyllPath = path.join(docsDir, ".nojekyll");

const moduleFiles = [
  "nameUtils.js",
  "christmasAudioAsset.js",
  "mp4Muxer.js",
  "gifEncoder.js",
  "sceneEngine.js",
  "exporters.js",
  "shareUtils.js",
  "app.js"
];

function stripModuleSyntax(code) {
  return code
    // Remove multi-line or single-line import statements
    .replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
    .replace(/^\s*export\s+(?=(async\s+)?function|const|let|var|class)/gm, "");
}

const parts = moduleFiles.map((file) => {
  const full = path.join(srcDir, file);
  const raw = fs.readFileSync(full, "utf8");
  return `// === ${file} ===\n${stripModuleSyntax(raw).trim()}`;
});

const bundleCode = `"use strict";\n(() => {\n${parts.join("\n\n")}\n})();`;
const template = fs.readFileSync(path.join(srcDir, "template.html"), "utf8");
if (!template.includes("/* __INLINED_APP_BUNDLE__ */")) {
  throw new Error("Template placeholder missing");
}
const finalHtml = template.replace("/* __INLINED_APP_BUNDLE__ */", () => bundleCode);
fs.writeFileSync(outPath, finalHtml, "utf8");
fs.mkdirSync(docsDir, { recursive: true });
fs.writeFileSync(docsOutPath, finalHtml, "utf8");
if (!fs.existsSync(nojekyllPath)) {
  fs.writeFileSync(nojekyllPath, "", "utf8");
}
const byteLen = Buffer.byteLength(finalHtml, "utf8");
console.log(`Built ${outPath} (${byteLen} bytes)`);
console.log(`Built ${docsOutPath} (${byteLen} bytes)`);
