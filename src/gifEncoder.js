// Pure-JS GIF89a encoder with a stable 256-color Global Color Table,
// NETSCAPE2.0 infinite looping, 50 ms frame timing, and dirty-rect optimization.

function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function addRamp(palette, colors, steps) {
  for (let s = 0; s < steps; s++) {
    const t = steps === 1 ? 0 : s / (steps - 1);
    const scaled = t * (colors.length - 1);
    const idx = Math.min(colors.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    const c0 = colors[idx];
    const c1 = colors[idx + 1];
    palette.push([
      lerp(c0[0], c1[0], frac),
      lerp(c0[1], c1[1], frac),
      lerp(c0[2], c1[2], frac)
    ]);
  }
}

export function buildChristmasPalette() {
  const pal = [];

  // Exact key scene colors first (16)
  pal.push(
    [3, 8, 20],     // sky top
    [9, 21, 48],    // sky mid
    [17, 36, 74],   // sky lower
    [22, 45, 89],   // sky horizon
    [9, 24, 46],    // forest back
    [13, 34, 63],   // forest front
    [255, 209, 102],// gold main
    [255, 243, 196],// gold highlight
    [255, 247, 230],// ivory greeting
    [255, 59, 92],  // red ornament
    [114, 239, 221],// ice ornament
    [255, 255, 255],// pure white snow
    [232, 244, 255],// snow tint
    [148, 96, 56],  // trunk main
    [38, 90, 145],  // aurora glow
    [28, 176, 92]   // bright pine
  );

  // Sky & night-blue ramp (32)
  addRamp(pal, [[3, 8, 20], [9, 21, 48], [17, 36, 74], [38, 90, 145], [140, 180, 225]], 32);
  // Evergreen pine ramp (28)
  addRamp(pal, [[7, 22, 26], [14, 78, 32], [28, 145, 62], [48, 212, 108], [140, 245, 175]], 28);
  // Gold & warm amber ramp (28)
  addRamp(pal, [[34, 34, 48], [130, 102, 34], [214, 168, 62], [255, 209, 102], [255, 246, 204]], 28);
  // Ivory / snow / moonlit ground ramp (20)
  addRamp(pal, [[100, 136, 176], [183, 212, 242], [217, 236, 255], [255, 247, 230], [255, 255, 255]], 20);
  // Crimson ornament ramp (16)
  addRamp(pal, [[32, 14, 32], [140, 28, 52], [255, 59, 92], [255, 160, 176]], 16);
  // Ice ornament ramp (16)
  addRamp(pal, [[16, 40, 58], [46, 140, 152], [114, 239, 221], [210, 252, 246]], 16);
  // Trunk brown ramp (10)
  addRamp(pal, [[46, 28, 22], [105, 66, 38], [168, 114, 68]], 10);

  // Fill remaining up to 256 with a compact 5x6x3 perceptual cube (90 colors)
  const rVals = [0, 64, 128, 192, 255];
  const gVals = [0, 51, 102, 153, 204, 255];
  const bVals = [16, 128, 240];
  for (let r = 0; r < rVals.length && pal.length < 256; r++) {
    for (let g = 0; g < gVals.length && pal.length < 256; g++) {
      for (let b = 0; b < bVals.length && pal.length < 256; b++) {
        pal.push([rVals[r], gVals[g], bVals[b]]);
      }
    }
  }
  while (pal.length < 256) pal.push([0, 0, 0]);
  return pal.slice(0, 256);
}

function buildRgbLut(palette) {
  // 5-bit per channel LUT: 32 * 32 * 32 = 32768 entries
  const lut = new Uint8Array(32768);
  for (let r5 = 0; r5 < 32; r5++) {
    const r = (r5 << 3) | (r5 >> 2);
    for (let g5 = 0; g5 < 32; g5++) {
      const g = (g5 << 3) | (g5 >> 2);
      for (let b5 = 0; b5 < 32; b5++) {
        const b = (b5 << 3) | (b5 >> 2);
        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i < 256; i++) {
          const p = palette[i];
          const dr = r - p[0];
          const dg = g - p[1];
          const db = b - p[2];
          // Weighted perceptual distance
          const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
          if (d < bestDist) {
            bestDist = d;
            best = i;
            if (d === 0) break;
          }
        }
        lut[(r5 << 10) | (g5 << 5) | b5] = best;
      }
    }
  }
  return lut;
}

function quantizeFrameRgba(rgba, width, height, lut, outIndices) {
  const total = width * height;
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    outIndices[i] = lut[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)];
  }
}

