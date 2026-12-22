/** Rounds to at most `digits` decimals; falls back to "--" for missing values. */
export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "--";
  return String(Number(value.toFixed(digits)));
}

export function formatPercent(value: number | null | undefined): string {
  const n = formatNumber(value);
  return n === "--" ? n : `${n}%`;
}

export function formatCount(value: number | null | undefined): string {
  return value === null || value === undefined ? "--" : String(value);
}

/** Member-since date in the visitor's own locale. */
export function formatMemberSince(value: Date | string | null | undefined): string {
  if (!value) return "Date not available";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Date not available" : d.toLocaleDateString();
}

/**
 * Mirrors the server's profile picture rules: empty, an https URL (max 2048
 * characters) or an inline image data URI (max ~2 MB). Returns an error message or null.
 */
export function validateProfilePicture(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^data:image\//i.test(v)) {
    return v.length <= 2_000_000 ? null : "That image is too large.";
  }
  if (v.length > 2048) return "That URL is too long.";
  try {
    const url = new URL(v);
    return url.protocol === "https:" ? null : "Only https:// image links are allowed.";
  } catch {
    return "Enter a full image link starting with https://";
  }
}
