/**
 * SNOW LOADER Windows スタンドアロン (.exe) & Web パッケージビルダー
 * RULER FLICK のビルドパイプライン準拠:
 *   1. Web バンドル生成 (dist/web/)
 *   2. 単一インライン HTML (desktop/bundle.html) & プロシージャルアイコン (desktop/app.ico) 生成
 *   3. .NET 10 + WebView2 単一バイナリ発行 (dist/win-64/SnowLoader.exe)
 *   4. OSS ライセンス抽出 (LICENSE.txt & dist/win-64/LICENSE.txt)
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { buildWebBundle } from "./build-web.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const webDistDir = path.join(rootDir, "dist", "web");
const winDistDir = path.join(rootDir, "dist", "win-64");
const desktopDir = path.join(rootDir, "desktop");
const publishTempDir = path.join(desktopDir, "publish_out");

/** CRC32 計算テーブル（PNG-in-ICO 生成用） */
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * プロシージャルに SNOW LOADER 用 64x64 アプリアイコン (.ico) を生成する
 * （冬空スレート背景 × 輝く極上雪玉 × エメラルドリング）
 */
function generateAppIcon(icoPath) {
  const size = 64;
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x - 31.5) / 30;
      const ny = (y - 31.5) / 30;

      // 角丸スクエア判定
      const rx = Math.max(0, Math.abs(nx) - 0.72);
      const ry = Math.max(0, Math.abs(ny) - 0.72);
      const cornerDist = Math.hypot(rx, ry);
      if (cornerDist > 0.28) {
        rgba[idx + 3] = 0;
        continue;
      }

      // 冬夜ネイビーグラデーション背景
      let r = Math.round(18 + (1 - ny) * 26);
      let g = Math.round(38 + (1 - ny) * 44);
      let b = Math.round(68 + (1 - ny) * 62);

      // 中央の極上雪玉（球体シェーディング）
      const dist = Math.hypot(x - 32, y - 33);
      if (dist < 20) {
        const shade = Math.max(0, Math.min(1, 1 - Math.hypot(x - 26, y - 26) / 26));
        r = Math.round(205 + shade * 50);
        g = Math.round(226 + shade * 29);
        b = Math.round(244 + shade * 11);
      } else if (dist < 22.8) {
        // 極上品質エメラルドリング
        r = 16;
        g = 185;
        b = 129;
      }

      // 吹雪スパークル
      const spark1 = Math.hypot(x - 14, y - 15) < 2.2;
      const spark2 = Math.hypot(x - 50, y - 18) < 2.0;
      const spark3 = Math.hypot(x - 51, y - 48) < 1.8;
      if (spark1 || spark2 || spark3) {
        r = 224;
        g = 242;
        b = 254;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] =
        cornerDist > 0.24 ? Math.round(((0.28 - cornerDist) / 0.04) * 255) : 255;
    }
  }

  const pngBuf = encodeRgbaToPng(size, size, rgba);
  const icoHeader = Buffer.alloc(22);
  icoHeader.writeUInt16LE(0, 0);
  icoHeader.writeUInt16LE(1, 2);
  icoHeader.writeUInt16LE(1, 4);
  icoHeader[6] = size;
  icoHeader[7] = size;
  icoHeader[8] = 0;
  icoHeader[9] = 0;
  icoHeader.writeUInt16LE(1, 10);
  icoHeader.writeUInt16LE(32, 12);
  icoHeader.writeUInt32LE(pngBuf.length, 14);
  icoHeader.writeUInt32LE(22, 18);

  fs.writeFileSync(icoPath, Buffer.concat([icoHeader, pngBuf]));
}

/**
 * dist/web の HTML / CSS / JS を単一のインライン desktop/bundle.html に結合する
 */
