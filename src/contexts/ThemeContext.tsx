import React, { createContext, useContext, useLayoutEffect, useState } from 'react';
import { STAFF_ROLE_LABELS, StaffRole } from '../types/claims';

export type ThemeColorId =
  | 'teal'
  | 'navy'
  | 'emerald'
  | 'indigo'
  | 'maroon'
  | 'slate';

export type FontFamilyId = 'public' | 'manrope' | 'dmsans' | 'serif' | 'mono';

export type FontSizeId = 'compact' | 'standard' | 'large' | 'xlarge';

export interface ThemePreferences {
  color: ThemeColorId;
  font: FontFamilyId;
  size: FontSizeId;
}

export interface ThemeColorMeta {
  id: ThemeColorId;
  label: string;
  swatch: string;
  canvas: string;
}

export interface FontFamilyMeta {
  id: FontFamilyId;
  label: string;
  sample: string;
}

export interface FontSizeMeta {
  id: FontSizeId;
  label: string;
  rootPx: string;
  hint: string;
}

export const THEME_COLOR_OPTIONS: ThemeColorMeta[] = [
  { id: 'teal', label: 'ESI Clinical Teal', swatch: '#0f766e', canvas: '#f8fafc' },
  { id: 'navy', label: 'Karnataka Navy', swatch: '#1d4ed8', canvas: '#f4f7fb' },
  { id: 'emerald', label: 'Dispensary Emerald', swatch: '#047857', canvas: '#f4faf7' },
  { id: 'indigo', label: 'Official Indigo', swatch: '#4338ca', canvas: '#f6f7fc' },
  { id: 'maroon', label: 'Admin Maroon', swatch: '#9f1239', canvas: '#fbf6f7' },
  { id: 'slate', label: 'Classic Slate', swatch: '#1e293b', canvas: '#f8fafc' },
];

export const FONT_FAMILY_OPTIONS: FontFamilyMeta[] = [
  { id: 'public', label: 'Public Sans (Default)', sample: 'Standard Office' },
  { id: 'manrope', label: 'Manrope', sample: 'Modern Clean' },
  { id: 'dmsans', label: 'DM Sans', sample: 'Geometric' },
  { id: 'serif', label: 'Source Serif 4', sample: 'Formal Ledger' },
  { id: 'mono', label: 'IBM Plex Mono', sample: 'Register Mono' },
];

export const FONT_SIZE_OPTIONS: FontSizeMeta[] = [
  { id: 'compact', label: 'Small', rootPx: '14px', hint: '14px' },
  { id: 'standard', label: 'Medium', rootPx: '16px', hint: '16px' },
  { id: 'large', label: 'Large', rootPx: '17.5px', hint: '17.5px' },
  { id: 'xlarge', label: 'Extra Large', rootPx: '19px', hint: '19px' },
];

const DEFAULT_ROLE_THEMES: Record<StaffRole, ThemePreferences> = {
  intake: { color: 'teal', font: 'public', size: 'standard' },
  casework: { color: 'indigo', font: 'public', size: 'standard' },
  pharmacist: { color: 'emerald', font: 'public', size: 'standard' },
  mis_report: { color: 'emerald', font: 'public', size: 'standard' },
  admin: { color: 'navy', font: 'public', size: 'standard' },
};

const STORAGE_KEY = 'esi_role_theme_prefs_v1';

type StoredRoleThemeMap = Partial<Record<StaffRole, ThemePreferences>>;

function loadStoredThemeMap(): StoredRoleThemeMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredRoleThemeMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

interface ThemeContextValue {
  activeRole: StaffRole;
  setActiveRole: (role: StaffRole) => void;
  prefs: ThemePreferences;
  allRolePrefs: Record<StaffRole, ThemePreferences>;
  setThemeColor: (color: ThemeColorId, targetRole?: StaffRole) => void;
  setFontFamily: (font: FontFamilyId, targetRole?: StaffRole) => void;
  setFontSize: (size: FontSizeId, targetRole?: StaffRole) => void;
  applyToAllRoles: (next?: ThemePreferences) => void;
  resetRoleTheme: (targetRole?: StaffRole) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const OPTIONAL_FONT_URLS: Partial<Record<FontFamilyId, string>> = {
  manrope:
    'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap',
  dmsans:
    'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap',
  serif:
    'https://fonts.googleapis.com/css2?family=Source+Serif+4:wght@400;600;700&display=swap',
};

function ensureOptionalFontLoaded(font: FontFamilyId): void {
  const url = OPTIONAL_FONT_URLS[font];
  if (!url || typeof document === 'undefined') return;
  const selector = `link[data-optional-font="${font}"]`;
  if (document.head.querySelector(selector)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  link.setAttribute('data-optional-font', font);
  document.head.appendChild(link);
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [activeRole, setActiveRole] = useState<StaffRole>('intake');
  const [roleMap, setRoleMap] = useState<Record<StaffRole, ThemePreferences>>(
    () => {
      const saved = loadStoredThemeMap();
      return {
        intake: saved.intake || DEFAULT_ROLE_THEMES.intake,
        casework: saved.casework || DEFAULT_ROLE_THEMES.casework,
        pharmacist: saved.pharmacist || DEFAULT_ROLE_THEMES.pharmacist,
        mis_report: saved.mis_report || DEFAULT_ROLE_THEMES.mis_report,
        admin: saved.admin || DEFAULT_ROLE_THEMES.admin,
      };
    }
  );

  const prefs = roleMap[activeRole] || DEFAULT_ROLE_THEMES.intake;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', prefs.color);
    root.setAttribute('data-font', prefs.font);
    ensureOptionalFontLoaded(prefs.font);
    const sizeMeta =
      FONT_SIZE_OPTIONS.find((s) => s.id === prefs.size) ||
      FONT_SIZE_OPTIONS[1];
    root.style.fontSize = sizeMeta.rootPx;
  }, [prefs]);

  const updateMap = (
    updater: (
      prev: Record<StaffRole, ThemePreferences>
    ) => Record<StaffRole, ThemePreferences>
  ) => {
    setRoleMap((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  };

  const setThemeColor = (color: ThemeColorId, targetRole?: StaffRole) => {
    const role = targetRole || activeRole;
    updateMap((prev) => ({
      ...prev,
      [role]: { ...prev[role], color },
    }));
  };

  const setFontFamily = (font: FontFamilyId, targetRole?: StaffRole) => {
    const role = targetRole || activeRole;
    updateMap((prev) => ({
      ...prev,
      [role]: { ...prev[role], font },
    }));
  };

  const setFontSize = (size: FontSizeId, targetRole?: StaffRole) => {
    const role = targetRole || activeRole;
    updateMap((prev) => ({
      ...prev,
      [role]: { ...prev[role], size },
    }));
  };

  const applyToAllRoles = (override?: ThemePreferences) => {
    const source = override || prefs;
    updateMap(() => ({
      intake: { ...source },
      casework: { ...source },
      pharmacist: { ...source },
      mis_report: { ...source },
      admin: { ...source },
    }));
  };

  const resetRoleTheme = (targetRole?: StaffRole) => {
    const role = targetRole || activeRole;
    updateMap((prev) => ({
      ...prev,
      [role]: { ...DEFAULT_ROLE_THEMES[role] },
    }));
  };

  return (
    <ThemeContext.Provider
      value={{
        activeRole,
        setActiveRole,
        prefs,
        allRolePrefs: roleMap,
        setThemeColor,
        setFontFamily,
        setFontSize,
        applyToAllRoles,
        resetRoleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}

export function getRoleThemeLabel(role: StaffRole): string {
  return STAFF_ROLE_LABELS[role];
}
