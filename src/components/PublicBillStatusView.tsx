import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileCheck2,
  FileText,
  History,
  Landmark,
  Loader2,
  PauseCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  decodeSerialsFromQr,
  fetchPublicStatusSettings,
  lookupMultiplePublicBillStatuses,
  PublicBillStage,
  PublicBillStatusRecord,
} from '../services/publicBillStatusService';
import {
  lookupPublicStatusByReference,
  PublicPortalStatus,
  PublicPortalStatusRecord,
} from '../services/publicStatusService';
import { formatRs, OFFICE_INFO } from '../types/claims';
import { KANNADA_OFFICE_INFO } from '../utils/nudiKannada';

type LangMode = 'both' | 'en' | 'kn';

interface RecentLookupItem {
  mode: 'receipt' | 'reference';
  label: string;
  ipNumber?: string;
  serialNumber?: string;
  referenceNo?: string;
}

const LANG_STORAGE_KEY = 'esi_public_status_lang';
const RECENT_STORAGE_KEY = 'esi_public_recent_lookups';

function loadSavedLang(): LangMode {
  try {
    const val = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (val === 'en' || val === 'kn' || val === 'both') return val;
  } catch {
    // Ignore storage errors
  }
  return 'both';
}

function loadRecentLookups(): RecentLookupItem[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentLookupItem =>
          Boolean(x) &&
          typeof x === 'object' &&
          (x.mode === 'receipt' || x.mode === 'reference') &&
          typeof x.label === 'string'
      )
      .slice(0, 3);
  } catch {
    return [];
  }
}

