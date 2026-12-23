// ASCII tree growth and automatic envelope reveal.
// Shared identically by live preview, 720x720 MP4 exporter, and 480x480 GIF exporter.

export const DURATION_SEC = 11;
export const MP4_SIZE = 720;
export const MP4_FPS = 24;
export const MP4_FRAMES = DURATION_SEC * MP4_FPS;
export const GIF_SIZE = 480;
export const GIF_FPS = 20;
export const GIF_FRAMES = DURATION_SEC * GIF_FPS;
export const STILL_INSPECT_SEC = 9.0;
export const STILL_TREE_SEC = 6.7;

export const MONO_FONT = "'Cascadia Mono', 'Consolas', 'Courier New', monospace";
export const NAME_FONT_FAMILY = "'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', 'Segoe UI', system-ui, sans-serif";
export const GREETING_SCRIPT_FONT = "'Brush Script MT', 'Segoe Script', 'Lucida Handwriting', 'Gabriola', cursive";

// Safe margins & layout ratios
const TREE_TOP_RATIO = 0.089;
const TREE_HEIGHT_RATIO = 0.80;
const MIN_NAME_FONT_CANONICAL = 72;

// Dense 4-tier bough geometry adapted from ChristmasTree_Rev00
const BOUGHS = [
  { id: 0, yTop: 0.095, h: 0.220, r: 0.145, rows: 12 },
  { id: 1, yTop: 0.195, h: 0.280, r: 0.225, rows: 15 },
  { id: 2, yTop: 0.320, h: 0.320, r: 0.305, rows: 17 },
  { id: 3, yTop: 0.455, h: 0.365, r: 0.388, rows: 19 }
];

const GREENS_RGB = [
  [8, 85, 79],
  [8, 115, 92],
  [7, 146, 104],
  [16, 175, 117],
  [37, 202, 131],
  [78, 227, 155],
  [136, 248, 180],
  [180, 255, 218]
];

const ORNAMENT_COLORS = [
  { rgb: [255, 71, 95], hex: "#ff475f", glow: "rgba(255, 71, 95, 0.58)" },
  { rgb: [255, 172, 56], hex: "#ffac38", glow: "rgba(255, 172, 56, 0.58)" },
  { rgb: [255, 81, 102], hex: "#ff5166", glow: "rgba(255, 81, 102, 0.58)" },
  { rgb: [95, 202, 255], hex: "#5fcaff", glow: "rgba(95, 202, 255, 0.58)" },
  { rgb: [255, 114, 140], hex: "#ff728c", glow: "rgba(255, 114, 140, 0.58)" }
];

export function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function computeRotationAngle(timeSec) {
  return 0.6 + timeSec * 14 * Math.PI / 180;
}

export function computePhaseWeights(timeSec, mode = "mp4") {
  const t = clamp(timeSec, 0, DURATION_SEC);
  let phase = "snow";
  if (t >= 8.2) phase = "greeting";
  else if (t >= 7.35) phase = "open";
  else if (t >= 6.8) phase = "envelope";
  else if (t >= 5.7) phase = "gifts";
  else if (t >= 3.9) phase = "decorations";
  else if (t >= 0.4) phase = "growth";

  return {
    phase,
    sceneAlpha: mode === "gif" ? 1 - smoothstep(10.6, DURATION_SEC, t) : 1,
    envelope: clamp((t - 6.8) / (7.35 - 6.8), 0, 1),
    flap: smoothstep(7.35, 7.72, t),
    card: smoothstep(7.51, 8.12, t),
    nameAlpha: smoothstep(7.73, 7.97, t),
    greetingAlpha: smoothstep(7.97, 8.2, t)
  };
}

function boughEdgeOffset(a, t) {
  return t * t * (0.014 * Math.cos(9 * a) + 0.007 * Math.sin(15 * a) + 0.005 * Math.cos(5 * a));
}

