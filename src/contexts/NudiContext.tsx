import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  fetchLanguageOverrides,
  LanguageOverridesDoc,
  readCachedLanguageOverrides,
  writeCachedLanguageOverrides,
} from '../services/languageService';
import {
  applyWordReplacements,
  getCatalogOverride,
  getMergedOfficeEn,
  getMergedOfficeKn,
  getMergedUiLabels,
  LanguageOverridesPayload,
  WordReplacementRule,
} from '../utils/languageCatalog';
import { NudiLayoutMode, UI_LABELS, UiLanguage } from '../utils/nudiKannada';

interface LanguageMeta {
  updatedByUsername?: string;
  updatedAtIso?: string;
}

interface NudiContextValue {
  uiLang: UiLanguage;
  setUiLang: (lang: UiLanguage) => void;
  nudiEnabled: boolean;
  setNudiEnabled: (enabled: boolean) => void;
  nudiMode: NudiLayoutMode;
  setNudiMode: (mode: NudiLayoutMode) => void;
  showKeypad: boolean;
  setShowKeypad: (show: boolean) => void;
  activeInputRef: React.MutableRefObject<
    HTMLInputElement | HTMLTextAreaElement | null
  >;
  insertKannadaChar: (char: string) => void;
  bi: (en: string, kn: string, sep?: string) => string;
  t: (key: string, fallbackEn: string, fallbackKn: string, sep?: string) => string;
  labels: Record<keyof typeof UI_LABELS.en, string>;
  officeEn: ReturnType<typeof getMergedOfficeEn>;
  officeKn: ReturnType<typeof getMergedOfficeKn>;
  langOverrides: Record<string, string>;
  wordRules: WordReplacementRule[];
  langMeta: LanguageMeta;
  applySavedLanguageDoc: (docData: LanguageOverridesDoc) => void;
  refreshLanguageOverrides: () => Promise<void>;
}

export function formatBiText(
  uiLang: UiLanguage,
  en: string,
  kn: string,
  sep = ' · '
): string {
  if (uiLang === 'kn') return kn;
  if (uiLang === 'both') return `${en}${sep}${kn}`;
  return en;
}

const NudiContext = createContext<NudiContextValue | null>(null);

const STORAGE_LANG_KEY = 'esi_ui_lang';
const STORAGE_NUDI_ENABLED = 'esi_nudi6_enabled';
const STORAGE_NUDI_MODE = 'esi_nudi6_mode';

function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or restricted iframe errors
  }
}

