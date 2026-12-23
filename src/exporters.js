import {
  MP4_SIZE,
  MP4_FPS,
  MP4_FRAMES,
  GIF_SIZE,
  GIF_FPS,
  GIF_FRAMES,
  drawStaticBackground,
  renderSceneAt
} from "./sceneEngine.js";
import { muxH264ToMp4, buildAudioTrackFromSpec } from "./mp4Muxer.js";
import { createGifEncoder } from "./gifEncoder.js";
import { CHRISTMAS_AUDIO_SPEC } from "./christmasAudioAsset.js";

const MP4_CANDIDATES = [
  { codec: "avc1.42001f", hardwareAcceleration: "prefer-software" },
  { codec: "avc1.42E01F", hardwareAcceleration: "prefer-software" },
  { codec: "avc1.4d001f", hardwareAcceleration: "prefer-software" },
  { codec: "avc1.42001f", hardwareAcceleration: "no-preference" },
  { codec: "avc1.42E01F", hardwareAcceleration: "no-preference" }
];

function yieldToUi() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timeout`)), ms))
  ]);
}

export async function findSupportedMp4Config() {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    return null;
  }
  for (const cand of MP4_CANDIDATES) {
    const cfg = {
      codec: cand.codec,
      width: MP4_SIZE,
      height: MP4_SIZE,
      bitrate: 2_600_000,
      framerate: MP4_FPS,
      hardwareAcceleration: cand.hardwareAcceleration,
      avc: { format: "avc" }
    };
    try {
      const res = await withTimeout(VideoEncoder.isConfigSupported(cfg), 1500, "isConfigSupported");
      if (res && res.supported) {
        return cfg;
      }
    } catch (_err) {
      // Try next candidate
    }
  }
  return null;
}

export async function exportMp4({
  particles,
  snowflakes,
  namePlan,
  onProgress
}) {
  if (typeof window !== "undefined" && window.__FORCE_ENCODER_FAIL__ === "mp4") {
    throw new Error("Simulated MP4 encoder failure");
  }

  const config = await findSupportedMp4Config();
  if (!config) {
    throw new Error("此瀏覽器目前不支援離線 H.264 VideoEncoder 編碼。");
  }

  const bgCanvas = document.createElement("canvas");
  bgCanvas.width = MP4_SIZE;
  bgCanvas.height = MP4_SIZE;
  drawStaticBackground(bgCanvas.getContext("2d", { alpha: false }), MP4_SIZE);

  const frameCanvas = document.createElement("canvas");
  frameCanvas.width = MP4_SIZE;
  frameCanvas.height = MP4_SIZE;
  const fctx = frameCanvas.getContext("2d", { alpha: false });

  const samples = [];
  let avcC = null;
  let encoderError = null;

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (!avcC && meta && meta.decoderConfig && meta.decoderConfig.description) {
        const desc = meta.decoderConfig.description;
        avcC = desc instanceof ArrayBuffer
          ? new Uint8Array(desc)
          : new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({
        data,
        isKey: chunk.type === "key"
      });
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    }
  });

  encoder.configure(config);

  const frameDurationUs = Math.round(1_000_000 / MP4_FPS);
  try {
    for (let i = 0; i < MP4_FRAMES; i++) {
      if (encoderError) throw encoderError;
      if (typeof window !== "undefined" && window.__FORCE_ENCODER_FAIL__ === "mp4_mid" && i === 12) {
        throw new Error("Simulated mid-stream MP4 failure");
      }

      const timeSec = i / MP4_FPS;
      renderSceneAt({
        ctx: fctx,
        bgCanvas,
        size: MP4_SIZE,
        timeSec,
        mode: "mp4",
        particles,
        snowflakes,
        namePlan
      });

      const vf = new VideoFrame(frameCanvas, {
        timestamp: Math.round((i * 1_000_000) / MP4_FPS),
        duration: frameDurationUs
      });
      encoder.encode(vf, { keyFrame: i % MP4_FPS === 0 });
      vf.close();

      if (onProgress) onProgress((i + 1) / MP4_FRAMES);
      if (i % 4 === 3) await yieldToUi();
    }

    await encoder.flush();
    if (encoderError) throw encoderError;
  } finally {
    try {
      if (encoder.state !== "closed") encoder.close();
    } catch (_e) {
      // ignore close error on abort
    }
  }

  const mp4Bytes = muxH264ToMp4({
    width: MP4_SIZE,
    height: MP4_SIZE,
    fps: MP4_FPS,
    avcC,
    samples,
    audioTrack: buildAudioTrackFromSpec(CHRISTMAS_AUDIO_SPEC)
  });

  return {
    bytes: mp4Bytes,
    blob: new Blob([mp4Bytes], { type: "video/mp4" }),
    width: MP4_SIZE,
    height: MP4_SIZE,
    fps: MP4_FPS,
    frameCount: MP4_FRAMES
  };
}

export async function exportGif({
  particles,
  snowflakes,
  namePlan,
  onProgress
}) {
  if (typeof window !== "undefined" && window.__FORCE_ENCODER_FAIL__ === "gif") {
    throw new Error("Simulated GIF encoder failure");
  }

  const bgCanvas = document.createElement("canvas");
  bgCanvas.width = GIF_SIZE;
  bgCanvas.height = GIF_SIZE;
  drawStaticBackground(bgCanvas.getContext("2d", { alpha: false }), GIF_SIZE);

  const frameCanvas = document.createElement("canvas");
  frameCanvas.width = GIF_SIZE;
  frameCanvas.height = GIF_SIZE;
  const fctx = frameCanvas.getContext("2d", { willReadFrequently: true, alpha: false });

  const gif = createGifEncoder({
    width: GIF_SIZE,
    height: GIF_SIZE,
    delayMs: 50
  });

  for (let i = 0; i < GIF_FRAMES; i++) {
    if (typeof window !== "undefined" && window.__FORCE_ENCODER_FAIL__ === "gif_mid" && i === 12) {
      throw new Error("Simulated mid-stream GIF failure");
    }

    const timeSec = i / GIF_FPS;
    renderSceneAt({
      ctx: fctx,
      bgCanvas,
      size: GIF_SIZE,
      timeSec,
      mode: "gif",
      particles,
      snowflakes,
      namePlan
    });

    const rgba = fctx.getImageData(0, 0, GIF_SIZE, GIF_SIZE).data;
    gif.addFrame(rgba);

    if (onProgress) onProgress((i + 1) / GIF_FRAMES);
    if (i % 3 === 2) await yieldToUi();
  }

  const gifBytes = gif.finish();
  return {
    bytes: gifBytes,
    blob: new Blob([gifBytes], { type: "image/gif" }),
    width: GIF_SIZE,
    height: GIF_SIZE,
    fps: GIF_FPS,
    frameCount: GIF_FRAMES
  };
}
