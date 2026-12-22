import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Eye, FileText, Pencil, Printer, X } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  ALL_LISTED_PRIVATE_HOSPITALS,
  DEFAULT_ESIC_BRANCH_OFFICE,
  ESIC_BRANCH_OFFICES,
  INJURY_TYPE_OPTIONS,
  PRIVATE_HOSPITALS_BY_DISTRICT,
} from '../data/grievanceOptions';
import {
  createDefaultGrievanceFormData,
  formatCompactDateToSlash,
  getDcFinancialYearShort,
  GrievanceCellFormData,
} from '../types/claims';
import {
  OrientationOption,
  PaperSizeOption,
} from '../services/reportExportService';
import {
  buildPrintPageStyle,
  DUPLEX_EDGE_OPTIONS,
  DuplexEdgeOption,
  getDuplexEdgeLabel,
  PAPER_SIZE_OPTIONS,
} from '../utils/printLayout';

interface GrievanceCellFormModalProps {
  initialData: GrievanceCellFormData;
  autoRefNumber?: string;
  title?: string;
  subtitle?: string;
  saving?: boolean;
  saveLabel?: string;
  readOnly?: boolean;
  initialMode?: 'edit' | 'preview';
  onSave?: (data: GrievanceCellFormData) => Promise<void> | void;
  onClose: () => void;
}

const SHEET_FONT =
  "Georgia, 'Times New Roman', 'Noto Sans Kannada', Times, serif";

