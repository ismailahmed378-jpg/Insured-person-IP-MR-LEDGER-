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

/**
 * Builds the live tracking QR URL for printed MR application forms.
 * Uses `?track=<REFERENCE_NO>` when a real reference number (e.g. PRE-...) is present,
 * falls back to `?track=<SERIAL_NO>` for saved ledger bills without a referenceNo,
 * and otherwise uses `?view=track`.
 */
export function buildFormTrackingUrl(
  referenceNo?: string,
  serialNumber?: string
): string {
  const cleanRef = String(referenceNo || '').trim();
  if (cleanRef && cleanRef.toUpperCase() !== 'JSON IMPORT') {
    return `${PUBLIC_TRACKING_PORTAL_URL}/?track=${encodeURIComponent(cleanRef)}`;
  }
  const cleanSerial = String(serialNumber || '').trim();
  if (cleanSerial) {
    return `${PUBLIC_TRACKING_PORTAL_URL}/?track=${encodeURIComponent(cleanSerial)}`;
  }
  return `${PUBLIC_TRACKING_PORTAL_URL}/?view=track`;
}

/**
 * Maps legacy in-app `?status=1` / `?s=1` links to the separate Public Bill Status Portal.
 * Uses `?track=<firstSerial>` when a serial number (`sn` / `n`) is provided, else `?view=track`.
 */
export function buildLegacyStatusRedirectUrl(search: string): string {
  try {
    const sp = new URLSearchParams(search);
    const rawSerial = (sp.get('sn') || sp.get('n') || '').trim();
    if (rawSerial) {
      const firstToken = rawSerial.split(',')[0]?.trim() || '';
      if (firstToken && !firstToken.includes(':')) {
        return `${PUBLIC_TRACKING_PORTAL_URL}/?track=${encodeURIComponent(firstToken)}`;
      }
    }
  } catch {
    // Fall back to portal tracker landing view
  }
  return `${PUBLIC_TRACKING_PORTAL_URL}/?view=track`;
}
