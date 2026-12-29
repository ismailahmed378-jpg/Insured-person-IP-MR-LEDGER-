import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Languages,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { Nudi6Toolbar } from './NudiInput';
import { PWAInstallButton } from './PWAInstallButton';
import { SecurityToolbarControl } from './SecurityToolbarControl';
import { ThemeToolbarControl } from './ThemeToolbarControl';

type OptionsTab = 'lang' | 'theme' | 'security';

interface WorkspaceOptionsMenuProps {
  userUid: string;
  isAdmin: boolean;
  onOpenLanguageEditor?: () => void;
}

export const WorkspaceOptionsMenu: React.FC<WorkspaceOptionsMenuProps> = ({
  userUid,
  isAdmin,
  onOpenLanguageEditor,
}) => {
  const { uiLang, nudiEnabled, bi, t } = useNudi();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<OptionsTab>('lang');
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const activeTab: OptionsTab = !isAdmin && tab === 'theme' ? 'lang' : tab;
  const langBadge = uiLang === 'kn' ? 'ಕನ್ನಡ' : uiLang === 'both' ? 'EN+ಕ' : 'EN';

  return (
    <div className="no-print relative shrink-0" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Language, Nudi 6, Theme and Security options"
        title={bi(
          'Language, Nudi 6, Theme & Security',
          'ಭಾಷೆ, ನುಡಿ 6, ಥೀಮ್ ಮತ್ತು ಭದ್ರತೆ'
        )}
        className={`h-9 px-2.5 sm:px-3 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
          open || nudiEnabled
            ? 'bg-teal-50 text-teal-800 border-teal-300'
            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden xl:inline">{t('common.options', 'Options', 'ಆಯ್ಕೆಗಳು')}</span>
        <span className="hidden sm:inline text-[11px] font-semibold text-teal-800">
          {nudiEnabled ? 'Nudi' : langBadge}
        </span>
      </button>

      {open && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-30 bg-slate-900/20"
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-label="Workspace display and security options"
            className="fixed inset-x-3 top-[60px] sm:left-auto sm:right-3 sm:w-[360px] lg:absolute lg:inset-auto lg:right-0 lg:top-full lg:mt-2 lg:w-[380px] z-50 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[80dvh]"
          >
            {/* Header + Tabs */}
            <div className="px-3.5 pt-3 pb-2.5 border-b border-slate-100 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  {bi(
                    'Display, Language & Security',
                    'ವಿನ್ಯಾಸ, ಭಾಷೆ ಮತ್ತು ಭದ್ರತೆ'
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close options menu"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Options sections"
                className={`grid ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 bg-slate-100 rounded-lg`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'lang'}
                  onClick={() => setTab('lang')}
                  className={`py-1.5 px-2 text-[11px] font-semibold rounded-md inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                    activeTab === 'lang'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Keyboard className="w-3 h-3 shrink-0" />
                  <span>{bi('Language', 'ಭಾಷೆ')}</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'theme'}
                    onClick={() => setTab('theme')}
                    className={`py-1.5 px-2 text-[11px] font-semibold rounded-md inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                      activeTab === 'theme'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Palette className="w-3 h-3 shrink-0" />
                    <span>{bi('Theme', 'ಥೀಮ್')}</span>
                  </button>
                )}

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'security'}
                  onClick={() => setTab('security')}
                  className={`py-1.5 px-2 text-[11px] font-semibold rounded-md inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                    activeTab === 'security'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  <span>{bi('Security', 'ಭದ್ರತೆ')}</span>
                </button>
              </div>
            </div>

            {/* Tab Content */}
            <div className="p-3.5 overflow-y-auto flex-1">
              {activeTab === 'lang' && (
                <div className="space-y-3">
                  <Nudi6Toolbar layout="stacked" renderKeypad={false} />
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {bi(
                      'When Nudi 6 virtual keys are turned on, the keypad stays open while you type in any form.',
                      'ನುಡಿ 6 ಕೀಪ್ಯಾಡ್ ಆನ್ ಮಾಡಿದರೆ, ಯಾವುದೇ ಫಾರ್ಮ್‌ನಲ್ಲಿ ಟೈಪ್ ಮಾಡುವಾಗ ಕೀಪ್ಯಾಡ್ ತೆರೆದಿರುತ್ತದೆ.'
                    )}
                  </p>
                  {isAdmin && onOpenLanguageEditor && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenLanguageEditor();
                      }}
                      className="w-full min-h-[38px] px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Languages className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {bi(
                          'Edit Kannada & English Labels',
                          'ಕನ್ನಡ & ಇಂಗ್ಲಿಷ್ ಪದಗಳನ್ನು ತಿದ್ದುಪಡಿ ಮಾಡಿ'
                        )}
                      </span>
                    </button>
                  )}
                  <div className="pt-2.5 border-t border-slate-100 empty:hidden">
                    <PWAInstallButton />
                  </div>
                </div>
              )}

              {activeTab === 'theme' && isAdmin && (
                <ThemeToolbarControl embedded />
              )}

              {activeTab === 'security' && (
                <SecurityToolbarControl
                  userUid={userUid}
                  isAdmin={isAdmin}
                  embedded
                  onActionClose={() => setOpen(false)}
                />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
