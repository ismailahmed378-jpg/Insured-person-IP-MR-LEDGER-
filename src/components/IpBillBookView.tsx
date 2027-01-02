import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Printer, RefreshCw, Search, X } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { useLiveCalendar } from '../hooks/useLiveCalendar';
import { formatFriendlyError } from '../lib/firebase';
import {
  fetchDcBills,
  parseIncludedClaimIds,
} from '../services/dcBillService';
import {
  fetchIpBillBookPrints,
  IpBillBookPrintRecord,
  parseIpBillBookIdList,
} from '../services/ipBillBookPrintService';
import {
  DcBillRecord,
  getFinancialYearOptions,
  IpBankAccount,
  ReimbursementClaim,
  StaffPublic,
} from '../types/claims';
import { MrIpBillBookReportSection } from './MrIpBillBookReportSection';
import { OfficeLetterhead } from './OfficeLetterhead';

const LazyPharmacistCaseWorkView = React.lazy(() =>
  import('./PharmacistCaseWorkView').then((m) => ({
    default: m.PharmacistCaseWorkView,
  }))
);

type BillBookTab = 'pending' | 'printed';

function toShortFy(raw: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  return clean.replace(/^(\d{4})-\d{2}(\d{2})$/, '$1-$2');
}

interface IpBillBookViewProps {
  claims: ReimbursementClaim[];
  bankMap: Record<string, IpBankAccount>;
  actor: StaffPublic;
  onSelectClaim: (claimId: string) => void;
  onNewBill?: () => void;
  onDcBillMutated?: () => void;
  refreshTick?: number;
  onOpenDcBill?: (billId: string) => void;
}