export function buildTreeParticles() {
  const rng = createRng(20261221);
  const points = [];
  let idCounter = 0;
  const needleChars = "\\/Y^+*x#";

  // 1. Trunk (vertical '||||||' column inspired by ChristmasTree_Rev00)
  for (let row = 0; row < 6; row++) {
    const y = 0.838 + row * 0.021;
    const count = 6;
    for (let i = 0; i < count; i++) {
      const r = 0.028;
      const theta = (i / count) * Math.PI * 2 + row * 0.15;
      points.push({
        id: idCounter++,
        kind: "trunk",
        y,
        r,
        theta,
        ch: "|",
        tierR: r,
        shade: rng(),
        rowMod: row % 2
      });
    }
  }

  // 2. Dense 4-tier scalloped pine branches
  BOUGHS.forEach((b) => {
    for (let i = 1; i <= b.rows; i++) {
      const t = i / b.rows;
      const rad = b.r * Math.pow(t, 1.16);
      const n = Math.max(7, Math.round((Math.PI * 2 * rad) / 0.019));

      for (let j = 0; j < n; j++) {
        const a = (Math.PI * 2 * j) / n;
        const theta = a + b.id * 2.34;
        const hash = Math.sin(j * 31 + i * 13 + b.id) * 0.5 + 0.5;
        const wave = Math.sin(9 * a + 2 * t);
        const y = b.yTop + b.h * t + boughEdgeOffset(a, t);

        const ch = i === b.rows
          ? (hash < 0.25 ? "*" : "v")
          : needleChars[Math.floor(hash * 7.99)];

        points.push({
          id: idCounter++,
          kind: "branch",
          y,
          r: rad,
          theta,
          ch,
          tierR: Math.max(0.02, rad),
          tNorm: t,
          wave,
          hash,
          backSkip: j % 2 === 1,
          shade: rng()
        });
      }
    }

    // 3. Hanging warm-gold string lights draped along each tier
    const lightCount = Math.round((Math.PI * 2 * b.r * 0.78) / 0.017);
    for (let j = 0; j < lightCount; j++) {
      const a = (j * Math.PI * 2) / lightCount;
      const theta = a + b.id * 2.34;
      const t = 0.74 + 0.098 * Math.cos((b.id + 3) * a + 0.5);
      const rad = b.r * Math.pow(t, 1.16) * 1.015;
      const y = b.yTop + b.h * t + boughEdgeOffset(a, t);

      points.push({
        id: idCounter++,
        kind: "light",
        y,
        r: rad,
        theta,
        ch: j % 3 === 0 ? "*" : "o",
        tierR: rad,
        isStarLight: j % 3 === 0,
        phase: j * 1.2,
        cycles: 2 + (j % 3),
        shade: rng()
      });
    }

    // 4. Larger glowing ornaments on each tier
    const ballCount = 6 + b.id * 4;
    for (let j = 0; j < ballCount; j++) {
      const a = (Math.PI * 2 * j) / ballCount + 0.23;
      const theta = a + b.id * 2.34;
      const t = 0.74 + 0.098 * Math.cos((b.id + 3) * a + 0.5) + (j % 2 ? 0.136 : -0.164);
      const rad = b.r * Math.pow(t, 1.16) * 1.03;
      const y = b.yTop + b.h * t + boughEdgeOffset(a, t);
      const colorObj = ORNAMENT_COLORS[(j + b.id * 2) % ORNAMENT_COLORS.length];

      points.push({
        id: idCounter++,
        kind: "ornament",
        y,
        r: rad,
        theta,
        ch: "@",
        tierR: rad,
        color: colorObj,
        shade: rng()
      });
    }
  });

  // A gold ribbon wraps the scalloped branch outline.
  const garlandPoints = 210;
  for (let i = 0; i < garlandPoints; i++) {
    const t = i / (garlandPoints - 1);
    const theta = t * Math.PI * 6.6;
    const y = 0.245 + t * 0.50 + 0.014 * Math.sin(theta * 1.5);
    let r = 0;
    for (const b of BOUGHS) {
      const height = (y - b.yTop) / b.h;
      if (height > 0 && height < 1) r = Math.max(r, b.r * Math.pow(height, 1.16));
    }
    points.push({
      kind: "garland", y, r: r + 0.017, theta,
      ch: i % 4 === 0 ? "*" : "+",
      appearsAt: 3.9 + t * 0.72
    });
  }

  for (const particle of points) {
    const up = 1 - clamp((particle.y - 0.12) / 0.72, 0, 1);
    if (particle.kind === "branch") particle.appearsAt = 0.4 + 3.2 * up + 0.09 * particle.hash;
    if (particle.kind === "trunk") particle.appearsAt = 0.07 + (0.95 - particle.y) * 2.3;
    if (particle.kind === "light") particle.appearsAt = 5.6 + 0.66 * up;
    if (particle.kind === "ornament") particle.appearsAt = 4.72 + 0.74 * particle.shade;
  }

  return points;
}

export function buildSnowflakes() {
  const rng = createRng(994411);
  const glyphs = ["*", "·", "+", "•", "❄"];
  const flakes = [];
  for (let i = 0; i < 88; i++) {
    flakes.push({
      x0: rng(),
      y0: rng(),
      cyclesY: rng() < 0.65 ? 1 : 2,
      cyclesX: rng() < 0.35 ? -1 : rng() < 0.7 ? 0 : 1,
      swayAmp: 0.006 + rng() * 0.012,
      swayCycles: 1 + (i % 2),
      phase: rng() * Math.PI * 2,
      sizeRatio: (8.5 + rng() * 7.5) / 720,
      alpha: 0.22 + rng() * 0.45,
      glyph: glyphs[Math.floor(rng() * (i % 7 === 0 ? 5 : 4))]
    });
  }
  return flakes;
}

export function projectTreePoint(p, angle, size) {
  const theta = p.theta + angle;
  const sinB = Math.sin(theta);
  const depthNorm = Math.cos(theta);
  const depth = depthNorm * p.r;
  const perspective = 1 / (1 - depth * 0.29);
  const localY = p.y - 0.48;
  const sx = size * (0.5 + 0.89 * TREE_HEIGHT_RATIO * sinB * p.r * perspective);
  const sy = size * (TREE_TOP_RATIO + TREE_HEIGHT_RATIO *
    (0.48 + (localY + depth * 0.08) * perspective));
  return { sx, sy, z3: depth, depthNorm, sinB };
}

function getTreePointStyle(p, depthNorm, sinB, timeSec, canonicalFontPx) {
  if (p.kind === "garland") {
    return {
      r: 245, g: 195, b: 104, alpha: 0.82, fontPx: canonicalFontPx,
      visible: depthNorm > 0.04
    };
  }
  if (p.kind === "trunk") {
    const rgb = p.rowMod ? [182, 128, 81] : [216, 169, 100];
    return {
      r: rgb[0], g: rgb[1], b: rgb[2], alpha: 0.92,
      fontPx: canonicalFontPx * 1.05,
      bold: true,
      visible: true
    };
  }
  if (p.kind === "branch") {
    // Back-culling matches ChristmasTree_Rev00 for crisp front branches
    if (depthNorm < -0.12 || (depthNorm < 0.48 && p.backSkip)) {
      return { r: 16, g: 140, b: 96, alpha: 0, fontPx: canonicalFontPx, bold: true, visible: false };
    }
    const directional = 2.5 * Math.max(0, depthNorm * 0.57 - sinB * 0.82);
    const light = 0.85 + 1.6 * p.tNorm + p.wave + 1.8 * p.hash + directional;
    const idx = clamp(Math.floor(light), 0, 7);
    const rgb = GREENS_RGB[idx];
    const alpha = clamp(0.68 + depthNorm * 0.32, 0.35, 1.0);
    return {
      r: rgb[0], g: rgb[1], b: rgb[2], alpha,
      fontPx: canonicalFontPx,
      bold: true,
      visible: true
    };
  }
  if (p.kind === "light") {
    if (depthNorm < 0) {
      return { r: 255, g: 218, b: 101, alpha: 0, fontPx: canonicalFontPx, bold: true, visible: false };
    }
    const fire = 0.78 + 0.22 * Math.sin((timeSec / DURATION_SEC) * Math.PI * 2 * p.cycles + p.phase);
    const rgb = p.isStarLight ? [255, 250, 196] : [255, 218, 101];
    return {
      r: rgb[0], g: rgb[1], b: rgb[2], alpha: fire,
      fontPx: canonicalFontPx * (p.isStarLight ? 1.24 : 0.96),
      bold: true,
      glow: "rgba(255, 170, 50, 0.52)",
      glowFade: fire,
      visible: true
    };
  }
  // ornament
  if (depthNorm < -0.05) {
    return { r: p.color.rgb[0], g: p.color.rgb[1], b: p.color.rgb[2], alpha: 0, fontPx: canonicalFontPx * 1.4, bold: true, visible: false };
  }
  const edgeFade = clamp((depthNorm + 0.05) / 0.22, 0, 1);
  return {
    r: p.color.rgb[0], g: p.color.rgb[1], b: p.color.rgb[2],
    alpha: 0.45 + 0.55 * edgeFade,
    fontPx: canonicalFontPx * 1.48,
    bold: true,
    glow: p.color.glow,
    glowFade: edgeFade,
    isOrnament: true,
    visible: true
  };
}

