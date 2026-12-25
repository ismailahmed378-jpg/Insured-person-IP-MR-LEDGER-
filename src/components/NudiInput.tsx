import React, { useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import {
  applyNudi6KagapaKey,
  applyNudi6PhoneticInput,
  convertPhoneticToKannada,
  NUDI_QUICK_CHARS,
} from '../utils/nudiKannada';

interface NudiInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onValueChange: (next: string) => void;
}

export const NudiInput: React.FC<NudiInputProps> = ({
  value,
  onValueChange,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const { nudiEnabled, nudiMode, activeInputRef } = useNudi();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || !nudiEnabled || nudiMode !== 'kagapa') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const el = e.currentTarget;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const mapped = applyNudi6KagapaKey(value, start, end, e.key);
    if (mapped) {
      e.preventDefault();
      onValueChange(mapped.nextValue);
      window.requestAnimationFrame(() => {
        if (inputRef.current) {
          inputRef.current.setSelectionRange(
            mapped.nextCursor,
            mapped.nextCursor
          );
        }
      });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (!nudiEnabled || nudiMode !== 'phonetic') {
      onValueChange(raw);
      return;
    }
    const cursor = e.target.selectionStart ?? raw.length;
    const { nextValue, nextCursor } = applyNudi6PhoneticInput(raw, cursor);
    onValueChange(nextValue);
    if (nextValue !== raw) {
      window.requestAnimationFrame(() => {
        inputRef.current?.setSelectionRange(nextCursor, nextCursor);
      });
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (nudiEnabled && nudiMode === 'phonetic' && /[a-zA-Z~]/.test(value)) {
      onValueChange(convertPhoneticToKannada(value));
    }
    onBlur?.(e);
  };

  return (
    <input
      {...rest}
      ref={inputRef}
      value={value}
      onFocus={(e) => {
        activeInputRef.current = e.currentTarget;
        onFocus?.(e);
      }}
      onKeyDown={handleKeyDown}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
};

interface NudiTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> {
  value: string;
  onValueChange: (next: string) => void;
}

export const NudiTextarea: React.FC<NudiTextareaProps> = ({
  value,
  onValueChange,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const { nudiEnabled, nudiMode, activeInputRef } = useNudi();
  const areaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || !nudiEnabled || nudiMode !== 'kagapa') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const el = e.currentTarget;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const mapped = applyNudi6KagapaKey(value, start, end, e.key);
    if (mapped) {
      e.preventDefault();
      onValueChange(mapped.nextValue);
      window.requestAnimationFrame(() => {
        if (areaRef.current) {
          areaRef.current.setSelectionRange(
            mapped.nextCursor,
            mapped.nextCursor
          );
        }
      });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const raw = e.target.value;
    if (!nudiEnabled || nudiMode !== 'phonetic') {
      onValueChange(raw);
      return;
    }
    const cursor = e.target.selectionStart ?? raw.length;
    const { nextValue, nextCursor } = applyNudi6PhoneticInput(raw, cursor);
    onValueChange(nextValue);
    if (nextValue !== raw) {
      window.requestAnimationFrame(() => {
        areaRef.current?.setSelectionRange(nextCursor, nextCursor);
      });
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLTextAreaElement>) => {
    if (nudiEnabled && nudiMode === 'phonetic' && /[a-zA-Z~]/.test(value)) {
      onValueChange(convertPhoneticToKannada(value));
    }
    onBlur?.(e);
  };

  return (
    <textarea
      {...rest}
      ref={areaRef}
      value={value}
      onFocus={(e) => {
        activeInputRef.current = e.currentTarget;
        onFocus?.(e);
      }}
      onKeyDown={handleKeyDown}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
};

export const NudiKeypadFloating: React.FC = () => {
  const { nudiEnabled, nudiMode, showKeypad, setShowKeypad, insertKannadaChar } =
    useNudi();

  if (!nudiEnabled || !showKeypad) return null;

  return (
    <div className="no-print fixed inset-x-2 bottom-[72px] lg:inset-x-auto lg:right-6 lg:bottom-6 z-50 lg:w-96 bg-white border border-slate-200 rounded-xl shadow-xl p-3 max-h-[60vh] overflow-y-auto">
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
        <span className="text-xs font-semibold text-slate-900">
          Nudi 6.0 Kannada Virtual Keys (
          {nudiMode === 'kagapa' ? 'KaGaPa' : 'Phonetic'})
        </span>
        <button
          type="button"
          onClick={() => setShowKeypad(false)}
          aria-label="Close virtual keypad"
          className="p-1 text-slate-400 hover:text-slate-700 rounded"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-[11px] text-slate-500 mb-2">
        {nudiMode === 'kagapa'
          ? 'KaGaPa: k=ಕ, K=ಖ, g=ಗ, c=ಚ, j=ಜ, t=ತ, d=ದ, n=ನ, p=ಪ, b=ಬ, m=ಮ, f=್ (vattu)'
          : 'Phonetic: Type English + Space/Tab (e.g. belawadi -> ಬೆಳವಾಡಿ, ramesh -> ರಮೇಶ್)'}
      </p>
      <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-10 gap-1.5 lg:gap-1">
        {NUDI_QUICK_CHARS.map((item) => (
          <button
            key={item.value}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              insertKannadaChar(item.value);
            }}
            className="min-h-10 lg:min-h-0 py-1.5 text-base lg:text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded hover:bg-teal-50 hover:border-teal-300"
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export const Nudi6Toolbar: React.FC<{
  layout?: 'inline' | 'stacked';
  renderKeypad?: boolean;
}> = ({ layout = 'inline', renderKeypad = true }) => {
  const {
    uiLang,
    setUiLang,
    nudiEnabled,
    setNudiEnabled,
    nudiMode,
    setNudiMode,
    showKeypad,
    setShowKeypad,
    insertKannadaChar,
  } = useNudi();

  const isStacked = layout === 'stacked';

  return (
    <div
      className={`no-print relative ${
        isStacked
          ? 'flex flex-col gap-2.5 w-full'
          : 'flex items-center gap-1.5 sm:gap-2 shrink-0'
      }`}
    >
      {/* Single Bilingual Language Toggle (EN | ಕನ್ನಡ | Both Print) */}
      <div
        role="group"
        aria-label="Language mode"
        className={`flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 ${
          isStacked ? 'w-full' : 'shrink-0'
        }`}
      >
        {(
          [
            { id: 'en' as const, label: 'EN', title: 'English interface' },
            { id: 'kn' as const, label: 'ಕನ್ನಡ', title: 'Kannada interface' },
            { id: 'both' as const, label: 'Both', title: 'Both (Print bilingual)' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            title={opt.title}
            aria-pressed={uiLang === opt.id}
            onClick={() => setUiLang(opt.id)}
            className={`${isStacked ? 'flex-1 py-2' : 'px-1.5 sm:px-2 py-1'} text-xs sm:text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
              uiLang === opt.id
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Built-in Nudi 6 Typing Toggle */}
      <button
        type="button"
        onClick={() => setNudiEnabled(!nudiEnabled)}
        title="Built-in Kannada Nudi 6 Typing"
        className={`${
          isStacked ? 'w-full justify-between px-3 py-2.5' : 'px-2 sm:px-2.5 py-1.5'
        } text-xs sm:text-[11px] font-medium rounded-lg border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
          nudiEnabled
            ? 'bg-teal-700 text-white border-teal-700'
            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <Keyboard className="w-3.5 h-3.5" />
          <span>Nudi 6</span>
        </span>
        <span className="font-semibold">{nudiEnabled ? 'ON' : 'OFF'}</span>
      </button>

      {nudiEnabled && (
        <div className={isStacked ? 'flex items-center gap-2' : 'contents'}>
          <select
            aria-label="Nudi 6 Layout Mode"
            value={nudiMode}
            onChange={(e) =>
              setNudiMode(e.target.value as 'phonetic' | 'kagapa')
            }
            className={`${
              isStacked ? 'flex-1' : 'shrink-0'
            } px-2 py-2 text-xs sm:text-[11px] border border-slate-200 rounded-lg bg-white text-slate-800`}
          >
            <option value="phonetic">Nudi 6 Phonetic</option>
            <option value="kagapa">Nudi 6 KaGaPa</option>
          </select>

          <button
            type="button"
            onClick={() => setShowKeypad(!showKeypad)}
            className="px-3 py-2 text-xs sm:text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {showKeypad ? 'Hide Keys' : 'ಕನ್ನಡ Keys'}
          </button>
        </div>
      )}

      {renderKeypad && nudiEnabled && showKeypad && (
        <div className="fixed inset-x-2 bottom-20 lg:absolute lg:inset-auto lg:right-0 lg:top-10 z-50 lg:w-96 bg-white border border-slate-200 rounded-xl shadow-lg p-3 max-h-[60vh] overflow-y-auto">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-900">
              Nudi 6.0 Kannada Virtual Keys (
              {nudiMode === 'kagapa' ? 'KaGaPa' : 'Phonetic'})
            </span>
            <button
              type="button"
              onClick={() => setShowKeypad(false)}
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-slate-500 mb-2">
            {nudiMode === 'kagapa'
              ? 'KaGaPa: k=ಕ, K=ಖ, g=ಗ, c=ಚ, j=ಜ, t=ತ, d=ದ, n=ನ, p=ಪ, b=ಬ, m=ಮ, f=್ (vattu)'
              : 'Phonetic: Type English + Space/Tab (e.g. belawadi -> ಬೆಳವಾಡಿ, ramesh -> ರಮೇಶ್)'}
          </p>
          <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-10 gap-1.5 lg:gap-1">
            {NUDI_QUICK_CHARS.map((item) => (
              <button
                key={item.value}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertKannadaChar(item.value);
                }}
                className="min-h-10 lg:min-h-0 py-1.5 text-base lg:text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded hover:bg-teal-50 hover:border-teal-300"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
