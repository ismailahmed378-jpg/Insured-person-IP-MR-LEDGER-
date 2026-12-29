import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  EMPTY_LANGUAGE_PAYLOAD,
  LanguageOverridesPayload,
  sanitizeLanguagePayload,
} from '../utils/languageCatalog';

const APP_SETTINGS_COLLECTION = 'appSettings';
const LANGUAGE_SETTING_ID = 'languageOverrides';
const LOCAL_CACHE_KEY = 'esi_lang_overrides_v1';
const MAX_OVERRIDES_JSON_BYTES = 50000;

export interface LanguageOverridesDoc extends LanguageOverridesPayload {
  updatedByUsername?: string;
  updatedAtIso?: string;
}

export function readCachedLanguageOverrides(): LanguageOverridesPayload {
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return EMPTY_LANGUAGE_PAYLOAD;
    return sanitizeLanguagePayload(JSON.parse(raw));
  } catch {
    return EMPTY_LANGUAGE_PAYLOAD;
  }
}

export function writeCachedLanguageOverrides(
  payload: LanguageOverridesPayload
): void {
  try {
    window.localStorage.setItem(
      LOCAL_CACHE_KEY,
      JSON.stringify(sanitizeLanguagePayload(payload))
    );
  } catch {
    // Ignore storage quota errors
  }
}

/** Public-readable fetch of admin-managed Kannada/English wording overrides. */
export async function fetchLanguageOverrides(): Promise<LanguageOverridesDoc> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ...readCachedLanguageOverrides() };
  }
  const snap = await getDoc(
    doc(db, APP_SETTINGS_COLLECTION, LANGUAGE_SETTING_ID)
  );
  if (!snap.exists()) {
    return { ...EMPTY_LANGUAGE_PAYLOAD };
  }
  const data = snap.data();
  let parsed: LanguageOverridesPayload = EMPTY_LANGUAGE_PAYLOAD;
  if (typeof data?.overridesJson === 'string') {
    try {
      parsed = sanitizeLanguagePayload(JSON.parse(data.overridesJson));
    } catch {
      parsed = EMPTY_LANGUAGE_PAYLOAD;
    }
  }
  writeCachedLanguageOverrides(parsed);
  return {
    ...parsed,
    updatedByUsername:
      typeof data?.updatedByUsername === 'string'
        ? data.updatedByUsername
        : undefined,
    updatedAtIso:
      typeof data?.updatedAtIso === 'string' ? data.updatedAtIso : undefined,
  };
}

/** Admin-only save persisting Kannada/English label overrides and word correction rules across all devices. */
export async function saveLanguageOverrides(
  payload: LanguageOverridesPayload,
  actor: { uid: string; username: string }
): Promise<LanguageOverridesDoc> {
  if (!actor.uid) {
    throw new Error('Please sign in as Administrator to save language edits.');
  }
  const cleanPayload = sanitizeLanguagePayload(payload);
  const overridesJson = JSON.stringify(cleanPayload);
  if (overridesJson.length > MAX_OVERRIDES_JSON_BYTES) {
    throw new Error(
      'Too many language edits saved at once. Remove unused rules and try again.'
    );
  }
  const cleanUsername = String(actor.username || 'admin').trim().slice(0, 40);
  const updatedAtIso = new Date().toISOString().slice(0, 30);

  await setDoc(doc(db, APP_SETTINGS_COLLECTION, LANGUAGE_SETTING_ID), {
    overridesJson,
    updatedByUid: actor.uid,
    updatedByUsername: cleanUsername.length >= 2 ? cleanUsername : 'admin',
    updatedAtIso,
    updatedAt: serverTimestamp(),
  });

  writeCachedLanguageOverrides(cleanPayload);
  return {
    ...cleanPayload,
    updatedByUsername: cleanUsername,
    updatedAtIso,
  };
}