export function buildNamePlan(trimmedName, createCanvasFn) {
  if (!trimmedName) return { valid: false, reason: "empty" };

  const ctx = createCanvasFn(1, 1).getContext("2d");
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  for (let fontPx = 108; fontPx >= MIN_NAME_FONT_CANONICAL; fontPx -= 2) {
    ctx.font = `700 ${fontPx}px ${NAME_FONT_FAMILY}`;
    const m = ctx.measureText(trimmedName);
    if (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent <= 0) {
      return { valid: false, reason: "empty" };
    }
    const extent = Math.max(m.width / 2, m.actualBoundingBoxLeft, m.actualBoundingBoxRight);
    if (extent <= 246 && m.actualBoundingBoxAscent + m.actualBoundingBoxDescent <= 114) {
      const font = `700 ${fontPx}px ${NAME_FONT_FAMILY}`;
      const asciiMatrix = buildAsciiGlyphMatrix({
        text: trimmedName,
        font,
        width: 516,
        height: 124,
        cellW: 5.8,
        cellH: 6.8,
        seed: 20261222 + trimmedName.length * 97,
        createCanvasFn
      });
      const scanlineCanvas = buildScanlineTextCanvas({
        text: trimmedName,
        font,
        width: 516,
        height: 124,
        color: "#ffd66b",
        altColor: "#ffe79e",
        createCanvasFn
      });
      return {
        valid: true,
        name: trimmedName,
        fontPx,
        baselineOffset: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
        asciiMatrix,
        scanlineCanvas
      };
    }
  }
  return { valid: false, reason: "too_long" };
}

const ASCII_CORE_GLYPHS = "#=$%@*";
const ASCII_EDGE_GLYPHS = "+*:-.";
const ASCII_SPARK_GLYPHS = "*+#@=%$";
let cachedGreetingMatrices = null;

function buildAsciiGlyphMatrix({
  text,
  font,
  width,
  height,
  cellW,
  cellH,
  letterSpacing = "0px",
  seed = 1337,
  createCanvasFn
}) {
  if (typeof createCanvasFn !== "function") return null;
  const canvas = createCanvasFn(width, height);
  const gctx = canvas && typeof canvas.getContext === "function"
    ? canvas.getContext("2d", { willReadFrequently: true })
    : null;
  if (!gctx || typeof gctx.getImageData !== "function") return null;

  gctx.clearRect(0, 0, width, height);
  gctx.fillStyle = "#ffffff";
  gctx.textAlign = "center";
  gctx.textBaseline = "middle";
  if ("letterSpacing" in gctx) {
    gctx.letterSpacing = letterSpacing;
  }
  gctx.font = font;
  gctx.fillText(text, width / 2, height / 2, width - 8);

  const img = gctx.getImageData(0, 0, width, height).data;
  const cols = Math.floor(width / cellW);
  const rows = Math.floor(height / cellH);
  const cells = [];
  const rng = createRng(seed);

  let minX = Infinity;
  let maxX = -Infinity;

  for (let r = 0; r < rows; r++) {
    const cy = (r + 0.5) * cellH;
    const py0 = Math.max(0, Math.floor(r * cellH));
    const py1 = Math.min(height - 1, Math.floor((r + 1) * cellH) - 1);
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * cellW;
      const px0 = Math.max(0, Math.floor(c * cellW));
      const px1 = Math.min(width - 1, Math.floor((c + 1) * cellW) - 1);

      let sumA = 0;
      let maxA = 0;
      let cnt = 0;
      for (let py = py0; py <= py1; py++) {
        for (let px = px0; px <= px1; px++) {
          const a = img[(py * width + px) * 4 + 3];
          sumA += a;
          if (a > maxA) maxA = a;
          cnt++;
        }
      }
      const avgA = cnt > 0 ? sumA / cnt : 0;
      const score = avgA * 0.65 + maxA * 0.35;
      if (score < 56) continue;

      const isCore = score >= 125;
      const bank = isCore ? ASCII_CORE_GLYPHS : ASCII_EDGE_GLYPHS;
      const ch = bank[Math.floor(rng() * bank.length)];
      const lx = cx - width / 2;
      const ly = cy - height / 2;
      if (lx < minX) minX = lx;
      if (lx > maxX) maxX = lx;
      cells.push({
        lx,
        ly,
        ch,
        isCore,
        alpha: clamp((score - 42) / 155, 0.66, 1),
        jitter: rng()
      });
    }
  }

  const spanX = Math.max(1, maxX - minX);
  for (const cell of cells) {
    cell.nx = (cell.lx - minX) / spanX;
  }
  return { cells, cellW, cellH };
}