function saveRecentLookup(item: RecentLookupItem): RecentLookupItem[] {
  const existing = loadRecentLookups();
  const next = [item, ...existing.filter((x) => x.label !== item.label)].slice(0, 3);
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

interface PublicBillStatusViewProps {
  initialIp?: string;
  initialSerial?: string;
  backLabel?: string;
  onBackToLogin: () => void;
}

interface NextStepBannerInfo {
  en: string;
  kn: string;
  toneClass: string;
}

const STAGE_META: Record<
  PublicBillStage,
  {
    en: string;
    kn: string;
    badgeClass: string;
    stepIndex: number;
    nextStep: NextStepBannerInfo;
  }
> = {
  received: {
    en: 'Bill Received',
    kn: 'ಬಿಲ್ ಸ್ವೀಕರಿಸಲಾಗಿದೆ',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    stepIndex: 0,
    nextStep: {
      en: 'No action needed right now. Your bill is recorded and waiting for verification.',
      kn: 'ಈಗ ಯಾವುದೇ ಕ್ರಮದ ಅಗತ್ಯವಿಲ್ಲ. ನಿಮ್ಮ ಬಿಲ್ ದಾಖಲಾಗಿದ್ದು ಪರಿಶೀಲನೆಗೆ ಕಾಯುತ್ತಿದೆ.',
      toneClass: 'bg-sky-50 border-sky-200 text-sky-950',
    },
  },
  under_review: {
    en: 'Under Verification',
    kn: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    stepIndex: 1,
    nextStep: {
      en: 'No action needed right now. Dispensary staff are verifying your prescriptions and bills.',
      kn: 'ಈಗ ಯಾವುದೇ ಕ್ರಮದ ಅಗತ್ಯವಿಲ್ಲ. ಸಿಬ್ಬಂದಿ ನಿಮ್ಮ ವೈದ್ಯರ ಚೀಟಿ ಮತ್ತು ಬಿಲ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದ್ದಾರೆ.',
      toneClass: 'bg-indigo-50 border-indigo-200 text-indigo-950',
    },
  },
  objected: {
    en: 'Objection / Document Needed',
    kn: 'ಆಕ್ಷೇಪಣೆ / ದಾಖಲೆ ಅಗತ್ಯವಿದೆ',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    stepIndex: 2,
    nextStep: {
      en: 'Action needed: Please visit the dispensary counter with the missing or corrected document listed below.',
      kn: 'ಕ್ರಮ ಅಗತ್ಯವಿದೆ: ದಯವಿಟ್ಟು ಕೆಳಗೆ ತಿಳಿಸಿದ ಕೊರತೆಯಿರುವ/ಸರಿಪಡಿಸಿದ ದಾಖಲೆಯೊಂದಿಗೆ ಚಿಕಿತ್ಸಾಲಯಕ್ಕೆ ಭೇಟಿ ನೀಡಿ.',
      toneClass: 'bg-rose-50 border-rose-300 text-rose-950',
    },
  },
  dc_bill_ready: {
    en: 'DC Bill Prepared',
    kn: 'ಡಿಸಿ ಬಿಲ್ ಸಿದ್ಧವಾಗಿದೆ',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    stepIndex: 3,
    nextStep: {
      en: 'Good news! Your bill is approved and DC Bill is ready. Please wait for payment forwarding.',
      kn: 'ಶುಭ ಸುದ್ದಿ! ನಿಮ್ಮ ಬಿಲ್ ಅನುಮೋದನೆಯಾಗಿದ್ದು ಡಿಸಿ ಬಿಲ್ ಸಿದ್ಧವಾಗಿದೆ. ಪಾವತಿಗಾಗಿ ದಯವಿಟ್ಟು ಕಾಯಿರಿ.',
      toneClass: 'bg-teal-50 border-teal-200 text-teal-950',
    },
  },
  payment_sent: {
    en: 'Sent to Payment Section',
    kn: 'ಪಾವತಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    stepIndex: 4,
    nextStep: {
      en: 'Almost done! Approved bill has been forwarded for bank payment. Please wait for credit.',
      kn: 'ಬಹುತೇಕ ಪೂರ್ಣಗೊಂಡಿದೆ! ಮಂಜೂರಾದ ಬಿಲ್ ಬ್ಯಾಂಕ್ ಪಾವತಿಗಾಗಿ ಕಳುಹಿಸಲಾಗಿದೆ. ಖಾತೆಗೆ ಜಮೆಯಾಗಲು ಕಾಯಿರಿ.',
      toneClass: 'bg-amber-50 border-amber-200 text-amber-950',
    },
  },
  settled: {
    en: 'Paid / Settled',
    kn: 'ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    stepIndex: 5,
    nextStep: {
      en: 'Payment completed! Please check your bank passbook or SMS alerts for the credited amount.',
      kn: 'ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ! ಜಮೆಯಾದ ಮೊತ್ತಕ್ಕಾಗಿ ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್ ಅಥವಾ SMS ಪರಿಶೀಲಿಸಿ.',
      toneClass: 'bg-emerald-50 border-emerald-300 text-emerald-950',
    },
  },
  rejected: {
    en: 'Not Approved / Rejected',
    kn: 'ಅನುಮೋದನೆಯಾಗಿಲ್ಲ / ತಿರಸ್ಕೃತ',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    stepIndex: 2,
    nextStep: {
      en: 'Action needed: Please visit the dispensary counter with your Receipt No. to know the reason.',
      kn: 'ಕ್ರಮ ಅಗತ್ಯವಿದೆ: ಕಾರಣ ತಿಳಿಯಲು ನಿಮ್ಮ ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಚಿಕಿತ್ಸಾಲಯದ ಕೌಂಟರ್‌ಗೆ ಭೇಟಿ ನೀಡಿ.',
      toneClass: 'bg-red-50 border-red-300 text-red-950',
    },
  },
};

const PORTAL_STAGE_MAP: Record<
  PublicPortalStatus,
  {
    en: string;
    kn: string;
    badgeClass: string;
    stepIndex: number;
    nextStep: NextStepBannerInfo;
  }
> = {
  pending: {
    en: 'Submitted (Awaiting Counter)',
    kn: 'ಸಲ್ಲಿಸಲಾಗಿದೆ (ಕೌಂಟರ್ ಸ್ವೀಕಾರ ಬಾಕಿ)',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    stepIndex: 0,
    nextStep: {
      en: 'Please submit your signed form and original bills at the dispensary counter if not handed over yet.',
      kn: 'ಇನ್ನೂ ಸಲ್ಲಿಸಿಲ್ಲದಿದ್ದರೆ, ಸಹಿ ಮಾಡಿದ ಅರ್ಜಿ ಮತ್ತು ಮೂಲ ಬಿಲ್‌ಗಳನ್ನು ಚಿಕಿತ್ಸಾಲಯದ ಕೌಂಟರ್‌ನಲ್ಲಿ ನೀಡಿ.',
      toneClass: 'bg-slate-100 border-slate-300 text-slate-900',
    },
  },
  received: {
    en: 'Received at Dispensary',
    kn: 'ಚಿಕಿತ್ಸಾಲಯದಲ್ಲಿ ಸ್ವೀಕರಿಸಲಾಗಿದೆ',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    stepIndex: 0,
    nextStep: STAGE_META.received.nextStep,
  },
  under_verification: {
    en: 'Under Verification',
    kn: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    stepIndex: 1,
    nextStep: STAGE_META.under_review.nextStep,
  },
  returned: {
    en: 'Returned / Query',
    kn: 'ಹಿಂತಿರುಗಿಸಲಾಗಿದೆ / ದಾಖಲೆ ಅಗತ್ಯವಿದೆ',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    stepIndex: 2,
    nextStep: STAGE_META.objected.nextStep,
  },
  approved: {
    en: 'Approved / DC Bill Ready',
    kn: 'ಅನುಮೋದಿತ / ಡಿಸಿ ಬಿಲ್ ಸಿದ್ಧ',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    stepIndex: 3,
    nextStep: STAGE_META.dc_bill_ready.nextStep,
  },
  forwarded: {
    en: 'Forwarded for Payment',
    kn: 'ಪಾವತಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    stepIndex: 4,
    nextStep: STAGE_META.payment_sent.nextStep,
  },
  paid: {
    en: 'Paid / Settled',
    kn: 'ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    stepIndex: 5,
    nextStep: STAGE_META.settled.nextStep,
  },
  rejected: {
    en: 'Rejected',
    kn: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    stepIndex: 2,
    nextStep: STAGE_META.rejected.nextStep,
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
    descEn: 'If any document is missing, the reason appears here.',
    descKn: 'ಯಾವುದೇ ದಾಖಲೆ ಕೊರತೆಯಿದ್ದರೆ ಕಾರಣ ಇಲ್ಲಿ ತೋರಿಸಲಾಗುತ್ತದೆ.',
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
  const [lang, setLang] = useState<LangMode>(loadSavedLang);
  const [recentLookups, setRecentLookups] = useState<RecentLookupItem[]>(loadRecentLookups);
  const [ipNumber, setIpNumber] = useState(initialIp);
  const [serialNumber, setSerialNumber] = useState(
    formattedInitialSerial || initialSerial
  );
  const [mobileLast4, setMobileLast4] = useState('');
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const searchCardRef = useRef<HTMLElement | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [results, setResults] = useState<PublicBillStatusRecord[]>([]);
  const [missingSerials, setMissingSerials] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lookupMode, setLookupMode] = useState<'receipt' | 'reference'>('receipt');
  const [referenceNoInput, setReferenceNoInput] = useState('');
  const [refResult, setRefResult] = useState<PublicPortalStatusRecord | null>(null);
  const [refNotFound, setRefNotFound] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [serviceEnabled, setServiceEnabled] = useState<boolean>(true);
  const [pauseMessageEn, setPauseMessageEn] = useState<string>('');
  const [pauseMessageKn, setPauseMessageKn] = useState<string>('');
  const [checkingService, setCheckingService] = useState<boolean>(true);

  const showEn = lang !== 'kn';
  const showKn = lang !== 'en';
  const txt = (en: string, kn: string, sep = ' / ') =>
    lang === 'en' ? en : lang === 'kn' ? kn : `${en}${sep}${kn}`;

  const changeLang = (next: LangMode) => {
    setLang(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    let active = true;
    void fetchPublicStatusSettings()
      .then((settings) => {
        if (!active) return;
        setServiceEnabled(settings.enabled);
        setPauseMessageEn(settings.messageEn);
        setPauseMessageKn(settings.messageKn);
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

  const copySummaryText = async (text: string, key: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2500);
    } catch {
      // Silently ignore clipboard denial
    }
  };

  const resetForAnotherCheck = () => {
    setResults([]);
    setMissingSerials([]);
    setRefResult(null);
    setNotFound(false);
    setRefNotFound(false);
    setError(null);
    setMobileLast4('');
    searchCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const applyRecentItem = (item: RecentLookupItem) => {
    setError(null);
    setNotFound(false);
    setRefNotFound(false);
    setResults([]);
    setRefResult(null);
    if (item.mode === 'reference' && item.referenceNo) {
      setLookupMode('reference');
      setReferenceNoInput(item.referenceNo);
    } else if (item.mode === 'receipt' && item.ipNumber && item.serialNumber) {
      setLookupMode('receipt');
      setIpNumber(item.ipNumber);
      setSerialNumber(item.serialNumber);
      setMobileLast4('');
      setTimeout(() => mobileInputRef.current?.focus(), 80);
    }
  };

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
        const objIdx = found.findIndex((b) => b.stage === 'objected');
        setActiveIndex(objIdx >= 0 ? objIdx : 0);
        const cleanIp = ipVal.trim();
        const cleanSn = (decoded.length > 0 ? decoded.join(', ') : snVal).trim();
        if (cleanIp && cleanSn) {
          setRecentLookups(
            saveRecentLookup({
              mode: 'receipt',
              label: `${cleanSn} (${cleanIp.slice(-4)})`,
              ipNumber: cleanIp,
              serialNumber: cleanSn,
            })
          );
        }
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const lower = raw.toLowerCase();
      if (lower.includes('permission') || lower.includes('insufficient')) {
        const latest = await fetchPublicStatusSettings().catch(() => null);
        if (latest && !latest.enabled) {
          setServiceEnabled(false);
          setPauseMessageEn(latest.messageEn);
          setPauseMessageKn(latest.messageKn);
          setError(null);
        } else {
          setError(
            txt(
              'Public bill status lookup is temporarily unavailable. Please ask the dispensary office to check access settings.',
              'ಸಾರ್ವಜನಿಕ ಬಿಲ್ ಸ್ಥಿತಿ ಸೇವೆ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ.'
            )
          );
        }
      } else if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
        setError(
          txt(
            'Unable to connect right now. Please check your internet connection and try again.',
            'ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          )
        );
      } else {
        setError(
          raw ||
            txt(
              'Unable to check bill status right now. Please try again.',
              'ಈಗ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
            )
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
      setTimeout(() => mobileInputRef.current?.focus(), 100);
    }
  }, [initialIp, initialSerial]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(ipNumber, serialNumber, mobileLast4);
  };

  const handleReferenceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRefNotFound(false);
    setRefResult(null);
    setSearching(true);
    try {
      const record = await lookupPublicStatusByReference(referenceNoInput);
      if (!record) {
        setRefNotFound(true);
      } else {
        setRefResult(record);
        const lookupKey = record.referenceNo || record.serialNumber;
        if (lookupKey) {
          setRecentLookups(
            saveRecentLookup({
              mode: 'reference',
              label: lookupKey,
              referenceNo: lookupKey,
            })
          );
        }
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const lower = raw.toLowerCase();
      if (lower.includes('permission') || lower.includes('insufficient')) {
        const latest = await fetchPublicStatusSettings().catch(() => null);
        if (latest && !latest.enabled) {
          setServiceEnabled(false);
          setPauseMessageEn(latest.messageEn);
          setPauseMessageKn(latest.messageKn);
          setError(null);
          return;
        }
        setError(
          txt(
            'Please enter a valid Reference Number (PRE-20261230-XXXXXX) or Serial No. (01202627).',
            'ದಯವಿಟ್ಟು ಸರಿಯಾದ ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ (PRE-20261230-XXXXXX) ಅಥವಾ ಕ್ರಮ ಸಂಖ್ಯೆ (01202627) ನಮೂದಿಸಿ.'
          )
        );
      } else if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
        setError(
          txt(
            'Unable to connect right now. Please check your internet connection and try again.',
            'ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          )
        );
      } else {
        setError(raw || txt('Unable to check reference status right now.', 'ಈಗ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
      }
    } finally {
      setSearching(false);
    }
  };

  const renderProgressTimeline = (
    stepIndex: number,
    isWarningStep: boolean,
    isRejectedStep: boolean,
    isCompletedFinal: boolean
  ) => {
    const stepNum = Math.min(stepIndex + 1, TIMELINE_STEPS.length);
    const pct = isCompletedFinal
      ? 100
      : Math.max(10, Math.round((stepIndex / (TIMELINE_STEPS.length - 1)) * 100));
    const barClass = isWarningStep
      ? 'bg-rose-500'
      : isRejectedStep
        ? 'bg-red-500'
        : isCompletedFinal
          ? 'bg-emerald-600'
          : 'bg-teal-600';

    return (
      <div className="pt-1 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
            {txt('Bill Progress Timeline', 'ಬಿಲ್ ಪ್ರಗತಿ ವಿವರ', ' / ')}
          </h2>
          <span className="text-[11px] font-bold text-slate-600 font-mono">
            Step {stepNum} / {TIMELINE_STEPS.length}
          </span>
        </div>

        {/* Clean horizontal visual bar for instant reading */}
        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barClass}`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <ol className="space-y-2.5 pt-1">
          {TIMELINE_STEPS.map((step, idx) => {
            const isObjStep = step.key === 'objection_check' && isWarningStep;
            const isRejStep = step.key === 'objection_check' && isRejectedStep;
            const isCurrent = idx === stepIndex;
            const isCompleted = idx < stepIndex || (isCompletedFinal && idx === 5);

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
                    {showEn && <span>{step.en}</span>}
                    {showEn && showKn && <span className="font-semibold"> · </span>}
                    {showKn && <span className="font-semibold">{step.kn}</span>}
                  </p>
                  {showEn && (
                    <p className="text-[11px] text-slate-500 leading-snug">
                      {step.descEn}
                    </p>
                  )}
                  {showKn && (
                    <p className="text-[11px] text-slate-500 leading-snug">
                      {step.descKn}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    );
  };

  const result = results[activeIndex] || results[0] || null;
  const stageInfo = result ? STAGE_META[result.stage] : null;
  const isMultiBill =
    results.length > 1 || (results.length === 1 && missingSerials.length > 0);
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
    <div className="min-h-[100dvh] bg-gradient-to-br from-slate-100 via-slate-50 to-teal-50/40 flex flex-col text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md px-3.5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            className="w-9 h-9 object-contain shrink-0"
          />
          <div className="min-w-0">
            {showEn && (
              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                {OFFICE_INFO.dispensary}
              </p>
            )}
            {showKn && (
              <p className="text-[11px] font-medium text-teal-800 truncate">
                {KANNADA_OFFICE_INFO.dispensary}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {/* Language Switcher */}
          <div
            className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-semibold"
            role="group"
            aria-label="Language"
          >
            {(
              [
                { id: 'both', label: 'Both' },
                { id: 'en', label: 'EN' },
                { id: 'kn', label: 'ಕನ್ನಡ' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => changeLang(opt.id)}
                className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                  lang === opt.id
                    ? 'bg-white text-teal-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onBackToLogin}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-5">
        {/* Title & Lookup Card */}
        <section
          ref={searchCardRef}
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm scroll-mt-4"
        >
          <div className="h-1.5 w-full bg-teal-700" aria-hidden="true" />
          <div className="p-4 sm:p-6 space-y-4">
            <div className="text-center space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{txt('Private & Secure Status Check', 'ಸುರಕ್ಷಿತ ಬಿಲ್ ಸ್ಥಿತಿ ಪರಿಶೀಲನೆ')}</span>
              </div>
              {showEn && (
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                  Insured Person (IP) Medical Reimbursement Bill Status
                </h1>
              )}
              {showKn && (
                <p className={`${showEn ? 'text-sm' : 'text-lg sm:text-xl'} font-semibold text-teal-800 leading-snug`}>
                  ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ
                </p>
              )}
              {serviceEnabled && !checkingService && (
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {lookupMode === 'receipt'
                    ? txt(
                        'Enter your IP Number, Receipt / Serial No., and the last 4 digits of your registered mobile number.',
                        'ನಿಮ್ಮ ವಿಮಾ ಸಂಖ್ಯೆ, ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆ ಮತ್ತು ನೋಂದಾಯಿತ ಮೊಬೈಲ್‌ನ ಕೊನೆಯ 4 ಅಂಕಿಗಳನ್ನು ನಮೂದಿಸಿ.'
                      )
                    : txt(
                        'Enter your online Application Reference No. (PRE-20261230-XXXXXX) or Dispensary Serial No. FY without slash (e.g. 01202627).',
                        'ನಿಮ್ಮ ಆನ್‌ಲೈನ್ ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ (PRE-20261230-XXXXXX) ಅಥವಾ ಸ್ಲ್ಯಾಶ್ ಇಲ್ಲದ ಕ್ರಮ ಸಂಖ್ಯೆ (ಉದಾ: 01202627) ನಮೂದಿಸಿ.'
                      )}
                </p>
              )}
            </div>

            {checkingService ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
                <span>{txt('Checking service availability...', 'ಸೇವೆ ಪರಿಶೀಲಿಸುತ್ತಿದೆ...')}</span>
              </div>
            ) : !serviceEnabled ? (
              <div className="p-5 bg-amber-50 border border-amber-200 rounded-xl text-center space-y-2">
                <PauseCircle className="w-8 h-8 text-amber-700 mx-auto" />
                {showEn && (
                  <p className="text-sm font-bold text-amber-950">
                    Online Bill Status Under Maintenance
                  </p>
                )}
                {showKn && (
                  <p className="text-xs font-semibold text-amber-900">
                    ಆನ್‌ಲೈನ್ ಬಿಲ್ ಸ್ಥಿತಿ ಸೇವೆ ನಿರ್ವಹಣೆಯಲ್ಲಿದೆ
                  </p>
                )}
                {showEn && (
                  <p className="text-xs text-amber-900/90 max-w-md mx-auto leading-relaxed whitespace-pre-line">
                    {pauseMessageEn ? (
                      pauseMessageEn
                    ) : (
                      <>
                        Please check again shortly or enquire at the{' '}
                        <strong>{OFFICE_INFO.dispensary}</strong> counter with your IP
                        Number and Acknowledgement Slip.
                      </>
                    )}
                  </p>
                )}
                {showKn && (
                  <p className="text-[11px] text-amber-800 max-w-md mx-auto leading-relaxed whitespace-pre-line">
                    {pauseMessageKn ||
                      'ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ ಅಥವಾ ನಿಮ್ಮ IP ಸಂಖ್ಯೆ ಮತ್ತು ಸ್ವೀಕೃತಿ ರಸೀದಿಯೊಂದಿಗೆ ಚಿಕಿತ್ಸಾಲಯದ ಕೌಂಟರ್‌ನಲ್ಲಿ ವಿಚಾರಿಸಿ.'}
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setLookupMode('receipt');
                      setError(null);
                      setRefNotFound(false);
                      setRefResult(null);
                    }}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors ${
                      lookupMode === 'receipt'
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {txt('Receipt / Serial No.', 'ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆ', ' / ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLookupMode('reference');
                      setError(null);
                      setNotFound(false);
                      setResults([]);
                      setMissingSerials([]);
                    }}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors ${
                      lookupMode === 'reference'
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {txt('Ref No. / S.No FY', 'ಉಲ್ಲೇಖ / ಕ್ರಮ ಸಂ.', ' / ')}
                  </button>
                </div>

                {/* Recent lookups saved locally on this device only (never stores mobile digits) */}
                {recentLookups.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                      <History className="w-3 h-3" />
                      {txt('Recent:', 'ಇತ್ತೀಚಿನದು:', ' ')}
                    </span>
                    {recentLookups.map((item) => (
                      <button
                        key={`${item.mode}-${item.label}`}
                        type="button"
                        onClick={() => applyRecentItem(item)}
                        className="px-2 py-0.5 text-[11px] font-mono font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}

                {lookupMode === 'receipt' ? (
                  <form onSubmit={handleSubmit} className="space-y-3.5 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_0.75fr] gap-3 items-end">
                      <div>
                        <label
                          htmlFor="public-status-ip"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          {txt('IP Number', 'ವಿಮಾ ಸಂಖ್ಯೆ')}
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
                          {txt('Receipt / Serial No.', 'ಸ್ವೀಕೃತಿ ಸಂ.')}
                        </label>
                        <input
                          id="public-status-serial"
                          type="text"
                          required
                          value={serialNumber}
                          onChange={(e) => setSerialNumber(e.target.value)}
                          placeholder="e.g. 01202627"
                          maxLength={240}
                          className="w-full h-11 px-3 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="public-status-mobile4"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          {txt('Last 4 Mobile', 'ಕೊನೆಯ 4')}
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
                        {txt(
                          'For your privacy, enter the last 4 digits of your registered mobile number above and tap Check Status.',
                          'ಗೌಪ್ಯತೆಗಾಗಿ, ನಿಮ್ಮ ನೋಂದಾಯಿತ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯ ಕೊನೆಯ 4 ಅಂಕಿಗಳನ್ನು ನಮೂದಿಸಿ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ ಒತ್ತಿ.'
                        )}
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
                          <span>{txt('Checking status...', 'ಪರಿಶೀಲಿಸುತ್ತಿದೆ...')}</span>
                        </>
                      ) : (
                        <>
                          <Search className="w-4 h-4" />
                          <span>{txt('Check Status', 'ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ')}</span>
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={(e) => void handleReferenceSubmit(e)} className="space-y-3.5 pt-1">
                    <div>
                      <label
                        htmlFor="public-status-refno"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {txt('Reference No. or Serial No. (FY)', 'ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ ಅಥವಾ ಕ್ರಮ ಸಂಖ್ಯೆ')}
                      </label>
                      <input
                        id="public-status-refno"
                        type="text"
                        required
                        value={referenceNoInput}
                        onChange={(e) => setReferenceNoInput(e.target.value.toUpperCase())}
                        placeholder="PRE-20261230-XXXXXX or 01202627"
                        maxLength={128}
                        className="w-full h-11 px-3 text-base sm:text-sm font-mono uppercase bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={searching}
                      className="w-full h-11 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl shadow-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      {searching ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{txt('Checking status...', 'ಪರಿಶೀಲಿಸುತ್ತಿದೆ...')}</span>
                        </>
                      ) : (
                        <>
                          <Search className="w-4 h-4" />
                          <span>{txt('Track by Ref / S.No', 'ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ')}</span>
                        </>
                      )}
                    </button>
                  </form>
                )}

                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                    {error}
                  </div>
                )}

                {lookupMode === 'receipt' && notFound && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                    <p className="font-bold">
                      {txt('No matching bill found', 'ಯಾವುದೇ ಹೊಂದಾಣಿಕೆಯ ಬಿಲ್ ಕಂಡುಬಂದಿಲ್ಲ')}
                    </p>
                    <p className="leading-relaxed">
                      {txt(
                        'Please double-check your IP Number, Receipt / Serial Number, and the last 4 digits of your registered mobile number. If your bill was submitted earlier and still does not appear, ask the dispensary counter to sync IP status.',
                        'ದಯವಿಟ್ಟು ನಿಮ್ಮ ವಿಮಾ ಸಂಖ್ಯೆ, ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆ ಮತ್ತು ನೋಂದಾಯಿತ ಮೊಬೈಲ್‌ನ ಕೊನೆಯ 4 ಅಂಕಿಗಳನ್ನು ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.'
                      )}
                    </p>
                  </div>
                )}

                {lookupMode === 'reference' && refNotFound && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                    <p className="font-bold">
                      {txt('No status found for that Reference / Serial Number', 'ಉಲ್ಲೇಖ / ಕ್ರಮ ಸಂಖ್ಯೆ ಕಂಡುಬಂದಿಲ್ಲ')}
                    </p>
                    <p className="leading-relaxed">
                      {txt(
                        'Please check your ID (e.g. PRE-20261230-XXXXXX or 01202627 without slash). If submitted recently, the dispensary counter may not have opened or synced the queue yet.',
                        'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸಿ (PRE-20261230-XXXXXX ಅಥವಾ 01202627).'
                      )}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Reference Number Lookup Result Card */}
        {lookupMode === 'reference' &&
          refResult &&
          (() => {
            const meta = PORTAL_STAGE_MAP[refResult.status];
            const isRefRejected = refResult.status === 'rejected';
            const hasRefSanctioned =
              typeof refResult.sanctionedAmount === 'number' && refResult.sanctionedAmount > 0;
            const refSanctionedCopyText = isRefRejected
              ? 'Sanctioned: Rs. 0.00 (Not Approved)'
              : hasRefSanctioned
                ? `Sanctioned: Rs. ${formatRs(refResult.sanctionedAmount!)}`
                : 'Sanctioned: Pending';
            const copyText = [
              `ESIS Dispensary Belawadi — Bill Status`,
              refResult.referenceNo ? `Ref No: ${refResult.referenceNo}` : '',
              refResult.serialNumber ? `Serial No: ${refResult.serialNumber}` : '',
              refResult.acceptedDate ? `Accepted Date: ${refResult.acceptedDate}` : '',
              `Status: ${refResult.statusLabel || meta.en}`,
              `Name: ${refResult.maskedName}`,
              refResult.dcBillNumber ? `DC Bill: ${refResult.dcBillNumber}` : '',
              `Claimed: Rs. ${formatRs(refResult.claimedAmount)}`,
              refSanctionedCopyText,
              refResult.publicRemark
                ? `${isRefRejected ? 'Rejection Reason' : 'Remark'}: ${refResult.publicRemark}`
                : '',
            ]
              .filter(Boolean)
              .join('\n');

            const isPaperSerialOnly = !refResult.referenceNo && Boolean(refResult.serialNumber);

            return (
              <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      {isPaperSerialOnly
                        ? txt('Dispensary Serial No. (FY)', 'ಸ್ವೀಕೃತಿ ಕ್ರಮ ಸಂಖ್ಯೆ')
                        : txt('Application Reference No.', 'ಅರ್ಜಿ ಉಲ್ಲೇಖ ಸಂ.')}
                    </p>
                    <p className="text-base font-mono font-bold text-slate-900">
                      {isPaperSerialOnly ? refResult.serialNumber : refResult.referenceNo}
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1.5 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 ${meta.badgeClass}`}
                  >
                    {refResult.status === 'paid' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : refResult.status === 'returned' ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : refResult.status === 'rejected' ? (
                      <XCircle className="w-3.5 h-3.5" />
                    ) : null}
                    <span>
                      {lang === 'kn' ? meta.kn : refResult.statusLabel || meta.en}
                    </span>
                  </span>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  {/* What to do next banner */}
                  <div className={`p-3.5 rounded-xl border text-xs font-medium space-y-1 ${meta.nextStep.toneClass}`}>
                    {isRefRejected ? (
                      <>
                        {showEn && (
                          <p className="leading-relaxed">
                            Action needed: Please visit the dispensary counter with your{' '}
                            {refResult.referenceNo && refResult.serialNumber
                              ? `Reference No. (${refResult.referenceNo}) or Serial No. (${refResult.serialNumber})`
                              : refResult.referenceNo
                                ? `Reference No. (${refResult.referenceNo})`
                                : `Serial No. (${refResult.serialNumber})`}{' '}
                            to know the details.
                          </p>
                        )}
                        {showKn && (
                          <p className="leading-relaxed opacity-95">
                            ಕ್ರಮ ಅಗತ್ಯವಿದೆ: ವಿವರ ತಿಳಿಯಲು ನಿಮ್ಮ{' '}
                            {refResult.referenceNo
                              ? `ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ (${refResult.referenceNo})`
                              : `ಕ್ರಮ ಸಂಖ್ಯೆ (${refResult.serialNumber})`}{' '}
                            ಯೊಂದಿಗೆ ಚಿಕಿತ್ಸಾಲಯದ ಕೌಂಟರ್‌ಗೆ ಭೇಟಿ ನೀಡಿ.
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        {showEn && <p className="leading-relaxed">{meta.nextStep.en}</p>}
                        {showKn && <p className="leading-relaxed opacity-95">{meta.nextStep.kn}</p>}
                      </>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {txt('IP Name', 'ಹೆಸರು')}
                      </p>
                      <p className="mt-0.5 font-bold text-slate-900 font-mono truncate">
                        {refResult.maskedName || '—'}
                      </p>
                    </div>
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {txt('IP No.', 'ವಿಮಾ ಸಂ.')}
                      </p>
                      <p className="mt-0.5 font-bold text-slate-900 font-mono truncate">
                        {refResult.insuredNumberMasked || '—'}
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1 p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {txt('Form Type', 'ಅರ್ಜಿ ವಿಧ')}
                      </p>
                      <p className="mt-0.5 font-bold text-slate-900 truncate">
                        {refResult.formVariant === 'above_1000'
                          ? 'Above ₹1,000'
                          : 'Up to ₹1,000'}
                      </p>
                    </div>
                  </div>

                  {/* Amounts (Claimed & Sanctioned) */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                      <p className="text-[11px] font-medium text-slate-500">
                        {txt('Claimed Amount', 'ಕ್ಲೈಮ್ ಮೊತ್ತ')}
                      </p>
                      <p className="mt-1 text-lg font-mono font-bold text-slate-900">
                        ₹{formatRs(refResult.claimedAmount)}
                      </p>
                    </div>
                    <div
                      className={`p-3 border rounded-xl ${
                        isRefRejected
                          ? 'bg-red-50/70 border-red-200'
                          : hasRefSanctioned
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <p className="text-[11px] font-medium text-slate-500">
                        {txt('Sanctioned Amount', 'ಮಂಜೂರು ಮೊತ್ತ')}
                      </p>
                      <p
                        className={`mt-1 text-lg font-mono font-bold ${
                          isRefRejected
                            ? 'text-red-700'
                            : hasRefSanctioned
                              ? 'text-emerald-800'
                              : 'text-slate-400'
                        }`}
                      >
                        {isRefRejected
                          ? '₹0.00'
                          : hasRefSanctioned
                            ? `₹${formatRs(refResult.sanctionedAmount!)}`
                            : txt('Pending', 'ಬಾಕಿ')}
                      </p>
                      {isRefRejected && (
                        <p className="text-[11px] font-semibold text-red-700">
                          {txt('Not Approved', 'ಅನುಮೋದನೆಯಾಗಿಲ್ಲ')}
                        </p>
                      )}
                    </div>
                  </div>

                  {(refResult.serialNumber || refResult.acceptedDate || refResult.dcBillNumber) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      {refResult.serialNumber && (
                        <div className="p-2.5 bg-teal-50/60 border border-teal-200 rounded-lg">
                          <p className="text-[11px] text-teal-800 font-semibold">
                            {txt('Dispensary Serial No.', 'ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆ')}
                          </p>
                          <p className="mt-0.5 font-mono font-bold text-teal-950">
                            {refResult.serialNumber}
                          </p>
                        </div>
                      )}
                      {refResult.acceptedDate && (
                        <div className="p-2.5 bg-sky-50/60 border border-sky-200 rounded-lg">
                          <p className="text-[11px] text-sky-800 font-semibold">
                            {txt('Accepted Date', 'ಸ್ವೀಕರಿಸಿದ ದಿನಾಂಕ')}
                          </p>
                          <p className="mt-0.5 font-mono font-bold text-sky-950">
                            {refResult.acceptedDate}
                          </p>
                        </div>
                      )}
                      {refResult.dcBillNumber && (
                        <div className="p-2.5 bg-emerald-50/60 border border-emerald-200 rounded-lg">
                          <p className="text-[11px] text-emerald-800 font-semibold">
                            {txt('DC Bill No.', 'ಡಿಸಿ ಬಿಲ್ ಸಂ.')}
                          </p>
                          <p className="mt-0.5 font-mono font-bold text-emerald-950">
                            {refResult.dcBillNumber}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {refResult.publicRemark && (
                    <div
                      className={`p-3 rounded-xl border text-xs ${
                        refResult.status === 'returned' || refResult.status === 'rejected'
                          ? 'bg-rose-50 border-rose-200 text-rose-900'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <p className="font-semibold mb-0.5">
                        {refResult.status === 'rejected'
                          ? txt('Rejection Reason', 'ತಿರಸ್ಕಾರ ಕಾರಣ')
                          : refResult.status === 'returned'
                            ? txt('Return / Query Reason', 'ಹಿಂತಿರುಗಿಸಿದ ಕಾರಣ')
                            : txt('Remark', 'ಸೂಚನೆ')}
                      </p>
                      <p>{refResult.publicRemark}</p>
                    </div>
                  )}

                  {renderProgressTimeline(
                    meta.stepIndex,
                    refResult.status === 'returned',
                    refResult.status === 'rejected',
                    refResult.status === 'paid'
                  )}

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-500">
                      {refResult.submittedAtIso
                        ? `Submitted: ${refResult.submittedAtIso.slice(0, 10)}`
                        : 'Only non-sensitive details shown.'}
                      {refResult.updatedAtIso ? ` · Updated: ${refResult.updatedAtIso.slice(0, 10)}` : ''}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copySummaryText(copyText, 'ref')}
                        className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5"
                      >
                        {copiedKey === 'ref' ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{txt('Copied!', 'ಕಾಪಿ ಆಗಿದೆ!')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{txt('Copy Status', 'ಕಾಪಿ ಮಾಡಿ')}</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={resetForAnotherCheck}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{txt('Check Another', 'ಇನ್ನೊಂದು ಪರಿಶೀಲಿಸಿ')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

        {/* Combined Slip Multi-Bill Summary & Selector */}
        {lookupMode === 'receipt' && isMultiBill && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-4 py-3 sm:px-5 border-b border-slate-200 bg-teal-50/60 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {txt(
                    `Combined Slip — ${results.length} Bill${results.length === 1 ? '' : 's'} Found`,
                    `ಒಂದೇ ಸ್ವೀಕೃತಿಯ ${results.length} ಬಿಲ್‌ಗಳು`
                  )}
                </h2>
                <p className="text-[11px] font-medium text-teal-800">
                  {txt(
                    'Tap any bill below to view full timeline',
                    'ವಿವರ ನೋಡಲು ಕೆಳಗಿನ ಬಿಲ್ ಆಯ್ಕೆಮಾಡಿ'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <div className="text-right">
                  <p className="text-[11px] text-slate-500">{txt('Total Claimed', 'ಒಟ್ಟು ಕ್ಲೈಮ್')}</p>
                  <p className="font-mono font-bold text-slate-900">
                    ₹{formatRs(totalClaimed)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-500">{txt('Total Sanctioned', 'ಒಟ್ಟು ಮಂಜೂರು')}</p>
                  <p className="font-mono font-bold text-emerald-800">
                    {totalSanctioned > 0 ? `₹${formatRs(totalSanctioned)}` : 'Pending'}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(Object.entries(stageCounts) as Array<[PublicBillStage, number]>).map(
                  ([stKey, count]) => (
                    <span
                      key={stKey}
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${STAGE_META[stKey].badgeClass}`}
                    >
                      {count} {lang === 'kn' ? STAGE_META[stKey].kn : STAGE_META[stKey].en}
                    </span>
                  )
                )}
              </div>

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
                          <p className="text-[11px] text-slate-500 truncate">
                            {b.billType} · {b.patientRelation} · {b.receivedDate}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap shrink-0 ${meta.badgeClass}`}
                        >
                          {lang === 'kn' ? meta.kn : meta.en}
                        </span>
                      </div>

                      <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <span className="text-slate-600">
                          {txt('Claim:', 'ಕ್ಲೈಮ್:', ' ')}{' '}
                          <strong className="font-mono text-slate-900">
                            ₹{formatRs(b.claimedAmount)}
                          </strong>
                        </span>
                        <span className="text-slate-600">
                          {txt('Sanctioned:', 'ಮಂಜೂರು:', ' ')}{' '}
                          <strong
                            className={`font-mono ${
                              b.stage === 'rejected'
                                ? 'text-red-700'
                                : b.sanctionedAmount > 0
                                  ? 'text-emerald-800'
                                  : 'text-slate-400'
                            }`}
                          >
                            {b.stage === 'rejected'
                              ? '₹0.00 (Not Approved)'
                              : b.sanctionedAmount > 0
                                ? `₹${formatRs(b.sanctionedAmount)}`
                                : 'Pending'}
                          </strong>
                        </span>
                      </div>

                      {b.stage === 'objected' && b.objectionReason && (
                        <p className="mt-1.5 px-2 py-1 bg-rose-50 border border-rose-200 rounded text-[11px] text-rose-900 line-clamp-2">
                          <strong>{txt('Objection:', 'ಆಕ್ಷೇಪಣೆ:', ' ')}</strong> {b.objectionReason}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {missingSerials.length > 0 && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                  {txt('Not yet synced / not found:', 'ಕಂಡುಬಂದಿಲ್ಲ:', ' ')}{' '}
                  <strong className="font-mono">{missingSerials.join(', ')}</strong>.
                </div>
              )}
            </div>
          </section>
        )}

        {/* Status Result Card (Receipt / Serial 3-factor lookup) */}
        {lookupMode === 'receipt' &&
          result &&
          stageInfo &&
          (() => {
            const copyText = [
              `ESIS Dispensary Belawadi — Bill Status`,
              `Receipt No: ${result.serialNumber}`,
              `Status: ${stageInfo.en}`,
              `Name: ${result.insuredInitials}`,
              `Claimed: Rs. ${formatRs(result.claimedAmount)}`,
              result.stage === 'rejected'
                ? 'Sanctioned: Rs. 0.00 (Not Approved)'
                : result.sanctionedAmount > 0
                  ? `Sanctioned: Rs. ${formatRs(result.sanctionedAmount)}`
                  : 'Sanctioned: Pending',
              result.dcBillNumber ? `DC Bill: ${result.dcBillNumber}` : '',
              result.stage === 'objected' && result.objectionReason
                ? `Objection: ${result.objectionReason}`
                : '',
            ]
              .filter(Boolean)
              .join('\n');

            return (
              <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      {txt('Receipt No.', 'ಸ್ವೀಕೃತಿ ಸಂ.')}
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
                    <span>{txt(stageInfo.en, stageInfo.kn, ' · ')}</span>
                  </span>
                </div>

                <div className="p-4 sm:p-5 space-y-5">
                  {/* What to do next banner */}
                  <div className={`p-3.5 rounded-xl border text-xs font-medium space-y-1 ${stageInfo.nextStep.toneClass}`}>
                    {showEn && <p className="leading-relaxed">{stageInfo.nextStep.en}</p>}
                    {showKn && <p className="leading-relaxed opacity-95">{stageInfo.nextStep.kn}</p>}
                  </div>

                  {/* Summary Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {txt('IP Name', 'ಹೆಸರು')}
                      </p>
                      <p className="mt-0.5 font-bold text-slate-900 font-mono truncate">
                        {result.insuredInitials}
                      </p>
                    </div>
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {txt('Received', 'ದಿನಾಂಕ')}
                      </p>
                      <p className="mt-0.5 font-bold text-slate-900 font-mono">
                        {result.receivedDate || '—'}
                      </p>
                    </div>
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {txt('Bill Type', 'ಬಿಲ್ ವಿಧ')}
                      </p>
                      <p className="mt-0.5 font-bold text-slate-900 truncate">
                        {result.billType}
                      </p>
                    </div>
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/70">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {txt('Relation', 'ಸಂಬಂಧ')}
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
                        {txt('Claimed Amount', 'ಕ್ಲೈಮ್ ಮೊತ್ತ')}
                      </p>
                      <p className="mt-1 text-lg font-mono font-bold text-slate-900">
                        ₹{formatRs(result.claimedAmount)}
                      </p>
                    </div>
                    <div
                      className={`p-3 border rounded-xl ${
                        result.stage === 'rejected'
                          ? 'bg-red-50/70 border-red-200'
                          : result.sanctionedAmount > 0
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <p className="text-[11px] font-medium text-slate-500">
                        {txt('Sanctioned Amount', 'ಮಂಜೂರು ಮೊತ್ತ')}
                      </p>
                      <p
                        className={`mt-1 text-lg font-mono font-bold ${
                          result.stage === 'rejected'
                            ? 'text-red-700'
                            : result.sanctionedAmount > 0
                              ? 'text-emerald-800'
                              : 'text-slate-400'
                        }`}
                      >
                        {result.stage === 'rejected'
                          ? '₹0.00'
                          : result.sanctionedAmount > 0
                            ? `₹${formatRs(result.sanctionedAmount)}`
                            : txt('Pending', 'ಬಾಕಿ')}
                      </p>
                      {result.stage === 'rejected' && (
                        <p className="text-[11px] font-semibold text-red-700">
                          {txt('Not Approved', 'ಅನುಮೋದನೆಯಾಗಿಲ್ಲ')}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Objection Reason Callout */}
                  {result.stage === 'objected' && (
                    <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl space-y-1">
                      <p className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{txt('Objection Reason', 'ಆಕ್ಷೇಪಣೆ ಕಾರಣ')}</span>
                      </p>
                      <p className="text-xs font-medium text-rose-950 leading-relaxed">
                        {result.objectionReason ||
                          txt(
                            'Please visit the dispensary office to check the required document.',
                            'ದಯವಿಟ್ಟು ಅಗತ್ಯ ದಾಖಲೆಗಾಗಿ ಚಿಕಿತ್ಸಾಲಯಕ್ಕೆ ಭೇಟಿ ನೀಡಿ.'
                          )}
                      </p>
                    </div>
                  )}

                  {/* Settled Payment Confirmation */}
                  {result.stage === 'settled' && (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                      <div>
                        <p className="font-bold">
                          {txt('Payment Processed', 'ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ')}
                        </p>
                        {result.paymentDate && (
                          <p className="text-[11px] text-emerald-800 mt-0.5">
                            {txt('Date:', 'ದಿನಾಂಕ:', ' ')}{' '}
                            <strong className="font-mono">{result.paymentDate}</strong>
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
                        {txt('Bill Not Approved', 'ಬಿಲ್ ಅನುಮೋದನೆಯಾಗಿಲ್ಲ')}
                      </p>
                      <p className="mt-1">
                        {txt(
                          `Please visit ${OFFICE_INFO.dispensary} with your Receipt No. ${result.serialNumber} for details.`,
                          `ವಿವರಗಳಿಗಾಗಿ ನಿಮ್ಮ ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆ ${result.serialNumber} ಯೊಂದಿಗೆ ಚಿಕಿತ್ಸಾಲಯಕ್ಕೆ ಭೇಟಿ ನೀಡಿ.`
                        )}
                      </p>
                    </div>
                  )}

                  {/* 6-Step Progress Timeline */}
                  {renderProgressTimeline(
                    stageInfo.stepIndex,
                    result.stage === 'objected',
                    result.stage === 'rejected',
                    result.stage === 'settled'
                  )}

                  {/* Actions & Privacy Footer */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-500">
                      {result.dcBillNumber
                        ? `DC Bill: ${result.dcBillNumber}`
                        : txt('Only masked summary details shown.', 'ಸುರಕ್ಷಿತ ಸಾರಾಂಶ ಮಾತ್ರ ತೋರಿಸಲಾಗಿದೆ.')}
                      {result.updatedAtIso ? ` · Updated: ${result.updatedAtIso.slice(0, 10)}` : ''}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copySummaryText(copyText, 'receipt')}
                        className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5"
                      >
                        {copiedKey === 'receipt' ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{txt('Copied!', 'ಕಾಪಿ ಆಗಿದೆ!')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{txt('Copy Status', 'ಕಾಪಿ ಮಾಡಿ')}</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={resetForAnotherCheck}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{txt('Check Another', 'ಇನ್ನೊಂದು ಪರಿಶೀಲಿಸಿ')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}
      </main>

      <footer className="border-t border-slate-200/70 bg-white/70 px-4 sm:px-8 py-2.5 text-[11px] text-slate-500 text-center">
        {showEn ? OFFICE_INFO.dispensary : KANNADA_OFFICE_INFO.dispensary}
        {lang === 'both' ? ` · ${KANNADA_OFFICE_INFO.dispensary}` : ''} ·{' '}
        {OFFICE_INFO.address}
      </footer>
    </div>
  );
};