function lzwEncode(indices, minCodeSize = 8) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const bytes = [];

  let curByte = 0;
  let curBits = 0;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  function emit(code) {
    curByte |= (code << curBits);
    curBits += codeSize;
    while (curBits >= 8) {
      bytes.push(curByte & 0xff);
      curByte >>>= 8;
      curBits -= 8;
    }
  }

  // Flat hash-free or Int32 dictionary: use Int32Array keyed by (prefix << 8) | suffix via open addressing
  const HASH_SIZE = 8192;
  const keys = new Int32Array(HASH_SIZE);
  const vals = new Int16Array(HASH_SIZE);

  function resetDict() {
    keys.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  }

  emit(clearCode);
  resetDict();

  if (indices.length === 0) {
    emit(eoiCode);
    if (curBits > 0) bytes.push(curByte & 0xff);
    return bytes;
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const ch = indices[i];
    const key = (prefix << 8) | ch;
    let slot = ((key * 2654435761) >>> 19) & (HASH_SIZE - 1);
    let found = -1;
    while (keys[slot] !== -1) {
      if (keys[slot] === key) {
        found = vals[slot];
        break;
      }
      slot = (slot + 1) & (HASH_SIZE - 1);
    }

    if (found !== -1) {
      prefix = found;
    } else {
      emit(prefix);
      if (nextCode < 4096) {
        keys[slot] = key;
        vals[slot] = nextCode++;
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emit(clearCode);
        resetDict();
      }
      prefix = ch;
    }
  }

  emit(prefix);
  emit(eoiCode);
  if (curBits > 0) bytes.push(curByte & 0xff);
  return bytes;
}

function writeSubBlocks(out, data) {
  let off = 0;
  while (off < data.length) {
    const chunk = Math.min(255, data.length - off);
    out.push(chunk);
    for (let i = 0; i < chunk; i++) out.push(data[off + i]);
    off += chunk;
  }
  out.push(0); // block terminator
}

export function createGifEncoder({ width, height, delayMs = 50 }) {
  const palette = buildChristmasPalette();
  const lut = buildRgbLut(palette);
  const delayCs = Math.max(1, Math.round(delayMs / 10)); // GIF uses 1/100s units
  const chunks = [];

  // Header + Logical Screen Descriptor
  const header = [
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    width & 0xff, (width >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
    0xf7, // GCT=1, 8-bit color res, unsorted, 256 colors
    0x00, // bg index
    0x00  // aspect ratio
  ];
  for (let i = 0; i < 256; i++) {
    header.push(palette[i][0], palette[i][1], palette[i][2]);
  }
  // NETSCAPE2.0 infinite loop application extension
  header.push(
    0x21, 0xff, 0x0b,
    0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    0x03, 0x01, 0x00, 0x00, 0x00
  );
  chunks.push(new Uint8Array(header));

  const curIdx = new Uint8Array(width * height);
  let prevIdx = null;

  return {
    addFrame(rgba) {
      quantizeFrameRgba(rgba, width, height, lut, curIdx);

      // Compute dirty bounding box against previous frame (leave-in-place disposal)
      let minX = 0;
      let minY = 0;
      let maxX = width - 1;
      let maxY = height - 1;

      if (prevIdx !== null) {
        minX = width;
        minY = height;
        maxX = -1;
        maxY = -1;
        for (let y = 0; y < height; y++) {
          const row = y * width;
          for (let x = 0; x < width; x++) {
            if (curIdx[row + x] !== prevIdx[row + x]) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX < minX) {
          minX = 0; minY = 0; maxX = 0; maxY = 0;
        }
      } else {
        prevIdx = new Uint8Array(width * height);
      }

      const rw = maxX - minX + 1;
      const rh = maxY - minY + 1;
      const subIndices = new Uint8Array(rw * rh);
      for (let y = 0; y < rh; y++) {
        const srcStart = (minY + y) * width + minX;
        subIndices.set(curIdx.subarray(srcStart, srcStart + rw), y * rw);
      }
      prevIdx.set(curIdx);

      const frameOut = [
        // Graphic Control Extension: disposal=1 (do not dispose), no transparency
        0x21, 0xf9, 0x04, 0x04,
        delayCs & 0xff, (delayCs >> 8) & 0xff,
        0x00, 0x00,
        // Image Descriptor
        0x2c,
        minX & 0xff, (minX >> 8) & 0xff,
        minY & 0xff, (minY >> 8) & 0xff,
        rw & 0xff, (rw >> 8) & 0xff,
        rh & 0xff, (rh >> 8) & 0xff,
        0x00, // local color table = 0
        0x08  // LZW minimum code size = 8
      ];
      const lzw = lzwEncode(subIndices, 8);
      writeSubBlocks(frameOut, lzw);
      chunks.push(new Uint8Array(frameOut));
    },
    finish() {
      chunks.push(new Uint8Array([0x3b])); // GIF trailer
      let total = 0;
      for (const c of chunks) total += c.length;
      const result = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) {
        result.set(c, off);
        off += c.length;
      }
      return result;
    }
  };
}
