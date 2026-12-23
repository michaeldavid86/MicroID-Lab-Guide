// MicroID Lab Guide — hand a generated file (PDF, backup) to the user.

/**
 * On phones and tablets the share sheet is the reliable route (Save to Files,
 * AirDrop, Mail): a plain download inside an installed home-screen app opens a
 * preview the student then has to find their way out of. Everywhere else, and
 * whenever the device will not share this kind of file, it downloads.
 * Returns "shared" | "downloaded" | "cancelled".
 */
export async function deliverFile(blob, filename, type = blob?.type || "application/octet-stream") {
  const touch = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;
  if (touch && typeof File !== "undefined" && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type });
      if (navigator.canShare({ files: [file] })) {
        // Files only: iOS saves a title or text as a second, stray item
        await navigator.share({ files: [file] });
        return "shared";
      }
    } catch (err) {
      if (err?.name === "AbortError") return "cancelled";
      // fall through to a normal download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}

/** Today's date in the device's own time zone, as YYYY-MM-DD (for file names). */
export function localDateStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