function buildScanlineTextCanvas({
  text,
  font,
  width,
  height,
  letterSpacing = "0px",
  color = "#ffd66b",
  altColor = "#ffe79e",
  createCanvasFn
}) {
  if (typeof createCanvasFn !== "function") return null;
  const canvas = createCanvasFn(width, height);
  const gctx = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
  if (!gctx) return null;

  gctx.clearRect(0, 0, width, height);
  gctx.textAlign = "center";
  gctx.textBaseline = "middle";
  if ("letterSpacing" in gctx) {
    gctx.letterSpacing = letterSpacing;
  }
  gctx.font = font;
  const metrics = gctx.measureText(text);
  const halfSpan = Math.min(width / 2 - 4, Math.max(metrics.width / 2, 20));

  // 1. Paint dense horizontal ASCII scanlines ('=' / '-' rows) across the canvas
  if ("letterSpacing" in gctx) {
    gctx.letterSpacing = "0px";
  }
  gctx.textAlign = "left";
  gctx.textBaseline = "middle";
  gctx.font = `700 4.4px ${MONO_FONT}`;
  const rowStep = 2.8;
  const eqRow = "=".repeat(210);
  const dashRow = "-=".repeat(105);

  // Subtle base fill prevents thin anti-aliased strokes from breaking between scanlines
  gctx.fillStyle = color;
  gctx.globalAlpha = 0.24;
  gctx.fillRect(0, 0, width, height);

  let rowIdx = 0;
  for (let y = 1.4; y < height; y += rowStep) {
    gctx.globalAlpha = rowIdx % 2 === 0 ? 0.96 : 0.86;
    gctx.fillStyle = rowIdx % 2 === 0 ? color : altColor;
    gctx.fillRect(0, y - 0.65, width, 1.3);
    gctx.fillText(rowIdx % 3 === 0 ? dashRow : eqRow, 0, y);
    rowIdx++;
  }

  // 2. Mask the scanlines cleanly to the exact glyph silhouette in a single destination-in pass
  gctx.globalCompositeOperation = "destination-in";
  gctx.globalAlpha = 1;
  gctx.fillStyle = "#ffffff";
  gctx.textAlign = "center";
  gctx.textBaseline = "middle";
  if ("letterSpacing" in gctx) {
    gctx.letterSpacing = letterSpacing;
  }
  gctx.font = font;
  gctx.fillText(text, width / 2, height / 2, width - 10);
  gctx.globalCompositeOperation = "source-over";

  return {
    canvas,
    width,
    height,
    minX: -halfSpan,
    maxX: halfSpan
  };
}

function getGreetingAsciiMatrices(ctx) {
  if (cachedGreetingMatrices) return cachedGreetingMatrices;
  const doc = ctx && ctx.canvas && ctx.canvas.ownerDocument
    ? ctx.canvas.ownerDocument
    : (typeof document !== "undefined" ? document : null);
  if (!doc) return null;
  const makeCanvas = (w, h) => {
    const c = doc.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  };
  const greetingFont = `700 72px ${NAME_FONT_FAMILY}`;
  cachedGreetingMatrices = {
    line1Scan: buildScanlineTextCanvas({
      text: "Merry",
      font: greetingFont,
      width: 516,
      height: 92,
      letterSpacing: "2px",
      color: "#e67378",
      altColor: "#f28c90",
      createCanvasFn: makeCanvas
    }),
    line2Scan: buildScanlineTextCanvas({
      text: "Christmas",
      font: greetingFont,
      width: 516,
      height: 92,
      letterSpacing: "2px",
      color: "#e67378",
      altColor: "#f28c90",
      createCanvasFn: makeCanvas
    }),
    line1Spark: buildAsciiGlyphMatrix({
      text: "Merry",
      font: greetingFont,
      width: 516,
      height: 92,
      cellW: 5.8,
      cellH: 6.8,
      letterSpacing: "2px",
      seed: 1225,
      createCanvasFn: makeCanvas
    }),
    line2Spark: buildAsciiGlyphMatrix({
      text: "Christmas",
      font: greetingFont,
      width: 516,
      height: 92,
      cellW: 5.8,
      cellH: 6.8,
      letterSpacing: "2px",
      seed: 1226,
      createCanvasFn: makeCanvas
    })
  };
  return cachedGreetingMatrices;
}

export function drawStaticBackground(ctx, size) {
  ctx.clearRect(0, 0, size, size);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, size);
  skyGrad.addColorStop(0, "#040814");
  skyGrad.addColorStop(0.35, "#09162b");
  skyGrad.addColorStop(0.7, "#10213b");
  skyGrad.addColorStop(1, "#0c172b");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, size, size);

  const glowGrad = ctx.createRadialGradient(
    size * 0.5, size * 0.44, size * 0.02,
    size * 0.5, size * 0.44, size * 0.55
  );
  glowGrad.addColorStop(0, "rgba(0, 119, 131, 0.25)");
  glowGrad.addColorStop(1, "rgba(3, 8, 20, 0)");
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, size, size);

  const rng = createRng(77331);
  const starCount = 100;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < starCount; i++) {
    const sx = rng() * size;
    const sy = rng() * (size * 0.80);
    const pick = rng();
    const ch = pick < 0.65 ? "." : pick < 0.9 ? "*" : "+";
    const fontPx = Math.max(8, Math.round((pick < 0.65 ? 10 : 12) * (size / 720)));
    const inTextBand = sy > size * 0.28 && sy < size * 0.84 && sx > size * 0.12 && sx < size * 0.88;
    const alpha = (0.18 + rng() * 0.44) * (inTextBand ? 0.35 : 1);
    ctx.font = `${fontPx}px ${MONO_FONT}`;
    ctx.fillStyle = pick > 0.8 ? `rgba(255, 232, 168, ${alpha})` : `rgba(208, 229, 255, ${alpha})`;
    ctx.fillText(ch, sx, sy);
  }

  // Keep the winter landscape low behind the tree.
  const groundY = size * 0.885;
  const forestLayers = [
    { baseOffset: -size * 0.008, minH: size * 0.026, maxH: size * 0.052, step: size * 0.036, color: "#09182e", seed: 101 },
    { baseOffset: 0, minH: size * 0.018, maxH: size * 0.040, step: size * 0.028, color: "#0d223f", seed: 202 }
  ];
  forestLayers.forEach((layer) => {
    const fRng = createRng(layer.seed);
    const baseY = groundY + layer.baseOffset;
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.lineTo(0, baseY);
    for (let x = 0; x <= size + layer.step; x += layer.step) {
      const treeH = layer.minH + fRng() * (layer.maxH - layer.minH);
      const halfW = layer.step * (0.65 + fRng() * 0.35);
      ctx.lineTo(x - halfW * 0.35, baseY - treeH * 0.4);
      ctx.lineTo(x, baseY - treeH);
      ctx.lineTo(x + halfW * 0.35, baseY - treeH * 0.4);
      ctx.lineTo(x + halfW * 0.65, baseY);
    }
    ctx.lineTo(size, size);
    ctx.closePath();
    ctx.fill();
  });

  const snowGrad = ctx.createLinearGradient(0, groundY - size * 0.012, 0, size);
  snowGrad.addColorStop(0, "rgba(173, 204, 239, 0.23)");
  snowGrad.addColorStop(0.5, "rgba(140, 178, 218, 0.22)");
  snowGrad.addColorStop(1, "rgba(96, 136, 182, 0.31)");
  ctx.fillStyle = snowGrad;
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.lineTo(0, groundY + size * 0.008);
  ctx.bezierCurveTo(
    size * 0.28, groundY - size * 0.014,
    size * 0.62, groundY + size * 0.012,
    size, groundY - size * 0.004
  );
  ctx.lineTo(size, size);
  ctx.closePath();
  ctx.fill();
}

