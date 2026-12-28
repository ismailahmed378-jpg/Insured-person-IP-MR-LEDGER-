import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Keyboard,
  Languages,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import { saveLanguageOverrides } from '../services/languageService';
import { hasAdminAccess, StaffPublic } from '../types/claims';
import {
  LANGUAGE_CATALOG,
  LANGUAGE_CATEGORY_LABELS,
  LanguageCategory,
  WordReplacementRule,
} from '../utils/languageCatalog';
import { NudiInput } from './NudiInput';

type FilterTab = 'all' | LanguageCategory | 'modified' | 'rules';

interface LanguageEditorViewProps {
  actor: StaffPublic;
}

export const LanguageEditorView: React.FC<LanguageEditorViewProps> = ({
  actor,
}) => {
  const isAdmin = hasAdminAccess(actor);
  const {
    uiLang,
    nudiEnabled,
    setNudiEnabled,
    setShowKeypad,
    langOverrides,
    wordRules,
    langMeta,
    applySavedLanguageDoc,
    bi,
  } = useNudi();
  const confirm = useConfirm();

  const [draftOverrides, setDraftOverrides] = useState<Record<string, string>>(
    () => ({ ...langOverrides })
  );
  const [draftRules, setDraftRules] = useState<WordReplacementRule[]>(() =>
    wordRules.map((r) => ({ ...r }))
  );
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchText, setSearchText] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Sync draft when remote overrides load for the first time (only if user hasn't modified yet)
  const serializedSaved = JSON.stringify({
    overrides: langOverrides,
    wordRules,
  });
  const serializedDraft = JSON.stringify({
    overrides: draftOverrides,
    wordRules: draftRules,
  });

  useEffect(() => {
    setDraftOverrides({ ...langOverrides });
    setDraftRules(wordRules.map((r) => ({ ...r })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serializedSaved]);

  const hasUnsavedChanges = serializedSaved !== serializedDraft;

  const modifiedEntryCount = useMemo(() => {
    let count = 0;
    for (const entry of LANGUAGE_CATALOG) {
      const enVal = draftOverrides[`${entry.key}.en`];
      const knVal = draftOverrides[`${entry.key}.kn`];
      if (
        (enVal !== undefined && enVal.trim() !== '' && enVal !== entry.defaultEn) ||
        (knVal !== undefined && knVal.trim() !== '' && knVal !== entry.defaultKn)
      ) {
        count += 1;
      }
    }
    return count;
  }, [draftOverrides]);

  const activeRuleCount = useMemo(
    () => draftRules.filter((r) => r.find.trim() !== '').length,
    [draftRules]
  );

  const filteredEntries = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return LANGUAGE_CATALOG.filter((entry) => {
      if (activeTab === 'rules') return false;
      const isModified =
        (draftOverrides[`${entry.key}.en`] !== undefined &&
          draftOverrides[`${entry.key}.en`] !== entry.defaultEn) ||
        (draftOverrides[`${entry.key}.kn`] !== undefined &&
          draftOverrides[`${entry.key}.kn`] !== entry.defaultKn);

      if (activeTab === 'modified' && !isModified) return false;
      if (
        activeTab !== 'all' &&
        activeTab !== 'modified' &&
        entry.category !== activeTab
      ) {
        return false;
      }
      if (!q) return true;
      const curEn = draftOverrides[`${entry.key}.en`] ?? entry.defaultEn;
      const curKn = draftOverrides[`${entry.key}.kn`] ?? entry.defaultKn;
      return [
        entry.label,
        entry.key,
        entry.defaultEn,
        entry.defaultKn,
        curEn,
        curKn,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [activeTab, draftOverrides, searchText]);

  const filteredRules = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return draftRules;
    return draftRules.filter((r) =>
      `${r.find} ${r.replace}`.toLowerCase().includes(q)
    );
  }, [draftRules, searchText]);

  const updateField = (entryKey: string, lang: 'en' | 'kn', val: string, fallback: string) => {
    setStatusMsg(null);
    setDraftOverrides((prev) => {
      const next = { ...prev };
      const k = `${entryKey}.${lang}`;
      if (val === '' || val === fallback) {
        delete next[k];
      } else {
        next[k] = val;
      }
      return next;
    });
  };

  const resetEntry = (entryKey: string) => {
    setStatusMsg(null);
    setDraftOverrides((prev) => {
      const next = { ...prev };
      delete next[`${entryKey}.en`];
      delete next[`${entryKey}.kn`];
      return next;
    });
  };

  const addRule = () => {
    setStatusMsg(null);
    setActiveTab('rules');
    setDraftRules((prev) => [
      {
        id: `rule_${Date.now()}`,
        find: '',
        replace: '',
        enabled: true,
      },
      ...prev,
    ]);
  };

  const updateRule = (id: string, patch: Partial<WordReplacementRule>) => {
    setStatusMsg(null);
    setDraftRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...patch } : r))
    );
  };

  const removeRule = (id: string) => {
    setStatusMsg(null);
    setDraftRules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSave = async () => {
    if (!isAdmin || saving) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const cleanRules = draftRules.filter((r) => r.find.trim() !== '');
      const saved = await saveLanguageOverrides(
        {
          overrides: draftOverrides,
          wordRules: cleanRules,
        },
        { uid: actor.uid, username: actor.username }
      );
      applySavedLanguageDoc(saved);
      setStatusMsg({
        type: 'ok',
        text: bi(
          'Saved and applied across all screens and devices.',
          'ಉಳಿಸಲಾಗಿದೆ ಮತ್ತು ಎಲ್ಲಾ ಪರದೆಗಳು ಹಾಗೂ ಸಾಧನಗಳಲ್ಲಿ ತಕ್ಷಣ ಅನ್ವಯಿಸಲಾಗಿದೆ.'
        ),
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : bi(
                'Could not save language changes right now.',
                'ಭಾಷಾ ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
              ),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetAll = async () => {
    const ok = await confirm({
      title: bi('Reset all language edits?', 'ಎಲ್ಲಾ ಭಾಷಾ ಬದಲಾವಣೆಗಳನ್ನು ರೀಸೆಟ್ ಮಾಡುವುದೇ?'),
      message: bi(
        'This restores every Kannada and English label to its default text and removes all Find & Replace rules once you save.',
        'ಇದು ಎಲ್ಲಾ ಕನ್ನಡ ಮತ್ತು ಇಂಗ್ಲಿಷ್ ಪದಗಳನ್ನು ಮೂಲ ಸ್ಥಿತಿಗೆ ತರುತ್ತದೆ. ಉಳಿಸಿದ ನಂತರ ಎಲ್ಲಾ ಸಾಧನಗಳಲ್ಲಿ ಬದಲಾಗುತ್ತದೆ.'
      ),
      confirmLabel: bi('Reset to Defaults', 'ಮೂಲಕ್ಕೆ ತರಲು'),
      tone: 'danger',
    });
    if (!ok) return;
    setDraftOverrides({});
    setDraftRules([]);
    setStatusMsg(null);
  };

  const handleExportJson = () => {
    const data = JSON.stringify(
      { overrides: draftOverrides, wordRules: draftRules },
      null,
      2
    );
    const blob = new Blob([data], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `language-edits-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
        <Languages className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">
          {bi('Administrator Access Only', 'ಆಡಳಿತಾಧಿಕಾರಿ ಪ್ರವೇಶ ಮಾತ್ರ')}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          {bi(
            'Only the Office Administrator can edit office-wide Kannada and English labels.',
            'ಕನ್ನಡ ಮತ್ತು ಇಂಗ್ಲಿಷ್ ಪದಗಳನ್ನು ಸಂಪಾದಿಸಲು ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿಗೆ ಮಾತ್ರ ಅನುಮತಿ ಇದೆ.'
          )}
        </p>
      </div>
    );
  }

  const tabs: Array<{ id: FilterTab; label: string; count?: number }> = [
    { id: 'all', label: bi('All Labels', 'ಎಲ್ಲಾ ಪದಗಳು'), count: LANGUAGE_CATALOG.length },
    {
      id: 'office',
      label: bi(
        LANGUAGE_CATEGORY_LABELS.office.en,
        LANGUAGE_CATEGORY_LABELS.office.kn
      ),
    },
    {
      id: 'navigation',
      label: bi(
        LANGUAGE_CATEGORY_LABELS.navigation.en,
        LANGUAGE_CATEGORY_LABELS.navigation.kn
      ),
    },
    {
      id: 'intake',
      label: bi(
        LANGUAGE_CATEGORY_LABELS.intake.en,
        LANGUAGE_CATEGORY_LABELS.intake.kn
      ),
    },
    {
      id: 'dcbill',
      label: bi(
        LANGUAGE_CATEGORY_LABELS.dcbill.en,
        LANGUAGE_CATEGORY_LABELS.dcbill.kn
      ),
    },
    {
      id: 'officeBills',
      label: bi(
        LANGUAGE_CATEGORY_LABELS.officeBills.en,
        LANGUAGE_CATEGORY_LABELS.officeBills.kn
      ),
    },
    {
      id: 'auth',
      label: bi(
        LANGUAGE_CATEGORY_LABELS.auth.en,
        LANGUAGE_CATEGORY_LABELS.auth.kn
      ),
    },
    {
      id: 'common',
      label: bi(
        LANGUAGE_CATEGORY_LABELS.common.en,
        LANGUAGE_CATEGORY_LABELS.common.kn
      ),
    },
    {
      id: 'rules',
      label: bi('Find & Replace Rules', 'ಪದ ತಿದ್ದುಪಡಿ ನಿಯಮಗಳು'),
      count: activeRuleCount,
    },
    {
      id: 'modified',
      label: bi('Modified', 'ಬದಲಾದವು'),
      count: modifiedEntryCount,
    },
  ];

  const lastSavedText = langMeta.updatedAtIso
    ? `${langMeta.updatedByUsername ? `@${langMeta.updatedByUsername} · ` : ''}${new Date(
        langMeta.updatedAtIso
      ).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : null;

  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-24">
      {/* Page Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 font-display">
              {bi('Language & Kannada Spelling Editor', 'ಭಾಷೆ ಮತ್ತು ಕನ್ನಡ ಕಾಗುಣಿತ ಸಂಪಾದಕ')}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {bi(
                'Fix Kannada or English spelling once here—changes save to the cloud and update the Login page, menus, letterhead, and all staff devices immediately.',
                'ಕನ್ನಡ ಅಥವಾ ಇಂಗ್ಲಿಷ್ ಕಾಗುಣಿತವನ್ನು ಇಲ್ಲಿ ಒಮ್ಮೆ ಸರಿಪಡಿಸಿ — ಬದಲಾವಣೆಗಳು ಲಾಗಿನ್ ಪುಟ, ಮೆನು, ಲೆಟರ್‌ಹೆಡ್ ಮತ್ತು ಎಲ್ಲಾ ಸಾಧನಗಳಲ್ಲಿ ತಕ್ಷಣ ಅನ್ವಯವಾಗುತ್ತವೆ.'
              )}
            </p>
            {lastSavedText && (
              <p className="text-[11px] text-slate-500 tabular-nums">
                {bi('Last saved', 'ಕೊನೆಯದಾಗಿ ಉಳಿಸಿದ್ದು')}: {lastSavedText}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNudiEnabled(true);
                setShowKeypad(true);
              }}
              className={`h-9 px-3 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                nudiEnabled
                  ? 'bg-teal-50 text-teal-800 border-teal-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5 shrink-0" />
              <span>
                {nudiEnabled
                  ? bi('Nudi 6 Keypad', 'ನುಡಿ 6 ಕೀಪ್ಯಾಡ್')
                  : bi('Turn On Nudi 6', 'ನುಡಿ 6 ಆನ್ ಮಾಡಿ')}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{bi('Backup', 'ಬ್ಯಾಕಪ್')}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleResetAll()}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{bi('Reset All', 'ಎಲ್ಲಾ ರೀಸೆಟ್')}</span>
            </button>
          </div>
        </div>

        {/* Status feedback */}
        {statusMsg && (
          <div
            role={statusMsg.type === 'err' ? 'alert' : 'status'}
            className={`px-3.5 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2 border ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {statusMsg.type === 'ok' && (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Search + Category Filter Tabs */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={bi(
                'Search Kannada word, English label, or spelling mistake...',
                'ಕನ್ನಡ ಪದ, ಇಂಗ್ಲಿಷ್ ಲೇಬಲ್ ಅಥವಾ ತಪ್ಪು ಪದವನ್ನು ಹುಡುಕಿ...'
              )}
              className="w-full h-10 pl-9 pr-9 text-base sm:text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Clear search"
                className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-1.5 ${
                    selected
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        selected ? 'text-white/85' : 'text-slate-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Find & Replace Rules Tab */}
      {activeTab === 'rules' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {bi(
                  'Global Word Correction Rules (Fix Anywhere)',
                  'ಜಾಗತಿಕ ಪದ ತಿದ್ದುಪಡಿ ನಿಯಮಗಳು (ಎಲ್ಲೆಡೆ ಸರಿಪಡಿಸಿ)'
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {bi(
                  'Add a wrong Kannada or English word and its correct spelling. It will automatically fix that word across menus, Dashboard, Verifier, Payment, Reports, and modals.',
                  'ತಪ್ಪಾಗಿರುವ ಕನ್ನಡ ಅಥವಾ ಇಂಗ್ಲಿಷ್ ಪದ ಮತ್ತು ಸರಿಯಾದ ಪದವನ್ನು ಸೇರಿಸಿ. ಮೆನು, ಡ್ಯಾಶ್‌ಬೋರ್ಡ್, ಪರಿಶೀಲನೆ, ಪಾವತಿ, ವರದಿಗಳಲ್ಲೆಲ್ಲಾ ತಾನಾಗಿಯೇ ಸರಿಯಾಗುತ್ತದೆ.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={addRule}
              className="h-9 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{bi('Add Correction Rule', 'ಹೊಸ ನಿಯಮ ಸೇರಿಸಿ')}</span>
            </button>
          </div>

          {filteredRules.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-xs text-slate-500">
                {bi(
                  'No spelling correction rules added yet. Click "Add Correction Rule" to fix a word everywhere in the app.',
                  'ಇನ್ನೂ ಯಾವುದೇ ಪದ ತಿದ್ದುಪಡಿ ನಿಯಮ ಸೇರಿಸಿಲ್ಲ. ಪದವನ್ನು ಎಲ್ಲೆಡೆ ಸರಿಪಡಿಸಲು "ಹೊಸ ನಿಯಮ ಸೇರಿಸಿ" ಕ್ಲಿಕ್ ಮಾಡಿ.'
                )}
              </p>
              <button
                type="button"
                onClick={addRule}
                className="h-9 px-4 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{bi('Add First Rule', 'ಮೊದಲ ನಿಯಮ ಸೇರಿಸಿ')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3 items-end"
                >
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {bi('Wrong word to find', 'ಹುಡುಕಬೇಕಾದ ತಪ್ಪು ಪದ')}
                    </label>
                    <NudiInput
                      type="text"
                      value={rule.find}
                      onValueChange={(next) => updateRule(rule.id, { find: next })}
                      placeholder="e.g. ತಪ್ಪು ಪದ"
                      className="w-full h-10 px-3 text-base sm:text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {bi('Correct spelling to show', 'ತೋರಿಸಬೇಕಾದ ಸರಿಯಾದ ಪದ')}
                    </label>
                    <NudiInput
                      type="text"
                      value={rule.replace}
                      onValueChange={(next) =>
                        updateRule(rule.id, { replace: next })
                      }
                      placeholder="e.g. ಸರಿಯಾದ ಪದ"
                      className="w-full h-10 px-3 text-base sm:text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-teal-700"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none px-2 py-2">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) =>
                          updateRule(rule.id, { enabled: e.target.checked })
                        }
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span>{bi('Active', 'ಸಕ್ರಿಯ')}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => removeRule(rule.id)}
                      aria-label="Remove correction rule"
                      className="h-9 w-9 inline-flex items-center justify-center text-red-600 hover:bg-red-50 border border-slate-200 bg-white rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Editable Labels Table / Cards */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredEntries.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-slate-500">
              {activeTab === 'modified'
                ? bi(
                    'No labels have been modified yet.',
                    'ಇನ್ನೂ ಯಾವುದೇ ಪದಗಳನ್ನು ಬದಲಾಯಿಸಿಲ್ಲ.'
                  )
                : bi(
                    'No labels matched your search.',
                    'ನಿಮ್ಮ ಹುಡುಕಾಟಕ್ಕೆ ಯಾವುದೇ ಪದಗಳು ಸಿಗಲಿಲ್ಲ.'
                  )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {filteredEntries.map((entry) => {
                const knVal = draftOverrides[`${entry.key}.kn`] ?? entry.defaultKn;
                const enVal = draftOverrides[`${entry.key}.en`] ?? entry.defaultEn;
                const isModified =
                  knVal !== entry.defaultKn || enVal !== entry.defaultEn;
                const cat = LANGUAGE_CATEGORY_LABELS[entry.category];

                return (
                  <li
                    key={entry.key}
                    className={`p-4 sm:px-5 space-y-2.5 ${
                      isModified ? 'bg-teal-50/35' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-semibold text-slate-900">
                            {entry.label}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {uiLang === 'kn' ? cat.kn : cat.en}
                          </span>
                          {isModified && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="text-[11px] font-semibold text-teal-700">
                                {bi('Edited', 'ಬದಲಾಗಿದೆ')}
                              </span>
                            </>
                          )}
                        </div>
                        {entry.hint && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {entry.hint}
                          </p>
                        )}
                      </div>

                      {isModified && (
                        <button
                          type="button"
                          onClick={() => resetEntry(entry.key)}
                          className="px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{bi('Default', 'ಮೂಲ')}</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor={`lang-kn-${entry.key}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          ಕನ್ನಡ (Kannada)
                        </label>
                        <NudiInput
                          id={`lang-kn-${entry.key}`}
                          type="text"
                          value={knVal}
                          onValueChange={(next) =>
                            updateField(entry.key, 'kn', next, entry.defaultKn)
                          }
                          placeholder={entry.defaultKn}
                          className="w-full h-10 px-3 text-base sm:text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                        />
                        {knVal !== entry.defaultKn && (
                          <p className="mt-1 text-[11px] text-slate-400 truncate">
                            Default: {entry.defaultKn}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`lang-en-${entry.key}`}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          English
                        </label>
                        <input
                          id={`lang-en-${entry.key}`}
                          type="text"
                          value={enVal}
                          onChange={(e) =>
                            updateField(
                              entry.key,
                              'en',
                              e.target.value,
                              entry.defaultEn
                            )
                          }
                          placeholder={entry.defaultEn}
                          className="w-full h-10 px-3 text-base sm:text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                        />
                        {enVal !== entry.defaultEn && (
                          <p className="mt-1 text-[11px] text-slate-400 truncate">
                            Default: {entry.defaultEn}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Sticky Save Action Bar */}
      <div className="no-print sticky bottom-[72px] lg:bottom-4 z-20">
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg transition-colors ${
            hasUnsavedChanges
              ? 'bg-teal-900 text-white border-teal-800'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <p className="text-xs font-medium tabular-nums">
            {hasUnsavedChanges
              ? bi(
                  `Unsaved changes ready · ${modifiedEntryCount} labels edited · ${activeRuleCount} rules`,
                  `ಉಳಿಸದ ಬದಲಾವಣೆಗಳಿವೆ · ${modifiedEntryCount} ಪದಗಳು · ${activeRuleCount} ನಿಯಮಗಳು`
                )
              : bi(
                  `All changes saved · ${modifiedEntryCount} labels edited · ${activeRuleCount} rules`,
                  `ಎಲ್ಲಾ ಬದಲಾವಣೆಗಳು ಉಳಿಸಲ್ಪಟ್ಟಿವೆ · ${modifiedEntryCount} ಪದಗಳು · ${activeRuleCount} ನಿಯಮಗಳು`
                )}
          </p>

          <div className="flex items-center gap-2 ml-auto">
            {hasUnsavedChanges && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDraftOverrides({ ...langOverrides });
                  setDraftRules(wordRules.map((r) => ({ ...r })));
                  setStatusMsg(null);
                }}
                className="h-9 px-3 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded-lg whitespace-nowrap"
              >
                {bi('Discard', 'ರದ್ದುಮಾಡಿ')}
              </button>
            )}
            <button
              type="button"
              disabled={saving || !hasUnsavedChanges}
              onClick={() => void handleSave()}
              className={`h-9 px-4 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 ${
                hasUnsavedChanges
                  ? 'bg-white text-teal-900 hover:bg-slate-100'
                  : 'bg-teal-700 text-white'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? bi('Saving...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
                  : bi('Save Changes', 'ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
