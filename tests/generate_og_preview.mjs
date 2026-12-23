import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const htmlUrl = pathToFileURL(path.join(rootDir, "ChristmasGreetings_Rev01.1.html")).href;
const outPng = path.join(rootDir, "docs", "og-preview.png");
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), "christmas-greetings-og-"));
const userDataDir = path.join(scratchDir, "og_preview_chrome");

fs.mkdirSync(path.dirname(outPng), { recursive: true });

fs.mkdirSync(userDataDir, { recursive: true });

const exePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const proc = spawn(exePath, [
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu-sandbox",
  "--no-first-run",
  "--no-default-browser-check",
  "--window-size=1280,800",
  "--remote-debugging-port=0",
  `--user-data-dir=${userDataDir}`,
  "about:blank"
], { stdio: ["ignore", "pipe", "pipe"] });

let stderr = "";
const wsUrl = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`CDP timeout: ${stderr}`)), 12000);
  proc.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
    const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) {
      clearTimeout(timer);
      resolve(m[1]);
    }
  });
});

const baseHttp = wsUrl.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "");
const pages = await (await fetch(`${baseHttp}/json/list`)).json();
const target = pages.find((p) => p.type === "page") || pages[0];
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let seq = 1;
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = seq++;
  const onMsg = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id === id) {
      ws.removeEventListener("message", onMsg);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  };
  ws.addEventListener("message", onMsg);
  ws.send(JSON.stringify({ id, method, params }));
});

await send("Page.enable");
await send("Runtime.enable");
await send("Page.navigate", { url: htmlUrl });
await new Promise((r) => setTimeout(r, 900));

const res = await send("Runtime.evaluate", {
  awaitPromise: true,
  returnByValue: true,
  expression: `(() => {
    const preview = document.getElementById("preview-canvas");

    // 1. Capture live 3D ASCII Christmas tree frame
    const treeCanvas = document.createElement("canvas");
    treeCanvas.width = preview.width;
    treeCanvas.height = preview.height;
    window.__CHRISTMAS_APP__.renderAt(6.7, "mp4");
    treeCanvas.getContext("2d").drawImage(preview, 0, 0);

    // 2. Capture personalized name + Merry Christmas frame
    const input = document.getElementById("input-name");
    input.value = "嘉欣";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const nameCanvas = document.createElement("canvas");
    nameCanvas.width = preview.width;
    nameCanvas.height = preview.height;
    window.__CHRISTMAS_APP__.renderAt(9.0, "mp4");
    nameCanvas.getContext("2d").drawImage(preview, 0, 0);

    // 3. Composite 1200x630 Open Graph preview card
    const W = 1200;
    const H = 630;
    const card = document.createElement("canvas");
    card.width = W;
    card.height = H;
    const ctx = card.getContext("2d");

    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#040916");
    bgGrad.addColorStop(1, "#0c1b3a");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Soft festive radial glow
    const glow = ctx.createRadialGradient(295, 315, 30, 295, 315, 360);
    glow.addColorStop(0, "rgba(255, 209, 102, 0.14)");
    glow.addColorStop(0.55, "rgba(16, 175, 117, 0.08)");
    glow.addColorStop(1, "rgba(4, 9, 22, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    function drawRoundedClip(x, y, w, h, r, strokeColor) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.clip();
      return () => {
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.lineWidth = 2;
        ctx.strokeStyle = strokeColor;
        ctx.stroke();
        ctx.restore();
      };
    }

    // Left hero frame: 3D ASCII Christmas Tree (534x534)
    const treeBox = { x: 48, y: 48, s: 534 };
    const endTreeClip = drawRoundedClip(treeBox.x, treeBox.y, treeBox.s, treeBox.s, 22, "rgba(255, 209, 102, 0.45)");
    ctx.drawImage(treeCanvas, treeBox.x, treeBox.y, treeBox.s, treeBox.s);
    endTreeClip();

    // Right side content
    const rx = 630;

    // Pill badge (auto-sized to text width)
    ctx.save();
    const badgeText = "11 秒有聲 MP4 · 循環 GIF";
    ctx.font = '600 20px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    const badgeW = Math.ceil(ctx.measureText(badgeText).width) + 40;
    ctx.beginPath();
    ctx.roundRect(rx, 64, badgeW, 40, 20);
    ctx.fillStyle = "rgba(255, 209, 102, 0.14)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255, 209, 102, 0.48)";
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeText, rx + 20, 84);
    ctx.restore();

    // Main title
    ctx.fillStyle = "#ffd166";
    ctx.font = '800 52px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.textBaseline = "top";
    ctx.fillText("聖誕祝福動畫製作器", rx, 128);

    // Subtitle
    ctx.fillStyle = "#d9e8ff";
    ctx.font = '400 25px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText("ASCII 聖誕樹逐層亮起", rx, 202);
    ctx.fillText("信封打開顯示專屬祝福", rx, 238);

    // Mini transition showcase panel
    const panelX = rx;
    const panelY = 294;
    const panelW = 522;
    const panelH = 246;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 18);
    ctx.fillStyle = "rgba(10, 22, 48, 0.9)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(148, 197, 255, 0.28)";
    ctx.stroke();
    ctx.restore();

    // Mini name frame inside panel
    const miniSize = 206;
    const miniX = panelX + 20;
    const miniY = panelY + 20;
    const endMiniClip = drawRoundedClip(miniX, miniY, miniSize, miniSize, 14, "rgba(255, 209, 102, 0.4)");
    ctx.drawImage(nameCanvas, miniX, miniY, miniSize, miniSize);
    endMiniClip();

    // Steps beside mini frame
    const sx = miniX + miniSize + 24;
    ctx.fillStyle = "#72efdd";
    ctx.font = '700 21px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText("3 步送出專屬祝福", sx, panelY + 34);

    ctx.fillStyle = "#f0f6ff";
    ctx.font = '400 20px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText("1. 輸入朋友名或暱稱", sx, panelY + 78);
    ctx.fillText("2. 預覽拆信動畫", sx, panelY + 116);
    ctx.fillText("3. 一鍵下載 MP4 / GIF", sx, panelY + 154);

    ctx.fillStyle = "#a6c0e4";
    ctx.font = '400 17px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    ctx.fillText("以 MP4 傳送到 WhatsApp", sx, panelY + 194);

    // Footer credit
    ctx.fillStyle = "#8eaad3";
    ctx.font = '600 18px "Cascadia Mono", "Consolas", monospace';
    ctx.fillText("BY: CTRL.ALT.VINCENT", rx, 562);

    return card.toDataURL("image/png");
  })()`
});

const dataUrl = res.result.value;
const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
const rawBuf = Buffer.from(base64, "base64");
const rawPng = path.join(scratchDir, "og-preview-raw.png");
fs.writeFileSync(rawPng, rawBuf);

ws.close();
proc.kill();

// Optimize PNG via ffmpeg 256-color palette to keep well under WhatsApp's 300 KB recommendation
const optProc = spawn("ffmpeg", [
  "-y",
  "-i", rawPng,
  "-vf", "split[s0][s1];[s0]palettegen=max_colors=256:reserve_transparent=0[p];[s1][p]paletteuse=dither=floyd_steinberg",
  "-compression_level", "9",
  outPng
], { stdio: ["ignore", "pipe", "pipe"] });

const optCode = await new Promise((resolve) => optProc.on("close", resolve));
if (optCode !== 0) {
  fs.writeFileSync(outPng, rawBuf);
}
const finalSize = fs.statSync(outPng).size;
console.log(`Generated ${outPng} (${finalSize} bytes, raw=${rawBuf.length} bytes)`);