const GrievanceCellPrintSheet: React.FC<{
  data: GrievanceCellFormData;
}> = ({ data }) => {
  const renderLine = (
    value: string,
    options?: { className?: string; minWidth?: string }
  ) => (
    <span
      className={`inline-block border-b border-dotted border-black px-1 text-[13.5px] leading-snug text-black min-h-[19px] align-bottom ${options?.className || 'flex-1'}`}
      style={{
        minWidth: options?.minWidth || '72px',
        overflowWrap: 'anywhere',
      }}
    >
      {value || '\u00A0'}
    </span>
  );

  return (
    <div
      className="bg-white text-black mx-auto box-border flex flex-col justify-between"
      style={{
        fontFamily: SHEET_FONT,
        width: '100%',
        maxWidth: '210mm',
        minHeight: '268mm',
        padding: '6mm 8mm 8mm',
        lineHeight: 1.45,
        fontSize: '13.5px',
      }}
    >
      <div>
        {/* Exact Bilingual Official Header from PDF */}
        <header className="text-center text-black space-y-0.5">
          <p className="text-[14px] font-medium leading-tight">
            ಕರ್ನಾಟಕ ಸರ್ಕಾರ
          </p>
          <p className="text-[13.5px] font-normal tracking-wide leading-tight">
            GOVERNMENT OF KARNATAKA
          </p>
          <p className="text-[14px] font-medium leading-tight pt-0.5">
            ವೈದ್ಯಕೀಯ ಅಧೀಕ್ಷಕರವರ ಕಾರ್ಯಾಲಯ,
          </p>
          <p className="text-[13.5px] font-normal tracking-wide leading-tight">
            OFFICE OF THE MEDICAL SUPERINTENDENT
          </p>
          <p className="text-[14px] font-medium leading-tight pt-0.5">
            ಕಾರ್ಮಿಕರ ರಾಜ್ಯ ವಿಮಾ ಆಸ್ಪತ್ರೆ, ಕೆ.ಆರ್.ಎಸ್.ರಸ್ತೆ, ಮೈಸೂರು-570 020.
          </p>
          <p className="text-[13.5px] font-normal tracking-wide leading-tight">
            E.S.I. HOSPITAL, K.R.S ROAD, MYSORE-570 020.
          </p>
        </header>

        {/* Contact Bar + Horizontal Line */}
        <div className="mt-3 flex items-center justify-between text-[12.5px] border-b border-black pb-1">
          <span>Phone:0821-2512298</span>
          <span>Tele fax:0821-2512473</span>
        </div>

        {/* Reference No. & Date Row */}
        <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-4 text-[13px]">
          <div className="flex items-baseline flex-1 min-w-[240px]">
            <span className="whitespace-nowrap">No.ESIH/ERC/Gr.Cell/</span>
            {renderLine(data.refNumber, {
              minWidth: '90px',
              className: 'max-w-[210px] flex-1',
            })}
          </div>
          <div className="flex items-baseline min-w-[175px]">
            <span className="whitespace-nowrap mr-1">Dated:</span>
            {renderLine(data.dated, {
              minWidth: '105px',
              className: 'w-[125px]',
            })}
          </div>
        </div>

        {/* Proceedings Opening Sentence */}
        <div
          className="mt-5 text-[13.5px] leading-[1.65]"
          style={{ textIndent: '42px' }}
        >
          <span>Proceedings of the Grievance Committee Meeting held on…</span>
          <span
            className="inline-block border-b border-dotted border-black px-2 mx-1 text-center min-w-[125px] leading-snug"
            style={{ textIndent: 0 }}
          >
            {data.meetingDate || '\u00A0'}
          </span>
          <span>at 10-00 A.M at ESI Hospital, K.R.S Road, Mysore-570 020.</span>
        </div>

        {/* Section 1: Particulars of Insured Person */}
        <h3 className="mt-5 text-center text-[14.5px] font-normal underline underline-offset-4">
          Particulars of Insured Person
        </h3>

        <div className="mt-3.5 space-y-4 text-[13.5px]">
          <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_1fr] gap-x-6 gap-y-2.5 items-baseline">
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap">ERC File No.ERC/</span>
              {renderLine(data.ercFileNo, { minWidth: '80px' })}
            </div>
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap mr-1">Token No.</span>
              {renderLine(data.tokenNo, { minWidth: '80px' })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_1fr] gap-x-6 gap-y-2.5 items-baseline">
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap mr-1">1. I.P Name :</span>
              {renderLine(data.ipName, { minWidth: '100px' })}
            </div>
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap mr-1">2. I.P. Card No.</span>
              {renderLine(data.ipCardNo, { minWidth: '90px' })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_1fr] gap-x-6 gap-y-2.5 items-baseline">
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap mr-1">3. Patient Name:</span>
              {renderLine(data.patientName, { minWidth: '100px' })}
            </div>
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap mr-1">4. Relationship:</span>
              {renderLine(data.relationship, { minWidth: '90px' })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_1fr] gap-x-6 gap-y-2.5 items-baseline">
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap mr-1">5. ESI Dispensary:</span>
              {renderLine(data.esiDispensary, { minWidth: '100px' })}
            </div>
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap mr-1">6. ESIC B/office:</span>
              {renderLine(data.esicBranchOffice, { minWidth: '90px' })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_1fr] gap-x-6 gap-y-2.5 items-baseline">
            <div className="flex items-baseline min-w-0">
              <span className="whitespace-nowrap mr-1">
                7. Date of registration
              </span>
              {renderLine(data.dateOfRegistration, { minWidth: '90px' })}
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-3">
                <span className="whitespace-nowrap">8. MLC</span>
                <span className="tracking-wide">
                  <span
                    className={
                      data.mlc === 'YES'
                        ? 'font-bold underline underline-offset-2 border border-black rounded-full px-1.5 py-0.5'
                        : data.mlc === 'NO'
                          ? 'line-through opacity-55'
                          : ''
                    }
                  >
                    YES
                  </span>
                  <span className="mx-1.5">/</span>
                  <span
                    className={
                      data.mlc === 'NO'
                        ? 'font-bold underline underline-offset-2 border border-black rounded-full px-1.5 py-0.5'
                        : data.mlc === 'YES'
                          ? 'line-through opacity-55'
                          : ''
                    }
                  >
                    NO
                  </span>
                </span>
              </div>
              {data.mlc === 'YES' && (
                <p className="mt-1 text-[11px] font-bold text-slate-900 leading-snug">
                  (NOC is compulsory from Police Station)
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Section 2: CASE HISTORY */}
        <h3 className="mt-7 text-center text-[14.5px] font-bold underline underline-offset-4 tracking-wide">
          CASE HISTORY
        </h3>

        <div className="mt-4 space-y-3 text-[13.5px]">
          {(
            [
              {
                label: '1. Road Accident/Employment Injury',
                value: data.roadAccidentInjury,
              },
              {
                label: '2. Name of the Private Hospital',
                value: data.privateHospitalName,
              },
              {
                label: '3. Date of Admission',
                value: data.dateOfAdmission,
              },
              {
                label: '4. Date of Discharge',
                value: data.dateOfDischarge,
              },
            ] as const
          ).map((row) => (
            <div
              key={row.label}
              className="grid grid-cols-[minmax(190px,260px)_14px_1fr] items-baseline gap-x-1"
            >
              <span>{row.label}</span>
              <span>:</span>
              {renderLine(row.value)}
            </div>
          ))}

          <div className="grid grid-cols-[minmax(190px,260px)_14px_1fr] items-start gap-x-1">
            <span className="pt-0.5">5. Diagnosis</span>
            <span className="pt-0.5">:</span>
            <div
              className="min-h-[54px] text-[13.5px] leading-[1.6] whitespace-pre-wrap border-b border-dotted border-black px-1 pb-1"
              style={{ overflowWrap: 'anywhere' }}
            >
              {data.diagnosis || '\u00A0'}
            </div>
          </div>

          <div className="mt-2 pt-2 grid grid-cols-[minmax(190px,260px)_14px_1fr] items-baseline gap-x-1">
            <span>6. Approx. amount claimed</span>
            <span>:</span>
            <div className="flex items-baseline gap-1">
              <span>Rs.</span>
              {renderLine(data.approxAmountClaimed, {
                className: 'max-w-[180px]',
              })}
            </div>
          </div>
        </div>

        {/* Section 3: DECISION OF THE GRIEVANCE CELL COMMITTEE */}
        <h3 className="mt-7 text-center text-[14.5px] font-normal underline underline-offset-4 tracking-wide">
          DECISION OF THE GRIEVANCE CELL COMMITTEE
        </h3>

        <div className="mt-4 text-[13.5px] leading-[1.65]">
          <div className="flex items-start gap-3">
            <span className="shrink-0">1.</span>
            <div className="flex-1">
              <p>
                <span>The Committee has decided to </span>
                <span className="mx-0.5">
                  <span
                    className={
                      data.decision === 'allow'
                        ? 'font-bold underline underline-offset-2'
                        : data.decision === 'reject'
                          ? 'line-through opacity-55'
                          : ''
                    }
                  >
                    Allow
                  </span>
                  /
                  <span
                    className={
                      data.decision === 'reject'
                        ? 'font-bold underline underline-offset-2'
                        : data.decision === 'allow'
                          ? 'line-through opacity-55'
                          : ''
                    }
                  >
                    reject
                  </span>
                </span>
                <span>
                  {' '}
                  the Medical Reimbursement claims of the above Insured Person
                  because,
                </span>
              </p>

              <div className="mt-3">
                <div
                  className="min-h-[82px] text-[13.5px] leading-[1.85] whitespace-pre-wrap"
                  style={{
                    overflowWrap: 'anywhere',
                    backgroundImage: data.decisionReason
                      ? undefined
                      : 'repeating-linear-gradient(to bottom, transparent, transparent 27px, #9ca3af 28px)',
                  }}
                >
                  {data.decisionReason || '\u00A0'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Exact 3-Column Signature Block from PDF */}
      <footer className="mt-16 pt-4 grid grid-cols-3 gap-4 text-center text-[13.5px] leading-[1.35]">
        <div>
          <p className="font-normal">Chairman</p>
          <p className="mt-1.5">Med.Supdt.</p>
          <p>ESIH Mysore</p>
        </div>
        <div>
          <p className="font-normal">Member</p>
          <p className="mt-1.5">RMO/DMS</p>
          <p>ESIH, Mysore</p>
        </div>
        <div>
          <p className="font-normal">Member</p>
          <p className="mt-1.5">Concerned Specialist</p>
          <p>ESI H. Mysore.</p>
        </div>
      </footer>
    </div>
  );
};

