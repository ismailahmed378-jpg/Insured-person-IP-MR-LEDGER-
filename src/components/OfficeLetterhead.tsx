import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import { OFFICE_INFO } from '../types/claims';
import { UiLanguage } from '../utils/nudiKannada';

interface OfficeLetterheadProps {
  compact?: boolean;
  lang?: UiLanguage;
  printCompact?: boolean;
}

export const OfficeLetterhead: React.FC<OfficeLetterheadProps> = ({
  compact = false,
  lang,
  printCompact = false,
}) => {
  const { uiLang, officeEn, officeKn } = useNudi();
  const { currentFyShort } = useLiveCalendar();
  const effectiveLang = lang ?? uiLang;
  const isKn = effectiveLang === 'kn';
  const isBoth = effectiveLang === 'both';
  const [expanded, setExpanded] = useState(false);

  const govText = isKn
    ? officeKn.government
    : isBoth
      ? `${officeEn.government} · ${officeKn.government}`
      : officeEn.government;
  const titleText = isKn ? officeKn.title : officeEn.title;
  const dispText = isKn ? officeKn.dispensary : officeEn.dispensary;
  const addrText = isKn ? officeKn.address : officeEn.address;

  return (
    <div
      className={
        printCompact
          ? 'py-0.5 flex items-center gap-2 min-w-0'
          : compact
            ? 'py-1.5 sm:py-2 flex items-center gap-2.5 sm:gap-3'
            : 'px-3 py-2.5 sm:px-4 sm:py-3 bg-white border border-slate-200 rounded-xl print:p-2 print:border-slate-300'
      }
    >
      <div className={`flex items-center justify-between ${printCompact ? 'gap-2' : 'gap-2.5 sm:gap-4'} w-full min-w-0`}>
        <div className={`flex items-center ${printCompact ? 'gap-2' : 'gap-2.5 sm:gap-3.5'} min-w-0`}>
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Medical Services Karnataka Logo"
            referrerPolicy="no-referrer"
            className={`${
              printCompact
                ? 'w-8 h-8 sm:w-9 sm:h-9 rounded-lg'
                : compact
                  ? 'w-9 h-9 sm:w-10 sm:h-10 rounded-lg'
                  : 'w-10 h-10 sm:w-12 sm:h-12 rounded-xl shadow-xs'
            } object-contain shrink-0`}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p
                className={`${
                  printCompact ? 'text-[8.5px]' : 'text-[11px]'
                } font-semibold text-[#B45309] leading-tight truncate print:whitespace-normal print:overflow-visible`}
              >
                {govText}
              </p>
              <span
                className={`${
                  printCompact ? 'text-[8px]' : 'text-[11px]'
                } font-semibold text-slate-500 tabular-nums whitespace-nowrap`}
              >
                FY {currentFyShort}
              </span>
            </div>
            <p
              className={`${
                printCompact ? 'text-[10px]' : 'text-xs sm:text-sm'
              } font-bold text-teal-700 leading-snug truncate sm:whitespace-normal print:whitespace-normal print:overflow-visible`}
            >
              {dispText}
            </p>
            {isBoth && (
              <p
                className={`${
                  printCompact ? 'text-[9px]' : 'text-[11px]'
                } font-semibold text-slate-700 leading-snug truncate sm:whitespace-normal print:whitespace-normal print:overflow-visible`}
              >
                {officeKn.dispensary}
              </p>
            )}
            {/* Full title & address always visible on compact/preview, tablet/desktop & print */}
            <div
              className={
                compact || printCompact
                  ? `block ${printCompact ? 'mt-0 space-y-0' : 'mt-0.5 space-y-0.5'}`
                  : 'hidden sm:block print:block mt-0.5 space-y-0.5'
              }
            >
              <p
                className={`${
                  printCompact ? 'text-[8.5px]' : 'text-[11px]'
                } font-medium text-slate-700 leading-snug`}
              >
                {titleText}
                {isBoth ? ` · ${officeKn.title}` : ''}
              </p>
              <p
                className={`${
                  printCompact ? 'text-[8px]' : 'text-[11px]'
                } text-slate-500 leading-snug`}
              >
                {addrText}
                {isBoth ? ` · ${officeKn.address}` : ''}
              </p>
            </div>
          </div>
        </div>

        {!compact && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Hide office address' : 'Show office address'}
            className="sm:hidden print:hidden px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>{expanded ? 'Hide' : 'Address'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Expandable official title & address on mobile */}
      {!compact && expanded && (
        <div className="sm:hidden print:hidden mt-2.5 pt-2.5 border-t border-slate-100 space-y-1 text-[11px] leading-snug">
          <p className="font-medium text-slate-800">{titleText}</p>
          <p className="text-slate-600">{addrText}</p>
          {(isKn || isBoth) && (
            <p className="text-[10px] text-slate-500 pt-0.5">
              {isBoth
                ? `${officeKn.title} · ${officeKn.address}`
                : `${officeEn.government} · ${officeEn.title}, ${officeEn.dispensary}`}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
