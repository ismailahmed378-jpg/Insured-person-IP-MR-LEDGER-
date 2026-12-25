import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import {
  formatRs,
  getClaimDisplayStatus,
  ReimbursementClaim,
} from '../types/claims';

interface GlobalClaimSearchProps {
  claims: ReimbursementClaim[];
  onSelectClaim: (claimId: string) => void;
}

export const GlobalClaimSearch: React.FC<GlobalClaimSearchProps> = ({
  claims,
  onSelectClaim,
}) => {
  const { bi } = useNudi();
  const [queryText, setQueryText] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      window.requestAnimationFrame(() => mobileInputRef.current?.focus());
    }
  }, [mobileOpen]);

  const trimmed = queryText.trim().toLowerCase();

  const matches = useMemo(() => {
    if (!trimmed) return [];
    const results: ReimbursementClaim[] = [];
    for (const c of claims) {
      const haystack = [
        c.serialNumber,
        c.insuredNumber,
        c.insuredFullName,
        c.mobileNumber,
        c.billNumber,
        c.bankUtrNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (haystack.includes(trimmed)) {
        results.push(c);
        if (results.length >= 8) break;
      }
    }
    return results;
  }, [claims, trimmed]);

  const handlePick = (claimId: string) => {
    setDropdownOpen(false);
    setMobileOpen(false);
    setQueryText('');
    onSelectClaim(claimId);
  };

  const resultsList = (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[60dvh] overflow-y-auto">
      {matches.length === 0 ? (
        <p className="px-4 py-5 text-xs text-slate-500 text-center">
          {bi(
            `No matching bills found for "${queryText.trim()}"`,
            `"${queryText.trim()}" ಗೆ ಯಾವುದೇ ಬಿಲ್ ಸಿಗಲಿಲ್ಲ`
          )}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {matches.map((c) => {
            const amount =
              c.status === 'settled' || c.status === 'statement_ready'
                ? c.approvedAmount || c.claimedAmount
                : c.claimedAmount;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => handlePick(c.id)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-teal-50/70 focus:bg-teal-50/70 transition-colors"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {c.insuredFullName || 'Unnamed IP'}
                    </span>
                    <span className="text-xs font-mono font-semibold text-slate-800 tabular-nums shrink-0">
                      {formatRs(amount)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500">
                    <span className="font-mono text-teal-800 tabular-nums">
                      #{c.serialNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      IP {c.insuredNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">
                      {getClaimDisplayStatus(c)}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <div className="no-print relative flex items-center" ref={rootRef}>
      {/* Desktop / Tablet inline search */}
      <div className="hidden md:block relative w-56 lg:w-64 xl:w-80">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={queryText}
          onFocus={() => setDropdownOpen(true)}
          onChange={(e) => {
            setQueryText(e.target.value);
            setDropdownOpen(true);
          }}
          placeholder={bi(
            'Search IP, S.No., Name, Mobile...',
            'IP, ಕ್ರ.ಸಂ., ಹೆಸರು, ಮೊಬೈಲ್ ಹುಡುಕಿ...'
          )}
          aria-label="Search bills by IP number, serial number, name, or mobile"
          className="w-full h-9 pl-8 pr-8 text-xs bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 transition-colors"
        />
        {queryText && (
          <button
            type="button"
            onClick={() => setQueryText('')}
            aria-label="Clear search"
            className="p-1 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {dropdownOpen && trimmed.length > 0 && (
          <div className="absolute right-0 left-0 top-full mt-2 z-50 min-w-[300px]">
            {resultsList}
          </div>
        )}
      </div>

      {/* Mobile search trigger icon */}
      <button
        type="button"
        onClick={() => setMobileOpen((prev) => !prev)}
        aria-label="Search bills"
        aria-expanded={mobileOpen}
        className={`md:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
          mobileOpen
            ? 'bg-teal-50 text-teal-800 border-teal-300'
            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
        }`}
      >
        <Search className="w-4 h-4" />
      </button>

      {/* Mobile slide-down search bar */}
      {mobileOpen && (
        <>
          <div
            className="md:hidden fixed inset-0 z-30 bg-slate-900/20"
            onClick={() => setMobileOpen(false)}
          />
          <div className="md:hidden fixed inset-x-3 top-[60px] z-50 space-y-2">
            <div className="bg-white border border-slate-200 rounded-xl shadow-xl p-2 flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 ml-1 shrink-0" />
              <input
                ref={mobileInputRef}
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder={bi(
                  'IP No., S.No., Name, Mobile...',
                  'IP ಸಂ., ಕ್ರ.ಸಂ., ಹೆಸರು, ಮೊಬೈಲ್...'
                )}
                className="flex-1 min-w-0 h-9 text-base bg-transparent text-slate-900 placeholder:text-slate-400 placeholder:text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setQueryText('');
                  setMobileOpen(false);
                }}
                aria-label="Close search"
                className="p-2 text-slate-500 hover:text-slate-800 rounded-lg shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {trimmed.length > 0 && resultsList}
          </div>
        </>
      )}
    </div>
  );
};
