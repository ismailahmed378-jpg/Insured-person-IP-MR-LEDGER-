import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  Square,
} from 'lucide-react';
import { PatientRelation } from '../types/claims';
import { parseRelationsList } from '../types/preApplications';
import { ManualFormVariant } from './ManualApplicationFormModal';

export type DocRequirementStatus = 'mandatory' | 'check_age' | 'not_required';

export interface RequiredXeroxDocItem {
  id: string;
  order: number;
  title: string;
  subtitle?: string;
  conditionalNote?: string;
  conditionalNoteKn?: string;
  /** Automatic requirement status for the current claim amount, relation & age. */
  requirement: DocRequirementStatus;
  /** Short badge label shown on every item (e.g., Mandatory, Not required). */
  requirementLabel: string;
  /** True when a conditional rule specifically triggers attention for this claim. */
  highlighted: boolean;
  /** Optional short badge shown when highlighted. */
  highlightLabel?: string;
  /** Show inline local-only age helper for Study Certificate when Son/Daughter is selected. */
  showAgeHelper?: boolean;
}

export const DOCS_COUNTER_HEADING_EN = 'Documents to bring to the counter';
export const DOCS_COUNTER_HEADING_KN = 'ಕೌಂಟರ್‌ಗೆ ತರಬೇಕಾದ ದಾಖಲೆಗಳು';

export const ALWAYS_BRING_NOTE_EN =
  'Always bring: Original cash bills, ESI Hospital reference slip / prescription, and one complete Xerox copy set of all bills, slips, and required documents.';
export const ALWAYS_BRING_NOTE_KN =
  'ಕಡ್ಡಾಯ: ಮೂಲ ನಗದು ಬಿಲ್ಲುಗಳು, ಇಎಸ್‌ಐ ಆಸ್ಪತ್ರೆಯ ರೆಫರೆನ್ಸ್ ಸ್ಲಿಪ್ / ವೈದ್ಯಕೀಯ ಚೀಟಿ ಮತ್ತು ಎಲ್ಲಾ ಬಿಲ್ಲುಗಳು, ಚೀಟಿಗಳು ಹಾಗೂ ಅಗತ್ಯ ದಾಖಲೆಗಳ ಪೂರ್ಣ ಜೆರಾಕ್ಸ್ ಪ್ರತಿ.';

export const COMPUTERIZED_BILLS_NOTE_EN =
  'Note: Handwritten bills will not be accepted. Only computerized (printed) bills are accepted.';
export const COMPUTERIZED_BILLS_NOTE_KN =
  'ಸೂಚನೆ: ಕೈಬರಹದ ಬಿಲ್ಲುಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ. ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲಿ ಮುದ್ರಿತ (ಕಂಪ್ಯೂಟರೈಸ್ಡ್) ಬಿಲ್ಲುಗಳನ್ನು ಮಾತ್ರ ಸ್ವೀಕರಿಸಲಾಗುತ್ತದೆ.';

export const INCOME_CERT_NOTE_EN =
  'Required if claiming for Father, Mother, or Spouse. If the wife is the Insured Person and submitting bills for her husband, the husband’s Income Certificate is compulsory.';

export const INCOME_CERT_NOTE_KN =
  'ತಂದೆ, ತಾಯಿ ಅಥವಾ ಪತಿ/ಪತ್ನಿಯ ಬಿಲ್‌ಗಳಿಗೆ ಅಗತ್ಯ. ಪತ್ನಿ ವಿಮಾದಾರರಾಗಿದ್ದು ಪತಿಯ ಬಿಲ್‌ಗಳನ್ನು ಸಲ್ಲಿಸಿದರೆ, ಪತಿಯ ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ ಕಡ್ಡಾಯ.';

/**
 * Extracts a likely child (Son / Daughter) age from free-text family details.
 * Prefers segments mentioning Son/Daughter so a Spouse/Parent age is not misread.
 * Client-side helper only — never persisted to Firestore.
 */