function buildSingleBundleHtml() {
  let html = fs.readFileSync(path.join(webDistDir, "index.html"), "utf8");

  // <link rel="stylesheet" href="./assets/styles.css" /> をインライン化
  html = html.replace(
    /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+\.css)["'][^>]*\/?>/gi,
    (_match, relHref) => {
      const cleanRel = relHref.replace(/^\.\//, "");
      const css = fs.readFileSync(path.join(webDistDir, cleanRel), "utf8");
      return `<style>\n${css}\n</style>`;
    }
  );

  // <script type="module" src="./assets/index.js"></script> をインライン化
  html = html.replace(
    /<script\s+[^>]*src=["']([^"']+\.js)["'][^>]*><\/script>/gi,
    (_match, relSrc) => {
      const cleanRel = relSrc.replace(/^\.\//, "");
      const jsCode = fs.readFileSync(path.join(webDistDir, cleanRel), "utf8");
      const safeJs = jsCode.replace(/<\/script>/gi, "<\\/script>");
      return `<script type="module">\n${safeJs}\n</script>`;
    }
  );

  fs.writeFileSync(path.join(desktopDir, "bundle.html"), html, "utf8");
}

/**
 * OSS ライセンス表記を LICENSE.txt へ出力する
 */
function generateLicenseFile() {
  const fullText = [
    "================================================================================",
    "SNOW LOADER - THIRD-PARTY OPEN SOURCE SOFTWARE NOTICES & LICENSES",
    "================================================================================",
    "This product includes the following open-source software components.",
    "",
    "--------------------------------------------------------------------------------",
    "Package: Microsoft.NETCore.App / System.Windows.Forms (.NET Runtime)",
    "License: MIT License",
    "--------------------------------------------------------------------------------",
    "Copyright (c) .NET Foundation and Contributors",
    'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software.',
    "",
    "--------------------------------------------------------------------------------",
    "Package: Microsoft.Web.WebView2 (1.0.2903.40)",
    "License: BSD-style Redistribution License",
    "--------------------------------------------------------------------------------",
    "Copyright (C) Microsoft Corporation. All rights reserved.",
    "Redistribution and use in binary forms, with or without modification, are permitted provided that the copyright notice and disclaimer are retained.",
    "",
  ].join("\n");

  fs.writeFileSync(path.join(rootDir, "LICENSE.txt"), fullText, "utf8");
  fs.mkdirSync(winDistDir, { recursive: true });
  fs.writeFileSync(path.join(winDistDir, "LICENSE.txt"), fullText, "utf8");
}

function main() {
  console.log("[1/4] Building Web bundle (dist/web)...");
  buildWebBundle();

  console.log("[2/4] Generating inline desktop/bundle.html & procedural desktop/app.ico...");
  buildSingleBundleHtml();
  generateAppIcon(path.join(desktopDir, "app.ico"));

  console.log("[3/4] Publishing standalone Windows x64 executable (SnowLoader.exe)...");
  fs.rmSync(publishTempDir, { recursive: true, force: true });
  fs.rmSync(winDistDir, { recursive: true, force: true });
  fs.mkdirSync(winDistDir, { recursive: true });

  execSync(
    `dotnet publish "${path.join(desktopDir, "SnowLoader.csproj")}" -c Release -r win-x64 --self-contained true -o "${publishTempDir}"`,
    { cwd: rootDir, stdio: "inherit" }
  );

  for (const entry of fs.readdirSync(publishTempDir)) {
    if (entry.endsWith(".pdb") || entry.endsWith(".xml")) continue;
    fs.copyFileSync(path.join(publishTempDir, entry), path.join(winDistDir, entry));
  }
  fs.rmSync(publishTempDir, { recursive: true, force: true });

  console.log("[4/4] Generating LICENSE.txt...");
  generateLicenseFile();

  const exePath = path.join(winDistDir, "SnowLoader.exe");
  const sizeMb = (fs.statSync(exePath).size / (1024 * 1024)).toFixed(2);
  console.log("\nSUCCESS! Windows standalone package & Web bundle ready:");
  console.log(` -> Windows Executable: ${exePath} (${sizeMb} MB)`);
  console.log(` -> Web Bundle:         ${webDistDir}`);
  console.log(` -> License:            ${path.join(winDistDir, "LICENSE.txt")}`);
}

main();
