import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Landmark,
  Loader2,
  PauseCircle,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  decodeSerialsFromQr,
  fetchPublicStatusEnabled,
  lookupMultiplePublicBillStatuses,
  PublicBillStage,
  PublicBillStatusRecord,
} from '../services/publicBillStatusService';
import { formatRs, OFFICE_INFO } from '../types/claims';
import { KANNADA_OFFICE_INFO } from '../utils/nudiKannada';

interface PublicBillStatusViewProps {
  initialIp?: string;
  initialSerial?: string;
  backLabel?: string;
  onBackToLogin: () => void;
}

const STAGE_META: Record<
  PublicBillStage,
  {
    en: string;
    kn: string;
    badgeClass: string;
    stepIndex: number;
  }
> = {
  received: {
    en: 'Bill Received',
    kn: 'ಬಿಲ್ ಸ್ವೀಕರಿಸಲಾಗಿದೆ',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    stepIndex: 0,
  },
  under_review: {
    en: 'Under Verification',
    kn: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    stepIndex: 1,
  },
  objected: {
    en: 'Objection / Document Needed',
    kn: 'ಆಕ್ಷೇಪಣೆ / ದಾಖಲೆ ಅಗತ್ಯವಿದೆ',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    stepIndex: 2,
  },
  dc_bill_ready: {
    en: 'DC Bill Prepared',
    kn: 'ಡಿಸಿ ಬಿಲ್ ಸಿದ್ಧವಾಗಿದೆ',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    stepIndex: 3,
  },
  payment_sent: {
    en: 'Sent to Payment Section',
    kn: 'ಪಾವತಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    stepIndex: 4,
  },
  settled: {
    en: 'Paid / Settled',
    kn: 'ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    stepIndex: 5,
  },
  rejected: {
    en: 'Not Approved / Rejected',
    kn: 'ಅನುಮೋದನೆಯಾಗಿಲ್ಲ / ತಿರಸ್ಕೃತ',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    stepIndex: 2,
  },
};

const TIMELINE_STEPS: Array<{
  key: string;
  en: string;
  kn: string;
  descEn: string;
  descKn: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  {
    key: 'received',
    en: 'Bill Received at Dispensary',
    kn: 'ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ಬಿಲ್ ಸ್ವೀಕಾರ',
    descEn: 'Your bill has been recorded and an acknowledgement receipt issued.',
    descKn: 'ನಿಮ್ಮ ಬಿಲ್ ದಾಖಲಾಗಿದ್ದು ಸ್ವೀಕೃತಿ ರಸೀದಿ ನೀಡಲಾಗಿದೆ.',
    Icon: FileText,
  },
  {
    key: 'under_review',
    en: 'Under Verification',
    kn: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
    descEn: 'Office verifier is checking prescriptions, bills, and supporting papers.',
    descKn: 'ಸಿಬ್ಬಂದಿ ವೈದ್ಯರ ಚೀಟಿ, ಬಿಲ್ ಮತ್ತು ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದ್ದಾರೆ.',
    Icon: ClipboardCheck,
  },
  {
    key: 'objection_check',
    en: 'Scrutiny / Objection Check',
    kn: 'ಆಕ್ಷೇಪಣೆ ಪರಿಶೀಲನೆ',
    descEn: 'If any document is missing, the objection reason appears here.',
    descKn: 'ಯಾವುದೇ ದಾಖಲೆ ಕೊರತೆಯಿದ್ದರೆ ಆಕ್ಷೇಪಣೆ ಕಾರಣ ಇಲ್ಲಿ ತೋರಿಸಲಾಗುತ್ತದೆ.',
    Icon: AlertTriangle,
  },
  {
    key: 'dc_bill_ready',
    en: 'DC Bill Prepared & Sanctioned',
    kn: 'ಡಿಸಿ ಬಿಲ್ ಸಿದ್ಧ ಮತ್ತು ಮಂಜೂರು',
    descEn: 'Pharmacist / Officer prepares the sanction DC Bill.',
    descKn: 'ಫಾರ್ಮಸಿಸ್ಟ್ / ಅಧಿಕಾರಿಗಳು ಮಂಜೂರಾತಿ ಡಿಸಿ ಬಿಲ್ ಸಿದ್ಧಪಡಿಸಿದ್ದಾರೆ.',
    Icon: FileCheck2,
  },
  {
    key: 'payment_sent',
    en: 'Sent to Payment Section',
    kn: 'ಪಾವತಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ',
    descEn: 'Approved bill has been forwarded for bank payment release.',
    descKn: 'ಮಂಜೂರಾದ ಬಿಲ್ ಬ್ಯಾಂಕ್ ಪಾವತಿಗಾಗಿ ಕಳುಹಿಸಲಾಗಿದೆ.',
    Icon: Landmark,
  },
  {
    key: 'settled',
    en: 'Payment Completed',
    kn: 'ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ',
    descEn: 'Reimbursement amount has been processed to your bank account.',
    descKn: 'ಮರುಪಾವತಿ ಮೊತ್ತವು ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಖಾತೆಗೆ ಜಮೆಯಾಗುವ ಪ್ರಕ್ರಿಯೆ ಪೂರ್ಣಗೊಂಡಿದೆ.',
    Icon: Banknote,
  },
];

