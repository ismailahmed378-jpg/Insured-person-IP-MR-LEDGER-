import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import { OFFICE_INFO } from '../types/claims';
import { KANNADA_OFFICE_INFO } from '../utils/nudiKannada';

interface OfficeLetterheadProps {
  compact?: boolean;
}

export const OfficeLetterhead: React.FC<OfficeLetterheadProps> = ({
  compact = false,
}) => {
  const { uiLang } = useNudi();
  const { currentFyShort } = useLiveCalendar();
  const isKn = uiLang === 'kn';
  const isBoth = uiLang === 'both';
  const [expanded, setExpanded] = useState(false);

  const govText = isKn
    ? KANNADA_OFFICE_INFO.government
    : isBoth
      ? `${OFFICE_INFO.government} · ${KANNADA_OFFICE_INFO.government}`
      : OFFICE_INFO.government;
  const titleText = isKn ? KANNADA_OFFICE_INFO.title : OFFICE_INFO.title;
  const dispText = isKn ? KANNADA_OFFICE_INFO.dispensary : OFFICE_INFO.dispensary;
  const addrText = isKn ? KANNADA_OFFICE_INFO.address : OFFICE_INFO.address;

  return (
    <div
      className={
        compact
          ? 'py-1.5 sm:py-2 flex items-center gap-2.5 sm:gap-3'
          : 'px-3 py-2.5 sm:px-4 sm:py-3 bg-white border border-slate-200 rounded-xl print:p-2 print:border-slate-300'
      }
    >
      <div className="flex items-center justify-between gap-2.5 sm:gap-4 w-full">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Medical Services Karnataka Logo"
            referrerPolicy="no-referrer"
            className={`${
              compact
                ? 'w-9 h-9 sm:w-10 sm:h-10'
                : 'w-9 h-9 sm:w-12 sm:h-12'
            } object-contain rounded-lg border border-amber-200/80 bg-white shrink-0`}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="text-[11px] font-semibold text-[#B45309] leading-tight truncate">
                {govText}
              </p>
              <span className="text-[10px] font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                FY {currentFyShort}
              </span>
            </div>
            <p className="text-xs sm:text-sm font-bold text-[#0F3D5E] leading-snug truncate sm:whitespace-normal">
              {dispText}
            </p>
            {isBoth && (
              <p className="text-[11px] font-semibold text-slate-700 leading-snug truncate sm:whitespace-normal">
                {KANNADA_OFFICE_INFO.dispensary}
              </p>
            )}
            {/* Full title & address always visible on tablet/desktop & print */}
            <div className="hidden sm:block print:block mt-0.5 space-y-0.5">
              <p className="text-[11px] font-medium text-slate-700 leading-snug">
                {titleText}
                {isBoth ? ` · ${KANNADA_OFFICE_INFO.title}` : ''}
              </p>
              <p className="text-[11px] text-slate-500 leading-snug">
                {addrText}
                {isBoth ? ` · ${KANNADA_OFFICE_INFO.address}` : ''}
                {isKn ? ` · ${OFFICE_INFO.government}` : ''}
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
                ? `${KANNADA_OFFICE_INFO.title} · ${KANNADA_OFFICE_INFO.address}`
                : `${OFFICE_INFO.government} · ${OFFICE_INFO.title}, ${OFFICE_INFO.dispensary}`}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