export const IpBillBookView: React.FC<IpBillBookViewProps> = ({
  claims,
  bankMap,
  actor,
  onSelectClaim,
  onNewBill,
  onDcBillMutated,
  refreshTick = 0,
  onOpenDcBill,
}) => {
  const { uiLang } = useNudi();
  const isKn = uiLang === 'kn';
  const isBoth = uiLang === 'both';
  const bi = (en: string, kn: string) => (isKn ? kn : isBoth ? `${en} · ${kn}` : en);

  const { currentFyShort } = useLiveCalendar();

  const [activeTab, setActiveTab] = useState<BillBookTab>('pending');
  const [selectedFy, setSelectedFy] = useState<string>(currentFyShort);
  const [showAllDcBills, setShowAllDcBills] = useState(false);
  const [search, setSearch] = useState('');

  const [savedDcBills, setSavedDcBills] = useState<DcBillRecord[]>([]);
  const [dcBillsLoading, setDcBillsLoading] = useState(false);
  const [dcBillsError, setDcBillsError] = useState<string | null>(null);
  const [dcLocalTick, setDcLocalTick] = useState(0);

  const [ipBillBookPrints, setIpBillBookPrints] = useState<IpBillBookPrintRecord[]>([]);
  const [ipBillBookPrintsLoading, setIpBillBookPrintsLoading] = useState(false);
  const [ipBillBookPrintTick, setIpBillBookPrintTick] = useState(0);

  const [openedDcBill, setOpenedDcBill] = useState<DcBillRecord | null>(null);

  const prevFyRef = React.useRef(currentFyShort);
  useEffect(() => {
    if (prevFyRef.current !== currentFyShort) {
      const oldFy = prevFyRef.current;
      prevFyRef.current = currentFyShort;
      setSelectedFy((prev) => (prev === oldFy ? currentFyShort : prev));
    }
  }, [currentFyShort]);

  const requiredFyShorts = useMemo(() => {
    if (showAllDcBills) return undefined;
    const fy = toShortFy(selectedFy || currentFyShort);
    return fy ? [fy] : undefined;
  }, [showAllDcBills, selectedFy, currentFyShort]);

  const requiredFyShortsKey = requiredFyShorts ? requiredFyShorts.join(',') : 'ALL';

  useEffect(() => {
    let cancelled = false;
    setDcBillsLoading(true);
    setDcBillsError(null);
    const fyShorts = requiredFyShortsKey === 'ALL' ? undefined : requiredFyShortsKey.split(',');
    fetchDcBills({
      fyShorts,
      forceRefresh: dcLocalTick > 0 || refreshTick > 0,
    })
      .then((list) => {
        if (!cancelled) setSavedDcBills(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setSavedDcBills([]);
          setDcBillsError(formatFriendlyError(err, 'Unable to load saved DC Bills.'));
        }
      })
      .finally(() => {
        if (!cancelled) setDcBillsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTick, dcLocalTick, requiredFyShortsKey]);

  useEffect(() => {
    let cancelled = false;
    setIpBillBookPrintsLoading(true);
    const fyShorts = requiredFyShortsKey === 'ALL' ? undefined : requiredFyShortsKey.split(',');
    fetchIpBillBookPrints({
      fyShorts,
      forceRefresh: ipBillBookPrintTick > 0 || refreshTick > 0,
    })
      .then((list) => {
        if (!cancelled) setIpBillBookPrints(list);
      })
      .catch(() => {
        if (!cancelled) setIpBillBookPrints([]);
      })
      .finally(() => {
        if (!cancelled) setIpBillBookPrintsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTick, dcLocalTick, ipBillBookPrintTick, requiredFyShortsKey]);

  useEffect(() => {
    if (!openedDcBill) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenedDcBill(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [openedDcBill]);

  const claimById = useMemo(() => {
    const map = new Map<string, ReimbursementClaim>();
    for (const c of claims) map.set(c.id, c);
    return map;
  }, [claims]);

  const availableFys = useMemo(() => {
    return getFinancialYearOptions([
      currentFyShort,
      ...claims.map((c) => c.financialYear),
      ...savedDcBills.map((b) => b.financialYearShort),
    ]);
  }, [claims, savedDcBills, currentFyShort]);

  const filteredDcBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    const targetShort = toShortFy(selectedFy);
    return savedDcBills.filter((b) => {
      if (!showAllDcBills && targetShort && toShortFy(b.financialYearShort) !== targetShort) {
        return false;
      }
      if (q) {
        const includedIds = parseIncludedClaimIds(b.includedClaimIdsJson) || [];
        const claimHay = includedIds
          .map((id) => {
            const c = claimById.get(id);
            return c ? `${c.serialNumber} ${c.insuredFullName} ${c.insuredNumber}` : '';
          })
          .join(' ');
        const hay = [b.dcBillNumber, b.billDate, b.financialYearShort, claimHay]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [savedDcBills, showAllDcBills, selectedFy, search, claimById]);

  const printedIpBillBookDcIds = useMemo(() => {
    const ids = new Set<string>();
    for (const rec of ipBillBookPrints) {
      for (const id of parseIpBillBookIdList(rec.includedDcBillIdsJson)) {
        ids.add(id);
      }
    }
    return ids;
  }, [ipBillBookPrints]);

  const pendingIpBillBookCount = useMemo(() => {
    const source = showAllDcBills ? savedDcBills : filteredDcBills;
    return source.filter((b) => !printedIpBillBookDcIds.has(b.id)).length;
  }, [showAllDcBills, savedDcBills, filteredDcBills, printedIpBillBookDcIds]);

  const periodLabel = showAllDcBills
    ? 'All Financial Years'
    : `Financial Year ${selectedFy || currentFyShort}`;

  const handleOpenSavedDcBill = (bill: DcBillRecord) => {
    if (actor) {
      setOpenedDcBill(bill);
    } else if (onOpenDcBill) {
      onOpenDcBill(bill.id);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-5">
      <div className="no-print">
        <OfficeLetterhead />
      </div>

      {/* Page Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-base sm:text-xl font-bold text-slate-900 leading-snug flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-teal-700 shrink-0" />
            <span>
              {activeTab === 'pending'
                ? bi(
                    'MR Insured Person (IP) Bill Book',
                    'MR ವಿಮಾದಾರರ (IP) ಬಿಲ್ ಪುಸ್ತಕ'
                  )
                : bi(
                    'MR IP Bill Book — Printed Copies',
                    'MR IP ಬಿಲ್ ಪುಸ್ತಕ — ಮುದ್ರಿತ ಪ್ರತಿಗಳು'
                  )}
            </span>
          </h1>
          <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500">
            {activeTab === 'pending'
              ? bi(
                  'Kannada-header financial-year register of pending (unprinted) DC Bills. Printing saves a copy to Printed Book.',
                  'ಮುದ್ರಿಸದ ಬಾಕಿ DC ಬಿಲ್‌ಗಳ ಕನ್ನಡ-ಶೀರ್ಷಿಕೆ ಆರ್ಥಿಕ ವರ್ಷದ ರಿಜಿಸ್ಟರ್. ಮುದ್ರಿಸಿದ ನಂತರ Printed Book ನಲ್ಲಿ ಉಳಿಯುತ್ತದೆ.'
                )
              : bi(
                  'Archive of printed MR Insured Person (IP) Bill Book copies.',
                  'ಮುದ್ರಿತ MR ವಿಮಾದಾರರ (IP) ಬಿಲ್ ಪುಸ್ತಕ ಪ್ರತಿಗಳ ಸಂಗ್ರಹ.'
                )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setDcLocalTick((t) => t + 1);
            setIpBillBookPrintTick((t) => t + 1);
          }}
          disabled={dcBillsLoading || ipBillBookPrintsLoading}
          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${
              dcBillsLoading || ipBillBookPrintsLoading ? 'animate-spin' : ''
            }`}
          />
          <span>{bi('Refresh', 'ರಿಫ್ರೆಶ್')}</span>
        </button>
      </div>

      {/* 2 Simple Tabs: Pending Print Copy vs Printed Book */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-1 inline-flex flex-wrap items-center gap-1 max-w-full">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeTab === 'pending'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>{bi('Pending Print Copy', 'ಬಾಕಿ ಮುದ್ರಣ ಪ್ರತಿ')}</span>
          <span
            className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
              activeTab === 'pending'
                ? 'bg-white/20 text-white'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {pendingIpBillBookCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('printed')}
          className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeTab === 'printed'
              ? 'bg-teal-700 text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{bi('Printed Book', 'ಮುದ್ರಿತ ಪುಸ್ತಕ')}</span>
          <span
            className={`px-1.5 py-0.5 text-[11px] font-mono rounded ${
              activeTab === 'printed'
                ? 'bg-white/20 text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {ipBillBookPrints.length}
          </span>
        </button>
      </div>

      {/* Compact Filter Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="sm:w-52 shrink-0">
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            {bi('Financial Year', 'ಆರ್ಥಿಕ ವರ್ಷ')}
          </label>
          <select
            aria-label="Financial Year"
            value={showAllDcBills ? 'ALL' : selectedFy}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'ALL') {
                setShowAllDcBills(true);
              } else {
                setShowAllDcBills(false);
                setSelectedFy(val);
              }
            }}
            className="w-full px-3 py-2 text-base sm:text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          >
            {availableFys.map((fy) => (
              <option key={fy} value={fy}>
                FY {fy}
              </option>
            ))}
            <option value="ALL">All Financial Years</option>
          </select>
        </div>

        <div className="flex-1 min-w-0">
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            {bi('Search DC Bill / IP Name / IP No.', 'DC ಬಿಲ್ / IP ಹೆಸರು / IP ಸಂಖ್ಯೆ ಹುಡುಕಿ')}
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search DC Bill No., S.No., IP Name, or IP Number..."
              className="w-full pl-8 pr-8 py-2 text-base sm:text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <MrIpBillBookReportSection
        savedDcBills={savedDcBills}
        filteredDcBills={filteredDcBills}
        claims={claims}
        bankMap={bankMap}
        dcBillsLoading={dcBillsLoading}
        dcBillsError={dcBillsError}
        showAllDcBills={showAllDcBills}
        onToggleShowAll={() => setShowAllDcBills((v) => !v)}
        onRetryLoad={() => {
          setDcLocalTick((t) => t + 1);
          setIpBillBookPrintTick((t) => t + 1);
        }}
        onOpenSavedDcBill={handleOpenSavedDcBill}
        onSelectClaim={onSelectClaim}
        paperSize="a4"
        orientation="landscape"
        periodLabel={periodLabel}
        search={search}
        refreshTick={refreshTick + dcLocalTick}
        actor={actor}
        mode={activeTab}
        printedRecords={ipBillBookPrints}
        printedLoading={ipBillBookPrintsLoading}
        onPrintedRecordsChanged={() => setIpBillBookPrintTick((t) => t + 1)}
        onViewPrintedTab={activeTab === 'pending' ? () => setActiveTab('printed') : undefined}
      />

      {/* Saved DC Bill Quick-View Modal */}
      {openedDcBill && (() => {
        const includedIds =
          parseIncludedClaimIds(openedDcBill.includedClaimIdsJson) || [];
        const overLimitClaim = includedIds
          .map((id) => claimById.get(id))
          .find(
            (c): c is ReimbursementClaim =>
              Boolean(c) &&
              ((c!.claimedAmount || 0) > 10000 ||
                (c!.approvedAmount || 0) > 10000)
          );
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Saved DC Bill ${openedDcBill.dcBillNumber}`}
            className="no-print fixed inset-0 z-50 bg-slate-900/60 overflow-y-auto p-3 sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setOpenedDcBill(null);
              }
            }}
          >
            <div className="max-w-[1280px] mx-auto bg-slate-50 rounded-xl shadow-2xl border border-slate-300 p-4 sm:p-5">
              <React.Suspense
                fallback={
                  <div className="py-12 text-center text-xs text-slate-500">
                    Loading DC Bill...
                  </div>
                }
              >
                <LazyPharmacistCaseWorkView
                  key={openedDcBill.id}
                  claims={claims}
                  bankMap={bankMap}
                  loading={false}
                  actor={actor}
                  onSelectClaim={onSelectClaim}
                  onNewBill={onNewBill || (() => {})}
                  onCaseMutated={() => {
                    setDcLocalTick((t) => t + 1);
                    onDcBillMutated?.();
                  }}
                  focusClaim={overLimitClaim}
                  initialDcBill={openedDcBill}
                  initialSavedBills={savedDcBills}
                  onCloseFocus={() => {
                    setOpenedDcBill(null);
                    setDcLocalTick((t) => t + 1);
                  }}
                />
              </React.Suspense>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