export const PublicBillStatusView: React.FC<PublicBillStatusViewProps> = ({
  initialIp = '',
  initialSerial = '',
  backLabel = 'Staff Login',
  onBackToLogin,
}) => {
  const formattedInitialSerial = decodeSerialsFromQr(initialSerial).join(', ');
  const [ipNumber, setIpNumber] = useState(initialIp);
  const [serialNumber, setSerialNumber] = useState(
    formattedInitialSerial || initialSerial
  );
  const [mobileLast4, setMobileLast4] = useState('');
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [results, setResults] = useState<PublicBillStatusRecord[]>([]);
  const [missingSerials, setMissingSerials] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [serviceEnabled, setServiceEnabled] = useState<boolean>(true);
  const [checkingService, setCheckingService] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    void fetchPublicStatusEnabled()
      .then((enabled) => {
        if (active) setServiceEnabled(enabled);
      })
      .catch(() => {
        // Keep accessible if setting doc cannot be read momentarily
      })
      .finally(() => {
        if (active) setCheckingService(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const runSearch = async (ipVal: string, snVal: string, mobVal: string) => {
    setError(null);
    setNotFound(false);
    setResults([]);
    setMissingSerials([]);
    setActiveIndex(0);
    setSearching(true);
    try {
      const decoded = decodeSerialsFromQr(snVal);
      const { found, missing } = await lookupMultiplePublicBillStatuses(
        ipVal,
        decoded.length > 0 ? decoded : [snVal],
        mobVal
      );
      if (found.length === 0) {
        setNotFound(true);
        setMissingSerials(missing);
      } else {
        setResults(found);
        setMissingSerials(missing);
        // Auto-select the first objected bill if any, otherwise the first bill
        const objIdx = found.findIndex((b) => b.stage === 'objected');
        setActiveIndex(objIdx >= 0 ? objIdx : 0);
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const lower = raw.toLowerCase();
      if (lower.includes('permission') || lower.includes('insufficient')) {
        const stillEnabled = await fetchPublicStatusEnabled().catch(() => true);
        if (!stillEnabled) {
          setServiceEnabled(false);
          setError(null);
        } else {
          setError(
            'Public bill status lookup is temporarily unavailable. Please ask the dispensary office to check access settings. / ಸಾರ್ವಜನಿಕ ಬಿಲ್ ಸ್ಥಿತಿ ಸೇವೆ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ.'
          );
        }
      } else if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
        setError(
          'Unable to connect right now. Please check your internet connection and try again. / ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
        );
      } else {
        setError(
          raw ||
            'Unable to check bill status right now. Please try again. / ಈಗ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        );
      }
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (initialIp.trim() && initialSerial.trim()) {
      const decodedStr = decodeSerialsFromQr(initialSerial).join(', ');
      setIpNumber(initialIp);
      setSerialNumber(decodedStr || initialSerial);
      // Do NOT auto-submit before the IP enters the last 4 digits of their mobile number
      setTimeout(() => mobileInputRef.current?.focus(), 100);
    }
  }, [initialIp, initialSerial]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(ipNumber, serialNumber, mobileLast4);
  };

  const result = results[activeIndex] || results[0] || null;
  const stageInfo = result ? STAGE_META[result.stage] : null;
  const isMultiBill = results.length > 1 || (results.length === 1 && missingSerials.length > 0);
  const totalClaimed = results.reduce((s, r) => s + r.claimedAmount, 0);
  const totalSanctioned = results.reduce((s, r) => s + r.sanctionedAmount, 0);
  const stageCounts = results.reduce<Partial<Record<PublicBillStage, number>>>(
    (acc, r) => {
      acc[r.stage] = (acc[r.stage] || 0) + 1;
      return acc;
    },
    {}
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-50 to-teal-50/40 flex flex-col text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md px-3.5 sm:px-8 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            className="w-9 h-9 object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              {OFFICE_INFO.dispensary}
            </p>
            <p className="text-[11px] font-medium text-teal-800 truncate">
              {KANNADA_OFFICE_INFO.dispensary}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onBackToLogin}
          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{backLabel}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-5">
        {/* Title & Lookup Card */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="h-1.5 w-full bg-teal-700" aria-hidden="true" />
          <div className="p-4 sm:p-6 space-y-4">
            <div className="text-center space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Private &amp; Secure Status Check</span>
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                Insured Person (IP) Medical Reimbursement Bill Status
              </h1>
              <p className="text-sm font-semibold text-teal-800 leading-snug">
                ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ
              </p>
              {serviceEnabled && !checkingService && (
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Enter your <strong>IP Number</strong>,{' '}
                  <strong>Receipt / Serial No.</strong>, and the{' '}
                  <strong>last 4 digits of your registered mobile number</strong>.
                </p>
              )}
            </div>

            {checkingService ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
                <span>Checking service availability...</span>
              </div>
            ) : !serviceEnabled ? (
              <div className="p-5 bg-amber-50 border border-amber-200 rounded-xl text-center space-y-2">
                <PauseCircle className="w-8 h-8 text-amber-700 mx-auto" />
                <p className="text-sm font-bold text-amber-950">
                  Bill Status Check Is Temporarily Paused
                </p>
                <p className="text-xs font-semibold text-amber-900">
                  ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲನೆ ಸೇವೆಯನ್ನು ತಾತ್ಕಾಲಿಕವಾಗಿ ನಿಲ್ಲಿಸಲಾಗಿದೆ
                </p>
                <p className="text-xs text-amber-900/90 max-w-md mx-auto leading-relaxed">
                  Online bill status lookup has been temporarily turned off by the
                  dispensary office. Please enquire at the{' '}
                  <strong>{OFFICE_INFO.dispensary}</strong> counter with your IP
                  Number and Ack Slip.
                </p>
                <p className="text-[11px] text-amber-800 max-w-md mx-auto leading-relaxed">
                  ದಯವಿಟ್ಟು ನಿಮ್ಮ IP ಸಂಖ್ಯೆ ಮತ್ತು Ack Slip ನೊಂದಿಗೆ ಚಿಕಿತ್ಸಾಲಯದ
                  ಕೌಂಟರ್‌ನಲ್ಲಿ ವಿಚಾರಿಸಿ.
                </p>
              </div>
            ) : (
            <>
            <form onSubmit={handleSubmit} className="space-y-3.5 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_0.75fr] gap-3 items-end">
                <div>
                  <label
                    htmlFor="public-status-ip"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    IP Number / <span className="text-slate-600">ವಿಮಾ ಸಂಖ್ಯೆ</span>
                  </label>
                  <input
                    id="public-status-ip"
                    type="text"
                    required
                    value={ipNumber}
                    onChange={(e) => setIpNumber(e.target.value)}
                    placeholder="e.g. 4901234567"
                    maxLength={40}
                    className="w-full h-11 px-3 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label
                    htmlFor="public-status-serial"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Receipt / Serial No. /{' '}
                    <span className="text-slate-600">ಸ್ವೀಕೃತಿ ಸಂ.</span>
                  </label>
                  <input
                    id="public-status-serial"
                    type="text"
                    required
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    placeholder="e.g. 12/2026-2027"
                    maxLength={240}
                    className="w-full h-11 px-3 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label
                    htmlFor="public-status-mobile4"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Last 4 Mobile /{' '}
                    <span className="text-slate-600">ಕೊನೆಯ 4</span>
                  </label>
                  <input
                    ref={mobileInputRef}
                    id="public-status-mobile4"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]{4}"
                    autoComplete="off"
                    required
                    value={mobileLast4}
                    onChange={(e) =>
                      setMobileLast4(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="••••"
                    maxLength={4}
                    className="w-full h-11 px-3 text-base sm:text-sm font-mono tracking-[0.25em] text-center bg-white border border-teal-500 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/25 focus:border-teal-700"
                  />
                </div>
              </div>
              {initialIp.trim() && initialSerial.trim() && results.length === 0 && (
                <p className="text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                  For your privacy, enter the <strong>last 4 digits</strong> of your registered mobile number above and tap <strong>Check Status</strong>.
                  <br />
                  ಗೌಪ್ಯತೆಗಾಗಿ, ನಿಮ್ಮ ನೋಂದಾಯಿತ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯ ಕೊನೆಯ 4 ಅಂಕಿಗಳನ್ನು ನಮೂದಿಸಿ <strong>ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ</strong> ಒತ್ತಿ.
                </p>
              )}

              <button
                type="submit"
                disabled={searching}
                className="w-full h-11 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl shadow-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {searching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking status... / ಪರಿಶೀಲಿಸುತ್ತಿದೆ...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>Check Status / ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ</span>
                  </>
                )}
              </button>
            </form>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                {error}
              </div>
            )}

            {notFound && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                <p className="font-bold">
                  No matching bill found / ಯಾವುದೇ ಹೊಂದಾಣಿಕೆಯ ಬಿಲ್ ಕಂಡುಬಂದಿಲ್ಲ
                </p>
                <p className="leading-relaxed">
                  Please double-check your <strong>IP Number</strong>,{' '}
                  <strong>Receipt / Serial Number</strong>, and the{' '}
                  <strong>last 4 digits of your registered mobile number</strong>. If
                  your bill was submitted earlier and still doesn&apos;t appear,
                  please ask the dispensary counter to click{' '}
                  <strong>Sync IP Status</strong>.
                </p>
              </div>
            )}
            </>
            )}
          </div>
        </section>

        {/* Combined Slip Multi-Bill Summary & Selector */}
        {isMultiBill && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-4 py-3 sm:px-5 border-b border-slate-200 bg-teal-50/60 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Combined Slip — {results.length} Bill{results.length === 1 ? '' : 's'} Found
                </h2>
                <p className="text-[11px] font-medium text-teal-800">
                  ಒಂದೇ ಸ್ವೀಕೃತಿಯ {results.length} ಬಿಲ್‌ಗಳ ಸ್ಥಿತಿ · Tap any bill below to view full timeline
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <div className="text-right">
                  <p className="text-[10px] text-slate-500">Total Claimed</p>
                  <p className="font-mono font-bold text-slate-900">
                    ₹{formatRs(totalClaimed)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-slate-500">Total Sanctioned</p>
                  <p className="font-mono font-bold text-emerald-800">
                    {totalSanctioned > 0 ? `₹${formatRs(totalSanctioned)}` : 'Pending'}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 space-y-3">
              {/* Stage counts strip */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(Object.entries(stageCounts) as Array<[PublicBillStage, number]>).map(
                  ([stKey, count]) => (
                    <span
                      key={stKey}
                      className={`px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${STAGE_META[stKey].badgeClass}`}
                    >
                      {count} {STAGE_META[stKey].en}
                    </span>
                  )
                )}
              </div>

              {/* All bills from this slip shown together */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {results.map((b, idx) => {
                  const meta = STAGE_META[b.stage];
                  const selected = idx === activeIndex;
                  return (
                    <button
                      key={b.lookupId}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        selected
                          ? 'border-teal-700 bg-teal-50/40 ring-2 ring-teal-700/15'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-mono font-bold text-slate-900 truncate">
                            {b.serialNumber}
                          </p>
                          <p className="text-[10.5px] text-slate-500 truncate">
                            {b.billType} · {b.patientRelation} · {b.receivedDate}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.en}
                        </span>
                      </div>

                      <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <span className="text-slate-600">
                          Claim:{' '}
                          <strong className="font-mono text-slate-900">
                            ₹{formatRs(b.claimedAmount)}
                          </strong>
                        </span>
                        <span className="text-slate-600">
                          Sanctioned:{' '}
                          <strong
                            className={`font-mono ${
                              b.sanctionedAmount > 0
                                ? 'text-emerald-800'
                                : 'text-slate-400'
                            }`}
                          >
                            {b.sanctionedAmount > 0
                              ? `₹${formatRs(b.sanctionedAmount)}`
                              : 'Pending'}
                          </strong>
                        </span>
                      </div>

                      {b.stage === 'objected' && b.objectionReason && (
                        <p className="mt-1.5 px-2 py-1 bg-rose-50 border border-rose-200 rounded text-[10.5px] text-rose-900 line-clamp-2">
                          <strong>Objection:</strong> {b.objectionReason}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {missingSerials.length > 0 && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                  Not yet synced / not found:{' '}
                  <strong className="font-mono">{missingSerials.join(', ')}</strong>.
                  Please ask the dispensary counter to sync if submitted recently.
                </div>
              )}
            </div>
          </section>
        )}

        {/* Status Result Card (full details + 6-step timeline for selected bill) */}
        {result && stageInfo && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <p className="text-[11px] font-medium text-slate-500">
                  Receipt No. / ಸ್ವೀಕೃತಿ ಸಂ.
                </p>
                <p className="text-base font-mono font-bold text-slate-900">
                  {result.serialNumber}
                </p>
              </div>
              <span
                className={`px-3 py-1.5 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 ${stageInfo.badgeClass}`}
              >
                {result.stage === 'settled' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : result.stage === 'objected' ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : result.stage === 'rejected' ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : null}
                <span>
                  {stageInfo.en} · {stageInfo.kn}
                </span>
              </span>
            </div>

            <div className="p-4 sm:p-5 space-y-5">
              {/* Summary Grid (strictly masked/non-sensitive) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                  <p className="text-[10px] font-semibold text-slate-500">
                    IP Name / ಹೆಸರು
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900 font-mono truncate">
                    {result.insuredInitials}
                  </p>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                  <p className="text-[10px] font-semibold text-slate-500">
                    Received / ದಿನಾಂಕ
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900 font-mono">
                    {result.receivedDate || '—'}
                  </p>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                  <p className="text-[10px] font-semibold text-slate-500">
                    Bill Type / ಬಿಲ್ ವಿಧ
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900 truncate">
                    {result.billType}
                  </p>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                  <p className="text-[10px] font-semibold text-slate-500">
                    Relation / ಸಂಬಂಧ
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900 truncate">
                    {result.patientRelation}
                  </p>
                </div>
              </div>

              {/* Amounts */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <p className="text-[11px] font-medium text-slate-500">
                    Claimed Amount / ಕ್ಲೈಮ್ ಮೊತ್ತ
                  </p>
                  <p className="mt-1 text-lg font-mono font-bold text-slate-900">
                    ₹{formatRs(result.claimedAmount)}
                  </p>
                </div>
                <div
                  className={`p-3 border rounded-xl ${
                    result.sanctionedAmount > 0
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500">
                    Sanctioned Amount / ಮಂಜೂರು ಮೊತ್ತ
                  </p>
                  <p
                    className={`mt-1 text-lg font-mono font-bold ${
                      result.sanctionedAmount > 0
                        ? 'text-emerald-800'
                        : 'text-slate-400'
                    }`}
                  >
                    {result.sanctionedAmount > 0
                      ? `₹${formatRs(result.sanctionedAmount)}`
                      : 'Pending / ಬಾಕಿ'}
                  </p>
                </div>
              </div>

              {/* Objection Reason Callout */}
              {result.stage === 'objected' && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl space-y-1">
                  <p className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Action Required — Objection Raised / ಆಕ್ಷೇಪಣೆ ಕಾರಣ
                    </span>
                  </p>
                  <p className="text-xs font-medium text-rose-950 leading-relaxed">
                    {result.objectionReason ||
                      'Please visit the dispensary office to check the required document.'}
                  </p>
                  <p className="text-[11px] text-rose-800 pt-1">
                    Please bring the missing or corrected document to{' '}
                    <strong>{OFFICE_INFO.dispensary}</strong> so your bill can be
                    processed further.
                    <br />
                    ದಯವಿಟ್ಟು ಕೊರತೆಯಿರುವ/ಸರಿಪಡಿಸಿದ ದಾಖಲೆಯನ್ನು ಚಿಕಿತ್ಸಾಲಯಕ್ಕೆ ತೆಗೆದುಕೊಂಡು
                    ಬನ್ನಿ.
                  </p>
                </div>
              )}

              {/* Settled Payment Confirmation (masked last 4 only) */}
              {result.stage === 'settled' && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                  <div>
                    <p className="font-bold">
                      Payment Processed / ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ
                    </p>
                    {result.paymentDate && (
                      <p className="text-[11px] text-emerald-800 mt-0.5">
                        Date / ದಿನಾಂಕ: <strong className="font-mono">{result.paymentDate}</strong>
                      </p>
                    )}
                  </div>
                  {result.bankLast4 && (
                    <span className="px-2.5 py-1 bg-white border border-emerald-200 rounded-lg font-mono text-xs font-semibold text-emerald-900">
                      A/C ••••{result.bankLast4}
                    </span>
                  )}
                </div>
              )}

              {/* Rejected Note */}
              {result.stage === 'rejected' && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900">
                  <p className="font-bold">
                    Bill Not Approved / ಬಿಲ್ ಅನುಮೋದನೆಯಾಗಿಲ್ಲ
                  </p>
                  <p className="mt-1">
                    Please visit {OFFICE_INFO.dispensary} with your Receipt No.{' '}
                    <strong className="font-mono">{result.serialNumber}</strong>{' '}
                    for details.
                  </p>
                </div>
              )}

              {/* 6-Step Progress Timeline */}
              <div className="pt-1">
                <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-3">
                  Bill Progress Timeline / ಬಿಲ್ ಪ್ರಗತಿ ವಿವರ
                </h2>
                <ol className="space-y-2.5">
                  {TIMELINE_STEPS.map((step, idx) => {
                    const isObjStep =
                      step.key === 'objection_check' && result.stage === 'objected';
                    const isRejStep =
                      step.key === 'objection_check' && result.stage === 'rejected';
                    const isCurrent = idx === stageInfo.stepIndex;
                    const isCompleted =
                      idx < stageInfo.stepIndex ||
                      (result.stage === 'settled' && idx === 5);

                    const dotClass = isObjStep
                      ? 'bg-rose-600 text-white ring-4 ring-rose-100'
                      : isRejStep
                        ? 'bg-red-600 text-white ring-4 ring-red-100'
                        : isCurrent
                          ? 'bg-teal-700 text-white ring-4 ring-teal-100'
                          : isCompleted
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-500';

                    const StepIcon = step.Icon;

                    return (
                      <li key={step.key} className="flex items-start gap-3">
                        <div className="flex flex-col items-center shrink-0">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center ${dotClass}`}
                          >
                            <StepIcon className="w-3.5 h-3.5" />
                          </div>
                          {idx < TIMELINE_STEPS.length - 1 && (
                            <div
                              className={`w-0.5 h-5 mt-1 ${
                                isCompleted ? 'bg-emerald-400' : 'bg-slate-200'
                              }`}
                            />
                          )}
                        </div>
                        <div className="min-w-0 pt-0.5">
                          <p
                            className={`text-xs font-bold leading-snug ${
                              isObjStep
                                ? 'text-rose-800'
                                : isRejStep
                                  ? 'text-red-800'
                                  : isCurrent || isCompleted
                                    ? 'text-slate-900'
                                    : 'text-slate-400'
                            }`}
                          >
                            {step.en}{' '}
                            <span className="font-semibold">· {step.kn}</span>
                          </p>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            {step.descEn}
                          </p>
                          <p className="text-[10.5px] text-slate-400 leading-snug">
                            {step.descKn}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>

              {/* Footer privacy note */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500">
                <span>
                  {result.dcBillNumber
                    ? `DC Bill: ${result.dcBillNumber}`
                    : 'Only non-sensitive summary details are displayed for your privacy.'}
                </span>
                {result.updatedAtIso && (
                  <span className="font-mono">
                    Updated: {result.updatedAtIso.slice(0, 10)}
                  </span>
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200/70 bg-white/70 px-4 sm:px-8 py-2.5 text-[11px] text-slate-500 text-center">
        {OFFICE_INFO.dispensary} · {KANNADA_OFFICE_INFO.dispensary} ·{' '}
        {OFFICE_INFO.address}
      </footer>
    </div>
  );
};