export function extractChildAgeFromFamilyDetails(raw?: string | null): number | null {
  const text = String(raw || '').trim();
  if (!text) return null;

  const segments = text.split(/[;\n|/]+/).map((s) => s.trim()).filter(Boolean);
  const childRegex = /\b(son|daughter|child|children)\b|ಮಗ|ಮಗಳು|ಮಗು|ಮಕ್ಕಳು/i;
  const childSegment = segments.find((seg) => childRegex.test(seg));

  const tryParseAge = (snippet: string): number | null => {
    // Match explicit patterns like "age: 19", "19 yrs", "19 years", "19 y", "19 ವರ್ಷ", "ವಯಸ್ಸು 19"
    const explicit =
      /(?:(?:age|ವಯಸ್ಸು)\s*[:=-]?\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:yrs?|years?|y\/o|yo|ವರ್ಷ(?:ಗಳು)?)\b)/i.exec(
        snippet
      );
    if (explicit) {
      const n = Number(explicit[1] || explicit[2]);
      if (Number.isFinite(n) && n >= 0 && n <= 99) return n;
    }
    // Match comma/paren number like "Son, 20" or "(20)" inside a child segment
    const loose = /(?:[,(-]\s*|\s)(\d{1,2})(?:\s*[),]|$)/.exec(snippet);
    if (loose) {
      const n = Number(loose[1]);
      if (Number.isFinite(n) && n >= 1 && n <= 60) return n;
    }
    return null;
  };

  if (childSegment) {
    // If multiple entries exist inside one comma-separated line, slice near "son"/"daughter"
    const idx = childSegment.search(childRegex);
    const localWindow = childSegment.slice(Math.max(0, idx - 18), idx + 45);
    const fromWindow = tryParseAge(localWindow);
    if (fromWindow !== null) return fromWindow;
    return tryParseAge(childSegment);
  }

  // Fallback only if text explicitly labels a single age near nothing conflicting
  const explicitOnly =
    /(?:(?:age|ವಯಸ್ಸು)\s*[:=-]?\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:yrs?|years?|y\/o|yo|ವರ್ಷ(?:ಗಳು)?)\b)/i.exec(
      text
    );
  if (explicitOnly) {
    const n = Number(explicitOnly[1] || explicitOnly[2]);
    if (Number.isFinite(n) && n >= 0 && n <= 99) return n;
  }

  return null;
}

