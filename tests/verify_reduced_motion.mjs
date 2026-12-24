import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), "christmas-greetings-motion-"));
const htmlUrl = pathToFileURL(path.join(rootDir, "ChristmasGreetings_Rev01.1.html")).href;
const userDataDir = path.join(scratchDir, "e2e_reduced_motion");

fs.mkdirSync(userDataDir, { recursive: true });

const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", "--no-sandbox", "--disable-gpu-sandbox", "--no-first-run",
  "--no-default-browser-check", "--remote-debugging-port=0",
  `--user-data-dir=${userDataDir}`, "--force-prefers-reduced-motion", "about:blank"
], { stdio: ["ignore", "pipe", "pipe"] });

let stderr = "";
const wsUrl = await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("timeout")), 10000);
  proc.stderr.on("data", (d) => {
    stderr += d.toString();
    const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { clearTimeout(t); resolve(m[1]); }
  });
});

const baseHttp = wsUrl.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "");
const pages = await (await fetch(`${baseHttp}/json/list`)).json();
const ws = new WebSocket((pages.find((p) => p.type === "page") || pages[0]).webSocketDebuggerUrl);
await new Promise((res) => { ws.onopen = res; });

let seq = 1;
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = seq++;
  const h = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id === id) {
      ws.removeEventListener("message", h);
      if (m.error) reject(m.error); else resolve(m.result);
    }
  };
  ws.addEventListener("message", h);
  ws.send(JSON.stringify({ id, method, params }));
});

await send("Page.enable");
await send("Page.navigate", { url: htmlUrl });
await new Promise((r) => setTimeout(r, 800));

const res = await send("Runtime.evaluate", {
  expression: `JSON.stringify({
    reducedMatch: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    hintPresent: Boolean(document.getElementById('reduced-motion-hint')),
    isPlaying: window.__CHRISTMAS_APP__.getState().isPlaying
  })`,
  returnByValue: true
});
const data = JSON.parse(res.result.value);
assert.equal(data.reducedMatch, true);
assert.equal(data.hintPresent, false);
assert.equal(data.isPlaying, false);
console.log("REDUCED_MOTION_PASS", data);

ws.close();
proc.kill();