function drawTreeInnerCones(ctx, size, angle, coneAlpha) {
  if (coneAlpha <= 0.02) return;
  const cx = size * 0.5;
  const topY = size * TREE_TOP_RATIO;
  const treeH = size * TREE_HEIGHT_RATIO;

  ctx.save();
  ctx.globalAlpha = coneAlpha * 0.85;
  ctx.fillStyle = "#001d26";

  for (let idx = 0; idx < BOUGHS.length; idx++) {
    const b = BOUGHS[idx];
    const offset = angle + b.id * 2.34;
    const apexY = topY + (b.yTop + b.h * 0.05) * treeH;
    ctx.beginPath();
    ctx.moveTo(cx, apexY);
    for (let i = 0; i <= 40; i++) {
      const ang = Math.PI * (i / 40 - 0.5);
      const px = cx + Math.sin(ang) * (b.r * 0.96) * treeH;
      const py = topY + (b.yTop + b.h * 0.98 + boughEdgeOffset(ang - offset, 1) + Math.cos(ang) * b.r * 0.115) * treeH;
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawTopStar(ctx, size, timeSec, opacity) {
  const cx = size * 0.5;
  const starY = size * (TREE_TOP_RATIO + 0.036);
  const scale = size / MP4_SIZE;
  const fontSize = (13.5 * scale) * (0.83 + 0.17 * opacity);
  const shimmer = 0.88 + 0.12 * Math.sin((timeSec / DURATION_SEC) * Math.PI * 2 * 3);

  ctx.save();
  ctx.globalAlpha = opacity;
  const glowR = 56 * scale;
  const glow = ctx.createRadialGradient(cx, starY, 1, cx, starY, glowR);
  glow.addColorStop(0, `rgba(255, 198, 72, ${clamp(0.60 * shimmer , 0, 1)})`);
  glow.addColorStop(0.5, `rgba(255, 174, 50, ${0.22 * shimmer })`);
  glow.addColorStop(1, "rgba(255, 174, 50, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, starY, glowR, 0, Math.PI * 2);
  ctx.fill();

  const starArt = [
    "     *     ",
    "    /#\\    ",
    "***#####***",
    " \\#######/ ",
    "   #####   ",
    "  /##^##\\  ",
    "  *     *  "
  ];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${fontSize.toFixed(1)}px ${MONO_FONT}`;
  ctx.shadowColor = "rgba(255, 185, 45, 0.75)";
  ctx.shadowBlur = 8 * scale;
  const lineH = fontSize * 0.72;
  const startY = starY - ((starArt.length - 1) * lineH) * 0.5;

  starArt.forEach((line, idx) => {
    ctx.fillStyle = idx < 4 ? "#fff6a4" : "#ffd057";
    ctx.fillText(line, cx, startY + idx * lineH);
  });
  ctx.restore();
}

function drawSnowfall(ctx, size, timeSec, snowflakes, quietFactor) {
  const cyc = (timeSec % DURATION_SEC) / DURATION_SEC;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < snowflakes.length; i++) {
    const f = snowflakes[i];
    const ny = (f.y0 + f.cyclesY * cyc) % 1;
    const sway = Math.sin(cyc * Math.PI * 2 * f.swayCycles + f.phase) * f.swayAmp;
    const nx = ((f.x0 + f.cyclesX * cyc + sway) % 1 + 1) % 1;
    const px = nx * size;
    const py = ny * size;

    const inTextZone = py > size * 0.25 && py < size * 0.88 && px > size * 0.08 && px < size * 0.92;
    const alpha = f.alpha * (inTextZone ? quietFactor : 1);
    if (alpha < 0.03) continue;

    ctx.font = `${Math.max(7, Math.round(f.sizeRatio * size))}px ${MONO_FONT}`;
    ctx.fillStyle = `rgba(232, 244, 255, ${alpha})`;
    ctx.fillText(f.glyph, px, py);
  }
  ctx.restore();
}

function drawGiftBoxes(ctx, size, alpha) {
  if (alpha <= 0.02) return;
  const cx = size * 0.5;
  const scale = size / MP4_SIZE;
  const baseY = size * (TREE_TOP_RATIO + TREE_HEIGHT_RATIO * 0.875);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Soft snowlight under the tree base & gifts (from ChristmasTree_Rev00)
  const glowR = 135 * scale;
  const baseGlow = ctx.createRadialGradient(cx, baseY + 12 * scale, 2, cx, baseY + 12 * scale, glowR);
  baseGlow.addColorStop(0, "rgba(150, 213, 255, 0.22)");
  baseGlow.addColorStop(1, "rgba(150, 213, 255, 0)");
  ctx.fillStyle = baseGlow;
  ctx.fillRect(cx - glowR, baseY + 12 * scale - glowR, glowR * 2, glowR * 2);

  const gifts = [
    { dx: -118, dy: -6, n: 9, h: 5, color: "#ff5362", band: "#ffde82" },
    { dx: -64, dy: 14, n: 5, h: 3, color: "#ffd37e", band: "#f75954" },
    { dx: 104, dy: 2, n: 7, h: 4, color: "#50cfff", band: "#ffedb6" },
    { dx: 58, dy: 17, n: 5, h: 3, color: "#ff6874", band: "#ffda74" }
  ];

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const g of gifts) {
    const gx = cx + g.dx * scale;
    const gy = baseY + g.dy * scale;
    ctx.font = `700 ${(13.5 * scale).toFixed(1)}px ${MONO_FONT}`;
    for (let i = 0; i < g.h; i++) {
      for (let j = 0; j < g.n; j++) {
        ctx.fillStyle = j === Math.floor(g.n / 2) || i === 1 ? g.band : g.color;
        const ch = i === 1 ? "=" : j === Math.floor(g.n / 2) ? "H" : i === 0 ? "_" : "#";
        ctx.fillText(ch, gx + 7.4 * scale * (j - (g.n - 1) / 2), gy + 10.5 * scale * i);
      }
    }
    ctx.fillStyle = g.band;
    ctx.font = `700 ${(16.5 * scale).toFixed(1)}px ${MONO_FONT}`;
    ctx.fillText("><", gx, gy - 2 * scale);
  }

  ctx.restore();
}

function drawAsciiLine(ctx, x0, y0, x1, y1, step, glyphs, font, color) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const count = Math.max(1, Math.round(len / step));
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= count; i++) {
    const t = count === 0 ? 0 : i / count;
    const ch = glyphs[i % glyphs.length];
    ctx.fillText(ch, lerp(x0, x1, t), lerp(y0, y1, t));
  }
}

function drawAsciiWeave(ctx, x0, y0, w, h, stepX, stepY, rowsChars, font, color) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let rowIdx = 0;
  for (let y = y0 + stepY * 0.5; y < y0 + h; y += stepY) {
    const pattern = rowsChars[rowIdx % rowsChars.length];
    let colIdx = 0;
    for (let x = x0 + stepX * 0.5; x < x0 + w; x += stepX) {
      ctx.fillText(pattern[colIdx % pattern.length], x, y);
      colIdx++;
    }
    rowIdx++;
  }
}

function drawAsciiRectBorder(ctx, x, y, w, h, stepX, stepY, horizGlyphs, vertGlyphs, cornerGlyph, font, color) {
  const x1 = x + w;
  const y1 = y + h;
  drawAsciiLine(ctx, x + stepX, y, x1 - stepX, y, stepX, horizGlyphs, font, color);
  drawAsciiLine(ctx, x + stepX, y1, x1 - stepX, y1, stepX, horizGlyphs, font, color);
  drawAsciiLine(ctx, x, y + stepY, x, y1 - stepY, stepY, vertGlyphs, font, color);
  drawAsciiLine(ctx, x1, y + stepY, x1, y1 - stepY, stepY, vertGlyphs, font, color);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(cornerGlyph, x, y);
  ctx.fillText(cornerGlyph, x1, y);
  ctx.fillText(cornerGlyph, x, y1);
  ctx.fillText(cornerGlyph, x1, y1);
}

function drawAsciiWaxSeal(ctx, cx, cy, scaleFactor) {
  if (scaleFactor <= 0.04) return;
  const rows = [
    " .:::. ",
    ":#@*@#:",
    "#@*✶*@#",
    ":#@*@#:",
    " ':::' "
  ];
  const stepX = 6.8 * scaleFactor;
  const stepY = 8.4 * scaleFactor;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${(10.5 * scaleFactor).toFixed(1)}px ${MONO_FONT}`;
  for (let r = 0; r < rows.length; r++) {
    const line = rows[r];
    const py = cy + (r - 2) * stepY;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === " ") continue;
      const px = cx + (c - 3) * stepX;
      if (ch === "✶" || ch === "*") ctx.fillStyle = "#ffe89e";
      else if (ch === ":" || ch === "." || ch === "'") ctx.fillStyle = "#d9a64c";
      else ctx.fillStyle = "#24b471";
      ctx.fillText(ch, px, py);
    }
  }
  ctx.restore();
}

function drawAsciiHollyCorner(ctx, cx, cy, flipX, flipY) {
  const rows = [
    "**@#&",
    "*@*#",
    "&*"
  ];
  const stepX = 7.4 * flipX;
  const stepY = 9.0 * flipY;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 10px ${MONO_FONT}`;
  for (let r = 0; r < rows.length; r++) {
    const line = rows[r];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      ctx.fillStyle = ch === "@" ? "#ff5c72" : "#35d087";
      ctx.fillText(ch, cx + c * stepX, cy + r * stepY);
    }
  }
  ctx.restore();
}

function drawScanlineTextReveal(ctx, scanlineObj, sparkMatrix, centerX, centerY, reveal, baseAlpha) {
  if (!scanlineObj || !scanlineObj.canvas || reveal <= 0.01) return;
  const x0 = centerX - scanlineObj.width / 2;
  const y0 = centerY - scanlineObj.height / 2;

  ctx.save();
  if (reveal >= 0.99) {
    ctx.globalAlpha = baseAlpha;
    ctx.drawImage(scanlineObj.canvas, x0, y0);
    ctx.restore();
    return;
  }

  const frontier = lerp(scanlineObj.minX - 10, scanlineObj.maxX + 10, reveal);
  const clipW = clamp((centerX + frontier) - x0, 0, scanlineObj.width);
  if (clipW > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, clipW, scanlineObj.height);
    ctx.clip();
    ctx.globalAlpha = baseAlpha;
    ctx.drawImage(scanlineObj.canvas, x0, y0);
    ctx.restore();
  }

  if (sparkMatrix && sparkMatrix.cells) {
    const sparkColors = ["#5be49b", "#ff6b81", "#fff6c4"];
    ctx.font = `700 7.5px ${MONO_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < sparkMatrix.cells.length; i++) {
      const cell = sparkMatrix.cells[i];
      const dist = cell.lx - frontier;
      if (dist < -10 || dist > 26) continue;
      const fade = 1 - Math.abs(dist - 8) / 18;
      if (fade <= 0) continue;
      const idx = Math.floor((reveal * 24 + cell.jitter * 7)) % ASCII_SPARK_GLYPHS.length;
      ctx.fillStyle = sparkColors[(i + Math.floor(reveal * 18)) % sparkColors.length];
      ctx.globalAlpha = baseAlpha * clamp(fade, 0.25, 1);
      ctx.fillText(ASCII_SPARK_GLYPHS[idx], centerX + cell.lx, centerY + cell.ly);
    }
  }
  ctx.restore();
}

function drawEnvelope(ctx, size, weights, plan) {
  if (!plan?.valid || weights.envelope <= 0) return;
  const { envelope, flap, card, nameAlpha, greetingAlpha, sceneAlpha } = weights;
  ctx.save();
  ctx.globalAlpha = sceneAlpha;
  ctx.fillStyle = `rgba(3, 7, 17, ${0.56 * smoothstep(0, 1, envelope)})`;
  ctx.fillRect(0, 0, size, size);

  ctx.scale(size / MP4_SIZE, size / MP4_SIZE);
  ctx.translate(360, 0);
  const tail = envelope - 1;
  const pop = 1 + 2.4 * tail ** 3 + 1.4 * tail ** 2;
  const pocketY = lerp(640, 340, pop) + 198 * card;
  const w = 304;
  const h = 134;
  ctx.translate(0, pocketY);
  const envAlpha = sceneAlpha * smoothstep(0, 0.35, envelope);
  ctx.globalAlpha = envAlpha;

  const weaveFont = `600 9.5px ${MONO_FONT}`;
  const borderFont = `700 10.5px ${MONO_FONT}`;

  // Envelope back body (dark terminal card base + subtle ASCII weave)
  ctx.save();
  ctx.shadowColor = "rgba(1, 7, 16, .68)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = "rgba(21, 17, 11, 0.96)";
  ctx.beginPath();
  ctx.roundRect(-w, 0, 2 * w, h, 8);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.clip();
  drawAsciiWeave(ctx, -w + 8, 6, 2 * w - 16, h - 12, 8.2, 11.2, ["----====----", "::::....::::"], weaveFont, "rgba(205, 168, 92, 0.28)");
  ctx.restore();

  const tip = 96 * Math.cos(flap * Math.PI);
  const drawAsciiFlap = () => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-w + 4, 0);
    ctx.lineTo(0, tip);
    ctx.lineTo(w - 4, 0);
    ctx.closePath();
    ctx.fillStyle = tip > 0 ? "rgba(30, 24, 15, 0.97)" : "rgba(18, 14, 9, 0.96)";
    ctx.fill();
    ctx.clip();
    drawAsciiWeave(ctx, -w, Math.min(0, tip), 2 * w, Math.abs(tip) + 4, 8.4, 10.4, [".:.:.:", "-=-=-="], weaveFont, "rgba(216, 176, 98, 0.36)");
    ctx.restore();
    drawAsciiLine(ctx, -w + 6, 3, w - 6, 3, 8.2, "$=", borderFont, "#ffd166");
    drawAsciiLine(ctx, -w + 6, 3, 0, tip, 9.5, "$*$", borderFont, "#f5cc70");
    drawAsciiLine(ctx, 0, tip, w - 6, 3, 9.5, "$*$", borderFont, "#f5cc70");
  };
  if (tip <= 0) drawAsciiFlap();

  // Rising enlarged ASCII letter card (clipped at y=0 so its bottom edge tucks inside pocket)
  if (card > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(-308, -440, 616, 440);
    ctx.clip();

    const y = lerp(10, -400, card);
    const cardW = 592;
    const cardH = 408;
    const cardX = -cardW / 2;

    const paperGrad = ctx.createLinearGradient(cardX, y, cardX + cardW, y + cardH);
    paperGrad.addColorStop(0, "#15110b");
    paperGrad.addColorStop(0.5, "#1f180f");
    paperGrad.addColorStop(1, "#14100a");
    ctx.fillStyle = paperGrad;
    ctx.beginPath();
    ctx.roundRect(cardX, y, cardW, cardH, 8);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cardX, y, cardW, cardH, 8);
    ctx.clip();
    drawAsciiWeave(ctx, cardX + 12, y + 12, cardW - 24, cardH - 24, 8.2, 11.4, ["· - · : · -", "- · - · : -"], weaveFont, "rgba(198, 164, 96, 0.14)");
    // Clean dark backdrop behind the enlarged ASCII text matrix
    ctx.fillStyle = "rgba(21, 17, 11, 0.88)";
    ctx.beginPath();
    ctx.roundRect(cardX + 34, y + 52, cardW - 68, 304, 10);
    ctx.fill();
    ctx.restore();

    // Double ASCII border + 4-corner ASCII holly leaves/berries
    drawAsciiRectBorder(ctx, cardX + 6, y + 6, cardW - 12, cardH - 12, 8.4, 10.8, "$=", "$#", "+", borderFont, "#ffd166");
    drawAsciiRectBorder(ctx, cardX + 20, y + 19, cardW - 40, cardH - 38, 9.2, 11.4, "*·", "*:", "*", weaveFont, "rgba(245, 204, 112, 0.72)");
    drawAsciiHollyCorner(ctx, cardX + 32, y + 31, 1, 1);
    drawAsciiHollyCorner(ctx, cardX + cardW - 32, y + 31, -1, 1);
    drawAsciiHollyCorner(ctx, cardX + 32, y + cardH - 34, 1, -1);
    drawAsciiHollyCorner(ctx, cardX + cardW - 32, y + cardH - 34, -1, -1);

    // Top ASCII ornament divider
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 11px ${MONO_FONT}`;
    ctx.fillStyle = "#f2c663";
    ctx.fillText("--==*  ✧  *==--", 0, y + 36);

    // Recipient name (independent line, horizontal ASCII-scanline typography)
    if (plan.scanlineCanvas) {
      drawScanlineTextReveal(ctx, plan.scanlineCanvas, plan.asciiMatrix, 0, y + 114, nameAlpha, envAlpha);
    } else {
      ctx.globalAlpha = envAlpha * nameAlpha;
      ctx.fillStyle = "#ffd66b";
      ctx.font = `700 ${plan.fontPx}px ${NAME_FONT_FAMILY}`;
      ctx.fillText(plan.name, 0, y + 114);
    }

    // Two-line enlarged "Merry" / "Christmas" in horizontal ASCII-scanline typography
    const greetingMatrices = getGreetingAsciiMatrices(ctx);
    const line1Reveal = clamp(greetingAlpha * 1.45, 0, 1);
    const line2Reveal = clamp((greetingAlpha - 0.25) / 0.75, 0, 1);
    if (greetingMatrices && greetingMatrices.line1Scan && greetingMatrices.line2Scan) {
      drawScanlineTextReveal(ctx, greetingMatrices.line1Scan, greetingMatrices.line1Spark, 0, y + 218, line1Reveal, envAlpha);
      drawScanlineTextReveal(ctx, greetingMatrices.line2Scan, greetingMatrices.line2Spark, 0, y + 304, line2Reveal, envAlpha);
    } else {
      ctx.globalAlpha = envAlpha * line1Reveal;
      ctx.fillStyle = "#e67378";
      ctx.font = `700 72px ${NAME_FONT_FAMILY}`;
      ctx.fillText("Merry", 0, y + 218);
      ctx.globalAlpha = envAlpha * line2Reveal;
      ctx.fillText("Christmas", 0, y + 304);
    }

    ctx.restore();
  }

  // Front ASCII envelope pocket
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-w, 1);
  ctx.lineTo(0, 66);
  ctx.lineTo(w, 1);
  ctx.lineTo(w, h - 8);
  ctx.quadraticCurveTo(w, h, w - 8, h);
  ctx.lineTo(-w + 8, h);
  ctx.quadraticCurveTo(-w, h, -w, h - 8);
  ctx.closePath();
  ctx.fillStyle = "rgba(25, 20, 13, 0.97)";
  ctx.fill();
  ctx.clip();
  drawAsciiWeave(ctx, -w + 6, 4, 2 * w - 12, h - 8, 8.2, 11.0, ["====----====", ":.:.:.:.:.:."], weaveFont, "rgba(214, 174, 98, 0.34)");
  ctx.restore();

  // Front pocket ASCII border & diagonal folds
  drawAsciiLine(ctx, -w + 6, 3, 0, 66, 9.2, "*+.", borderFont, "#e6b458");
  drawAsciiLine(ctx, 0, 66, w - 6, 3, 9.2, "*+.", borderFont, "#e6b458");
  drawAsciiLine(ctx, -w + 10, h - 10, -108, 42, 10.0, "*·", weaveFont, "rgba(230, 180, 88, 0.78)");
  drawAsciiLine(ctx, w - 10, h - 10, 108, 42, 10.0, "*·", weaveFont, "rgba(230, 180, 88, 0.78)");
  drawAsciiLine(ctx, -w + 6, 4, -w + 6, h - 6, 10.6, "$", borderFont, "#ffd166");
  drawAsciiLine(ctx, w - 6, 4, w - 6, h - 6, 10.6, "$", borderFont, "#ffd166");
  drawAsciiLine(ctx, -w + 6, h - 6, w - 6, h - 6, 8.2, "$=", borderFont, "#ffd166");
  drawAsciiLine(ctx, -w + 6, 4, w - 6, 4, 8.2, "$=", borderFont, "#ffd166");

  if (tip > 0) {
    drawAsciiFlap();
    drawAsciiWaxSeal(ctx, 0, tip - 4, Math.max(0, 1 - flap));
  }
  ctx.restore();
}

export function renderSceneAt({ ctx, bgCanvas, size, timeSec, mode, particles, snowflakes, namePlan }) {
  const weights = computePhaseWeights(timeSec, mode);
  const scale = size / MP4_SIZE;
  const angle = computeRotationAngle(timeSec);
  if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, size, size);
  else drawStaticBackground(ctx, size);

  drawSnowfall(ctx, size, timeSec, snowflakes, 1);
  drawTreeInnerCones(ctx, size, angle, weights.sceneAlpha * smoothstep(3.1, 4.1, timeSec));
  drawGiftBoxes(ctx, size, weights.sceneAlpha * smoothstep(5.7, 6.7, timeSec));

  const visible = [];
  for (const particle of particles) {
    const growth = smoothstep(particle.appearsAt, particle.appearsAt + 0.24, timeSec);
    if (growth <= 0) continue;
    const { sx, sy, z3, depthNorm, sinB } = projectTreePoint(particle, angle, size);
    const style = getTreePointStyle(particle, depthNorm, sinB, timeSec, 11.8 * scale);
    if (!style.visible) continue;
    visible.push({ particle, sx, sy: sy + (1 - growth) * 14 * scale, z3, style, growth });
  }
  visible.sort((a, b) => a.z3 - b.z3);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let previousFont;
  for (const { particle, sx, sy, style, growth } of visible) {
    const font = `700 ${style.fontPx.toFixed(1)}px ${MONO_FONT}`;
    if (font !== previousFont) ctx.font = previousFont = font;
    ctx.globalAlpha = style.alpha * growth * weights.sceneAlpha;
    ctx.fillStyle = `rgb(${style.r}, ${style.g}, ${style.b})`;
    ctx.shadowBlur = style.glow ? 7 * scale * style.glowFade : 0;
    if (style.glow) ctx.shadowColor = style.glow;
    ctx.fillText(particle.ch, sx, sy);

    if (style.isOrnament && style.glowFade > 0.45) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fff3cf";
      ctx.fillRect(sx - 3 * scale, sy - 4 * scale, 2 * scale, 2 * scale);
    }
  }
  ctx.restore();

  const starAlpha = smoothstep(4.3, 4.85, timeSec) * weights.sceneAlpha;
  if (starAlpha > 0) drawTopStar(ctx, size, timeSec, starAlpha);
  drawEnvelope(ctx, size, weights, namePlan);
}