export const GrievanceCellFormModal: React.FC<GrievanceCellFormModalProps> = ({
  initialData,
  autoRefNumber,
  title = 'Grievance Cell Committee Form',
  subtitle = 'Fill details systematically, then open & print the official ESI Hospital A4 form',
  saving = false,
  saveLabel = 'Save & Open Form',
  readOnly = false,
  initialMode = 'edit',
  onSave,
  onClose,
}) => {
  const confirmAction = useConfirm();
  const [draft, setDraft] = useState<GrievanceCellFormData>(() => {
    const merged = {
      ...createDefaultGrievanceFormData(),
      ...initialData,
    };
    if (!merged.refNumber.trim()) {
      merged.refNumber = autoRefNumber || `01/${getDcFinancialYearShort()}`;
    }
    merged.dated = formatCompactDateToSlash(merged.dated);
    merged.meetingDate = formatCompactDateToSlash(merged.meetingDate);
    merged.dateOfRegistration = formatCompactDateToSlash(
      merged.dateOfRegistration
    );
    merged.dateOfAdmission = formatCompactDateToSlash(merged.dateOfAdmission);
    merged.dateOfDischarge = formatCompactDateToSlash(merged.dateOfDischarge);
    if (!merged.esicBranchOffice) {
      merged.esicBranchOffice = DEFAULT_ESIC_BRANCH_OFFICE;
    }
    return merged;
  });
  const [mode, setMode] = useState<'edit' | 'preview'>(
    readOnly ? 'preview' : initialMode
  );
  const [printPaperSize, setPrintPaperSize] = useState<PaperSizeOption>('a4');
  const [printOrientation, setPrintOrientation] =
    useState<OrientationOption>('portrait');
  const [printDuplexEdge, setPrintDuplexEdge] =
    useState<DuplexEdgeOption>('none');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const [customBranchMode, setCustomBranchMode] = useState(() => {
    const v = initialData.esicBranchOffice || DEFAULT_ESIC_BRANCH_OFFICE;
    return (
      Boolean(v) && !(ESIC_BRANCH_OFFICES as readonly string[]).includes(v)
    );
  });
  const [customInjuryMode, setCustomInjuryMode] = useState(() => {
    const v = initialData.roadAccidentInjury || '';
    return (
      Boolean(v) && !(INJURY_TYPE_OPTIONS as readonly string[]).includes(v)
    );
  });
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [hospitalDistrictFilter, setHospitalDistrictFilter] = useState('ALL');
  const [customHospitalMode, setCustomHospitalMode] = useState(() => {
    const v = initialData.privateHospitalName || '';
    return Boolean(v) && !ALL_LISTED_PRIVATE_HOSPITALS.includes(v);
  });

  const filteredHospitalGroups = useMemo(() => {
    const q = hospitalSearch.trim().toLowerCase();
    return PRIVATE_HOSPITALS_BY_DISTRICT.filter(
      (g) =>
        hospitalDistrictFilter === 'ALL' ||
        g.district === hospitalDistrictFilter
    )
      .map((g) => ({
        district: g.district,
        hospitals: q
          ? g.hospitals.filter((h) => h.toLowerCase().includes(q))
          : g.hospitals,
      }))
      .filter((g) => g.hospitals.length > 0);
  }, [hospitalSearch, hospitalDistrictFilter]);

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-a4-grievance');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-a4-grievance');
    };
  }, []);

  const handleFieldChange = <K extends keyof GrievanceCellFormData>(
    key: K,
    value: GrievanceCellFormData[K]
  ) => {
    setSavedNotice(false);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleDateFieldChange = (
    key:
      | 'dated'
      | 'meetingDate'
      | 'dateOfRegistration'
      | 'dateOfAdmission'
      | 'dateOfDischarge',
    rawValue: string
  ) => {
    setSavedNotice(false);
    const formatted = formatCompactDateToSlash(rawValue);
    setDraft((prev) => ({ ...prev, [key]: formatted }));
  };

  const handlePrintA4 = async () => {
    const paperLabel = printPaperSize.toUpperCase();
    const ok = await confirmAction({
      tone: 'print',
      title: 'Print Grievance Cell Form?',
      message: `Confirm printing this Grievance Cell application on ${paperLabel} paper.`,
      details: [
        { label: 'Ref No.', value: draft.refNumber || '—' },
        { label: 'IP Name', value: draft.ipName || '—' },
        { label: 'IP No.', value: draft.ipCardNo || '—' },
        {
          label: 'Paper / Layout',
          value: `${paperLabel} (${printOrientation}${printDuplexEdge !== 'none' ? ` · ${getDuplexEdgeLabel(printDuplexEdge)}` : ''})`,
        },
      ],
      confirmLabel: `Print ${paperLabel}`,
    });
    if (!ok) return;
    const styleId = 'dynamic-print-page-size';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildPrintPageStyle(
      printPaperSize,
      printOrientation,
      '9mm 8mm 8mm 8mm',
      7,
      printDuplexEdge
    );
    document.body.classList.add('printing-a4-grievance');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('printing-a4-grievance');
    }, 1000);
  };

  const handleSaveAndOpenForm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaveError(null);
    if (onSave) {
      const ok = await confirmAction({
        tone: 'save',
        title: 'Save Grievance Cell Form?',
        message:
          'Confirm saving these Grievance Cell application details and opening the printable form.',
        details: [
          { label: 'Ref No.', value: draft.refNumber || '—' },
          { label: 'IP Name', value: draft.ipName || '—' },
          { label: 'Hospital', value: draft.privateHospitalName || '—' },
        ],
        confirmLabel: 'Save & Preview',
      });
      if (!ok) return;
      try {
        await onSave(draft);
        setSavedNotice(true);
      } catch (err) {
        setSaveError(
          err instanceof Error
            ? err.message
            : 'Unable to save Grievance Cell form.'
        );
        return;
      }
    }
    // Automatically open the exact official printable form after filling up
    setMode('preview');
  };

  const labelClass = 'block text-xs font-medium text-slate-700 mb-1';
  const inputClass =
    'w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700';

  return (
    <>
      <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
        <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
          {/* Modal Header Toolbar */}
          <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                {title}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!readOnly && (
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode('edit')}
                    className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 font-medium transition-colors ${
                      mode === 'edit'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Fill Up Details</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('preview')}
                    className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 font-medium transition-colors ${
                      mode === 'preview'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>Official Form</span>
                  </button>
                </div>
              )}

              {mode === 'preview' && (
                <button
                  type="button"
                  onClick={handlePrintA4}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print A4</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Grievance Cell Form"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {saveError && (
            <div className="mx-5 mt-3 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 shrink-0">
              {saveError}
            </div>
          )}

          {savedNotice && mode === 'preview' && (
            <div className="mx-5 mt-3 px-3.5 py-2 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-800 flex items-center gap-2 shrink-0">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
              <span>
                Details saved. Showing the official Grievance Cell Committee
                form ready to print on A4.
              </span>
            </div>
          )}

          {/* Body: Systematic Structured Fill-Up View OR Exact Official Form */}
          <div className="flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-6">
            {mode === 'edit' && !readOnly ? (
              <form
                id="grievance-cell-fill-form"
                onSubmit={(e) => void handleSaveAndOpenForm(e)}
                className="max-w-3xl mx-auto space-y-5"
              >
                {/* 01. Meeting & Reference Details */}
                <section className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                    01. Reference &amp; Committee Meeting Details
                  </h3>
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className={labelClass}>
                        Reference No. (ESIH/ERC/Gr.Cell/){' '}
                        <span className="text-[10px] font-normal text-teal-700">
                          (Auto)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={draft.refNumber}
                        onChange={(e) =>
                          handleFieldChange('refNumber', e.target.value)
                        }
                        placeholder={`e.g. 01/${getDcFinancialYearShort()}`}
                        maxLength={120}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Dated</label>
                      <input
                        type="text"
                        value={draft.dated}
                        onChange={(e) =>
                          handleDateFieldChange('dated', e.target.value)
                        }
                        onBlur={(e) =>
                          handleDateFieldChange('dated', e.target.value)
                        }
                        placeholder="dd/mm/yyyy (or 01012026)"
                        maxLength={40}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Meeting Date (held on…)
                      </label>
                      <input
                        type="text"
                        value={draft.meetingDate}
                        onChange={(e) =>
                          handleDateFieldChange('meetingDate', e.target.value)
                        }
                        onBlur={(e) =>
                          handleDateFieldChange('meetingDate', e.target.value)
                        }
                        placeholder="dd/mm/yyyy (or 01012026)"
                        maxLength={60}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>
                </section>

                {/* 02. Particulars of Insured Person */}
                <section className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                    02. Particulars of Insured Person
                  </h3>
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>
                        ERC File No. (ERC/...)
                      </label>
                      <input
                        type="text"
                        value={draft.ercFileNo}
                        onChange={(e) =>
                          handleFieldChange('ercFileNo', e.target.value)
                        }
                        placeholder="File number"
                        maxLength={120}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Token No.</label>
                      <input
                        type="text"
                        value={draft.tokenNo}
                        onChange={(e) =>
                          handleFieldChange('tokenNo', e.target.value)
                        }
                        placeholder="Token number"
                        maxLength={60}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>1. I.P Name</label>
                      <input
                        type="text"
                        value={draft.ipName}
                        onChange={(e) =>
                          handleFieldChange('ipName', e.target.value)
                        }
                        placeholder="Full name of Insured Person"
                        maxLength={160}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>2. I.P. Card No.</label>
                      <input
                        type="text"
                        value={draft.ipCardNo}
                        onChange={(e) =>
                          handleFieldChange('ipCardNo', e.target.value)
                        }
                        placeholder="10-digit IP number"
                        maxLength={80}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>3. Patient Name</label>
                      <input
                        type="text"
                        value={draft.patientName}
                        onChange={(e) =>
                          handleFieldChange('patientName', e.target.value)
                        }
                        placeholder="Patient full name"
                        maxLength={160}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>4. Relationship</label>
                      <input
                        type="text"
                        value={draft.relationship}
                        onChange={(e) =>
                          handleFieldChange('relationship', e.target.value)
                        }
                        placeholder="Self / Spouse / Son / Daughter / ..."
                        maxLength={80}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>5. ESI Dispensary</label>
                      <input
                        type="text"
                        value={draft.esiDispensary}
                        onChange={(e) =>
                          handleFieldChange('esiDispensary', e.target.value)
                        }
                        placeholder="ESI Dispensary Belawadi, Mysuru"
                        maxLength={160}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>6. ESIC B/office</label>
                      <select
                        value={
                          customBranchMode
                            ? '__OTHER__'
                            : (ESIC_BRANCH_OFFICES as readonly string[]).includes(
                                  draft.esicBranchOffice
                                )
                              ? draft.esicBranchOffice
                              : DEFAULT_ESIC_BRANCH_OFFICE
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '__OTHER__') {
                            setCustomBranchMode(true);
                            if (
                              (ESIC_BRANCH_OFFICES as readonly string[]).includes(
                                draft.esicBranchOffice
                              )
                            ) {
                              handleFieldChange('esicBranchOffice', '');
                            }
                          } else {
                            setCustomBranchMode(false);
                            handleFieldChange('esicBranchOffice', val);
                          }
                        }}
                        className={inputClass}
                      >
                        {ESIC_BRANCH_OFFICES.map((office) => (
                          <option key={office} value={office}>
                            {office}
                          </option>
                        ))}
                        <option value="__OTHER__">
                          Other (Enter manually)
                        </option>
                      </select>
                      {customBranchMode && (
                        <input
                          type="text"
                          value={draft.esicBranchOffice}
                          onChange={(e) =>
                            handleFieldChange(
                              'esicBranchOffice',
                              e.target.value
                            )
                          }
                          placeholder="Enter ESIC Branch Office"
                          maxLength={160}
                          className={`${inputClass} mt-2`}
                        />
                      )}
                    </div>
                    <div>
                      <label className={labelClass}>
                        7. Date of Registration
                      </label>
                      <input
                        type="text"
                        value={draft.dateOfRegistration}
                        onChange={(e) =>
                          handleDateFieldChange(
                            'dateOfRegistration',
                            e.target.value
                          )
                        }
                        onBlur={(e) =>
                          handleDateFieldChange(
                            'dateOfRegistration',
                            e.target.value
                          )
                        }
                        placeholder="dd/mm/yyyy (or 01012026)"
                        maxLength={60}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>8. MLC</label>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { value: '', label: 'Unmarked' },
                            { value: 'YES', label: 'YES' },
                            { value: 'NO', label: 'NO' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => handleFieldChange('mlc', opt.value)}
                            className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                              draft.mlc === opt.value
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      {draft.mlc === 'YES' && (
                        <p className="mt-2 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                          NOC is compulsory from Police Station
                        </p>
                      )}
                    </div>
                  </div>
                </section>

                {/* 03. Case History */}
                <section className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                    03. Case History
                  </h3>
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        1. Road Accident / Employment Injury
                      </label>
                      <select
                        value={
                          customInjuryMode
                            ? '__OTHER__'
                            : draft.roadAccidentInjury
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '__OTHER__') {
                            setCustomInjuryMode(true);
                            if (
                              (INJURY_TYPE_OPTIONS as readonly string[]).includes(
                                draft.roadAccidentInjury
                              )
                            ) {
                              handleFieldChange('roadAccidentInjury', '');
                            }
                          } else {
                            setCustomInjuryMode(false);
                            handleFieldChange('roadAccidentInjury', val);
                          }
                        }}
                        className={inputClass}
                      >
                        <option value="">Select injury / accident type…</option>
                        {INJURY_TYPE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                        <option value="__OTHER__">Other (Specify)</option>
                      </select>
                      {customInjuryMode && (
                        <input
                          type="text"
                          value={draft.roadAccidentInjury}
                          onChange={(e) =>
                            handleFieldChange(
                              'roadAccidentInjury',
                              e.target.value
                            )
                          }
                          placeholder="Specify accident / employment injury details"
                          maxLength={240}
                          className={`${inputClass} mt-2`}
                        />
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-medium text-slate-700">
                          2. Name of the Private Hospital
                        </label>
                        <span className="text-[11px] text-slate-500">
                          Mysuru, Mandya &amp; Chamarajanagar Districts
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr] gap-2 mb-2">
                        <select
                          aria-label="Filter hospitals by district"
                          value={hospitalDistrictFilter}
                          onChange={(e) =>
                            setHospitalDistrictFilter(e.target.value)
                          }
                          className="w-full px-3 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        >
                          <option value="ALL">All 3 Districts</option>
                          {PRIVATE_HOSPITALS_BY_DISTRICT.map((g) => (
                            <option key={g.district} value={g.district}>
                              {g.district}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={hospitalSearch}
                          onChange={(e) => setHospitalSearch(e.target.value)}
                          placeholder="Search hospital name in list…"
                          className="w-full px-3 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                        />
                      </div>

                      <select
                        value={
                          customHospitalMode
                            ? '__OTHER__'
                            : draft.privateHospitalName
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '__OTHER__') {
                            setCustomHospitalMode(true);
                            if (
                              ALL_LISTED_PRIVATE_HOSPITALS.includes(
                                draft.privateHospitalName
                              )
                            ) {
                              handleFieldChange('privateHospitalName', '');
                            }
                          } else {
                            setCustomHospitalMode(false);
                            handleFieldChange('privateHospitalName', val);
                          }
                        }}
                        className={inputClass}
                      >
                        <option value="">Select private hospital…</option>
                        {filteredHospitalGroups.map((group) => (
                          <optgroup key={group.district} label={group.district}>
                            {group.hospitals.map((hospital) => (
                              <option key={hospital} value={hospital}>
                                {hospital}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                        <option value="__OTHER__">
                          Other (Enter hospital name manually)
                        </option>
                      </select>

                      {customHospitalMode && (
                        <input
                          type="text"
                          value={draft.privateHospitalName}
                          onChange={(e) =>
                            handleFieldChange(
                              'privateHospitalName',
                              e.target.value
                            )
                          }
                          placeholder="Enter private hospital name & place"
                          maxLength={240}
                          className={`${inputClass} mt-2`}
                        />
                      )}
                    </div>
                    <div>
                      <label className={labelClass}>3. Date of Admission</label>
                      <input
                        type="text"
                        value={draft.dateOfAdmission}
                        onChange={(e) =>
                          handleDateFieldChange(
                            'dateOfAdmission',
                            e.target.value
                          )
                        }
                        onBlur={(e) =>
                          handleDateFieldChange(
                            'dateOfAdmission',
                            e.target.value
                          )
                        }
                        placeholder="dd/mm/yyyy (or 01012026)"
                        maxLength={60}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>4. Date of Discharge</label>
                      <input
                        type="text"
                        value={draft.dateOfDischarge}
                        onChange={(e) =>
                          handleDateFieldChange(
                            'dateOfDischarge',
                            e.target.value
                          )
                        }
                        onBlur={(e) =>
                          handleDateFieldChange(
                            'dateOfDischarge',
                            e.target.value
                          )
                        }
                        placeholder="dd/mm/yyyy (or 01012026)"
                        maxLength={60}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>5. Diagnosis</label>
                      <textarea
                        rows={3}
                        value={draft.diagnosis}
                        onChange={(e) =>
                          handleFieldChange('diagnosis', e.target.value)
                        }
                        placeholder="Clinical diagnosis / medical condition"
                        maxLength={600}
                        className={`${inputClass} resize-y`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        6. Approx. Amount Claimed (Rs.)
                      </label>
                      <input
                        type="text"
                        value={draft.approxAmountClaimed}
                        onChange={(e) =>
                          handleFieldChange(
                            'approxAmountClaimed',
                            e.target.value
                          )
                        }
                        placeholder="0.00"
                        maxLength={40}
                        className={`${inputClass} font-mono font-semibold`}
                      />
                    </div>
                  </div>
                </section>

                {/* 04. Decision of the Grievance Cell Committee */}
                <section className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
                    04. Decision of the Grievance Cell Committee
                  </h3>
                  <div className="mt-4 space-y-4">
                    <div>
                      <label className={labelClass}>Committee Decision</label>
                      <div className="grid grid-cols-3 gap-2 max-w-sm">
                        {(
                          [
                            { value: '', label: 'Pending' },
                            { value: 'allow', label: 'Allow' },
                            { value: 'reject', label: 'Reject' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() =>
                              handleFieldChange('decision', opt.value)
                            }
                            className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                              draft.decision === opt.value
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className={labelClass}>
                        Reason / Remarks (optional at BILL RECEIVE)
                      </label>
                      <textarea
                        rows={3}
                        value={draft.decisionReason}
                        onChange={(e) =>
                          handleFieldChange('decisionReason', e.target.value)
                        }
                        placeholder="Reason for allowing or rejecting the claim"
                        maxLength={1500}
                        className={`${inputClass} resize-y`}
                      />
                    </div>
                  </div>
                </section>
              </form>
            ) : (
              <div className="mx-auto shadow-md border border-slate-300 bg-white max-w-[210mm]">
                <GrievanceCellPrintSheet data={draft} />
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <span className="text-[11px] text-slate-500">
              {mode === 'edit'
                ? 'Fill out the structured form, then click to save and open the official printable A4 form.'
                : 'Official ESI Hospital Mysore Grievance Cell format · Ready to print on A4.'}
            </span>
            <div className="flex items-center gap-2">
              {mode === 'edit' && !readOnly ? (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('preview')}
                    className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Form</span>
                  </button>
                  <button
                    type="submit"
                    form="grievance-cell-fill-form"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : saveLabel}</span>
                  </button>
                </>
              ) : (
                <>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => setMode('edit')}
                      className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Details</span>
                    </button>
                  )}
                  <select
                    aria-label="Paper size"
                    value={printPaperSize}
                    onChange={(e) =>
                      setPrintPaperSize(e.target.value as PaperSizeOption)
                    }
                    className="px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
                  >
                    {PAPER_SIZE_OPTIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Orientation"
                    value={printOrientation}
                    onChange={(e) =>
                      setPrintOrientation(e.target.value as OrientationOption)
                    }
                    className="px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                  <select
                    aria-label="Duplex binding edge"
                    value={printDuplexEdge}
                    onChange={(e) =>
                      setPrintDuplexEdge(e.target.value as DuplexEdgeOption)
                    }
                    className="px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
                  >
                    {DUPLEX_EDGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handlePrintA4}
                    className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print ({printPaperSize.toUpperCase()})</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Done
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Isolated A4 Print Portal */}
      {createPortal(
        <div id="a4-grievance-print-portal" className="hidden">
          <GrievanceCellPrintSheet data={draft} />
        </div>,
        document.body
      )}
    </>
  );
};