export function resolveRequiredXeroxDocs(params: {
  claimedAmount: number;
  formVariantHint?: ManualFormVariant;
  relations: PatientRelation[] | string;
  familyDetailsHint?: string;
  childAge?: number | null;
}): {
  isAbove1000: boolean;
  hasIncomeCertRelation: boolean;
  isFamilyBill: boolean;
  hasChildRelation: boolean;
  needsStudyCertHighlight: boolean;
  needsChildAgeCheck: boolean;
  mandatoryCount: number;
  checkAgeCount: number;
  items: RequiredXeroxDocItem[];
} {
  const relList: PatientRelation[] = Array.isArray(params.relations)
    ? params.relations.length > 0
      ? params.relations
      : ['Self']
    : parseRelationsList(params.relations);

  const rawText = [
    Array.isArray(params.relations) ? params.relations.join(', ') : String(params.relations || ''),
    String(params.familyDetailsHint || ''),
  ]
    .join(' ')
    .trim();

  const mentionsAllFamily = /\b(all\s*family|family\s*members?|dependents?)\b|ಕುಟುಂಬ/i.test(
    rawText
  );
  const mentionsParents = /\b(parents?|father|mother|dad|mom)\b|ಪೋಷಕರು|ತಂದೆ|ತಾಯಿ/i.test(
    rawText
  );
  const mentionsSpouse = /\b(spouse|husband|wife|partner)\b|ಪತಿ|ಪತ್ನಿ/i.test(rawText);
  const mentionsChild = /\b(son|daughter|child|children)\b|ಮಗ|ಮಗಳು|ಮಗು|ಮಕ್ಕಳು/i.test(
    rawText
  );

  const amount = Number(params.claimedAmount || 0);
  const isAbove1000 =
    amount > 0 ? amount > 1000 : params.formVariantHint === 'above_1000';

  const hasIncomeCertRelation =
    relList.some((r) => r === 'Father' || r === 'Mother' || r === 'Spouse') ||
    mentionsAllFamily ||
    mentionsParents ||
    mentionsSpouse;
  const isFamilyBill =
    relList.some((r) => r !== 'Self') ||
    mentionsAllFamily ||
    mentionsParents ||
    mentionsSpouse ||
    mentionsChild;
  const hasChildRelation =
    relList.some((r) => r === 'Son' || r === 'Daughter') ||
    mentionsChild ||
    mentionsAllFamily;

  const hasKnownAge =
    typeof params.childAge === 'number' &&
    Number.isFinite(params.childAge) &&
    params.childAge >= 0;
  const needsStudyCertHighlight =
    isAbove1000 && hasChildRelation && hasKnownAge && (params.childAge as number) > 18;
  const needsChildAgeCheck = isAbove1000 && hasChildRelation && !hasKnownAge;

  const incomeSubtitleParts: string[] = [];
  if (relList.includes('Father') || /\b(father|dad)\b|ತಂದೆ/i.test(rawText)) {
    incomeSubtitleParts.push('Father');
  }
  if (relList.includes('Mother') || /\b(mother|mom)\b|ತಾಯಿ/i.test(rawText)) {
    incomeSubtitleParts.push('Mother');
  }
  if (relList.includes('Spouse') || mentionsSpouse) {
    incomeSubtitleParts.push('Spouse');
  }
  if (incomeSubtitleParts.length === 0 && hasIncomeCertRelation) {
    if (mentionsParents) incomeSubtitleParts.push('Parents');
    else if (mentionsAllFamily) incomeSubtitleParts.push('Family');
  }

  const items: RequiredXeroxDocItem[] = !isAbove1000
    ? [
        {
          id: 'esi_card',
          order: 1,
          title: 'ESI Card (e-Pehchan) Xerox',
          requirement: 'mandatory',
          requirementLabel: 'Mandatory',
          highlighted: false,
        },
        {
          id: 'bank_passbook',
          order: 2,
          title: "Insured Person's Bank Passbook Xerox",
          requirement: 'mandatory',
          requirementLabel: 'Mandatory',
          highlighted: false,
        },
        {
          id: 'income_cert',
          order: 3,
          title: 'Income Certificate',
          conditionalNote: INCOME_CERT_NOTE_EN,
          conditionalNoteKn: INCOME_CERT_NOTE_KN,
          requirement: hasIncomeCertRelation ? 'mandatory' : 'not_required',
          requirementLabel: hasIncomeCertRelation
            ? `Mandatory (${incomeSubtitleParts.join(', ')})`
            : 'Not required',
          highlighted: hasIncomeCertRelation,
          highlightLabel: hasIncomeCertRelation
            ? `Mandatory (${incomeSubtitleParts.join(', ')})`
            : undefined,
        },
      ]
    : [
        {
          id: 'esi_card',
          order: 1,
          title: 'ESI Card (e-Pehchan) Xerox',
          requirement: 'mandatory',
          requirementLabel: 'Mandatory',
          highlighted: false,
        },
        {
          id: 'running_letter',
          order: 2,
          title: 'Running Letter',
          subtitle: 'From ESIC IP Portal',
          requirement: 'mandatory',
          requirementLabel: 'Mandatory',
          highlighted: false,
        },
        {
          id: 'service_letter',
          order: 3,
          title: 'Service Letter',
          subtitle: 'From contractor or office HR department',
          requirement: 'mandatory',
          requirementLabel: 'Mandatory',
          highlighted: false,
        },
        {
          id: 'aadhaar',
          order: 4,
          title: "Insured Person's Aadhaar Card Xerox",
          conditionalNote: "+ Patient's Aadhaar Xerox for family bills",
          requirement: 'mandatory',
          requirementLabel: isFamilyBill
            ? "Mandatory + Patient's Aadhaar"
            : 'Mandatory',
          highlighted: isFamilyBill,
          highlightLabel: isFamilyBill
            ? "Mandatory + Patient's Aadhaar (Family Bill)"
            : undefined,
        },
        {
          id: 'bank_passbook',
          order: 5,
          title: "Insured Person's Bank Passbook Xerox",
          requirement: 'mandatory',
          requirementLabel: 'Mandatory',
          highlighted: false,
        },
        {
          id: 'income_cert',
          order: 6,
          title: 'Income Certificate',
          conditionalNote: INCOME_CERT_NOTE_EN,
          conditionalNoteKn: INCOME_CERT_NOTE_KN,
          requirement: hasIncomeCertRelation ? 'mandatory' : 'not_required',
          requirementLabel: hasIncomeCertRelation
            ? `Mandatory (${incomeSubtitleParts.join(', ')})`
            : 'Not required',
          highlighted: hasIncomeCertRelation,
          highlightLabel: hasIncomeCertRelation
            ? `Mandatory (${incomeSubtitleParts.join(', ')})`
            : undefined,
        },
        {
          id: 'study_cert',
          order: 7,
          title: 'Study Certificate',
          subtitle: 'Issued by the college',
          conditionalNote: 'If claiming for Son or Daughter aged above 18',
          requirement: needsStudyCertHighlight
            ? 'mandatory'
            : needsChildAgeCheck
              ? 'check_age'
              : 'not_required',
          requirementLabel: needsStudyCertHighlight
            ? `Mandatory (Age ${params.childAge} > 18)`
            : needsChildAgeCheck
              ? 'Check age (>18)'
              : 'Not required',
          highlighted: needsStudyCertHighlight || needsChildAgeCheck,
          highlightLabel: needsStudyCertHighlight
            ? `Mandatory (Age ${params.childAge} > 18)`
            : needsChildAgeCheck
              ? 'Check age (>18)'
              : undefined,
          showAgeHelper: isFamilyBill && hasChildRelation,
        },
      ];

  return {
    isAbove1000,
    hasIncomeCertRelation,
    isFamilyBill,
    hasChildRelation,
    needsStudyCertHighlight,
    needsChildAgeCheck,
    mandatoryCount: items.filter((item) => item.requirement === 'mandatory').length,
    checkAgeCount: items.filter((item) => item.requirement === 'check_age').length,
    items,
  };
}

