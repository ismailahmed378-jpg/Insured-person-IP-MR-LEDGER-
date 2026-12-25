import React, { useEffect, useRef, useState } from 'react';
import { Check, Palette, RotateCcw, Type, X } from 'lucide-react';
import {
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  THEME_COLOR_OPTIONS,
  useTheme,
} from '../contexts/ThemeContext';
import {
  ASSIGNABLE_STAFF_ROLES,
  STAFF_ROLE_LABELS,
  StaffRole,
} from '../types/claims';

const ALL_ROLES: StaffRole[] = ASSIGNABLE_STAFF_ROLES;

export const ThemeToolbarControl: React.FC<{ embedded?: boolean }> = ({
  embedded = false,
}) => {
  const {
    activeRole,
    allRolePrefs,
    prefs,
    setThemeColor,
    setFontFamily,
    setFontSize,
    applyToAllRoles,
    resetRoleTheme,
  } = useTheme();

  const [open, setOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<StaffRole>(activeRole);
  const [appliedBanner, setAppliedBanner] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setEditingRole(activeRole);
  }, [activeRole]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const targetPrefs = allRolePrefs[editingRole] || prefs;
  const activeColorMeta =
    THEME_COLOR_OPTIONS.find((c) => c.id === prefs.color) ||
    THEME_COLOR_OPTIONS[0];

  const panelContent = (
    <div className="space-y-3.5">
      {!embedded && (
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Theme Colours, Fonts &amp; Sizes
            </h3>
            <p className="text-[11px] text-slate-500">
              Customize appearance for your role or all roles
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 text-slate-400 hover:text-slate-700"
            aria-label="Close theme settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

          {/* Role Target Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Customize For Role
            </label>
            <select
              aria-label="Role for Theme Customization"
              value={editingRole}
              onChange={(e) => setEditingRole(e.target.value as StaffRole)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {STAFF_ROLE_LABELS[r]}
                  {r === activeRole ? ' (Your Current Login)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Theme Colors */}
          <div>
            <span className="block text-[11px] font-semibold text-slate-700 mb-1.5">
              Theme Colour
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {THEME_COLOR_OPTIONS.map((c) => {
                const selected = targetPrefs.color === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setThemeColor(c.id, editingRole)}
                    className={`flex items-center justify-between px-2.5 py-1.5 text-[11px] rounded-lg border text-left transition-colors ${
                      selected
                        ? 'border-teal-700 bg-teal-50 font-semibold text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: c.swatch }}
                      />
                      <span className="truncate">{c.label}</span>
                    </span>
                    {selected && (
                      <Check className="w-3 h-3 text-teal-700 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Family */}
          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 mb-1.5">
              <Type className="w-3.5 h-3.5 text-slate-500" />
              <span>Font Family (English + ಕನ್ನಡ)</span>
            </label>
            <select
              aria-label="Font Family"
              value={targetPrefs.font}
              onChange={(e) =>
                setFontFamily(
                  e.target.value as typeof targetPrefs.font,
                  editingRole
                )
              }
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-teal-700"
            >
              {FONT_FAMILY_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} — {f.sample}
                </option>
              ))}
            </select>
          </div>

          {/* Font Size */}
          <div>
            <span className="block text-[11px] font-semibold text-slate-700 mb-1.5">
              Font Size
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {FONT_SIZE_OPTIONS.map((sz) => {
                const selected = targetPrefs.size === sz.id;
                return (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => setFontSize(sz.id, editingRole)}
                    className={`px-2 py-1.5 text-[11px] rounded-lg border text-center transition-colors ${
                      selected
                        ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block">{sz.label}</span>
                    <span
                      className={`block text-[11px] font-mono ${
                        selected ? 'text-white/80' : 'text-slate-400'
                      }`}
                    >
                      {sz.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => resetRoleTheme(editingRole)}
              className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={() => {
                applyToAllRoles(targetPrefs);
                setAppliedBanner(true);
                window.setTimeout(() => setAppliedBanner(false), 2000);
              }}
              className="px-3 py-1.5 text-[11px] font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              {appliedBanner ? 'Applied to All Roles' : 'Apply to All Roles'}
            </button>
          </div>
    </div>
  );

  if (embedded) {
    return panelContent;
  }

  return (
    <div className="no-print relative" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Customize Theme Color, Font Family, and Text Size"
        className="px-2 lg:px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
          style={{ backgroundColor: activeColorMeta.swatch }}
        />
        <Palette className="w-3.5 h-3.5 text-teal-700" />
        <span className="hidden sm:inline">Theme &amp; Font</span>
      </button>

      {open && (
        <div className="fixed inset-x-3 top-24 lg:absolute lg:inset-auto lg:right-0 lg:top-10 z-50 lg:w-96 max-h-[75vh] overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl p-4">
          {panelContent}
        </div>
      )}
    </div>
  );
};
