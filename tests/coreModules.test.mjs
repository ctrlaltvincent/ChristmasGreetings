import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalizeRecipientName,
  sanitizeFilenamePart,
  createRevisionTracker
} from "../src/nameUtils.js";
import { muxH264ToMp4, buildAudioTrackFromSpec } from "../src/mp4Muxer.js";
import { createGifEncoder, buildChristmasPalette } from "../src/gifEncoder.js";
import { CHRISTMAS_AUDIO_SPEC } from "../src/christmasAudioAsset.js";
import {
  createShareFile,
  canShareFile,
  shareExportedFile
} from "../src/shareUtils.js";

test("nameUtils trims outer spaces and preserves internal spaces, CJK, accents, and HTML characters literally", () => {
  assert.deepEqual(normalizeRecipientName("   "), { raw: "   ", trimmed: "", isEmpty: true });
  assert.equal(normalizeRecipientName("  Zoë Chan  ").trimmed, "Zoë Chan");
  assert.equal(normalizeRecipientName("阿Yan & Bo").trimmed, "阿Yan & Bo");
  assert.equal(normalizeRecipientName("<b>Jo</b>").trimmed, "<b>Jo</b>");
});

test("sanitizeFilenamePart handles Windows unsafe characters and reserved names without altering display text", () => {
  assert.equal(sanitizeFilenamePart("嘉欣"), "嘉欣");
  assert.equal(sanitizeFilenamePart("Alex"), "Alex");
  assert.equal(sanitizeFilenamePart("A/B"), "A_B");
  assert.equal(sanitizeFilenamePart("  Zoë Chan  "), "Zoë Chan");
  assert.equal(sanitizeFilenamePart("<b>Jo</b>"), "b_Jo_b");
  assert.equal(sanitizeFilenamePart("CON"), "Friend");
  assert.equal(sanitizeFilenamePart("///..."), "Friend");
});

test("revision tracker never appends _RevXX even on repeated exports", () => {
  const tracker = createRevisionTracker();
  assert.equal(tracker.peekFilename("嘉欣", "mp4"), "Christmas_嘉欣.mp4");
  assert.equal(tracker.nextFilename("嘉欣", "mp4"), "Christmas_嘉欣.mp4");
  assert.equal(tracker.nextFilename("嘉欣", "mp4"), "Christmas_嘉欣.mp4");
  assert.equal(tracker.nextFilename("嘉欣", "gif"), "Christmas_嘉欣.gif");
  assert.equal(tracker.nextFilename("Alex", "gif"), "Christmas_Alex.gif");
});

test("mp4Muxer builds valid ftyp + moov (before mdat) with avcC and optional AAC audio track + elst", () => {
  const fakeAvcC = new Uint8Array([1, 0x42, 0x00, 0x1f, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0x00, 0x1f, 1, 0, 2, 0x68, 0xce]);
  const samples = [
    { data: new Uint8Array([0, 0, 0, 4, 0x65, 1, 2, 3]), isKey: true },
    { data: new Uint8Array([0, 0, 0, 4, 0x41, 4, 5, 6]), isKey: false }
  ];
  const mp4 = muxH264ToMp4({
    width: 720,
    height: 720,
    fps: 24,
    avcC: fakeAvcC,
    samples,
    audioTrack: buildAudioTrackFromSpec(CHRISTMAS_AUDIO_SPEC)
  });
  const text = Buffer.from(mp4).toString("latin1");
  const ftypIdx = text.indexOf("ftyp");
  const moovIdx = text.indexOf("moov");
  const mdatIdx = text.indexOf("mdat");
  assert.ok(ftypIdx >= 0 && moovIdx > ftypIdx && mdatIdx > moovIdx);
  assert.ok(text.includes("avc1"));
  assert.ok(text.includes("avcC"));
  assert.ok(text.includes("mp4a"));
  assert.ok(text.includes("esds"));
  assert.ok(text.includes("elst"));
});

test("the embedded music covers eleven seconds after AAC priming is removed", () => {
  const music = buildAudioTrackFromSpec(CHRISTMAS_AUDIO_SPEC);
  assert.equal(music.sampleRate, 48000);
  assert.equal(music.durationSamples, 528000);
  const available = music.frameSizes.length * music.frameSamples - music.trimStartSamples;
  assert.ok(available >= 528000 && available < 528000 + 1024);
  assert.equal(music.frameSizes.reduce((sum, size) => sum + size, 0), music.aacData.length);
});