interface RequiredXeroxDocsCardProps {
  claimedAmount: number;
  formVariantHint?: ManualFormVariant;
  relations: PatientRelation[] | string;
  familyDetailsHint?: string;
  /** Controlled checked map (optional). */
  checkedMap?: Record<string, boolean>;
  onCheckedMapChange?: (next: Record<string, boolean>) => void;
  /** Controlled local-only child age input string (optional). */
  childAgeInput?: string;
  onChildAgeInputChange?: (next: string) => void;
  /** When true, starts collapsed with summary chips (good for queue cards). */
  collapsible?: boolean;
  defaultExpanded?: boolean;
  /** Compact padding for dense dialogs. */
  compact?: boolean;
  className?: string;
}

export const RequiredXeroxDocsCard: React.FC<RequiredXeroxDocsCardProps> = ({
  claimedAmount,
  formVariantHint,
  relations,
  familyDetailsHint,
  checkedMap: controlledCheckedMap,
  onCheckedMapChange,
  childAgeInput: controlledAgeInput,
  onChildAgeInputChange,
  collapsible = false,
  defaultExpanded = true,
  compact = false,
  className = '',
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [internalChecked, setInternalChecked] = useState<Record<string, boolean>>({});
  const detectedAge = useMemo(
    () => extractChildAgeFromFamilyDetails(familyDetailsHint),
    [familyDetailsHint]
  );
  const [internalAgeInput, setInternalAgeInput] = useState<string>(
    detectedAge !== null ? String(detectedAge) : ''
  );

  const checkedMap = controlledCheckedMap ?? internalChecked;
  const setCheckedMap = onCheckedMapChange ?? setInternalChecked;
  const ageInput = controlledAgeInput ?? internalAgeInput;
  const setAgeInput = onChildAgeInputChange ?? setInternalAgeInput;

  const effectiveAge = useMemo(() => {
    const trimmed = ageInput.trim();
    if (trimmed !== '') {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 120) return parsed;
    }
    if (controlledAgeInput === undefined && detectedAge !== null) return detectedAge;
    return null;
  }, [ageInput, controlledAgeInput, detectedAge]);

  const resolved = useMemo(
    () =>
      resolveRequiredXeroxDocs({
        claimedAmount,
        formVariantHint,
        relations,
        familyDetailsHint,
        childAge: effectiveAge,
      }),
    [claimedAmount, formVariantHint, relations, familyDetailsHint, effectiveAge]
  );

  const checkedCount = useMemo(
    () => resolved.items.filter((item) => Boolean(checkedMap[item.id])).length,
    [resolved.items, checkedMap]
  );

  const mandatoryCheckedCount = useMemo(
    () =>
      resolved.items.filter(
        (item) => item.requirement === 'mandatory' && Boolean(checkedMap[item.id])
      ).length,
    [resolved.items, checkedMap]
  );

  const toggleItem = (id: string) => {
    setCheckedMap({ ...checkedMap, [id]: !checkedMap[id] });
  };

  const handleClearChecks = () => {
    setCheckedMap({});
  };

  const highlightedTags: string[] = [];
  if (resolved.isFamilyBill && resolved.isAbove1000) {
    highlightedTags.push("Patient's Aadhaar");
  }
  if (resolved.hasIncomeCertRelation) {
    highlightedTags.push('Income Cert');
  }
  if (resolved.needsStudyCertHighlight) {
    highlightedTags.push(`Study Cert (${effectiveAge} yrs)`);
  } else if (resolved.needsChildAgeCheck) {
    highlightedTags.push('Check Son/Daughter Age > 18');
  }

  return (
    <div
      className={`rounded-lg border ${
        highlightedTags.length > 0
          ? 'border-amber-200 bg-amber-50/40'
          : 'border-slate-200 bg-slate-50/70'
      } ${className}`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <FileCheck2
            className={`w-4 h-4 shrink-0 ${
              highlightedTags.length > 0 ? 'text-amber-700' : 'text-teal-700'
            }`}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-900">
                {DOCS_COUNTER_HEADING_EN}
              </span>
              <span className="text-[11px] font-medium text-slate-700">
                · {DOCS_COUNTER_HEADING_KN}
              </span>
              <span
                className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded border ${
                  resolved.isAbove1000
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : 'bg-teal-50 text-teal-800 border-teal-200'
                }`}
              >
                {resolved.isAbove1000 ? 'Above ₹1,000' : 'Up to ₹1,000'} ·{' '}
                {mandatoryCheckedCount}/{resolved.mandatoryCount} Mandatory
              </span>
              {resolved.checkAgeCount > 0 && (
                <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded border bg-amber-100 text-amber-950 border-amber-300">
                  +{resolved.checkAgeCount} Check Age
                </span>
              )}
              <span className="text-[10.5px] text-slate-500">
                (Reminder only — non-blocking)
              </span>
            </div>
            {highlightedTags.length > 0 && !expanded && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {highlightedTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-900 bg-amber-100/90 border border-amber-300 rounded px-1.5 py-0.5"
                  >
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {checkedCount > 0 && expanded && (
            <button
              type="button"
              onClick={handleClearChecks}
              className="px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded"
            >
              Reset ticks
            </button>
          )}
          {collapsible && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="px-2 py-1 text-[11px] font-semibold text-teal-800 bg-white border border-slate-200 rounded hover:bg-slate-50 inline-flex items-center gap-1"
              aria-expanded={expanded}
            >
              <span>{expanded ? 'Hide Checklist' : 'Check Docs'}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {(!collapsible || expanded) && (
        <div
          className={`border-t border-slate-200/80 ${
            compact ? 'px-3 py-2 space-y-1.5' : 'px-3.5 py-2.5 space-y-1.5'
          }`}
        >
          <div
            className={`grid grid-cols-1 ${
              compact ? 'sm:grid-cols-2 gap-1.5' : 'sm:grid-cols-2 gap-2'
            }`}
          >
            {resolved.items.map((item) => {
              const checked = Boolean(checkedMap[item.id]);
              const isMandatory = item.requirement === 'mandatory';
              const isNotRequired = item.requirement === 'not_required';
              return (
                <div
                  key={item.id}
                  className={`rounded-md border transition-colors ${
                    item.highlighted
                      ? checked
                        ? 'bg-emerald-50/70 border-emerald-300'
                        : 'bg-amber-100/80 border-amber-400'
                      : checked
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : isNotRequired
                          ? 'bg-slate-50/70 border-slate-200/80'
                          : 'bg-white border-slate-200'
                  } ${compact ? 'px-2.5 py-1.5' : 'px-2.5 py-2'}`}
                >
                  <button
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    aria-pressed={checked}
                    className="w-full text-left flex items-start gap-2"
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    ) : (
                      <Square
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          item.highlighted
                            ? 'text-amber-700'
                            : isNotRequired
                              ? 'text-slate-300'
                              : 'text-slate-400'
                        }`}
                      />
                    )}
                    <div className="min-w-0 flex-1 text-xs leading-snug">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span
                          className={`font-semibold ${
                            checked
                              ? 'text-emerald-900 line-through decoration-emerald-600/50'
                              : item.highlighted
                                ? 'text-amber-950'
                                : isNotRequired
                                  ? 'text-slate-500'
                                  : 'text-slate-800'
                          }`}
                        >
                          {item.order}. {item.title}
                        </span>
                        {!checked && (
                          <span
                            className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded border ${
                              item.highlighted
                                ? 'font-bold text-amber-950 bg-amber-200/90 border-amber-400'
                                : isMandatory
                                  ? 'font-semibold text-teal-800 bg-teal-50 border-teal-200'
                                  : 'font-medium text-slate-500 bg-slate-100 border-slate-200'
                            }`}
                          >
                            {item.highlighted && (
                              <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                            )}
                            {item.highlightLabel || item.requirementLabel}
                          </span>
                        )}
                      </div>
                      {(item.subtitle || item.conditionalNote) && (
                        <p
                          className={`text-[11px] mt-0.5 ${
                            item.highlighted && !checked
                              ? 'text-amber-900 font-medium'
                              : 'text-slate-500'
                          }`}
                        >
                          {[item.subtitle, item.conditionalNote]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                      {item.conditionalNoteKn && (
                        <p
                          className={`text-[11px] mt-0.5 leading-snug ${
                            item.highlighted && !checked
                              ? 'text-amber-900 font-medium'
                              : 'text-slate-600'
                          }`}
                        >
                          {item.conditionalNoteKn}
                        </p>
                      )}
                    </div>
                  </button>

                  {item.showAgeHelper && (
                    <div className="mt-1.5 pl-6 flex flex-wrap items-center gap-2 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                        <span>Patient Age (local check):</span>
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={ageInput}
                          onChange={(e) => setAgeInput(e.target.value)}
                          placeholder="e.g. 19"
                          className="w-16 px-1.5 py-0.5 text-[11px] font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-600"
                        />
                      </label>
                      {effectiveAge !== null ? (
                        effectiveAge > 18 ? (
                          <span className="font-semibold text-amber-900">
                            Age &gt; 18 — Study Certificate applies
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            Age ≤ 18 — Study Certificate not required
                          </span>
                        )
                      ) : (
                        <span className="text-amber-800">
                          Enter age to check if &gt; 18
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {resolved.isAbove1000 && (
            <p className="text-[10.5px] font-medium text-teal-900 bg-teal-50/80 border border-teal-200/80 rounded px-2 py-1">
              Aadhaar check: The public portal keeps Aadhaar strictly local for preview/backup only and does not transmit it online — verify the physical Aadhaar Xerox at the counter.
            </p>
          )}
          <div className="text-[10.5px] leading-snug text-slate-800 bg-white border border-slate-200 rounded px-2.5 py-1.5 space-y-0.5">
            <p className="font-medium">{ALWAYS_BRING_NOTE_EN}</p>
            <p className="text-slate-700">{ALWAYS_BRING_NOTE_KN}</p>
          </div>
          <div className="text-[10.5px] leading-snug text-rose-900 bg-rose-50/80 border border-rose-200 rounded px-2.5 py-1.5 space-y-0.5">
            <p className="font-semibold">{COMPUTERIZED_BILLS_NOTE_EN}</p>
            <p className="font-medium text-rose-800">{COMPUTERIZED_BILLS_NOTE_KN}</p>
          </div>
          <p className="text-[10.5px] text-slate-500">
            Informational verification helper only — checkboxes are not saved to the database and do not block accepting or saving the bill.
          </p>
        </div>
      )}
    </div>
  );
};
