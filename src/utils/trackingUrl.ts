/** Public IP status tracking portal base URL (separate from staff ledger app). */
export const PUBLIC_TRACKING_PORTAL_URL =
  'https://ais-pre-tto4axme4tax6yzmo5cwgl-815168811203.asia-northeast1.run.app';

/** Bilingual caption displayed under printed Application & Acknowledgement QR codes. */
export const QR_TRACK_CAPTION =
  'Scan to track live status · ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಸ್ಕ್ಯಾನ್ ಮಾಡಿ';

/**
 * Builds the direct public portal tracking URL encoded into printed QR codes.
 * Prefers official accepted `serialNumber` (e.g. "01202627") over `referenceNo` (e.g. "PRE-20261230-XXXXXX").
 */
export function buildPublicTrackUrl(
  serialNumber?: string,
  referenceNo?: string
): string {
  const trackId = String(serialNumber || referenceNo || '').trim();
  if (!trackId) return '';
  return `${PUBLIC_TRACKING_PORTAL_URL}/?track=${encodeURIComponent(trackId)}`;
}