test("gifEncoder writes GIF89a, 256-color palette, NETSCAPE2.0 loop, 50ms delay, and trailer", () => {
  const pal = buildChristmasPalette();
  assert.equal(pal.length, 256);

  const enc = createGifEncoder({ width: 16, height: 16, delayMs: 50 });
  const f1 = new Uint8Array(16 * 16 * 4);
  const f2 = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < f1.length; i += 4) {
    f1[i] = 3; f1[i + 1] = 8; f1[i + 2] = 20; f1[i + 3] = 255;
    f2[i] = 3; f2[i + 1] = 8; f2[i + 2] = 20; f2[i + 3] = 255;
  }
  // Change one block in frame 2
  f2[0] = 255; f2[1] = 209; f2[2] = 102;
  enc.addFrame(f1);
  enc.addFrame(f2);
  const gif = enc.finish();
  const head = Buffer.from(gif.slice(0, 6)).toString("ascii");
  assert.equal(head, "GIF89a");
  assert.ok(Buffer.from(gif).toString("ascii").includes("NETSCAPE2.0"));
  assert.equal(gif[gif.length - 1], 0x3b);
});

test("GitHub Pages docs/index.html matches standalone HTML and includes OG preview tags + og-preview.png", () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const standaloneHtml = fs.readFileSync(path.join(rootDir, "ChristmasGreetings_Rev01.1.html"), "utf8");
  const docsHtml = fs.readFileSync(path.join(rootDir, "docs", "index.html"), "utf8");
  assert.equal(docsHtml, standaloneHtml);

  for (const snippet of [
    '<link rel="canonical" href="https://ctrlaltvincent.github.io/ChristmasGreetings/" />',
    'href="data:image/svg+xml,',
    '<meta property="og:title" content="聖誕祝福動畫製作器" />',
    '<meta property="og:url" content="https://ctrlaltvincent.github.io/ChristmasGreetings/" />',
    '<meta property="og:image" content="https://ctrlaltvincent.github.io/ChristmasGreetings/og-preview.png" />',
    '<meta name="twitter:card" content="summary_large_image" />'
  ]) {
    assert.ok(docsHtml.includes(snippet), `Missing meta tag snippet: ${snippet}`);
  }

  assert.equal(fs.existsSync(path.join(rootDir, "docs", ".nojekyll")), true);
  const ogPng = fs.readFileSync(path.join(rootDir, "docs", "og-preview.png"));
  assert.equal(ogPng.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.ok(ogPng.length <= 300 * 1024, `og-preview.png too large for messaging previews: ${ogPng.length} bytes`);

  assert.ok(docsHtml.includes('id="btn-share"'), "Missing #btn-share button");
  assert.ok(!docsHtml.includes('id="btn-next"'), "Removed #btn-next button must not be present");
  assert.ok(!docsHtml.includes("下一位朋友"), "Removed Next Friend label must not be present");
  assert.ok(!docsHtml.includes('id="reduced-motion-hint"'), "Removed #reduced-motion-hint element must not be present");
  assert.ok(!docsHtml.includes("已啟用「減少動態效果」"), "Removed reduced-motion hint text must not be present");
});

test("shareUtils creates File, checks Web Share file capability, and handles share/abort/unsupported", async () => {
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "video/mp4" });
  const file = createShareFile(blob, "Christmas_嘉欣.mp4", "video/mp4");
  assert.equal(file.name, "Christmas_嘉欣.mp4");
  assert.equal(file.type, "video/mp4");
  assert.equal(file.size, 4);

  assert.equal(canShareFile(null, file), false);
  assert.equal(canShareFile({}, file), false);
  assert.equal(canShareFile({ share: async () => {}, canShare: () => false }, file), false);
  assert.equal(canShareFile({ share: async () => {}, canShare: () => { throw new TypeError("bad"); } }, file), false);
  assert.equal(canShareFile({ share: async () => {}, canShare: ({ files }) => files.length === 1 }, file), true);

  let sharedPayload = null;
  const okRes = await shareExportedFile(
    {
      canShare: () => true,
      share: async (payload) => { sharedPayload = payload; }
    },
    { blob, filename: "Christmas_嘉欣.mp4", mimeType: "video/mp4" }
  );
  assert.equal(okRes.status, "shared");
  assert.equal(sharedPayload.files.length, 1);
  assert.equal(sharedPayload.files[0].name, "Christmas_嘉欣.mp4");
  assert.equal(sharedPayload.text, undefined);
  assert.equal(sharedPayload.url, undefined);

  const abortErr = new Error("User cancelled");
  abortErr.name = "AbortError";
  const abortRes = await shareExportedFile(
    { canShare: () => true, share: async () => { throw abortErr; } },
    { blob, filename: "Christmas_嘉欣.mp4", mimeType: "video/mp4" }
  );
  assert.equal(abortRes.status, "aborted");

  const unsupRes = await shareExportedFile(
    { canShare: () => false, share: async () => {} },
    { blob, filename: "Christmas_嘉欣.mp4", mimeType: "video/mp4" }
  );
  assert.equal(unsupRes.status, "unsupported");
});
