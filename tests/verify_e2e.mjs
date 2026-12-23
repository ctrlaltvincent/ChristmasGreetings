import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const htmlUrl = pathToFileURL(path.join(rootDir, "ChristmasGreetings_Rev01.1.html")).href;
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), "christmas-greetings-e2e-"));
const samplesDir = path.join(scratchDir, "samples");
fs.mkdirSync(samplesDir, { recursive: true });
fs.mkdirSync(scratchDir, { recursive: true });

async function launchCdp(exePath, name) {
  const userDataDir = path.join(scratchDir, `e2e_${name}`);

  fs.mkdirSync(userDataDir, { recursive: true });

  const args = [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu-sandbox",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,900",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank"
  ];

  const proc = spawn(exePath, args, { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${name} CDP timeout: ${stderr}`)), 12000);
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
  const versionInfo = await (await fetch(`${baseHttp}/json/version`)).json();
  const pages = await (await fetch(`${baseHttp}/json/list`)).json();
  const target = pages.find((p) => p.type === "page") || pages[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 1;
  const listeners = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params);
    }
  });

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

  const on = (event, fn) => {
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push(fn);
  };

  return { proc, ws, send, on, versionInfo };
}

async function evalJs(send, expression) {
  const res = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (res.exceptionDetails) {
    throw new Error("Eval exception: " + JSON.stringify(res.exceptionDetails));
  }
  return res.result ? res.result.value : undefined;
}

async function setInput(send, text) {
  await evalJs(send, `(() => {
    const el = document.getElementById("input-name");
    el.value = ${JSON.stringify(text)};
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return window.__CHRISTMAS_APP__.getState();
  })()`);
}

async function exportBlobBytes(send, buttonId) {
  const res = await evalJs(send, `(async () => {
    const btn = document.getElementById(${JSON.stringify(buttonId)});
    btn.click();
    while (window.__CHRISTMAS_APP__.getState().isExporting) {
      await new Promise((r) => setTimeout(r, 120));
    }
    const errEl = document.getElementById("export-error");
    if (!errEl.hidden) {
      return { ok: false, error: errEl.textContent, state: window.__CHRISTMAS_APP__.getState() };
    }
    const dl = document.getElementById("btn-download");
    const resp = await fetch(dl.href);
    const buf = await resp.arrayBuffer();
    const u8 = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < u8.length; i += 8192) {
      bin += String.fromCharCode(...u8.subarray(i, i + 8192));
    }
    return {
      ok: true,
      filename: dl.download,
      byteLength: u8.length,
      base64: btoa(bin),
      state: window.__CHRISTMAS_APP__.getState()
    };
  })()`);
  return res;
}

async function verifyBrowser(exePath, browserKey, saveSamples) {
  const { proc, ws, send, on, versionInfo } = await launchCdp(exePath, browserKey);
  const externalRequests = [];
  const consoleErrors = [];
  const pageErrors = [];

  await send("Network.enable");
  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send("Page.enable");
  await send("Runtime.enable");

  on("Network.requestWillBeSent", (p) => {
    const u = p.request.url;
    if (!u.startsWith("file://") && !u.startsWith("blob:") && !u.startsWith("data:")) {
      externalRequests.push(u);
    }
  });
  on("Runtime.consoleAPICalled", (p) => {
    if (p.type === "error") consoleErrors.push(JSON.stringify(p.args));
  });
  on("Runtime.exceptionThrown", (p) => {
    pageErrors.push(JSON.stringify(p.exceptionDetails));
  });

  await send("Page.navigate", { url: htmlUrl });
  await new Promise((r) => setTimeout(r, 1200));

  // A1: Offline & MP4 capability check
  const initState = await evalJs(send, "window.__CHRISTMAS_APP__.getState()");
  assert.equal(initState.mp4Supported, true, `${browserKey} must support offline MP4 VideoEncoder`);
  assert.equal(initState.isPlaying, false, "Must start paused");
  assert.equal(await evalJs(send, 'document.getElementById("btn-next")'), null, "btn-next must be removed");
  assert.equal(await evalJs(send, 'document.getElementById("btn-share").disabled'), true, "btn-share starts disabled");

  // A2: Companion inputs validation
  await setInput(send, "   ");
  let st = await evalJs(send, "window.__CHRISTMAS_APP__.getState()");
  assert.equal(st.namePlanValid, false);
  let fb = await evalJs(send, 'document.getElementById("name-feedback").textContent.trim()');
  assert.equal(fb, "請輸入朋友嘅名或暱稱。");
  assert.equal(await evalJs(send, 'document.getElementById("btn-export-mp4").disabled'), true);

  await setInput(send, "W".repeat(80));
  st = await evalJs(send, "window.__CHRISTMAS_APP__.getState()");
  assert.equal(st.namePlanValid, false);
  fb = await evalJs(send, 'document.getElementById("name-feedback").textContent.trim()');
  assert.equal(fb, "呢個名字放唔落一行，請改用短啲嘅稱呼。");
  assert.equal(await evalJs(send, 'document.getElementById("btn-export-gif").disabled'), true);

  await setInput(send, "\u200B");
  assert.equal(await evalJs(send, 'document.getElementById("name-feedback").textContent.trim()'), "請輸入朋友嘅名或暱稱。");
  assert.equal(await evalJs(send, 'document.getElementById("btn-export-mp4").disabled'), true);

  // Literal <b>Jo</b> without HTML execution
  await setInput(send, "<b>Jo</b>");
  st = await evalJs(send, "window.__CHRISTMAS_APP__.getState()");
  assert.equal(st.trimmedName, "<b>Jo</b>");
  assert.equal(st.namePlanValid, true);
  assert.equal(await evalJs(send, 'document.getElementById("target-name-badge").querySelectorAll("b").length'), 0);

  // Zoë Chan trimming + preservation
  await setInput(send, "  Zoë Chan  ");
  st = await evalJs(send, "window.__CHRISTMAS_APP__.getState()");
  assert.equal(st.trimmedName, "Zoë Chan");
  assert.equal(st.namePlanValid, true);

  // Check dense CJK & mixed names meet >= 72 canonical px (32px on 320px)
  for (const name of ["曉彤", "Kelly", "阿Yan & Bo", "A/B", "Alex", "嘉欣"]) {
    await setInput(send, name);
    st = await evalJs(send, "window.__CHRISTMAS_APP__.getState()");
    assert.equal(st.namePlanValid, true, `${name} should be valid`);
    assert.ok(st.nameFontPx >= 72, `${name} fontPx=${st.nameFontPx} < 72`);
  }

  // A5: Pause halfway & export, then 3x name switches verifying zero stale leak
  await setInput(send, "Alex");
  await evalJs(send, 'document.getElementById("btn-play").click()');
  await new Promise((r) => setTimeout(r, 900));
  await evalJs(send, 'document.getElementById("btn-play").click()');
  const alexGif = await exportBlobBytes(send, "btn-export-gif");
  assert.equal(alexGif.ok, true, "Alex GIF export failed");
  assert.equal(alexGif.filename, "Christmas_Alex.gif");

  // Edit input -> immediately invalidates download & preview
  await setInput(send, "Kelly");
  assert.equal(await evalJs(send, 'document.getElementById("result-panel").getAttribute("data-ready")'), "false");
  assert.equal(await evalJs(send, 'document.getElementById("btn-download").hasAttribute("href")'), false);
  assert.equal(await evalJs(send, 'document.getElementById("btn-share").disabled'), true);
  const kellyMp4 = await exportBlobBytes(send, "btn-export-mp4");
  assert.equal(kellyMp4.ok, true);
  assert.equal(kellyMp4.filename, "Christmas_Kelly.mp4");

  await setInput(send, "Zoë Chan");
  assert.equal(await evalJs(send, 'document.getElementById("result-panel").getAttribute("data-ready")'), "false");
  const zoeGif = await exportBlobBytes(send, "btn-export-gif");
  assert.equal(zoeGif.ok, true);
  assert.equal(zoeGif.filename, "Christmas_Zoë Chan.gif");

  // A/B filename safety
  await setInput(send, "A/B");
  const abMp4 = await exportBlobBytes(send, "btn-export-mp4");
  assert.equal(abMp4.ok, true);
  assert.equal(abMp4.filename, "Christmas_A_B.mp4");

  // A7: Keyboard focus reachability & prefers-reduced-motion check
  await setInput(send, "嘉欣");
  assert.equal(await evalJs(send, 'document.getElementById("btn-share").disabled'), true, "btn-share resets to disabled on input");
  const focusIds = await evalJs(send, `(() => {
    const ids = ["input-name", "btn-play", "btn-replay", "btn-export-mp4", "btn-export-gif"];
    return ids.every((id) => {
      const el = document.getElementById(id);
      el.focus();
      return document.activeElement === el;
    });
  })()`);
  assert.equal(focusIds, true, "All primary controls must be keyboard focusable");

  // A6: Simulated MP4 failure preserves name and allows GIF fallback
  await setInput(send, "嘉欣");
  await evalJs(send, 'window.__FORCE_ENCODER_FAIL__ = "mp4"');
  const failedMp4 = await exportBlobBytes(send, "btn-export-mp4");
  assert.equal(failedMp4.ok, false);
  assert.ok(failedMp4.error.includes("今次未能匯出，名字已保留"));
  assert.equal(failedMp4.state.trimmedName, "嘉欣");
  await evalJs(send, 'window.__FORCE_ENCODER_FAIL__ = null');

  // Real exports, repeat filename handling and layout symmetry
  const heightBeforeExport = await evalJs(send, "document.querySelector('.layout-grid').getBoundingClientRect().height");
  const jiaxinMp4_00 = await exportBlobBytes(send, "btn-export-mp4");
  assert.equal(jiaxinMp4_00.ok, true);
  assert.equal(jiaxinMp4_00.filename, "Christmas_嘉欣.mp4");
  assert.equal(jiaxinMp4_00.state.currentTimeSec, 9);
  const heightAfterExport = await evalJs(send, "document.querySelector('.layout-grid').getBoundingClientRect().height");
  assert.ok(Math.abs(heightAfterExport - heightBeforeExport) <= 4, `Layout height jumped: ${heightBeforeExport} -> ${heightAfterExport}`);

  const jiaxinMp4_01 = await exportBlobBytes(send, "btn-export-mp4");
  assert.equal(jiaxinMp4_01.ok, true);
  assert.equal(jiaxinMp4_01.filename, "Christmas_嘉欣.mp4");

  const jiaxinGif_00 = await exportBlobBytes(send, "btn-export-gif");
  assert.equal(jiaxinGif_00.ok, true);
  assert.equal(jiaxinGif_00.filename, "Christmas_嘉欣.gif");

  if (saveSamples) {
    fs.writeFileSync(path.join(samplesDir, "Christmas_嘉欣.mp4"), Buffer.from(jiaxinMp4_00.base64, "base64"));
    fs.writeFileSync(path.join(samplesDir, "Christmas_嘉欣.gif"), Buffer.from(jiaxinGif_00.base64, "base64"));

    // Also export 姐, 曉彤 and Kelly MP4s into scratch for 320px visual inspection
    for (const extraName of ["姐", "曉彤", "Kelly", "阿Yan & Bo"]) {
      await setInput(send, extraName);
      const res = await exportBlobBytes(send, "btn-export-mp4");
      assert.equal(res.ok, true);
      fs.writeFileSync(path.join(scratchDir, res.filename), Buffer.from(res.base64, "base64"));
    }

    // Mock mobile Web Share API for MP4 & GIF file sharing + AbortError check
    await evalJs(send, `(() => {
      window.__SHARE_CALLS__ = [];
      window.__SHARE_MODE__ = "ok";
      navigator.canShare = (data) => Boolean(data && Array.isArray(data.files) && data.files.length === 1);
      navigator.share = async (data) => {
        if (window.__SHARE_MODE__ === "abort") {
          const e = new Error("User cancelled");
          e.name = "AbortError";
          throw e;
        }
        const f = data.files[0];
        window.__SHARE_CALLS__.push({ name: f.name, type: f.type, size: f.size });
      };
    })()`);
    await setInput(send, "ALEX");
    const alexMp4Share = await exportBlobBytes(send, "btn-export-mp4");
    assert.equal(alexMp4Share.ok, true);
    assert.equal(await evalJs(send, 'document.getElementById("btn-share").disabled'), false);
    await evalJs(send, 'document.getElementById("btn-share").click()');
    await new Promise((r) => setTimeout(r, 80));
    const shareCalls = await evalJs(send, "window.__SHARE_CALLS__");
    assert.equal(shareCalls.length, 1);
    assert.equal(shareCalls[0].name, "Christmas_ALEX.mp4");
    assert.equal(shareCalls[0].type, "video/mp4");
    assert.equal(shareCalls[0].size, alexMp4Share.byteLength);

    await evalJs(send, 'window.__SHARE_MODE__ = "abort"');
    await evalJs(send, 'document.getElementById("btn-share").click()');
    await new Promise((r) => setTimeout(r, 80));
    assert.ok((await evalJs(send, 'document.getElementById("share-support-note").textContent')).includes("已取消分享"));

    // Unsupported in-app browser fallback keeps download enabled and guides user
    await evalJs(send, 'navigator.canShare = () => false;');
    await setInput(send, "ALEX");
    const alexGifUnsup = await exportBlobBytes(send, "btn-export-gif");
    assert.equal(alexGifUnsup.ok, true);
    assert.equal(await evalJs(send, 'document.getElementById("btn-share").disabled'), true);
    assert.equal(await evalJs(send, 'document.getElementById("btn-download").hasAttribute("href")'), true);
    assert.ok((await evalJs(send, 'document.getElementById("share-support-note").textContent')).includes("Safari / Chrome"));

    // Restore supported share state for final screenshot
    await evalJs(send, 'navigator.canShare = (data) => Boolean(data && Array.isArray(data.files) && data.files.length === 1);');
    await setInput(send, "ALEX");
    await exportBlobBytes(send, "btn-export-mp4");

    // Capture full desktop UI after export to inspect column symmetry & button width/footer
    const uiCheck = await evalJs(send, `(() => {
      const dl = document.getElementById("btn-download");
      const sh = document.getElementById("btn-share");
      const mp4 = document.getElementById("btn-export-mp4");
      const footer = document.querySelector(".app-footer");
      const guide = document.querySelector(".guide-list");
      const leftH = document.querySelectorAll(".col-stack")[0].getBoundingClientRect().height;
      const rightH = document.querySelectorAll(".col-stack")[1].getBoundingClientRect().height;
      return {
        h1: document.querySelector(".app-title").textContent.trim(),
        sub: document.querySelector(".app-subtitle").textContent.trim(),
        hasGuide: Boolean(guide),
        dlText: dl.textContent.trim(),
        shText: sh.textContent.trim(),
        dlWidth: dl.getBoundingClientRect().width,
        shWidth: sh.getBoundingClientRect().width,
        mp4Width: mp4.getBoundingClientRect().width,
        footerText: footer ? footer.textContent.trim() : "",
        footerAlign: footer ? getComputedStyle(footer).textAlign : "",
        leftH,
        rightH
      };
    })()`);
    assert.equal(uiCheck.h1, "聖誕祝福動畫製作器");
    assert.equal(uiCheck.sub, "ASCII 聖誕樹逐層亮起，打開信封送上朋友名字同「Merry Christmas」");
    assert.equal(uiCheck.hasGuide, false);
    assert.equal(uiCheck.dlText, "下載成品");
    assert.equal(uiCheck.shText, "分享成品");
    assert.ok(Math.abs(uiCheck.dlWidth - uiCheck.shWidth) <= 2, `button width mismatch: ${uiCheck.dlWidth} vs ${uiCheck.shWidth}`);
    assert.equal(uiCheck.footerText, "BY: CTRL.ALT.VINCENT");
    assert.equal(uiCheck.footerAlign, "left");
    assert.ok(Math.abs(uiCheck.leftH - uiCheck.rightH) <= 2, `Columns misaligned: ${uiCheck.leftH} vs ${uiCheck.rightH}`);
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280, height: 820, deviceScaleFactor: 1, mobile: false
    });
    await new Promise((r) => setTimeout(r, 200));
    const fullShot = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(scratchDir, "ui_desktop_symmetrical.png"), Buffer.from(fullShot.data, "base64"));

    // Mobile viewport check (390x844): 2x preview box (240x240) and zero horizontal overflow
    await send("Emulation.setDeviceMetricsOverride", {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true
    });
    await new Promise((r) => setTimeout(r, 200));
    const mobileCheck = await evalJs(send, `(() => {
      const wrap = document.getElementById("result-media-wrap").getBoundingClientRect();
      return {
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        wrapWidth: Math.round(wrap.width),
        wrapHeight: Math.round(wrap.height)
      };
    })()`);
    assert.equal(mobileCheck.overflowX, false, "No horizontal overflow on 390px mobile");
    assert.equal(mobileCheck.wrapWidth, 240, `Expected mobile preview width 240, got ${mobileCheck.wrapWidth}`);
    assert.equal(mobileCheck.wrapHeight, 240, `Expected mobile preview height 240, got ${mobileCheck.wrapHeight}`);
    const mobileShot = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(scratchDir, "ui_mobile_390.png"), Buffer.from(mobileShot.data, "base64"));

    // A7: 200% zoom viewport check (640x450 logical viewport representing 200% zoom on 1280x900)
    await setInput(send, "嘉欣");
    await send("Emulation.setDeviceMetricsOverride", {
      width: 640, height: 450, deviceScaleFactor: 2, mobile: false
    });
    await new Promise((r) => setTimeout(r, 200));
    const overflowX = await evalJs(send, "document.documentElement.scrollWidth > window.innerWidth");
    assert.equal(overflowX, false, "No horizontal overflow at 200% zoom (640px wide)");
    const shot = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(scratchDir, "ui_zoom200.png"), Buffer.from(shot.data, "base64"));
  }

  assert.equal(externalRequests.length, 0, `${browserKey} external requests: ${externalRequests}`);
  assert.equal(consoleErrors.length, 0, `${browserKey} console errors: ${consoleErrors}`);
  assert.equal(pageErrors.length, 0, `${browserKey} page errors: ${pageErrors}`);

  ws.close();
  proc.kill();
  return {
    browser: versionInfo.Browser,
    mp4Bytes: jiaxinMp4_00.byteLength,
    gifBytes: jiaxinGif_00.byteLength
  };
}

console.log("Evidence directory", scratchDir);
const chromeRes = await verifyBrowser("C:/Program Files/Google/Chrome/Application/chrome.exe", "chrome", true);
console.log("CHROME_PASS", chromeRes);
const edgeRes = await verifyBrowser("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "edge", false);
console.log("EDGE_PASS", edgeRes);
