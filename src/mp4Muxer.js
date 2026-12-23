// Pure-JS ISO Base Media File Format (MP4) muxer for H.264 (avc1) + optional AAC (mp4a)
// Produces faststart MP4 with an edit list to trim the AAC encoder's priming.

function u32(val) {
  return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
}

function u16(val) {
  return [(val >>> 8) & 0xff, val & 0xff];
}

function ascii(str) {
  const out = new Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function box(type, ...parts) {
  let payloadLen = 0;
  for (const p of parts) payloadLen += p.length;
  const out = new Uint8Array(8 + payloadLen);
  const total = out.length;
  out[0] = (total >>> 24) & 0xff;
  out[1] = (total >>> 16) & 0xff;
  out[2] = (total >>> 8) & 0xff;
  out[3] = total & 0xff;
  out[4] = type.charCodeAt(0);
  out[5] = type.charCodeAt(1);
  out[6] = type.charCodeAt(2);
  out[7] = type.charCodeAt(3);
  let off = 8;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function fullBox(type, version, flags, ...parts) {
  const header = new Uint8Array([
    version & 0xff,
    (flags >>> 16) & 0xff,
    (flags >>> 8) & 0xff,
    flags & 0xff
  ]);
  return box(type, header, ...parts);
}

const IDENTITY_MATRIX = new Uint8Array([
  ...u32(0x00010000), 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, ...u32(0x00010000), 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, ...u32(0x40000000)
]);

export function decodeBase64Bytes(b64) {
  if (typeof atob === "function") {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, "base64"));
}

export function buildAudioTrackFromSpec(spec) {
  return {
    sampleRate: spec.sampleRate,
    channels: spec.channels,
    frameSamples: spec.frameSamples,
    trimStartSamples: spec.trimStartSamples,
    durationSamples: spec.durationSamples,
    esdsPayload: decodeBase64Bytes(spec.esdsBase64),
    frameSizes: spec.frameSizes,
    aacData: decodeBase64Bytes(spec.aacDataBase64)
  };
}

export function muxH264ToMp4({
  width,
  height,
  fps = 24,
  avcC,
  samples,
  audioTrack = null
}) {
  if (!avcC || avcC.length < 7) {
    throw new Error("Missing valid H.264 avcC decoder configuration");
  }
  if (!samples || samples.length === 0) {
    throw new Error("No video samples provided to MP4 muxer");
  }

  const timescale = fps * 1000;
  const sampleDelta = 1000;
  const totalDuration = samples.length * sampleDelta;
  const hasAudio = Boolean(audioTrack && audioTrack.aacData && audioTrack.frameSizes && audioTrack.frameSizes.length > 0);

  const ftyp = box(
    "ftyp",
    new Uint8Array(ascii("isom")),
    new Uint8Array(u32(0x200)),
    new Uint8Array(ascii("isomiso2avc1mp41"))
  );

  // mvhd
  const mvhd = fullBox(
    "mvhd",
    0,
    0,
    new Uint8Array([
      ...u32(0), ...u32(0),
      ...u32(timescale),
      ...u32(totalDuration),
      ...u32(0x00010000),
      ...u16(0x0100),
      0, 0,
      0, 0, 0, 0, 0, 0, 0, 0
    ]),
    IDENTITY_MATRIX,
    new Uint8Array(24),
    new Uint8Array(u32(hasAudio ? 3 : 2))
  );

  // Video track
  const tkhdVideo = fullBox(
    "tkhd",
    0,
    3,
    new Uint8Array([
      ...u32(0), ...u32(0),
      ...u32(1),
      ...u32(0),
      ...u32(totalDuration),
      0, 0, 0, 0, 0, 0, 0, 0,
      ...u16(0), ...u16(0),
      ...u16(0), ...u16(0)
    ]),
    IDENTITY_MATRIX,
    new Uint8Array([...u32(width << 16), ...u32(height << 16)])
  );

  const mdhdVideo = fullBox(
    "mdhd",
    0,
    0,
    new Uint8Array([
      ...u32(0), ...u32(0),
      ...u32(timescale),
      ...u32(totalDuration),
      ...u16(0x55c4),
      ...u16(0)
    ])
  );

  const hdlrVideo = fullBox(
    "hdlr",
    0,
    0,
    new Uint8Array([
      ...u32(0),
      ...ascii("vide"),
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      ...ascii("VideoHandler\0")
    ])
  );

  const vmhd = fullBox("vmhd", 0, 1, new Uint8Array(8));
  const urlBox = fullBox("url ", 0, 1);
  const dref = fullBox("dref", 0, 0, new Uint8Array(u32(1)), urlBox);
  const dinf = box("dinf", dref);

  const compressorName = new Uint8Array(32);
  const avcCBox = box("avcC", avcC instanceof Uint8Array ? avcC : new Uint8Array(avcC));
  const avc1 = box(
    "avc1",
    new Uint8Array([
      0, 0, 0, 0, 0, 0,
      ...u16(1),
      0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      ...u16(width),
      ...u16(height),
      ...u32(0x00480000),
      ...u32(0x00480000),
      ...u32(0),
      ...u16(1)
    ]),
    compressorName,
    new Uint8Array([...u16(0x0018), ...u16(0xffff)]),
    avcCBox
  );

  const stsdVideo = fullBox("stsd", 0, 0, new Uint8Array(u32(1)), avc1);
  const sttsVideo = fullBox("stts", 0, 0, new Uint8Array([...u32(1), ...u32(samples.length), ...u32(sampleDelta)]));

  const syncIndices = [];
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].isKey) syncIndices.push(i + 1);
  }
  if (syncIndices.length === 0) syncIndices.push(1);
  const stssBytes = new Uint8Array(4 + syncIndices.length * 4);
  stssBytes.set(u32(syncIndices.length), 0);
  for (let i = 0; i < syncIndices.length; i++) {
    stssBytes.set(u32(syncIndices[i]), 4 + i * 4);
  }
  const stssVideo = fullBox("stss", 0, 0, stssBytes);

  const stscVideo = fullBox("stsc", 0, 0, new Uint8Array([...u32(1), ...u32(1), ...u32(samples.length), ...u32(1)]));

  const stszVideoBytes = new Uint8Array(8 + samples.length * 4);
  stszVideoBytes.set(u32(0), 0);
  stszVideoBytes.set(u32(samples.length), 4);
  let totalVideoBytes = 0;
  for (let i = 0; i < samples.length; i++) {
    const len = samples[i].data.byteLength;
    stszVideoBytes.set(u32(len), 8 + i * 4);
    totalVideoBytes += len;
  }
  const stszVideo = fullBox("stsz", 0, 0, stszVideoBytes);

  // Audio track builders (if present)
  let buildAudioTrak = null;
  let totalAudioBytes = 0;
  if (hasAudio) {
    totalAudioBytes = audioTrack.aacData.byteLength;
    const aSampleCount = audioTrack.frameSizes.length;
    const aMediaDuration = aSampleCount * audioTrack.frameSamples;

    const tkhdAudio = fullBox(
      "tkhd",
      0,
      3,
      new Uint8Array([
        ...u32(0), ...u32(0),
        ...u32(2),
        ...u32(0),
        ...u32(totalDuration),
        0, 0, 0, 0, 0, 0, 0, 0,
        ...u16(0), ...u16(0),
        ...u16(0x0100), ...u16(0) // volume 1.0
      ]),
      IDENTITY_MATRIX,
      new Uint8Array(8)
    );

    // The edit list trims the AAC priming and caps playback at the video duration.
    const elst = fullBox(
      "elst",
      0,
      0,
      new Uint8Array([
        ...u32(1),
        ...u32(totalDuration),
        ...u32(audioTrack.trimStartSamples >>> 0),
        ...u16(1), ...u16(0)
      ])
    );
    const edtsAudio = box("edts", elst);

    const mdhdAudio = fullBox(
      "mdhd",
      0,
      0,
      new Uint8Array([
        ...u32(0), ...u32(0),
        ...u32(audioTrack.sampleRate),
        ...u32(aMediaDuration),
        ...u16(0x55c4),
        ...u16(0)
      ])
    );

    const hdlrAudio = fullBox(
      "hdlr",
      0,
      0,
      new Uint8Array([
        ...u32(0),
        ...ascii("soun"),
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        ...ascii("SoundHandler\0")
      ])
    );

    const smhd = fullBox("smhd", 0, 0, new Uint8Array(4));
    const esdsBox = box("esds", audioTrack.esdsPayload);
    const mp4a = box(
      "mp4a",
      new Uint8Array([
        0, 0, 0, 0, 0, 0,
        ...u16(1),
        0, 0, 0, 0, 0, 0, 0, 0,
        ...u16(audioTrack.channels),
        ...u16(16),
        0, 0, 0, 0,
        ...u32(audioTrack.sampleRate << 16)
      ]),
      esdsBox
    );
    const stsdAudio = fullBox("stsd", 0, 0, new Uint8Array(u32(1)), mp4a);
    const sttsAudio = fullBox("stts", 0, 0, new Uint8Array([...u32(1), ...u32(aSampleCount), ...u32(audioTrack.frameSamples)]));
    const stscAudio = fullBox("stsc", 0, 0, new Uint8Array([...u32(1), ...u32(1), ...u32(aSampleCount), ...u32(1)]));

    const stszAudioBytes = new Uint8Array(8 + aSampleCount * 4);
    stszAudioBytes.set(u32(0), 0);
    stszAudioBytes.set(u32(aSampleCount), 4);
    for (let i = 0; i < aSampleCount; i++) {
      stszAudioBytes.set(u32(audioTrack.frameSizes[i]), 8 + i * 4);
    }
    const stszAudio = fullBox("stsz", 0, 0, stszAudioBytes);

    buildAudioTrak = (audioChunkOffset) => {
      const stcoAudio = fullBox("stco", 0, 0, new Uint8Array([...u32(1), ...u32(audioChunkOffset)]));
      const stblAudio = box("stbl", stsdAudio, sttsAudio, stscAudio, stszAudio, stcoAudio);
      const minfAudio = box("minf", smhd, dinf, stblAudio);
      const mdiaAudio = box("mdia", mdhdAudio, hdlrAudio, minfAudio);
      return box("trak", tkhdAudio, edtsAudio, mdiaAudio);
    };
  }

  function buildMoov(videoChunkOffset, audioChunkOffset) {
    const stcoVideo = fullBox("stco", 0, 0, new Uint8Array([...u32(1), ...u32(videoChunkOffset)]));
    const stblVideo = box("stbl", stsdVideo, sttsVideo, stssVideo, stscVideo, stszVideo, stcoVideo);
    const minfVideo = box("minf", vmhd, dinf, stblVideo);
    const mdiaVideo = box("mdia", mdhdVideo, hdlrVideo, minfVideo);
    const trakVideo = box("trak", tkhdVideo, mdiaVideo);
    if (buildAudioTrak) {
      return box("moov", mvhd, trakVideo, buildAudioTrak(audioChunkOffset));
    }
    return box("moov", mvhd, trakVideo);
  }

  const dummyMoov = buildMoov(0, 0);
  const videoOffset = ftyp.length + dummyMoov.length + 8;
  const audioOffset = videoOffset + totalVideoBytes;
  const moov = buildMoov(videoOffset, audioOffset);

  const mdat = new Uint8Array(8 + totalVideoBytes + totalAudioBytes);
  mdat.set(u32(mdat.length), 0);
  mdat.set(ascii("mdat"), 4);
  let writeOff = 8;
  for (let i = 0; i < samples.length; i++) {
    const d = samples[i].data;
    mdat.set(d instanceof Uint8Array ? d : new Uint8Array(d), writeOff);
    writeOff += d.byteLength;
  }
  if (hasAudio) {
    mdat.set(audioTrack.aacData, writeOff);
  }

  const out = new Uint8Array(ftyp.length + moov.length + mdat.length);
  out.set(ftyp, 0);
  out.set(moov, ftyp.length);
  out.set(mdat, ftyp.length + moov.length);
  return out;
}
