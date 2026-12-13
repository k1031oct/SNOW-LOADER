/**
 * SNOW LOADER Web バンドルビルダー
 * TypeScript (dist/) の ES Modules を依存順に 1 本の assets/index.js へ結合し、
 * dist/web/ にそのまま配信・配布可能な Web バンドルを生成する。
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const esmDistDir = path.join(rootDir, "dist");
const webDistDir = path.join(rootDir, "dist", "web");
const assetsDir = path.join(webDistDir, "assets");

/**
 * 相対 import をトポロジカル順に辿り、各モジュールのコードを1本に結合する
 */
function bundleEsm(entryFilePath) {
  const visited = new Set();
  const orderedFiles = [];

  function visit(filePath) {
    const abs = path.resolve(filePath);
    if (visited.has(abs)) return;
    visited.add(abs);

    const code = fs.readFileSync(abs, "utf8");
    const importRegex = /^\s*import\s+[\s\S]*?\s+from\s+["'](\.[^"']+)["'];?\s*$/gm;
    let match;
    while ((match = importRegex.exec(code)) !== null) {
      const target = path.resolve(path.dirname(abs), match[1]);
      visit(target);
    }
    orderedFiles.push(abs);
  }

  visit(entryFilePath);

  const chunks = [];
  for (const file of orderedFiles) {
    const rel = path.relative(esmDistDir, file).replace(/\\/g, "/");
    let code = fs.readFileSync(file, "utf8");
    // ソースマップコメントを除去
    code = code.replace(/\/\/# sourceMappingURL=.*$/gm, "");
    // 相対 import 文を除去（すでに依存順に結合されるため）
    code = code.replace(/^\s*import\s+[\s\S]*?\s+from\s+["']\.[^"']+["'];?\s*$/gm, "");
    // export キーワードを除去（同一スコープ内で共有）
    code = code.replace(/^\s*export\s+(?=(class|function|const|let|var|async\s+function)\b)/gm, "");
    chunks.push(`// --- ${rel} ---\n${code.trim()}`);
  }

  return `(() => {\n"use strict";\n\n${chunks.join("\n\n")}\n\n})();\n`;
}

export function buildWebBundle() {
  console.log("[Web Build] Compiling TypeScript...");
  execSync("tsc -p tsconfig.json", { cwd: rootDir, stdio: "inherit" });

  fs.rmSync(webDistDir, { recursive: true, force: true });
  fs.mkdirSync(assetsDir, { recursive: true });

  const bundledJs = bundleEsm(path.join(esmDistDir, "main.js"));
  fs.writeFileSync(path.join(assetsDir, "index.js"), bundledJs, "utf8");

  const css = fs.readFileSync(path.join(rootDir, "styles.css"), "utf8");
  fs.writeFileSync(path.join(assetsDir, "styles.css"), css, "utf8");

  let html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  html = html.replace("./styles.css", "./assets/styles.css");
  html = html.replace("./dist/main.js", "./assets/index.js");
  fs.writeFileSync(path.join(webDistDir, "index.html"), html, "utf8");

  console.log(`[Web Build] Ready -> ${webDistDir}`);
}

// 直接実行時のみビルド起動
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildWebBundle();
}
