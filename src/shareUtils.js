/**
 * Build a File object suitable for navigator.share({ files: [...] }).
 */
export function createShareFile(blob, filename, mimeType) {
  if (!blob || typeof File !== "function") return null;
  return new File([blob], filename, { type: mimeType });
}

/**
 * Check whether the host browser supports Web Share API file sharing for the given File.
 */
export function canShareFile(nav, file) {
  if (!nav || typeof nav.share !== "function" || !file) {
    return false;
  }
  if (typeof nav.canShare !== "function") {
    return true;
  }
  try {
    return Boolean(nav.canShare({ files: [file] }));
  } catch (_err) {
    return false;
  }
}

/**
 * Share an exported MP4/GIF File directly via the OS share sheet (no extra text/url
 * fields so mobile messaging apps receive the media file attachment reliably).
 */
export async function shareExportedFile(nav, { blob, filename, mimeType }) {
  const file = createShareFile(blob, filename, mimeType);
  if (!canShareFile(nav, file)) {
    return { status: "unsupported" };
  }
  try {
    await nav.share({ files: [file] });
    return { status: "shared" };
  } catch (err) {
    if (err && err.name === "AbortError") {
      return { status: "aborted" };
    }
    return {
      status: "failed",
      message: err && err.message ? err.message : ""
    };
  }
}
