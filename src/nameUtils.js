export function normalizeRecipientName(raw) {
  const str = typeof raw === "string" ? raw : String(raw ?? "");
  const trimmed = str.trim();
  return {
    raw: str,
    trimmed,
    isEmpty: trimmed.length === 0
  };
}

const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function sanitizeFilenamePart(displayName) {
  const { trimmed } = normalizeRecipientName(displayName);
  if (!trimmed) return "Friend";

  let safe = trimmed
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!safe || RESERVED_WINDOWS_NAMES.test(safe)) {
    return "Friend";
  }

  // Keep Windows paths concise while preserving CJK/Latin readability
  if (safe.length > 48) {
    safe = safe.slice(0, 48).replace(/[. _]+$/g, "");
  }

  if (!safe || RESERVED_WINDOWS_NAMES.test(safe)) {
    return "Friend";
  }

  return safe;
}

export function createRevisionTracker() {
  const counts = new Map();

  function makeKey(displayName, ext) {
    const safe = sanitizeFilenamePart(displayName);
    const cleanExt = String(ext || "").replace(/^\./, "").toLowerCase();
    return {
      safe,
      cleanExt,
      base: `Christmas_${safe}`,
      key: `christmas_${safe.toLowerCase()}.${cleanExt}`
    };
  }

  function formatName(base, cleanExt) {
    return `${base}.${cleanExt}`;
  }

  return {
    peekFilename(displayName, ext) {
      const { base, cleanExt } = makeKey(displayName, ext);
      return formatName(base, cleanExt);
    },
    nextFilename(displayName, ext) {
      const { base, cleanExt, key } = makeKey(displayName, ext);
      const rev = counts.get(key) || 0;
      counts.set(key, rev + 1);
      return formatName(base, cleanExt);
    },
    reset() {
      counts.clear();
    }
  };
}
