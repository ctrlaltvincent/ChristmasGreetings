import { normalizeRecipientName, createRevisionTracker } from "./nameUtils.js";
import {
  DURATION_SEC,
  MP4_SIZE,
  STILL_INSPECT_SEC,
  STILL_TREE_SEC,
  computePhaseWeights,
  buildTreeParticles,
  buildSnowflakes,
  buildNamePlan,
  drawStaticBackground,
  renderSceneAt
} from "./sceneEngine.js";
import { findSupportedMp4Config, exportMp4, exportGif } from "./exporters.js";
import { createShareFile, canShareFile, shareExportedFile } from "./shareUtils.js";

(() => {
  "use strict";

  const previewCanvas = document.getElementById("preview-canvas");
  const pctx = previewCanvas.getContext("2d", { alpha: false });

  const bgCacheCanvas = document.createElement("canvas");
  bgCacheCanvas.width = MP4_SIZE;
  bgCacheCanvas.height = MP4_SIZE;
  drawStaticBackground(bgCacheCanvas.getContext("2d", { alpha: false }), MP4_SIZE);

  const inputName = document.getElementById("input-name");
  const nameFeedback = document.getElementById("name-feedback");
  const targetNameBadge = document.getElementById("target-name-badge");
  const reducedMotionHint = document.getElementById("reduced-motion-hint");

  const btnPlay = document.getElementById("btn-play");
  const labelPlay = document.getElementById("label-play");
  const iconPlay = document.getElementById("icon-play");
  const btnReplay = document.getElementById("btn-replay");
  const timeReadout = document.getElementById("time-readout");
  const phaseReadout = document.getElementById("phase-readout");

  const btnExportMp4 = document.getElementById("btn-export-mp4");
  const btnExportGif = document.getElementById("btn-export-gif");
  const mp4SupportNote = document.getElementById("mp4-support-note");

  const progressWrap = document.getElementById("progress-wrap");
  const progressText = document.getElementById("progress-text");
  const progressBar = document.getElementById("progress-bar");
  const exportErrorBox = document.getElementById("export-error");

  const resultPanel = document.getElementById("result-panel");
  const resultStatus = document.getElementById("result-status");
  const resultMediaWrap = document.getElementById("result-media-wrap");
  const resultFilename = document.getElementById("result-filename");
  const resultMeta = document.getElementById("result-meta");
  const btnDownload = document.getElementById("btn-download");
  const btnShare = document.getElementById("btn-share");
  const shareSupportNote = document.getElementById("share-support-note");

  const liveAnnouncer = document.getElementById("live-announcer");

  const particles = buildTreeParticles();
  const snowflakes = buildSnowflakes();
  const revisionTracker = createRevisionTracker();

  const prefersReducedMotion = Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  const state = {
    trimmedName: "",
    namePlan: null,
    isPlaying: false,
    hasPlayedOnce: false,
    isComposing: false,
    isExporting: false,
    mp4Supported: true,
    currentTimeSec: STILL_TREE_SEC,
    lastRafTs: 0,
    rafId: 0,
    activeObjectUrl: null,
    activeExport: null,
    activeExportBlob: null
  };

  function createOffscreenCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function announce(text) {
    liveAnnouncer.textContent = text;
  }

  function formatSize(bytes) {
    if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  const phaseNames = {
    snow: "雪夜開場",
    growth: "聖誕樹生長",
    decorations: "裝飾亮起",
    gifts: "禮物出現",
    envelope: "信封彈出",
    open: "拆開信封",
    greeting: "專屬聖誕祝福"
  };

  function stopPlayback() {
    state.isPlaying = false;
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    state.lastRafTs = 0;
    syncControls();
  }

  function invalidateExport() {
    if (state.activeObjectUrl) {
      URL.revokeObjectURL(state.activeObjectUrl);
      state.activeObjectUrl = null;
    }
    state.activeExport = null;
    state.activeExportBlob = null;
    resultPanel.setAttribute("data-ready", "false");
    resultStatus.className = "sub-note";
    resultStatus.textContent = "尚未匯出成品";
    const ph = document.createElement("span");
    ph.className = "result-placeholder";
    ph.textContent = "完成匯出後會喺呢度顯示成品";
    resultMediaWrap.replaceChildren(ph);
    resultFilename.textContent = "檔名：—";
    resultMeta.textContent = "完成匯出後顯示格式與大小";
    btnDownload.removeAttribute("href");
    btnDownload.removeAttribute("download");
    btnDownload.setAttribute("aria-disabled", "true");
    btnDownload.setAttribute("tabindex", "-1");
    btnDownload.textContent = "下載成品";
    btnShare.disabled = true;
    shareSupportNote.className = "sub-note share-note";
    shareSupportNote.textContent = "完成匯出後可直接下載，或於手機按「分享成品」傳送到通訊軟件。";
    progressWrap.classList.remove("is-error-box");
    progressBar.style.width = "0%";
    progressBar.setAttribute("aria-valuenow", "0");
    progressText.textContent = "待命中：輸入名字後按上方按鈕開始匯出。";
    exportErrorBox.hidden = true;
    exportErrorBox.textContent = "";
  }

  function renderPreviewFrame() {
    renderSceneAt({
      ctx: pctx,
      bgCanvas: bgCacheCanvas,
      size: MP4_SIZE,
      timeSec: state.currentTimeSec,
      mode: "mp4",
      particles,
      snowflakes,
      namePlan: state.namePlan
    });
    timeReadout.textContent = `${state.currentTimeSec.toFixed(1)} 秒 / ${DURATION_SEC.toFixed(1)} 秒`;
    phaseReadout.textContent = phaseNames[computePhaseWeights(state.currentTimeSec).phase];
  }

  function syncControls() {
    const valid = Boolean(state.namePlan && state.namePlan.valid);
    const busy = state.isExporting;

    inputName.disabled = busy;
    btnPlay.disabled = busy || !valid;
    btnReplay.disabled = busy || !valid;
    btnExportMp4.disabled = busy || !valid || !state.mp4Supported;
    btnExportGif.disabled = busy || !valid;
    btnShare.disabled = busy || !state.activeExport || !state.activeExport.canShare;

    btnPlay.setAttribute("aria-pressed", String(state.isPlaying));
    if (state.isPlaying) {
      iconPlay.textContent = "❚❚";
      labelPlay.textContent = "暫停";
      btnPlay.setAttribute("aria-label", "暫停預覽");
    } else {
      iconPlay.textContent = "▶";
      labelPlay.textContent = "播放預覽";
      btnPlay.setAttribute("aria-label", "播放預覽（由開頭聖誕樹播放）");
    }
  }

  function applyNameInput({ fromInput = false } = {}) {
    if (fromInput) {
      invalidateExport();
    }

    const { trimmed } = normalizeRecipientName(inputName.value);
    state.trimmedName = trimmed;

    const plan = buildNamePlan(trimmed, createOffscreenCanvas);
    state.namePlan = plan;
    if (!plan.valid) {
      const tooLong = plan.reason === "too_long";
      stopPlayback();
      state.hasPlayedOnce = false;
      state.currentTimeSec = STILL_TREE_SEC;
      nameFeedback.className = tooLong ? "feedback-msg is-error" : "feedback-msg is-warn";
      nameFeedback.textContent = tooLong
        ? "呢個名字放唔落一行，請改用短啲嘅稱呼。"
        : "請輸入朋友嘅名或暱稱。";
      targetNameBadge.textContent = tooLong ? `對象過長：「${trimmed}」` : "未輸入對象";
      renderPreviewFrame();
      syncControls();
      return;
    }

    // Show the open card immediately so the sender can confirm the spelling.
    stopPlayback();
    state.hasPlayedOnce = false;
    state.currentTimeSec = STILL_INSPECT_SEC;

    const eq320 = Math.round((plan.fontPx * 320) / MP4_SIZE);
    nameFeedback.className = "feedback-msg is-ok";
    nameFeedback.textContent = `賀卡顯示「${trimmed}」（320px 畫面約 ${eq320}px 字體）。`;
    targetNameBadge.textContent = `製作對象：「${trimmed}」`;

    renderPreviewFrame();
    syncControls();
  }

  function tick(ts) {
    if (!state.isPlaying) {
      state.rafId = 0;
      return;
    }
    if (!state.lastRafTs) state.lastRafTs = ts;
    const dt = Math.min((ts - state.lastRafTs) / 1000, 0.05);
    state.lastRafTs = ts;

    state.currentTimeSec = Math.min(DURATION_SEC, state.currentTimeSec + dt);
    if (state.currentTimeSec >= DURATION_SEC) {
      stopPlayback();
      renderPreviewFrame();
      return;
    }

    renderPreviewFrame();
    state.rafId = requestAnimationFrame(tick);
  }

  function startFromBeginning() {
    if (!state.namePlan || !state.namePlan.valid || state.isExporting) return;
    state.currentTimeSec = 0.0;
    state.hasPlayedOnce = true;
    state.isPlaying = true;
    state.lastRafTs = 0;
    renderPreviewFrame();
    syncControls();
    if (!state.rafId) {
      state.rafId = requestAnimationFrame(tick);
    }
    announce(`已由開頭聖誕樹播放「${state.trimmedName}」嘅預覽動畫`);
  }

  function togglePlayPause() {
    if (!state.namePlan || !state.namePlan.valid || state.isExporting) return;
    if (state.isPlaying) {
      stopPlayback();
      renderPreviewFrame();
      announce("已暫停預覽");
      return;
    }
    if (!state.hasPlayedOnce || state.currentTimeSec >= DURATION_SEC) {
      startFromBeginning();
      return;
    }
    state.isPlaying = true;
    state.lastRafTs = 0;
    syncControls();
    if (!state.rafId) {
      state.rafId = requestAnimationFrame(tick);
    }
    announce("繼續播放預覽");
  }

  async function runExport(format) {
    if (state.isExporting || !state.namePlan || !state.namePlan.valid) return;

    stopPlayback();

    invalidateExport();
    state.isExporting = true;
    syncControls();

    progressWrap.classList.remove("is-error-box");
    progressBar.style.width = "0%";
    progressBar.setAttribute("aria-valuenow", "0");
    progressText.textContent = `正在製作「${state.trimmedName}」嘅聖誕動畫… 0%`;
    announce(`正在製作「${state.trimmedName}」嘅聖誕動畫`);

    try {
      const result = format === "mp4"
        ? await exportMp4({
            particles,
            snowflakes,
            namePlan: state.namePlan,
            onProgress: (frac) => {
              const pct = Math.min(100, Math.round(frac * 100));
              progressBar.style.width = `${pct}%`;
              progressBar.setAttribute("aria-valuenow", String(pct));
              progressText.textContent = `正在製作「${state.trimmedName}」嘅聖誕動畫… ${pct}%`;
            }
          })
        : await exportGif({
            particles,
            snowflakes,
            namePlan: state.namePlan,
            onProgress: (frac) => {
              const pct = Math.min(100, Math.round(frac * 100));
              progressBar.style.width = `${pct}%`;
              progressBar.setAttribute("aria-valuenow", String(pct));
              progressText.textContent = `正在製作「${state.trimmedName}」嘅聖誕動畫… ${pct}%`;
            }
          });

      const filename = revisionTracker.nextFilename(state.trimmedName, format);
      const mimeType = format === "mp4" ? "video/mp4" : "image/gif";
      const shareFile = createShareFile(result.blob, filename, mimeType);
      const canShare = canShareFile(navigator, shareFile);
      const url = URL.createObjectURL(result.blob);
      state.activeObjectUrl = url;
      state.activeExportBlob = result.blob;
      state.activeExport = {
        format,
        filename,
        mimeType,
        canShare,
        size: result.blob.size,
        width: result.width,
        height: result.height,
        fps: result.fps,
        frameCount: result.frameCount
      };

      resultMediaWrap.replaceChildren();
      if (format === "mp4") {
        const videoEl = document.createElement("video");
        videoEl.src = url;
        videoEl.controls = true;
        videoEl.playsInline = true;
        videoEl.className = "result-media";
        videoEl.setAttribute("aria-label", `已匯出嘅 MP4 成品預覽：${state.trimmedName}`);
        resultMediaWrap.appendChild(videoEl);
      } else {
        const imgEl = document.createElement("img");
        imgEl.src = url;
        imgEl.className = "result-media";
        imgEl.alt = `已匯出嘅循環 GIF 成品預覽：${state.trimmedName}`;
        resultMediaWrap.appendChild(imgEl);
      }

      resultPanel.setAttribute("data-ready", "true");
      resultStatus.className = "is-ok";
      resultStatus.textContent = "動畫已製作好，請核對名字再下載。檔名會包含朋友嘅名。";
      resultFilename.textContent = filename;
      resultMeta.textContent = format === "mp4"
        ? `${formatSize(result.blob.size)} · ${result.width}×${result.height} · ${result.fps} fps · ${DURATION_SEC} 秒配樂`
        : `${formatSize(result.blob.size)} · ${result.width}×${result.height} · ${result.fps} fps · ${DURATION_SEC} 秒無聲循環`;
      btnDownload.href = url;
      btnDownload.download = filename;
      btnDownload.removeAttribute("aria-disabled");
      btnDownload.setAttribute("tabindex", "0");
      btnDownload.textContent = "下載成品";
      btnShare.disabled = !canShare;
      if (canShare) {
        shareSupportNote.className = "sub-note share-note is-ok";
        shareSupportNote.textContent = "可按「分享成品」直接傳送到 WhatsApp、LINE 等通訊軟件。";
      } else {
        shareSupportNote.className = "sub-note share-note is-warn";
        shareSupportNote.textContent = "此瀏覽器未支援系統直接分享檔案，請按「下載成品」（手機建議改用 Safari / Chrome 開啟）。";
      }
      progressBar.style.width = "100%";
      progressBar.setAttribute("aria-valuenow", "100");
      progressText.textContent = `已完成製作：${filename}`;
      announce(`已完成製作：${filename}`);
    } catch (err) {
      progressWrap.classList.add("is-error-box");
      progressBar.style.width = "0%";
      progressBar.setAttribute("aria-valuenow", "0");
      const detail = err && err.message ? `（${err.message}）` : "";
      const errMsg = `今次未能匯出，名字已保留。請重試或選擇另一個可用格式。${detail}`;
      progressText.textContent = errMsg;
      exportErrorBox.hidden = false;
      exportErrorBox.textContent = errMsg;
      announce("匯出失敗，名字已保留，請重試或改用另一個格式");
    } finally {
      state.isExporting = false;
      state.hasPlayedOnce = false;
      state.currentTimeSec = STILL_INSPECT_SEC;
      renderPreviewFrame();
      syncControls();
    }
  }

  async function handleShareClick() {
    if (state.isExporting || !state.activeExport || !state.activeExportBlob) return;
    const outcome = await shareExportedFile(navigator, {
      blob: state.activeExportBlob,
      filename: state.activeExport.filename,
      mimeType: state.activeExport.mimeType
    });
    if (outcome.status === "shared") {
      shareSupportNote.className = "sub-note share-note is-ok";
      shareSupportNote.textContent = "已開啟系統分享並送出成品。";
      announce("已開啟系統分享並送出成品");
    } else if (outcome.status === "aborted") {
      shareSupportNote.className = "sub-note share-note";
      shareSupportNote.textContent = "已取消分享，可隨時再按「分享成品」或「下載成品」。";
    } else {
      shareSupportNote.className = "sub-note share-note is-warn";
      shareSupportNote.textContent = "未能開啟系統直接分享，請先按「下載成品」再傳送。";
      announce("未能開啟系統直接分享，請先下載成品再傳送");
    }
  }

  // Event wiring
  inputName.addEventListener("compositionstart", () => {
    state.isComposing = true;
  });
  inputName.addEventListener("compositionend", () => {
    state.isComposing = false;
    applyNameInput({ fromInput: true });
  });
  inputName.addEventListener("input", () => {
    invalidateExport();
    if (!state.isComposing) {
      applyNameInput({ fromInput: true });
    }
  });

  btnPlay.addEventListener("click", togglePlayPause);
  btnReplay.addEventListener("click", startFromBeginning);
  btnExportMp4.addEventListener("click", () => runExport("mp4"));
  btnExportGif.addEventListener("click", () => runExport("gif"));
  btnShare.addEventListener("click", handleShareClick);

  // Test helper hook (does not expose network/storage; read-only inspection only)
  window.__CHRISTMAS_APP__ = {
    getState: () => ({
      trimmedName: state.trimmedName,
      currentTimeSec: state.currentTimeSec,
      isPlaying: state.isPlaying,
      isExporting: state.isExporting,
      mp4Supported: state.mp4Supported,
      namePlanValid: Boolean(state.namePlan && state.namePlan.valid),
      nameFontPx: state.namePlan ? state.namePlan.fontPx : 0,
      activeExport: state.activeExport
    }),
    renderAt: (sec, mode = "mp4") => {
      stopPlayback();
      state.currentTimeSec = sec;
      renderSceneAt({
        ctx: pctx,
        bgCanvas: bgCacheCanvas,
        size: MP4_SIZE,
        timeSec: sec,
        mode,
        particles,
        snowflakes,
        namePlan: state.namePlan
      });
    }
  };

  // Initial check for offline H.264 WebCodecs availability
  (async () => {
    if (prefersReducedMotion) {
      reducedMotionHint.hidden = false;
    }
    applyNameInput({ fromInput: false });
    const supported = await findSupportedMp4Config();
    state.mp4Supported = Boolean(supported);
    if (!state.mp4Supported) {
      mp4SupportNote.textContent = "目前瀏覽器未能啟用離線 H.264 編碼器，請先改用「匯出循環 GIF」或以 Windows Chrome / Edge 開啟。";
      mp4SupportNote.classList.add("is-warn");
    }
    syncControls();
  })();
})();