export const NudiProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [uiLang, setUiLangState] = useState<UiLanguage>(() => {
    const saved = safeStorageGet(STORAGE_LANG_KEY);
    return saved === 'kn' ? 'kn' : saved === 'both' ? 'both' : 'en';
  });

  const [nudiEnabled, setNudiEnabledState] = useState<boolean>(() => {
    return safeStorageGet(STORAGE_NUDI_ENABLED) === 'true';
  });

  const [nudiMode, setNudiModeState] = useState<NudiLayoutMode>(() => {
    const saved = safeStorageGet(STORAGE_NUDI_MODE);
    return saved === 'kagapa' ? 'kagapa' : 'phonetic';
  });

  const [showKeypad, setShowKeypad] = useState(false);
  const [langPayload, setLangPayload] = useState<LanguageOverridesPayload>(() =>
    readCachedLanguageOverrides()
  );
  const [langMeta, setLangMeta] = useState<LanguageMeta>({});

  const activeInputRef = React.useRef<
    HTMLInputElement | HTMLTextAreaElement | null
  >(null);

  const refreshLanguageOverrides = React.useCallback(async () => {
    try {
      const loaded = await fetchLanguageOverrides();
      setLangPayload({
        overrides: loaded.overrides,
        wordRules: loaded.wordRules,
      });
      setLangMeta({
        updatedByUsername: loaded.updatedByUsername,
        updatedAtIso: loaded.updatedAtIso,
      });
    } catch {
      // Keep cached/default strings when offline or transient error occurs
    }
  }, []);

  useEffect(() => {
    void refreshLanguageOverrides();
  }, [refreshLanguageOverrides]);

  const applySavedLanguageDoc = React.useCallback(
    (docData: LanguageOverridesDoc) => {
      const nextPayload: LanguageOverridesPayload = {
        overrides: docData.overrides,
        wordRules: docData.wordRules,
      };
      setLangPayload(nextPayload);
      setLangMeta({
        updatedByUsername: docData.updatedByUsername,
        updatedAtIso: docData.updatedAtIso,
      });
      writeCachedLanguageOverrides(nextPayload);
    },
    []
  );

  const setUiLang = (lang: UiLanguage) => {
    setUiLangState(lang);
    safeStorageSet(STORAGE_LANG_KEY, lang);
  };

  const setNudiEnabled = (enabled: boolean) => {
    setNudiEnabledState(enabled);
    safeStorageSet(STORAGE_NUDI_ENABLED, String(enabled));
    if (!enabled) setShowKeypad(false);
  };

  const setNudiMode = (mode: NudiLayoutMode) => {
    setNudiModeState(mode);
    safeStorageSet(STORAGE_NUDI_MODE, mode);
  };

  useEffect(() => {
    document.documentElement.lang = uiLang === 'kn' ? 'kn' : 'en';
    document.documentElement.dataset.uiLang = uiLang;
  }, [uiLang]);

  const insertKannadaChar = (char: string) => {
    const el = activeInputRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const nextValue = el.value.slice(0, start) + char + el.value.slice(end);

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype,
      'value'
    )?.set;

    if (nativeInputValueSetter) {
      nativeInputValueSetter.call(el, nextValue);
      const ev = new Event('input', { bubbles: true });
      el.dispatchEvent(ev);
      window.requestAnimationFrame(() => {
        el.focus();
        const pos = start + char.length;
        el.setSelectionRange(pos, pos);
      });
    }
  };

  const labels = useMemo(
    () => getMergedUiLabels(uiLang, langPayload.overrides, langPayload.wordRules),
    [uiLang, langPayload]
  );

  const officeEn = useMemo(
    () => getMergedOfficeEn(langPayload.overrides, langPayload.wordRules),
    [langPayload]
  );

  const officeKn = useMemo(
    () => getMergedOfficeKn(langPayload.overrides, langPayload.wordRules),
    [langPayload]
  );

  const bi = (en: string, kn: string, sep = ' · ') => {
    const fixedEn = applyWordReplacements(en, langPayload.wordRules);
    const fixedKn = applyWordReplacements(kn, langPayload.wordRules);
    return formatBiText(uiLang, fixedEn, fixedKn, sep);
  };

  const t = (key: string, fallbackEn: string, fallbackKn: string, sep = ' · ') => {
    const fixedEn = getCatalogOverride(
      langPayload.overrides,
      key,
      'en',
      fallbackEn,
      langPayload.wordRules
    );
    const fixedKn = getCatalogOverride(
      langPayload.overrides,
      key,
      'kn',
      fallbackKn,
      langPayload.wordRules
    );
    return formatBiText(uiLang, fixedEn, fixedKn, sep);
  };

  return (
    <NudiContext.Provider
      value={{
        uiLang,
        setUiLang,
        nudiEnabled,
        setNudiEnabled,
        nudiMode,
        setNudiMode,
        showKeypad,
        setShowKeypad,
        activeInputRef,
        insertKannadaChar,
        bi,
        t,
        labels,
        officeEn,
        officeKn,
        langOverrides: langPayload.overrides,
        wordRules: langPayload.wordRules,
        langMeta,
        applySavedLanguageDoc,
        refreshLanguageOverrides,
      }}
    >
      {children}
    </NudiContext.Provider>
  );
};

export function useNudi() {
  const ctx = useContext(NudiContext);
  if (!ctx) {
    throw new Error('useNudi must be used inside NudiProvider');
  }
  return ctx;
}
