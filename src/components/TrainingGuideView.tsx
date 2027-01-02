import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Banknote,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  Layers,
  Link2,
  Lock,
  Presentation,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Users,
  XCircle,
} from 'lucide-react';
import trainingPosterImg from '../assets/images/esis_training_chart_1798027262839.jpg';
import { OFFICE_INFO } from '../types/claims';
import { KANNADA_OFFICE_INFO } from '../utils/nudiKannada';
import {
  attachSafePrintCleanup,
  buildPrintPageStyle,
  setTempPrintTitle,
} from '../utils/printLayout';
import { useNudi } from '../contexts/NudiContext';
import { HrPresentationBuilder } from './HrPresentationBuilder';
import { HR_PPT_TOTAL_SLIDES } from '../utils/hrPresentationPpt';

type DisplayLang = 'both' | 'en' | 'kn';
type GuideTab = 'staff' | 'ip' | 'hr_ppt';
type PrintMode = 'poster' | 'full_pack' | 'ip_guide';

interface FlowStep {
  step: number;
  icon: React.ComponentType<{ className?: string }>;
  enTitle: string;
  knTitle: string;
  enDesc: string;
  knDesc: string;
  roleEn: string;
  roleKn: string;
  accent: string;
}

const FLOW_ROW_1: FlowStep[] = [
  {
    step: 1,
    icon: Lock,
    enTitle: 'SECURE LOGIN',
    knTitle: 'ಸುರಕ್ಷಿತ ಲಾಗಿನ್',
    enDesc: 'Sign in using your own Staff ID & Password or Google account.',
    knDesc: 'ನಿಮ್ಮ ಸ್ವಂತ ಸಿಬ್ಬಂದಿ ID ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಅಥವಾ ಗೂಗಲ್ ಖಾತೆಯಿಂದ ಲಾಗಿನ್ ಆಗಿ.',
    roleEn: 'All Staff',
    roleKn: 'ಎಲ್ಲಾ ಸಿಬ್ಬಂದಿ',
    accent: 'border-t-slate-600 bg-slate-50/70',
  },
  {
    step: 2,
    icon: FilePlus2,
    enTitle: 'BILL RECEIVE',
    knTitle: 'ಬಿಲ್ ಸ್ವೀಕರಿಸಿ',
    enDesc: 'Enter 10-digit IP No., Name, Mobile, Bill Type, Amt & Bank (English only), or fill Manual Form (1 pg ≤₹1k / 2 pgs >₹1k) and Send to Bill Receive.',
    knDesc: '10 ಅಂಕಿಯ IP ಸಂ., ಹೆಸರು, ಮೊಬೈಲ್, ವಿಧ, ಮೊತ್ತ, ಬ್ಯಾಂಕ್ (ಇಂಗ್ಲಿಷ್ ಮಾತ್ರ) ನಮೂದಿಸಿ ಅಥವಾ ಮ್ಯಾನುಯಲ್ ಅರ್ಜಿ (1 ಪುಟ ≤₹1k / 2 ಪುಟ >₹1k) ತುಂಬಿ ಕಳುಹಿಸಿ.',
    roleEn: 'Case Worker',
    roleKn: 'ಕೇಸ್ ವರ್ಕರ್',
    accent: 'border-t-teal-600 bg-teal-50/50',
  },
  {
    step: 3,
    icon: Scissors,
    enTitle: 'ACK SLIP & QR CODE',
    knTitle: 'ಸ್ವೀಕೃತಿ ರಸೀದಿ ಮತ್ತು QR',
    enDesc: 'Official FY S.No (e.g. 01202627, no slash) auto-generates & resets every 01 April. Print Ack Slip with live tracking QR (?track=01202627).',
    knDesc: 'ಅಧಿಕೃತ FY ಕ್ರ.ಸಂ. (ಉದಾ: 01202627, ಸ್ಲ್ಯಾಶ್ ಇಲ್ಲ) ಪ್ರತಿ ಏಪ್ರಿಲ್ 1ಕ್ಕೆ 01 ರಿಂದ ಮರುಪ್ರಾರಂಭ. ಲೈವ್ ಟ್ರ್ಯಾಕ್ QR ಸಹಿತ Ack Slip ಮುದ್ರಿಸಿ.',
    roleEn: 'Case Worker',
    roleKn: 'ಕೇಸ್ ವರ್ಕರ್',
    accent: 'border-t-cyan-600 bg-cyan-50/50',
  },
  {
    step: 4,
    icon: Send,
    enTitle: 'SEND TO VERIFICATION',
    knTitle: 'ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಿ',
    enDesc: 'Forward the received bill to the VERIFICATION queue or a specific Pharmacy Officer (VERIFIER).',
    knDesc: 'ಸ್ವೀಕರಿಸಿದ ಬಿಲ್ ಅನ್ನು VERIFICATION (ಪರಿಶೀಲನೆ) ಪಟ್ಟಿಗೆ ಅಥವಾ ನಿರ್ದಿಷ್ಟ ಅಧಿಕಾರಿಗೆ ಕಳುಹಿಸಿ.',
    roleEn: 'Case Worker',
    roleKn: 'ಕೇಸ್ ವರ್ಕರ್',
    accent: 'border-t-sky-600 bg-sky-50/50',
  },
];

const FLOW_ROW_2: FlowStep[] = [
  {
    step: 5,
    icon: ShieldCheck,
    enTitle: 'VERIFY & SLAB SPLIT',
    knTitle: 'ಪರಿಶೀಲನೆ ಮತ್ತು ವಿಂಗಡಣೆ',
    enDesc: 'Approve valid bills into ≤ ₹10,000 or > ₹10,000 DC Bill slab, or raise an Objection (returns to Step 2).',
    knDesc: 'ಸರಿ ಇರುವ ಬಿಲ್‌ಗಳನ್ನು ≤ ₹10,000 / > ₹10,000 ಗುಂಪಿಗೆ ಕಳುಹಿಸಿ ಅಥವಾ ಆಕ್ಷೇಪಣೆ ಎತ್ತಿ (ಹಂತ 2 ಕ್ಕೆ ವಾಪಸು).',
    roleEn: 'VERIFIER',
    roleKn: 'ಪರಿಶೀಲಕರು',
    accent: 'border-t-emerald-600 bg-emerald-50/50',
  },
  {
    step: 6,
    icon: FileCheck2,
    enTitle: 'DC BILL & COPIES',
    knTitle: 'ಡಿ.ಸಿ. ಬಿಲ್ ಮತ್ತು ಪ್ರತಿಗಳು',
    enDesc: 'Fill Bill No., Date, Type & Sanction Amt. Print 3 copies (>₹10k: Sanction/Payment/Office) or 2 copies (≤₹10k: Payment/Office).',
    knDesc: 'ಬಿಲ್ ಸಂ., ದಿನಾಂಕ, ವಿಧ, ಮಂಜೂರಾತಿ ನಮೂದಿಸಿ. 3 ಪ್ರತಿ (>₹10k: ಮಂಜೂರಾತಿ/ಪಾವತಿ/ಕಚೇರಿ) ಅಥವಾ 2 ಪ್ರತಿ (≤₹10k: ಪಾವತಿ/ಕಚೇರಿ) ಮುದ್ರಿಸಿ.',
    roleEn: 'VERIFIER',
    roleKn: 'ಪರಿಶೀಲಕರು',
    accent: 'border-t-teal-700 bg-teal-50/60',
  },
  {
    step: 7,
    icon: Banknote,
    enTitle: 'PAYMENT & BILL BOOK',
    knTitle: 'ಪಾವತಿ ಮತ್ತು ಬಿಲ್ ಪುಸ್ತಕ',
    enDesc: 'Prepare Payment Letter / Annexure (Print & Excel) and archive MR IP Bill Book copy.',
    knDesc: 'ಪಾವತಿ ಪತ್ರ / ಅನುಬಂಧ (ಪ್ರಿಂಟ್ & Excel) ಮತ್ತು MR IP ಬಿಲ್ ಪುಸ್ತಕ ತಯಾರಿಸಿ.',
    roleEn: 'VERIFIER / MIS',
    roleKn: 'ಪರಿಶೀಲಕರು / MIS',
    accent: 'border-t-indigo-600 bg-indigo-50/50',
  },
  {
    step: 8,
    icon: BarChart3,
    enTitle: 'UTR & MIS REPORT',
    knTitle: 'UTR ಮತ್ತು MIS ವರದಿ',
    enDesc: 'Enter Sanctioned Date & Bank UTR No. to mark Settled. Use Year-wise MIS for Year-End Settlement Summary (Opening/Closing pending, UTR checks, stage split) and PDF/Excel.',
    knDesc: 'ಮಂಜೂರಾದ ದಿನಾಂಕ ಮತ್ತು ಬ್ಯಾಂಕ್ UTR ನಮೂದಿಸಿ ಇತ್ಯರ್ಥಗೊಳಿಸಿ. ವಾರ್ಷಿಕ MIS ನಲ್ಲಿ Year-End Settlement Summary (ಆರಂಭಿಕ/ಅಂತ್ಯ ಬಾಕಿ, UTR, ಹಂತವಾರು ವಿವರ) ಮತ್ತು PDF/Excel ಪಡೆಯಿರಿ.',
    roleEn: 'MIS Report',
    roleKn: 'MIS ವರದಿ ವಿಭಾಗ',
    accent: 'border-t-slate-700 bg-slate-50/80',
  },
];

const ROLE_CARDS = [
  {
    roleEn: 'Office Administrator',
    roleKn: 'ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿ',
    color: 'border-l-slate-700',
    items: [
      {
        en: 'Manage staff logins, roles, and password resets in USERS & ROLES; review history in Audit Log (search, filter, load older, CSV export, clickable S.No.).',
        kn: 'ಬಳಕೆದಾರರ ಲಾಗಿನ್, ಪಾತ್ರಗಳು, ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸುವಿಕೆ ಮತ್ತು Audit Log (ಹುಡುಕಾಟ, ಫಿಲ್ಟರ್, CSV ರಫ್ತು) ನಿರ್ವಹಿಸಿ.',
      },
      {
        en: 'Download Full JSON Backup (incl. Bill Book prints, Office Bills & Payees) or run Safe Restore (missing records only). Customize Language Editor (incl. DC Bill & Office Bills).',
        kn: 'ಸಂಪೂರ್ಣ JSON ಬ್ಯಾಕಪ್ (Bill Book, Office Bills & Payees ಸಹಿತ) ಮತ್ತು Safe Restore ಬಳಸಿ; Language Editor (DC Bill & Office Bills) ನಲ್ಲಿ ಪದಗಳನ್ನು ತಿದ್ದುಪಡಿ ಮಾಡಿ.',
      },
      {
        en: 'Use Sync Status (Online Applications) to backfill both online PRE-... apps and paper-submitted S.No FY bills (e.g. 01202627), and toggle Public Portal: Live / Paused (no data deleted).',
        kn: 'Sync Status ಮೂಲಕ ಆನ್‌ಲೈನ್ PRE-... ಮತ್ತು ಕಾಗದದ S.No FY (01202627) ಬಿಲ್‌ಗಳನ್ನು ಸಿಂಕ್ ಮಾಡಿ; Public Portal: Live / Paused ನಿಯಂತ್ರಿಸಿ.',
      },
    ],
  },
  {
    roleEn: 'Case Worker (SDA / FDA)',
    roleKn: 'ಕೇಸ್ ವರ್ಕರ್ (SDA / FDA)',
    color: 'border-l-teal-600',
    items: [
      {
        en: 'Receive bills with IP mobile number and enter Name as per Bank Account in English only. Official FY serial number (01202627, no slash) auto-generates and resets to 01 on 01 April with Accepted Date recorded.',
        kn: 'IP ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್ ಹೆಸರನ್ನು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಮಾತ್ರ ನಮೂದಿಸಿ. ಅಧಿಕೃತ FY ಕ್ರ.ಸಂ. (01202627, ಸ್ಲ್ಯಾಶ್ ಇಲ್ಲ) ಸ್ವಯಂ ರಚನೆಯಾಗಿ ಪ್ರತಿ ಏಪ್ರಿಲ್ 1ಕ್ಕೆ 01 ರಿಂದ ಮರುಪ್ರಾರಂಭವಾಗುತ್ತದೆ.',
      },
      {
        en: 'Online Applications Queue (Pending / Received / Returned / Rejected): Use "Accept & Load to Bill Receive", view Bank Saved, yellow "Possible Duplicate" (same IP + Amount + Date, listing matching token numbers — non-blocking, inspect physical originals), and distinct "Matches Ledger" (saved S.No.) badges. Filter by date, Load More, Export Excel, Open Bill, or Admin Re-open. Each pending card and Bill Receive includes the non-blocking Documents to bring to the counter checklist (4 docs ≤ ₹1,000 / 7 docs > ₹1,000) with standardized patientRelations & pair-aware child age parsing (e.g., "Son, 19 yrs"; Husband/Wife → Spouse) and automatic Mandatory / Check age (>18) / Not required badges — incl. + Patient\'s Aadhaar Xerox: Mandatory for family bills > ₹1,000, Study Cert for Son/Daughter age > 18, and Income Certificate: "Required if claiming for Father, Mother, or Spouse. If the wife is the Insured Person and submitting bills for her husband, the husband’s Income Certificate is compulsory.". Always bring: Original cash bills, ESI Hospital reference slip / prescription, and one complete Xerox copy set of all bills, slips, and required documents. Note: Handwritten bills will not be accepted. Only computerized (printed) bills are accepted.',
        kn: 'ಆನ್‌ಲೈನ್ ಅರ್ಜಿಗಳ ಪಟ್ಟಿ (Pending / Received / Returned / Rejected): "Accept & Load to Bill Receive", Bank Saved, ಹಳದಿ "Possible Duplicate" (ಒಂದೇ IP + ಮೊತ್ತ + ದಿನಾಂಕ, ಹೊಂದಿಕೆಯಾಗುವ ಟೋಕನ್ ಸಂಖ್ಯೆ ಸಹಿತ — ನಿರ್ಬಂಧ-ರಹಿತ, ಮೂಲ ಬಿಲ್ ಪರಿಶೀಲಿಸಿ) ಮತ್ತು ಪ್ರತ್ಯೇಕ "Matches Ledger" (ಉಳಿಸಿದ ಕ್ರ.ಸಂ.) ಬ್ಯಾಡ್ಜ್ ನೋಡಿ. ದಿನಾಂಕ ಫಿಲ್ಟರ್, Load More, Excel ರಫ್ತು, Open Bill, ಮತ್ತು Re-open ಬಳಸಿ. ಪ್ರತಿ pending ಕಾರ್ಡ್ ಮತ್ತು Bill Receive ನಲ್ಲಿ ಕೌಂಟರ್‌ಗೆ ತರಬೇಕಾದ ದಾಖಲೆಗಳು (Documents to bring to the counter) ನಿರ್ಬಂಧ-ರಹಿತ ಪಟ್ಟಿ ಇರುತ್ತದೆ (≤ ₹1,000 = 4 / > ₹1,000 = 7) — ಪ್ರಮಾಣಿತ ಸಂಬಂಧ (Husband/Wife → Spouse) ಮತ್ತು ವಯಸ್ಸು ಓದುವಿಕೆ (ಉದಾ: "Son, 19 yrs") ಮೂಲಕ ಸ್ವಯಂ Mandatory / Check age (>18) / Not required ಬ್ಯಾಡ್ಜ್‌ಗಳು ಕಾಣಿಸುತ್ತವೆ (> ₹1,000 ಕುಟುಂಬ ಬಿಲ್‌ಗೆ Patient\'s Aadhaar Xerox: Mandatory, 18+ ಮಕ್ಕಳಿಗೆ ವ್ಯಾಸಂಗ ಪ್ರಮಾಣಪತ್ರ, ಮತ್ತು ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ: "ತಂದೆ, ತಾಯಿ ಅಥವಾ ಪತಿ/ಪತ್ನಿಯ ಬಿಲ್‌ಗಳಿಗೆ ಅಗತ್ಯ. ಪತ್ನಿ ವಿಮಾದಾರರಾಗಿದ್ದು ಪತಿಯ ಬಿಲ್‌ಗಳನ್ನು ಸಲ್ಲಿಸಿದರೆ, ಪತಿಯ ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ ಕಡ್ಡಾಯ."). ಕಡ್ಡಾಯ: ಮೂಲ ನಗದು ಬಿಲ್ಲುಗಳು, ಇಎಸ್‌ಐ ಆಸ್ಪತ್ರೆಯ ರೆಫರೆನ್ಸ್ ಸ್ಲಿಪ್ / ವೈದ್ಯಕೀಯ ಚೀಟಿ ಮತ್ತು ಎಲ್ಲಾ ಬಿಲ್ಲುಗಳು, ಚೀಟಿಗಳು ಹಾಗೂ ಅಗತ್ಯ ದಾಖಲೆಗಳ ಪೂರ್ಣ ಜೆರಾಕ್ಸ್ ಪ್ರತಿ. ಸೂಚನೆ: ಕೈಬರಹದ ಬಿಲ್ಲುಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ. ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲಿ ಮುದ್ರಿತ (ಕಂಪ್ಯೂಟರೈಸ್ಡ್) ಬಿಲ್ಲುಗಳನ್ನು ಮಾತ್ರ ಸ್ವೀಕರಿಸಲಾಗುತ್ತದೆ.',
      },
      {
        en: 'For Grievance Cell Bills: Date of Registration starts empty (type ddmmyy → auto dd-mm-yyyy); ERC File No. & Token No. are optional and all other Section 02 & 03 fields (incl. MLC YES/NO) are mandatory. Enter ESI Hospital, Mysore dates before sending to VERIFICATION.',
        kn: 'ಗ್ರೀವೆನ್ಸ್ ಸೆಲ್ ಬಿಲ್‌ಗೆ Date of Registration ಖಾಲಿ ಇರುತ್ತದೆ (ddmmyy ಟೈಪ್ ಮಾಡಿದರೆ dd-mm-yyyy ಆಗುತ್ತದೆ); ERC File No. & Token No. ಐಚ್ಛಿಕ, ಉಳಿದ ಎಲ್ಲಾ ವಿವರಗಳು (MLC YES/NO ಸೇರಿ) ಕಡ್ಡಾಯ. ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ದಿನಾಂಕಗಳ ನಂತರವೇ VERIFICATION ಗೆ ಕಳುಹಿಸಿ.',
      },
      {
        en: 'Hold in Bill Receive (Default), Bulk Send & Permanent Handoff Report: New bills safely stay in Bill Receive for 2–3 days, 1 week, or longer (no auto-send timer) with a sidebar count badge and remain hidden from VERIFIER until forwarded. Tick multiple held bills (or click a single row) → "Send to VERIFIER" (unapproved Grievance Cell bills skip safely) — the printable Verification Handoff / Forwarding Sheet opens automatically with slab summary, tick boxes & signature lines. Every single or batch send is permanently saved in MIS REPORT → Handoff Report (date/month/quarter/FY/verifier filters, Reprint Sheet & Export Excel).',
        kn: 'Hold in Bill Receive (ಡೀಫಾಲ್ಟ್), ಒಟ್ಟಿಗೆ ಕಳುಹಿಸಿ & ಶಾಶ್ವತ Handoff Report: ಹೊಸ ಬಿಲ್‌ಗಳು ಯಾವುದೇ ಸ್ವಯಂ-ಕಳುಹಿಸುವ ಟೈಮರ್ ಇಲ್ಲದೆ 2–3 ದಿನ, 1 ವಾರ ಅಥವಾ ಹೆಚ್ಚಿನ ಕಾಲ Bill Receive ನಲ್ಲೇ ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಯುತ್ತವೆ. ಒಂದೇ ಅಥವಾ ಹಲವು ಬಿಲ್‌ಗಳನ್ನು "Send to VERIFIER" ಮಾಡಿದ ತಕ್ಷಣ ಮುದ್ರಣ-ಸಿದ್ಧ Verification Handoff / Forwarding Sheet ಸ್ವಯಂ ತೆರೆಯುತ್ತದೆ. ಪ್ರತಿ ಏಕ/ಬ್ಯಾಚ್ ಕಳುಹಿಸುವಿಕೆ MIS REPORT → Handoff Report ನಲ್ಲಿ ಶಾಶ್ವತವಾಗಿ ಉಳಿಯುತ್ತದೆ (ಫಿಲ್ಟರ್, Reprint Sheet & Export Excel).',
      },
      {
        en: 'Manual Application Forms (Official Bilingual Template): Official Belawadi header, ESIS emblem, live QR (?track=<Ref || S.No>, else ?view=track) & Both / EN / ಕನ್ನಡ toggle (default: Both). ≤ ₹1,000 prints strictly 2-page A5 Landscape (Front & Back · Flip Short Edge); > ₹1,000 prints strictly 2-page A4 (7.5mm T/B, 9mm L/R, Row 10 Mobile No., 3-col Checklist #10, tall MO wet-ink stamp boxes, comfortable IP sign boxes, single-line truncated footers). Standardizes patientRelations (Husband/Wife → Spouse) & pair-aware child ages (e.g. "Son, 19 yrs"), auto-applies Mandatory / Check age (>18) / Not required badges (4 docs ≤ ₹1,000 / 7 docs > ₹1,000, incl. + Patient\'s Aadhaar Xerox: Mandatory for family > ₹1,000), DC Bill No./Date, MO Remarks, Referred Hospital & 23-item counts.',
        kn: 'ಮ್ಯಾನುಯಲ್ ಅರ್ಜಿ ಫಾರ್ಮ್‌ಗಳು (ಅಧಿಕೃತ ದ್ವಿಭಾಷಾ ಮಾದರಿ): ಬೆಳವಾಡಿ ಅಧಿಕೃತ ಶೀರ್ಷಿಕೆ, ESIS ಚಿಹ್ನೆ, ಲೈವ್ QR (?track=<Ref || S.No>, ಇಲ್ಲದಿದ್ದರೆ ?view=track) & Both / EN / ಕನ್ನಡ ಬಟನ್ (ಡೀಫಾಲ್ಟ್: Both). ≤ ₹1,000 = ಕಡ್ಡಾಯ 2-ಪುಟ A5 ಲ್ಯಾಂಡ್‌ಸ್ಕೇಪ್ (ಮುಂಭಾಗ & ಹಿಂಭಾಗ · Flip Short Edge); > ₹1,000 = ಕಡ್ಡಾಯ 2-ಪುಟ A4 (7.5mm/9mm ಅಂಚು, ಸಾಲು 10 ಮೊಬೈಲ್ ಸಂ., 3-ಕಾಲಂ #10, ಉದ್ದ MO ಸಹಿ/ಮುದ್ರೆ ಬಾಕ್ಸ್, IP ಸಹಿ ಬಾಕ್ಸ್, ಒಂದೇ ಸಾಲಿನ ಫೂಟರ್). ಪ್ರಮಾಣಿತ ಸಂಬಂಧ (Husband/Wife → Spouse), ಜೋಡಿ-ಆಧಾರಿತ ವಯಸ್ಸು ("Son, 19 yrs"), ಸ್ವಯಂ Mandatory / Check age (>18) / Not required ಬ್ಯಾಡ್ಜ್‌ಗಳು (≤ ₹1k: 4 / > ₹1k: 7, ಕುಟುಂಬ > ₹1k ಗೆ + Patient\'s Aadhaar Xerox: Mandatory), DC ಬಿಲ್/ದಿನಾಂಕ, MO ಟಿಪ್ಪಣಿ, ರೆಫರ್ ಆಸ್ಪತ್ರೆ & 23-ಅಂಶಗಳ ಎಣಿಕೆ.',
      },
      {
        en: 'Print Ack Slips (live tracking QR ?track=01202627 + "Scan to track live status · ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಸ್ಕ್ಯಾನ್ ಮಾಡಿ"), reprint via Ack Printed, and press F2 / Ctrl+K anytime to find a bill.',
        kn: 'ಲೈವ್ ಟ್ರ್ಯಾಕ್ QR (?track=01202627) ಸಹಿತ Ack Slip ಮುದ್ರಿಸಿ, ಮರುಮುದ್ರಿಸಿ; ಯಾವುದೇ ಪುಟದಿಂದ F2 / Ctrl+K ಒತ್ತಿ ಕ್ರ.ಸಂ. ಮೂಲಕ ಬಿಲ್ ಹುಡುಕಿ.',
      },
    ],
  },
  {
    roleEn: 'VERIFIER (Pharmacy Officer) — 3 Steps',
    roleKn: 'ಪರಿಶೀಲಕರು (ಫಾರ್ಮಸಿ ಅಧಿಕಾರಿ) — 3 ಹಂತಗಳು',
    color: 'border-l-emerald-600',
    items: [
      {
        en: 'Step 1 — Incoming: Review bills forwarded from Bill Receive (single or bulk batch), inspect attached documents, raise an objection back to Bill Receive if incomplete, or click Next to move into Verify Queue.',
        kn: 'ಹಂತ 1 — Incoming: Bill Receive ನಿಂದ ಕಳುಹಿಸಲಾದ ಬಿಲ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ಅಪೂರ್ಣವಾಗಿದ್ದರೆ Bill Receive ಗೆ ಆಕ್ಷೇಪಣೆ ಕಳುಹಿಸಿ, ಅಥವಾ Verify Queue ಗೆ ಮುಂದುವರಿಸಿ.',
      },
      {
        en: 'Step 2 — Verify Queue: Verify itemized claimed vs. sanctioned amounts and apply deductions. For claims above ₹10,000, enforce the MS, ESI Hospital, Mysore sanction gate (MS Approved status, Return Date & Approved ₹ required before Payment).',
        kn: 'ಹಂತ 2 — Verify Queue: ಕ್ಲೈಮ್ ಮತ್ತು ಮಂಜೂರಾತಿ ಮೊತ್ತವನ್ನು ಪರಿಶೀಲಿಸಿ ಕಡಿತ ನಮೂದಿಸಿ. ₹10,000 ಮೇಲ್ಪಟ್ಟ ಬಿಲ್‌ಗಳಿಗೆ MS, ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಅನುಮೋದನೆ (ದಿನಾಂಕ & ಮೊತ್ತ) ಕಡ್ಡಾಯ.',
      },
      {
        en: 'Step 3 — DC Bill / Scrutiny Statement: Group ≤ ₹10,000 bills up to the ₹9,999 combined cap (2 labeled copies: Payment, Office + Red Seal). Above ₹10,000 is 1 claim per DC Bill with up to 30 split vouchers (3 labeled copies: Sanction — MS ESI Hospital Mysore, Payment, Office). Saved bills stay hidden from earlier steps — even when editing another saved DC Bill. Copy Set selector reprints any single copy; Payment queue flags 15+d (amber) / 30+d (red).',
        kn: 'ಹಂತ 3 — DC Bill / ಪರಿಶೀಲನಾ ಪಟ್ಟಿ: ₹10,000 ಒಳಗಿನ ಬಿಲ್‌ಗಳನ್ನು ₹9,999 ಮಿತಿಯವರೆಗೆ ಗುಂಪು ಮಾಡಿ (2 ಪ್ರತಿ: ಪಾವತಿ, ಕಚೇರಿ + ಕೆಂಪು ಮುದ್ರೆ). ₹10,000 ಮೇಲೆ 1 DC ಬಿಲ್‌ಗೆ 1 ಕ್ಲೈಮ್, 30 ಉಪ-ವೋಚರ್‌ಗಳವರೆಗೆ (3 ಪ್ರತಿ: ಮಂಜೂರಾತಿ MS ಮೈಸೂರು, ಪಾವತಿ, ಕಚೇರಿ). ಉಳಿಸಿದ ಬಿಲ್‌ಗಳು ಹಿಂದಿನ ಹಂತದಲ್ಲಿ ಮತ್ತೆ ಕಾಣಿಸುವುದಿಲ್ಲ (ಬೇರೆ DC ಬಿಲ್ ತಿದ್ದುಪಡಿ ಮಾಡುವಾಗಲೂ).',
      },
    ],
  },
  {
    roleEn: 'PAYMENT SECTION — 4 Steps',
    roleKn: 'ಪಾವತಿ ವಿಭಾಗ — 4 ಹಂತಗಳು',
    color: 'border-l-amber-600',
    items: [
      {
        en: 'Step 1 — Add / Change Bills: Select pending DC Bills for the Payment Letter & Annexure. Draft and printed DC Bills stay hidden automatically so nothing is picked twice.',
        kn: 'ಹಂತ 1 — Add / Change Bills: ಪಾವತಿ ಪತ್ರ ಮತ್ತು ಅನುಬಂಧಕ್ಕಾಗಿ Pending DC ಬಿಲ್‌ಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ. ಡ್ರಾಫ್ಟ್ ಮತ್ತು ಮುದ್ರಿತ ಬಿಲ್‌ಗಳು ಸ್ವಯಂ ಮರೆಮಾಚಿರುವುದರಿಂದ ಎರಡು ಬಾರಿ ಆಯ್ಕೆಯಾಗುವುದಿಲ್ಲ.',
      },
      {
        en: 'Step 2 — Verify Bank & Dates: Confirm English-only IP bank details (Name as per Bank A/C, A/C No., IFSC, MICR, Branch) and bill rows before generating documents.',
        kn: 'ಹಂತ 2 — Verify Bank & Dates: ದಾಖಲೆ ರಚಿಸುವ ಮೊದಲು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿರುವ IP ಬ್ಯಾಂಕ್ ವಿವರಗಳು (ಹೆಸರು, ಖಾತೆ ಸಂ., IFSC, MICR, ಶಾಖೆ) ಮತ್ತು ಬಿಲ್ ಸಾಲುಗಳನ್ನು ದೃಢೀಕರಿಸಿ.',
      },
      {
        en: 'Step 3 — Preview, Save, Print & Export Excel: Use "Full Preview", the single "Save" button (in the toolbar or inside Full Preview — duplicate Save buttons removed), "Print", and "Export Excel" (fit-to-wide ExcelJS Annexure with repeating Row 9 header, AutoFilter & live SUM).',
        kn: 'ಹಂತ 3 — Preview, Save, Print & Export Excel: "Full Preview", ಏಕೈಕ "Save" ಬಟನ್ (ಟೂಲ್‌ಬಾರ್ ಅಥವಾ Full Preview ಒಳಗೆ), "Print", ಮತ್ತು "Export Excel" (ಸಾಲು 9 ಮರುಕಳಿಕೆ, AutoFilter & SUM ಸಹಿತ ExcelJS ಅನುಬಂಧ) ಬಳಸಿ.',
      },
      {
        en: 'Step 4 — Awaiting UTR: Enter Sanctioned Date & Bank UTR (with "Apply to All" batch shortcut) — saving automatically marks claims Settled and syncs to MIS REPORT & Public QR Tracker.',
        kn: 'ಹಂತ 4 — Awaiting UTR: ಮಂಜೂರಾದ ದಿನಾಂಕ ಮತ್ತು ಬ್ಯಾಂಕ್ UTR ನಮೂದಿಸಿ ("Apply to All" ಬ್ಯಾಚ್ ಶಾರ್ಟ್‌ಕಟ್ ಸಹಿತ) — ತಕ್ಷಣ Settled ಎಂದು ಗುರುತಾಗಿ MIS REPORT & Public QR Tracker ಗೆ ಸಿಂಕ್ ಆಗುತ್ತದೆ.',
      },
    ],
  },
  {
    roleEn: 'IP BILL BOOK — Dedicated Menu (2 Tabs)',
    roleKn: 'IP ಬಿಲ್ ಪುಸ್ತಕ — ಪ್ರತ್ಯೇಕ ಮೆನು (2 ಟ್ಯಾಬ್)',
    color: 'border-l-teal-700',
    items: [
      {
        en: 'Moved out of MIS REPORT into its own menu under Records & Reports (right between IP Bank Details and MIS REPORT).',
        kn: 'MIS REPORT ನಿಂದ ಬೇರ್ಪಡಿಸಿ Records & Reports ಅಡಿಯಲ್ಲಿ (IP Bank Details ಮತ್ತು MIS REPORT ನಡುವೆ) ಪ್ರತ್ಯೇಕ ಮೆನು ಆಗಿ ಇಡಲಾಗಿದೆ.',
      },
      {
        en: 'Tab 1 — Pending Print Copy: Filter by Financial Year (or All FYs) & search unprinted Kannada-header DC Bills. Clicking Print / PDF automatically archives a copy to Printed Book. Export Excel is built in.',
        kn: 'ಟ್ಯಾಬ್ 1 — Pending Print Copy: ಆರ್ಥಿಕ ವರ್ಷ (ಅಥವಾ All FYs) ಫಿಲ್ಟರ್ & ಹುಡುಕಾಟದೊಂದಿಗೆ ಮುದ್ರಣ ಬಾಕಿ ಇರುವ ಕನ್ನಡ-ಶೀರ್ಷಿಕೆ DC ಬಿಲ್‌ಗಳನ್ನು ನೋಡಿ. Print / PDF ಮಾಡಿದ ತಕ್ಷಣ Printed Book ಗೆ ಸ್ವಯಂ ಆರ್ಕೈವ್ ಆಗುತ್ತದೆ.',
      },
      {
        en: 'Tab 2 — Printed Book: View and reprint archived printed copies anytime. Deleting a printed record safely moves its DC Bills back to Pending Print Copy.',
        kn: 'ಟ್ಯಾಬ್ 2 — Printed Book: ಆರ್ಕೈವ್ ಮಾಡಿದ ಮುದ್ರಿತ ಪ್ರತಿಗಳನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ನೋಡಿ/ಮರುಮುದ್ರಿಸಿ. ಮುದ್ರಿತ ದಾಖಲೆ ಅಳಿಸಿದರೆ ಅದರ DC ಬಿಲ್‌ಗಳು ಸುರಕ್ಷಿತವಾಗಿ Pending ಗೆ ಮರಳುತ್ತವೆ.',
      },
    ],
  },
  {
    roleEn: 'MIS Report (10 Tabs)',
    roleKn: 'MIS ವರದಿ ವಿಭಾಗ (10 ಟ್ಯಾಬ್‌ಗಳು)',
    color: 'border-l-indigo-600',
    items: [
      {
        en: 'Check Handoff Report (permanent history of single & batch sends from Bill Receive → VERIFIER with date/month/quarter/FY/verifier filters, Reprint Sheet & Export Excel), Saved DC Bills, and Grievance History. Use the separate IP BILL BOOK menu for Pending & Printed copies.',
        kn: 'Handoff Report (Bill Receive → VERIFIER ಏಕ/ಬ್ಯಾಚ್ ಕಳುಹಿಸುವಿಕೆ ಶಾಶ್ವತ ಇತಿಹಾಸ, ಫಿಲ್ಟರ್, Reprint Sheet & Export Excel), ಉಳಿಸಿದ DC ಬಿಲ್‌ಗಳು & ಗ್ರೀವೆನ್ಸ್ ಇತಿಹಾಸ ನೋಡಿ. Pending & Printed ಪ್ರತಿಗಳಿಗೆ ಪ್ರತ್ಯೇಕ IP BILL BOOK ಮೆನು ಬಳಸಿ.',
      },
      {
        en: 'Record Sanctioned Date & Bank UTR; run Year-End Settlement Summary (Opening/Closing pending, UTR checks, Remaining ₹ by stage, Rejected, 12-Month ₹) and export Print, PDF & Excel "Year-End Summary".',
        kn: 'ಮಂಜೂರಾದ ದಿನಾಂಕ ಮತ್ತು ಬ್ಯಾಂಕ್ UTR ದಾಖಲಿಸಿ; Year-End Settlement Summary (ಆರಂಭಿಕ/ಅಂತ್ಯ ಬಾಕಿ, UTR ಪರಿಶೀಲನೆ, ಹಂತವಾರು ಬಾಕಿ, ತಿರಸ್ಕೃತ, 12-Month ₹) ನೋಡಿ Print / PDF / Excel ಪಡೆಯಿರಿ.',
      },
      {
        en: 'Open Spectacles (5-Yr) tab to check IP + family member eligibility, catch repeat flags, print register & export Excel.',
        kn: 'Spectacles (5-Yr) ಟ್ಯಾಬ್ ತೆರೆದು IP ಮತ್ತು ಕುಟುಂಬ ಸದಸ್ಯರ 5 ವರ್ಷದ ಅರ್ಹತೆ, Repeat Flags ಪರಿಶೀಲಿಸಿ Print / Excel ಪಡೆಯಿರಿ.',
      },
    ],
  },
];

const MIS_DEEP_DIVE_CARDS: Array<{
  badge: string;
  titleEn: string;
  titleKn: string;
  accent: string;
  points: Array<{ en: string; kn: string }>;
}> = [
  {
    badge: '01 · FILTERS & PERIODS',
    titleEn: 'Smart Period Presets & Multi-Filter Control',
    titleKn: 'ಅವಧಿ ಆಯ್ಕೆಗಳು ಮತ್ತು ಫಿಲ್ಟರ್ ನಿಯಂತ್ರಣ',
    accent: 'border-l-slate-700 bg-slate-50/70',
    points: [
      {
        en: 'Switch instantly between Date-wise, Month-wise, Quarter-wise (Q1–Q4), and Year-wise (Financial Year Apr–Mar or Calendar Year Jan–Dec).',
        kn: 'ದಿನಾಂಕ, ತಿಂಗಳು, ತ್ರೈಮಾಸಿಕ (Q1–Q4), ಮತ್ತು ವರ್ಷವಾರು (ಆರ್ಥಿಕ ವರ್ಷ / ಕ್ಯಾಲೆಂಡರ್ ವರ್ಷ) ತಕ್ಷಣ ಬದಲಾಯಿಸಿ.',
      },
      {
        en: 'Filter by Bill Type (Medicine / Lab / Spectacles / Super Speciality / Grievance Cell), Slab (≤ ₹10,000 or > ₹10,000), Hospital Approval / Objection, or Reset in 1 click.',
        kn: 'ಬಿಲ್ ಪ್ರಕಾರ, ಮೊತ್ತದ ಗುಂಪು (≤/＞ ₹10,000), ಆಸ್ಪತ್ರೆ ಅನುಮೋದನೆ/ಆಕ್ಷೇಪಣೆ ಪ್ರಕಾರ ಫಿಲ್ಟರ್ ಮಾಡಿ ಅಥವಾ 1 ಕ್ಲಿಕ್‌ನಲ್ಲಿ Reset ಮಾಡಿ.',
      },
    ],
  },
  {
    badge: '02 · YEAR-END SUMMARY',
    titleEn: 'Year-End Settlement Reconciliation (Exact Paise Math)',
    titleKn: 'ವರ್ಷಾಂತ್ಯದ ಇತ್ಯರ್ಥ ಸಮನ್ವಯ (ನಿಖರ ಪೈಸೆ ಲೆಕ್ಕ)',
    accent: 'border-l-indigo-700 bg-indigo-50/50',
    points: [
      {
        en: 'Formula: Opening Pending (carry-forward) + Received This Year − Settled This Year − Rejected = Closing Pending (carry-forward to next year).',
        kn: 'ಸೂತ್ರ: ಆರಂಭಿಕ ಬಾಕಿ + ಈ ವರ್ಷ ಸ್ವೀಕರಿಸಿದ್ದು − ಇತ್ಯರ್ಥಗೊಂಡಿದ್ದು − ತಿರಸ್ಕೃತ = ಅಂತ್ಯ ಬಾಕಿ (ಮುಂದಿನ ವರ್ಷಕ್ಕೆ).',
      },
      {
        en: 'Highlights both Settled (With Bank UTR) and any Settled bills Missing Bank UTR (amber audit alert), plus Prior-Year Bills Settled This Year.',
        kn: 'ಬ್ಯಾಂಕ್ UTR ಇರುವ ಇತ್ಯರ್ಥ ಬಿಲ್‌ಗಳು, UTR ಇಲ್ಲದ ಬಿಲ್‌ಗಳ ಎಚ್ಚರಿಕೆ, ಮತ್ತು ಹಿಂದಿನ ವರ್ಷದ ಬಿಲ್‌ಗಳ ಇತ್ಯರ್ಥವನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ ತೋರಿಸುತ್ತದೆ.',
      },
      {
        en: 'All rupee totals use exact integer-paise arithmetic (zero ₹0.01 rounding drift across UI, Print, PDF, and Excel).',
        kn: 'UI, Print, PDF, ಮತ್ತು Excel ಎಲ್ಲದರಲ್ಲೂ ನಿಖರ ಪೈಸೆ ಲೆಕ್ಕ — ₹0.01 ವ್ಯತ್ಯಾಸವೂ ಇರುವುದಿಲ್ಲ.',
      },
    ],
  },
  {
    badge: '03 · REMAINING & 12-MONTH',
    titleEn: '4-Stage Remaining Split & 12-Month Breakdown',
    titleKn: '4-ಹಂತದ ಬಾಕಿ ವಿಭಜನೆ ಮತ್ತು 12 ತಿಂಗಳ ವಿವರ',
    accent: 'border-l-teal-700 bg-teal-50/50',
    points: [
      {
        en: 'Remaining to Settlement splits pending bills into 4 non-overlapping clickable stages: Bill Receive / Hospital Approval, Verifier / Statement, Sent for Payment / Awaiting UTR, and Active Objections.',
        kn: 'ಬಾಕಿ ಇರುವ ಬಿಲ್‌ಗಳನ್ನು 4 ಹಂತಗಳಲ್ಲಿ ತೋರಿಸುತ್ತದೆ: ಬಿಲ್ ಸ್ವೀಕಾರ / ಆಸ್ಪತ್ರೆ ಅನುಮೋದನೆ, ಪರಿಶೀಲಕರು, ಪಾವತಿಗೆ ಕಳುಹಿಸಿದ/UTR ಬಾಕಿ, ಮತ್ತು ಆಕ್ಷೇಪಣೆ.',
      },
      {
        en: '12-Month Breakdown shows each month’s Received, Settled count & ₹, Pending count & Remaining ₹, and Rejected count — printable & exported in Excel.',
        kn: '12 ತಿಂಗಳ ಪಟ್ಟಿಯಲ್ಲಿ ಪ್ರತಿ ತಿಂಗಳ ಇತ್ಯರ್ಥ (ಸಂಖ್ಯೆ & ₹), ಬಾಕಿ (ಸಂಖ್ಯೆ & ₹), ಮತ್ತು ತಿರಸ್ಕೃತ ಸಂಖ್ಯೆಯನ್ನು ತೋರಿಸುತ್ತದೆ.',
      },
      {
        en: 'Pending & Budget Tab (plus Dashboard Action Strip & Aging Buckets 0–15d / 16–30d / 31–60d / 60+d): Shows live Pending Bills count & exact Full Budget Required (₹), Immediate Cash (Awaiting UTR), Active Budget (excl. Objections), and Contingent Objections — split by Stage, Authority Slab (≤/＞ ₹10k), Bill Type & Financial Year with Print & Excel ("Budget Summary" + "Pending Bills List").',
        kn: 'Pending & Budget ಟ್ಯಾಬ್ (ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಎಚ್ಚರಿಕೆ ಪಟ್ಟಿ ಮತ್ತು Aging Buckets ಸಹಿತ): ಬಾಕಿ ಬಿಲ್‌ಗಳ ಸಂಖ್ಯೆ ಮತ್ತು ನಿಖರ ಬೇಕಾದ ಬಜೆಟ್ (₹) — ತಕ್ಷಣದ UTR ಪಾವತಿ, ಸಕ್ರಿಯ ಬಾಕಿ, ಆಕ್ಷೇಪಣೆ ಬಾಕಿ, ಹಂತ/ಗುಂಪು/ವಿಧ/ಆರ್ಥಿಕ ವರ್ಷವಾರು ವಿವರ + Print / Excel.',
      },
      {
        en: 'Quick Slab Period Toggles: 1-click "≤ ₹10,000 · 3 Months" and "> ₹10,000 · 6 Months" filters in MIS Date-wise presets, plus All-Time / Period toggle inside MS Sanction (>10k) and Spectacles (5-Yr) tabs.',
        kn: 'ತ್ವರಿತ ಅವಧಿ ಬಟನ್‌ಗಳು: MIS ನಲ್ಲಿ "≤ ₹10,000 · 3 ತಿಂಗಳು" ಮತ್ತು "> ₹10,000 · 6 ತಿಂಗಳು" 1-ಕ್ಲಿಕ್ ಫಿಲ್ಟರ್‌ಗಳು.',
      },
    ],
  },
  {
    badge: '04 · SPECTACLES 5-YR RULE',
    titleEn: 'Spectacles 5-Year Eligibility Tracker & Duplicate Blocker',
    titleKn: 'ಕನ್ನಡಕ (Spectacles) 5 ವರ್ಷದ ಅರ್ಹತೆ ಮತ್ತು ನಕಲಿ ತಡೆ',
    accent: 'border-l-sky-700 bg-sky-50/60',
    points: [
      {
        en: 'Rule: IP and each eligible family member (Self, Spouse, Son, Daughter, Father, Mother) can reimburse Spectacles once every 5 years.',
        kn: 'ನಿಯಮ: IP ಮತ್ತು ಪ್ರತಿ ಕುಟುಂಬ ಸದಸ್ಯರಿಗೆ 5 ವರ್ಷಕ್ಕೆ ಒಮ್ಮೆ ಮಾತ್ರ ಕನ್ನಡಕ ಮರುಪಾವತಿ ಅರ್ಹತೆ.',
      },
      {
        en: 'For Son / Daughter, enter the exact child name in Bill Receive so siblings are tracked as separate 5-year slots.',
        kn: 'ಮಗ/ಮಗಳ ಬಿಲ್‌ಗೆ ಹೆಸರನ್ನು ನಮೂದಿಸಿದರೆ ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಮಕ್ಕಳಿಗೆ ಪ್ರತ್ಯೇಕ 5 ವರ್ಷದ ಲೆಕ್ಕ ಇರುತ್ತದೆ.',
      },
      {
        en: 'Auto-Objection with Last 5-Yr DC Bill Details: When an IP repeats within 5 years, Bill Receive & Verifier Objection Modal auto-fetch the previous S.No, DC Bill No. & Date, Claim/Sanctioned ₹, Status, Bank UTR & Next Eligible Date straight into the Objection column.',
        kn: 'ಸ್ವಯಂ ಆಕ್ಷೇಪಣೆ (ಹಿಂದಿನ 5 ವರ್ಷದ DC ಬಿಲ್ ವಿವರ): ಪುನರಾವರ್ತನೆ ಬಿಲ್ ಬಂದಾಗ ಹಿಂದಿನ S.No, DC ಬಿಲ್ ಸಂಖ್ಯೆ/ದಿನಾಂಕ, ಮೊತ್ತ, UTR ಮತ್ತು ಮುಂದಿನ ಅರ್ಹ ದಿನಾಂಕವನ್ನು ಆಕ್ಷೇಪಣೆ ಕಾಲಂನಲ್ಲಿ ತಾನಾಗಿಯೇ ನಮೂದಿಸುತ್ತದೆ.',
      },
      {
        en: 'Includes Old Paper Register Last Claim Date input, Verifier "Repeat 5-Yr" badge, and MIS Quick IP Family Eligibility Check (all 6 slots at a glance) + Print & Excel.',
        kn: 'ಹಳೆಯ ಪೇಪರ್ ರಿಜಿಸ್ಟರ್ ದಿನಾಂಕ ನಮೂದು, ಪರಿಶೀಲಕರಿಗೆ Repeat 5-Yr ಬ್ಯಾಡ್ಜ್, ಮತ್ತು MIS ನಲ್ಲಿ 6 ಕುಟುಂಬ ಸದಸ್ಯರ ತಕ್ಷಣದ ಅರ್ಹತೆ ಪರಿಶೀಲನೆ + Print / Excel.',
      },
    ],
  },
  {
    badge: '05 · REGISTERS & ARCHIVES',
    titleEn: 'Handoff Report, DC Bills, Grievance & Objections',
    titleKn: 'ಹ್ಯಾಂಡ್‌ಆಫ್ ವರದಿ, DC ಬಿಲ್, ಗ್ರೀವೆನ್ಸ್ ಮತ್ತು ಆಕ್ಷೇಪಣೆ',
    accent: 'border-l-amber-700 bg-amber-50/50',
    points: [
      {
        en: 'Saved DC Bills tracks FY-numbered bills, Above ₹10,000 claims, and Sanctioned Date & Bank UTR entry — saving a UTR automatically marks the claim Settled and updates the Public Bill Status Portal. MIS Stage Dates show Sent, Verify, MS Sanction, DC, Scrutiny Statement, Payment, Settled, Objection/Cleared, and Rejected dates.',
        kn: 'Saved DC Bills ನಲ್ಲಿ FY ಸಂಖ್ಯೆ, ₹10,000 ಮೇಲ್ಪಟ್ಟ ಬಿಲ್‌ಗಳು, ಮಂಜೂರಾದ ದಿನಾಂಕ ಮತ್ತು UTR ನಮೂದು ಇರುತ್ತದೆ — UTR ಉಳಿಸಿದ ತಕ್ಷಣ ಕ್ಲೈಮ್ Settled ಎಂದು ಗುರುತಾಗಿ Public Bill Status Portal ಅಪ್‌ಡೇಟ್ ಆಗುತ್ತದೆ. MIS Stage Dates ನಲ್ಲಿ ಎಲ್ಲಾ ಹಂತದ ದಿನಾಂಕಗಳು (Sent, Verify, MS Sanction, DC, Scrutiny Statement, Payment, Settled, Objection/Cleared, Rejected) ಕಾಣಿಸುತ್ತವೆ.',
      },
      {
        en: 'Handoff Report (MIS REPORT Tab): Permanently logs every individual or bulk batch send from Bill Receive → VERIFIER (grouped by 2-min send window). Filter by date, month, quarter, FY, send type & verifier; reprint any Verification Handoff Sheet or export Excel (.xlsx).',
        kn: 'Handoff Report (MIS REPORT ಟ್ಯಾಬ್): Bill Receive ನಿಂದ VERIFIER ಗೆ ಕಳುಹಿಸಿದ ಪ್ರತಿ ಏಕ ಮತ್ತು ಬ್ಯಾಚ್ ಹಸ್ತಾಂತರವನ್ನು ಶಾಶ್ವತವಾಗಿ ದಾಖಲಿಸುತ್ತದೆ. ದಿನಾಂಕ/ತಿಂಗಳು/ತ್ರೈಮಾಸಿಕ/FY/ಪರಿಶೀಲಕರ ಫಿಲ್ಟರ್, Reprint Sheet ಮತ್ತು Excel ರಫ್ತು ಲಭ್ಯ.',
      },
      {
        en: 'MS Sanction (>10k) Tab — ESI Hospital, Mysore: For every bill above ₹10,000, record Sent Date, Dispatch Ref., Status (Pending / Approved / Objection), Return/Approved Date or MS Objection Date, MS Approved Amount (₹) & live days at hospital. Forwarding to Payment is blocked until MS Approved + Return Date + Approved ₹ are saved; MS Objection can return the bill directly to Objection Bills. Includes Print & Excel.',
        kn: 'MS Sanction (>10k) ಟ್ಯಾಬ್ — ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು: ₹10,000 ಮೇಲ್ಪಟ್ಟ ಪ್ರತಿ ಬಿಲ್‌ಗೆ ಕಳುಹಿಸಿದ ದಿನಾಂಕ, ರೆಫರೆನ್ಸ್, ಸ್ಥಿತಿ (ಬಾಕಿ / ಅನುಮೋದಿತ / ಆಕ್ಷೇಪಣೆ), ವಾಪಸು/ಅನುಮೋದನೆ ಅಥವಾ ಆಕ್ಷೇಪಣೆ ದಿನಾಂಕ, ಮಂಜೂರಾದ ಮೊತ್ತ (₹) ಮತ್ತು ಆಸ್ಪತ್ರೆಯಲ್ಲಿರುವ ದಿನಗಳನ್ನು ದಾಖಲಿಸಿ. MS ಅನುಮೋದನೆ ಮತ್ತು ಮೊತ್ತ ನಮೂದಿಸುವವರೆಗೆ Payment ಗೆ ಕಳುಹಿಸಲು ನಿರ್ಬಂಧ ಇರುತ್ತದೆ. Print & Excel ಲಭ್ಯ.',
      },
      {
        en: 'Dedicated IP BILL BOOK menu (under Records & Reports, separate from MIS REPORT) splits Pending Print Copy vs Printed Book; Grievance Cell History auto-fetches ESI Hospital, Mysore dates; Objections tracks Active vs All History by slab.',
        kn: 'ಪ್ರತ್ಯೇಕ IP BILL BOOK ಮೆನು (Records & Reports ಅಡಿಯಲ್ಲಿ, MIS REPORT ನಿಂದ ಬೇರೆ) Pending Print Copy ಮತ್ತು Printed Book ಗಳನ್ನು ಬೇರ್ಪಡಿಸುತ್ತದೆ; ESI ಆಸ್ಪತ್ರೆ ಗ್ರೀವೆನ್ಸ್ ಇತಿಹಾಸ ಮತ್ತು ಆಕ್ಷೇಪಣೆಗಳ ಪಟ್ಟಿ MIS REPORT ನಲ್ಲಿರುತ್ತದೆ.',
      },
    ],
  },
  {
    badge: '06 · PRINT, PDF & EXCEL',
    titleEn: 'Chrome Multi-Size Printing & Official Export Sheets',
    titleKn: 'ಕ್ರೋಮ್ ವಿವಿಧ ಗಾತ್ರದ ಪ್ರಿಂಟ್, PDF ಮತ್ತು Excel ರಫ್ತು',
    accent: 'border-l-emerald-700 bg-emerald-50/50',
    points: [
      {
        en: 'Works cleanly in Chrome across A4, Legal, A5, and Letter (Portrait / Landscape, 2-sided binding margins) with safe 5 mm side margins, repeating table headers across all multi-page printouts (incl. Office Bill Print Pack), and a Hide/Open left-menu toggle on desktop, mobile & iOS.',
        kn: 'ಕ್ರೋಮ್‌ನಲ್ಲಿ A4, Legal, A5, ಮತ್ತು Letter ಗಾತ್ರಗಳಲ್ಲಿ (5 mm ಸುರಕ್ಷಿತ ಅಂಚು & Office Bill Print Pack ಸೇರಿ ಎಲ್ಲಾ ಮಲ್ಟಿ-ಪೇಜ್ ಪ್ರಿಂಟ್‌ಗಳಲ್ಲೂ ಮರುಕಳಿಸುವ ಶೀರ್ಷಿಕೆಗಳು) ಮುದ್ರಿಸುತ್ತದೆ. ಡೆಸ್ಕ್‌ಟಾಪ್, ಮೊಬೈಲ್ & iOS ನಲ್ಲಿ ಎಡ ಮೆನು ಮುಚ್ಚಲು/ತೆರೆಯಲು Hide/Open ಬಟನ್ ಇದೆ.',
      },
      {
        en: 'Smart PDF Filenames, Instant iOS/Mobile Printing & Print-Ready ExcelJS Exports: Every print screen opens immediately on tap (Windows Chrome, Android & iPhone/iPad Safari with safe cleanup) and Chrome "Save as PDF" auto-names files. The Payment Section Annexure uses ExcelJS whole-batch auto-fit: Landscape A4 fit-to-1-page-wide, repeating Row 9 header, frozen panes, AutoFilter, thin borders, wrapText with dynamic row heights, ###-safe padding, text-safe A/C/IP/IFSC, live SUM formula & Page X of Y footer.',
        kn: 'ಸ್ಮಾರ್ಟ್ PDF ಹೆಸರುಗಳು, ತಕ್ಷಣದ iOS/ಮೊಬೈಲ್ ಪ್ರಿಂಟ್ & ಸಿದ್ಧ ExcelJS ರಫ್ತು: ಪ್ರತಿ ಪ್ರಿಂಟ್ ಬಟನ್ ತಕ್ಷಣ ತೆರೆಯುತ್ತದೆ (Windows Chrome, Android & iPhone/iPad Safari). ಪಾವತಿ ಅನುಬಂಧ ExcelJS ಸ್ವಯಂ-ಹೊಂದಾಣಿಕೆ ಬಳಸುತ್ತದೆ: Landscape A4 1-ಪುಟ ಅಗಲ, ಮರುಕಳಿಸುವ ಸಾಲು 9 ಶೀರ್ಷಿಕೆ, ಫ್ರೀಜ್ ಪೇನ್, AutoFilter, ಬಾರ್ಡರ್, wrapText, ###-ರಹಿತ ಅಗಲ, ಸುರಕ್ಷಿತ A/C/IP/IFSC, ಲೈವ್ SUM ಸೂತ್ರ & ಪುಟ ಸಂಖ್ಯೆ.',
      },
    ],
  },
  {
    badge: '07 · DC BILL BATCHING & 30 VOUCHERS',
    titleEn: 'Below ₹10,000 Batching (₹9,999 Cap) & Above ₹10,000 Split Vouchers',
    titleKn: '₹10,000 ಒಳಗಿನ ಬ್ಯಾಚ್ (₹9,999 ಮಿತಿ) & ₹10,000 ಮೇಲ್ಪಟ್ಟ 30 ವೋಚರ್‌ಗಳು',
    accent: 'border-l-teal-700 bg-teal-50/50',
    points: [
      {
        en: 'Below ₹10,000 Batching: Receive bills individually (up to 20–25 in a single batch). In Below ₹10,000 DC Bill mode, group waiting bills together up to the ₹9,999 combined cap, then Verify → Save DC Bill → Payment Section → Record UTR.',
        kn: '₹10,000 ಒಳಗಿನ ಬ್ಯಾಚ್: ಬಿಲ್‌ಗಳನ್ನು ಒಂದೊಂದಾಗಿ (ಅಥವಾ ಒಟ್ಟಿಗೆ 20–25) ಸ್ವೀಕರಿಸಿ. Below ₹10,000 DC Bill ನಲ್ಲಿ ಒಟ್ಟು ₹9,999 ಮಿತಿಯವರೆಗೆ ಬಿಲ್‌ಗಳನ್ನು ಸೇರಿಸಿ, ಪರಿಶೀಲಿಸಿ → DC ಬಿಲ್ → Payment Section → UTR ನಮೂದಿಸಿ.',
      },
      {
        en: 'Above ₹10,000 Hospital Cases (Up to 30 Vouchers): Switch to Above ₹10,000 mode (1 bill per DC Bill). Inside the Pharmacist Scrutiny Statement, add split sub-bills underneath (1 main + 29 extra = 30 vouchers total), each with its own Bill No., Date, Bill Type & Sanction Rs. All 30 vouchers stay inside 1 DC Bill No.',
        kn: '₹10,000 ಮೇಲ್ಪಟ್ಟ ಆಸ್ಪತ್ರೆ ಬಿಲ್ (30 ವೋಚರ್‌ಗಳವರೆಗೆ): Above ₹10,000 ಮೋಡ್‌ನಲ್ಲಿ (1 DC ಬಿಲ್‌ಗೆ 1 ಕ್ಲೈಮ್) ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿಯಲ್ಲಿ 1 ಮುಖ್ಯ + 29 ಉಪ-ಬಿಲ್ = 30 ವೋಚರ್‌ಗಳನ್ನು ಪ್ರತ್ಯೇಕ ಬಿಲ್ ಸಂಖ್ಯೆ, ದಿನಾಂಕ, ವಿಧ & ಮೊತ್ತದೊಂದಿಗೆ ಸೇರಿಸಬಹುದು. ಎಲ್ಲವೂ 1 DC ಬಿಲ್ ಸಂಖ್ಯೆಯಲ್ಲೇ ಉಳಿಯುತ್ತದೆ.',
      },
      {
        en: 'Live Checks & Clean Multi-Page Printing: Watch the "X / 30 vouchers" count, amber highlights on any missing Bill No. / Date / ₹0 sanction, and "Diff: Rs. X" when Claimed exceeds Sanctioned. Bills with 9–30 vouchers automatically print clean continuation rows across pages with one Grand Total at the end.',
        kn: 'ಲೈವ್ ಪರಿಶೀಲನೆ & ಸ್ವಚ್ಛ ಪ್ರಿಂಟ್: "X / 30 vouchers" ಸಂಖ್ಯೆ, ಬಿಲ್ ಸಂಖ್ಯೆ/ದಿನಾಂಕ/ಮೊತ್ತ ಬಿಟ್ಟ ಸಾಲುಗಳಿಗೆ ಹಳದಿ (Amber) ಗುರುತು, ಮತ್ತು Claim vs Sanction ವ್ಯತ್ಯಾಸ (Diff) ಕಾಣಿಸುತ್ತದೆ. 9–30 ವೋಚರ್‌ಗಳಿದ್ದರೆ ಪುಟ 2 ರಲ್ಲಿ ಸ್ವಚ್ಛ ಮುಂದುವರಿಕೆ ಸಾಲುಗಳೊಂದಿಗೆ ಪ್ರಿಂಟ್ ಆಗುತ್ತದೆ.',
      },
    ],
  },
  {
    badge: '08 · SAFETY, 10-YR ARCHIVE & ADMIN',
    titleEn: 'Double-Entry Checks, 10-Year Loading & Admin Tools',
    titleKn: 'ಡಬಲ್ ಎಂಟ್ರಿ ತಡೆ, 10 ವರ್ಷದ ದಾಖಲೆ & ಅಡ್ಮಿನ್ ಟೂಲ್ಸ್',
    accent: 'border-l-violet-700 bg-violet-50/50',
    points: [
      {
        en: 'Database-Wide Duplicate Warnings: The app automatically warns across ALL staff and ALL years for duplicate IP + Amount, same IP + Bill Type today, duplicate hospital Bill No. + Date in DC Bills, duplicate Bank UTR numbers, and overwriting an existing Payment Letter number.',
        kn: 'ಡಬಲ್ ಎಂಟ್ರಿ ಎಚ್ಚರಿಕೆಗಳು: ಎಲ್ಲಾ ಸಿಬ್ಬಂದಿ ಮತ್ತು ಎಲ್ಲಾ ವರ್ಷಗಳಾದ್ಯಂತ ಒಂದೇ IP + ಮೊತ್ತ, ಅದೇ IP + ಬಿಲ್ ವಿಧ (ಇಂದು), DC ಬಿಲ್‌ನಲ್ಲಿ ನಕಲಿ ಬಿಲ್ ಸಂಖ್ಯೆ + ದಿನಾಂಕ, ನಕಲಿ Bank UTR, ಮತ್ತು ಅಸ್ತಿತ್ವದಲ್ಲಿರುವ Payment Letter ತಿದ್ದುಪಡಿ ಎಚ್ಚರಿಕೆ ತಾನಾಗಿಯೇ ಬರುತ್ತದೆ.',
      },
      {
        en: '10-Year Financial Year Loading: Daily screens stay fast and free by loading recent records first. Use "Load Older" / "Load Full Year" (up to 10 years) for bills, and pick any Financial Year in Reports or the Year dropdown inside Payment Section → Saved to view older records anytime.',
        kn: '10 ವರ್ಷದ ದಾಖಲೆ ವೀಕ್ಷಣೆ: ಆ್ಯಪ್ ವೇಗವಾಗಿಯೂ ಉಚಿತವಾಗಿಯೂ ಇರಲು ಇತ್ತೀಚಿನ ದಾಖಲೆಗಳು ಮೊದಲು ತೆರೆಯುತ್ತವೆ. ಹಳೆಯ ಬಿಲ್‌ಗಳಿಗಾಗಿ "Load Older" / "Load Full Year" (10 ವರ್ಷದವರೆಗೆ) ಮತ್ತು Payment Section → Saved / Reports ನಲ್ಲಿ Year ಆಯ್ಕೆಯನ್ನು ಬಳಸಿ.',
      },
      {
        en: 'Admin Tools, Public Portal Toggle, Audit Log & Backup/Restore: Under USERS & ROLES → Tools, use the Public Bill Status Portal (ON / OFF) card to pause/resume public lookups live, edit or restore the pre-filled official EN/KN maintenance messages with "Use Default", and see "Last changed by <staff> on <date/time>". Also set starting Bill S.No., DC Bill No., and Payment Letter No. (Office Bill Memo No. is manual), check Audit Log (CSV), run Full JSON Backup / Safe Restore, and edit EN/KN text in Language Editor.',
        kn: 'ಅಡ್ಮಿನ್ ಟೂಲ್ಸ್, ಪೋರ್ಟಲ್ ON/OFF, Audit Log & ಬ್ಯಾಕಪ್: USERS & ROLES → Tools ನಲ್ಲಿ Public Bill Status Portal (ON / OFF) ಕಾರ್ಡ್ ಮೂಲಕ ಸಾರ್ವಜನಿಕ ಸ್ಥಿತಿ ಸೇವೆ ವಿರಾಮ/ಚಾಲನೆ ಮಾಡಿ, ಪೂರ್ವಭರ್ತಿ ಅಧಿಕೃತ EN/KN ನಿರ್ವಹಣಾ ಸಂದೇಶಗಳನ್ನು ("Use Default" ಬಟನ್ ಸಹಿತ) ತಿದ್ದುಪಡಿ ಮಾಡಿ ಮತ್ತು "Last changed by <staff> on <date/time>" ನೋಡಿ. ಆರಂಭಿಕ ಬಿಲ್/DC/ಪಾವತಿ ಸಂಖ್ಯೆ, Audit Log (CSV), JSON ಬ್ಯಾಕಪ್/ರಿಸ್ಟೋರ್ ಮತ್ತು Language Editor ಬಳಸಿ.',
      },
      {
        en: 'F2 / Ctrl+K Quick Search Shortcut (F5 stays Chrome refresh): Press F2 (or Ctrl+K / Cmd+K) on any screen to jump straight to a claim by receiving S.No. (e.g., 01202627, 42, 042 — exact S.No. ranks first), IP No., Name, UTR, or Office Bill Memo/Payee/Invoice. Navigate with ↑ / ↓, Enter to open, Esc to close.',
        kn: 'F2 / Ctrl+K ತ್ವರಿತ ಹುಡುಕಾಟ (F5 Chrome ರಿಫ್ರೆಶ್ ಆಗಿಯೇ ಇರುತ್ತದೆ): ಯಾವುದೇ ಪುಟದಿಂದ F2 (ಅಥವಾ Ctrl+K) ಒತ್ತಿ ಸ್ವೀಕೃತಿ ಕ್ರ.ಸಂ. (01202627, 42, 042 — ನಿಖರ ಕ್ರ.ಸಂ. ಮೊದಲು), IP ಸಂ., ಹೆಸರು, UTR ಅಥವಾ ಕಚೇರಿ ಬಿಲ್ ಹುಡುಕಿ. ↑ / ↓, Enter, Esc ಬಳಸಿ.',
      },
      {
        en: 'Bilingual Stacked Sidebar, Mobile Bar & Windows Chrome App Icons: Navigation stacks English + Kannada cleanly with zero truncation in Both mode and phone safe-area padding. App icons are borderless and safe-padded for Windows Chrome / mobile — if an old cropped icon is cached, uninstall & reinstall once after publishing.',
        kn: 'ದ್ವಿಭಾಷಾ ಸೈಡ್‌ಬಾರ್, ಮೊಬೈಲ್ ಬಾರ್ & ವಿಂಡೋಸ್ ಕ್ರೋಮ್ ಆ್ಯಪ್ ಐಕಾನ್‌ಗಳು: Both ಮೋಡ್‌ನಲ್ಲಿ ಇಂಗ್ಲಿಷ್ + ಕನ್ನಡ ಕಟ್ ಆಗದಂತೆ ಜೋಡಣೆಗೊಂಡಿದೆ. ಹೊಸ ಅಂಚು-ರಹಿತ ಐಕಾನ್‌ಗಳು Windows Chrome ಗೆ ಸಿದ್ಧವಾಗಿವೆ (ಹಳೆಯ ಐಕಾನ್ ಕಾಣಿಸಿದರೆ ಒಮ್ಮೆ Uninstall & Reinstall ಮಾಡಿ).',
      },
      {
        en: 'Admin Login Security (Double Login & Auto-Logout): Every Admin sign-in requires Step 2 verification — 4-digit Admin Security MPIN (change anytime in Security → Change 4-Digit MPIN) or Google account re-verification. Admin accounts automatically log out on app updates and after 10 minutes of inactivity (strict logout, not just lock). Staff keep configurable idle MPIN lock.',
        kn: 'ಅಡ್ಮಿನ್ ಲಾಗಿನ್ ಭದ್ರತೆ (ಡಬಲ್ ಲಾಗಿನ್ & ಸ್ವಯಂ ಲಾಗ್‌ಔಟ್): ಪ್ರತಿ ಅಡ್ಮಿನ್ ಲಾಗಿನ್‌ಗೂ 2ನೇ ಹಂತದ ಪರಿಶೀಲನೆ ಕಡ್ಡಾಯ — 4-ಅಂಕಿಯ MPIN (Security → Change 4-Digit MPIN ನಲ್ಲಿ ಯಾವಾಗ ಬೇಕಾದರೂ ಬದಲಾಯಿಸಿ) ಅಥವಾ Google ಮರು-ಪರಿಶೀಲನೆ. ಆ್ಯಪ್ ಅಪ್‌ಡೇಟ್ ಆದಾಗ ಮತ್ತು 10 ನಿಮಿಷ ನಿಷ್ಕ್ರಿಯವಾದಾಗ ಅಡ್ಮಿನ್ ಸ್ವಯಂ ಲಾಗ್‌ಔಟ್ ಆಗುತ್ತಾರೆ.',
      },
    ],
  },
  {
    badge: '09 · OFFICE BILLS & RECURRING PAYMENTS',
    titleEn: 'Office Bills (6 Categories), Rural Doctor, KEB Period & Compact Dates',
    titleKn: 'ಕಚೇರಿ ಬಿಲ್‌ಗಳು (6 ವಿಭಾಗಗಳು), ಗ್ರಾಮೀಣ ವೈದ್ಯರು, KEB ಅವಧಿ & ದಿನಾಂಕ ಫಾರ್ಮ್ಯಾಟ್',
    accent: 'border-l-amber-600 bg-amber-50/50',
    points: [
      {
        en: '6 Approved Categories & Required Manual Memo No.: Contract Doctor Salary, Rural Doctor Salary (same attendance/PT/print rules; Govt. Notification/Order starts blank & editable in Payee Directory), KEB (HHCL901), Building Rent (₹49,000/mo), Stationery, and TDS e-Filing. Every bill requires a unique manual Memo Number per FY (blanks/duplicates blocked).',
        kn: '6 ಅನುಮೋದಿತ ವಿಭಾಗಗಳು & ಕಡ್ಡಾಯ Memo No.: ಗುತ್ತಿಗೆ ವೈದ್ಯರ ವೇತನ, ಗ್ರಾಮೀಣ ವೈದ್ಯರ ವೇತನ (ಅದೇ ಹಾಜರಾತಿ/PT/ಪ್ರಿಂಟ್ ನಿಯಮ; ಸರ್ಕಾರಿ ಆದೇಶವನ್ನು Payee Directory ನಲ್ಲಿ ನಂತರ ಸೇರಿಸಬಹುದು), KEB (HHCL901), ಕಟ್ಟಡ ಬಾಡಿಗೆ (₹49,000/ತಿಂ), ಸ್ಟೇಷನರಿ, TDS ಇ-ಫೈಲಿಂಗ್. ಪ್ರತಿ ಬಿಲ್‌ಗೂ ಪ್ರತ್ಯೇಕ ಜ್ಞಾಪನ ಸಂಖ್ಯೆ ಕಡ್ಡಾಯ.',
      },
      {
        en: 'KEB Date-to-Date Period & Universal Compact Dates (05112026 → 05-11-2026): KEB bills use Period From & Period To (e.g., 05-11-2026 to 04-12-2026 / ಅವಧಿಯ) instead of a single month, matching both covered months in Reports filters. Typing 05112026, 051126, or 05/11/2026 auto-formats to 05-11-2026 in ALL Office Bills date fields (Memo, Invoice, KEB Period, Sent, Payment, Lease Start & End).',
        kn: 'KEB ದಿನಾಂಕ ಅವಧಿ & ಸ್ವಯಂ ದಿನಾಂಕ ಫಾರ್ಮ್ಯಾಟ್ (05112026 → 05-11-2026): KEB ಬಿಲ್‌ಗಳು ತಿಂಗಳ ಬದಲು ಅವಧಿ ಪ್ರಾರಂಭ–ಅಂತ್ಯ (ಉದಾ: 05-11-2026 ರಿಂದ 04-12-2026) ಬಳಸುತ್ತವೆ; Reports ತಿಂಗಳ ಫಿಲ್ಟರ್‌ನಲ್ಲಿ ಎರಡೂ ತಿಂಗಳುಗಳಲ್ಲೂ ಕಾಣಿಸುತ್ತವೆ. ಎಲ್ಲಾ Office Bills ದಿನಾಂಕ ಫೀಲ್ಡ್‌ಗಳಲ್ಲೂ (Memo, Invoice, KEB Period, Sent, Payment, Lease) 05112026 ಟೈಪ್ ಮಾಡಿದರೆ 05-11-2026 ಆಗಿ ಸ್ವಯಂ ಬದಲಾಗುತ್ತದೆ.',
      },
      {
        en: 'Doctor Attendance, Salary & PT Register: Cross-browser Month+Year picker for Rent/Stationery/TDS; both Contract & Rural Doctors support inline month edit, "Add Month" for 2–3+ months (budget shortage), ಗೈ.ಹಾ. deduction only, PT ₹200 strictly when Gross > ₹15,000, and .49/.50 rounding. Doctor Salary & PT Register lists BOTH Contract + Rural doctors with a Type badge & filter (All Doctors / Contract / Rural).',
        kn: 'ವೈದ್ಯರ ಹಾಜರಾತಿ & PT ರಿಜಿಸ್ಟರ್: ಬಾಡಿಗೆ/ಸ್ಟೇಷನರಿ/TDS ಗೆ Month+Year ಪಿಕರ್ ಇದೆ. ಗುತ್ತಿಗೆ & ಗ್ರಾಮೀಣ ವೈದ್ಯರಿಬ್ಬರಿಗೂ inline ತಿಂಗಳ ತಿದ್ದುಪಡಿ, 2–3+ ತಿಂಗಳಿಗೆ "Add Month", ಗೈ.ಹಾ. ಕಡಿತ ಮಾತ್ರ, Gross > ₹15,000 ಇದ್ದಾಗ PT ₹200. PT ರಿಜಿಸ್ಟರ್‌ನಲ್ಲಿ ಗುತ್ತಿಗೆ + ಗ್ರಾಮೀಣ ಇಬ್ಬರೂ ವಿಧದ ಫಿಲ್ಟರ್ (All / Contract / Rural) ಸಹಿತ ಕಾಣಿಸುತ್ತಾರೆ.',
      },
      {
        en: 'Send to MS / Add Bank UTR & 2 Labeled Copies Default (Option B): Use "Send / UTR" / "Add UTR" on Saved Bills to track Draft → Sent → Paid (duplicate UTRs blocked). Default print outputs 2 labeled copies across all 6 categories — Copy 1/2 PAYMENT COPY (ಪಾವತಿ ಪ್ರತಿ) & Copy 2/2 OFFICE COPY (ಕಚೇರಿ ಪ್ರತಿ); 3 Full Sets + 2 Extra Memos remains optional. Both Doctor Salary Cash Receipts print WITHOUT the office letterhead header.',
        kn: 'MS ಗೆ ಕಳುಹಿಸಿ / UTR ಟ್ರ್ಯಾಕಿಂಗ್ & 2 ಲೇಬಲ್ ಪ್ರತಿ (ಡೀಫಾಲ್ಟ್): Saved Bills ನಲ್ಲಿ Draft → Sent → Paid (ನಕಲಿ UTR ನಿರ್ಬಂಧಿತ) ದಾಖಲಿಸಿ. ಎಲ್ಲಾ 6 ವಿಭಾಗಗಳಲ್ಲೂ ಡೀಫಾಲ್ಟ್ ಆಗಿ Copy 1/2 ಪಾವತಿ ಪ್ರತಿ + Copy 2/2 ಕಚೇರಿ ಪ್ರತಿ ಮುದ್ರಿತವಾಗುತ್ತದೆ (3+2 ಐಚ್ಛಿಕ). ಗುತ್ತಿಗೆ & ಗ್ರಾಮೀಣ ವೈದ್ಯರ Cash Receipt ನಲ್ಲಿ ಲೆಟರ್‌ಹೆಡ್ ಇರುವುದಿಲ್ಲ.',
      },
      {
        en: 'Pre-Save Confirmation Warning & Mobile/Desktop Fit: All 6 categories show a confirmation summary (Memo, Date, Payee, Bank A/C, Period, Net Payable & any duplicate alert) before saving. For Rent/KEB/Stationery budget-shortage multi-month payments, file separate memos with the same UTR or note extra bill numbers in Remarks. Saved Bills show cards on mobile, full table on desktop Chrome, Both (EN+KN) labels, and Esc popup close.',
        kn: 'ಉಳಿಸುವ ಮುನ್ನ ದೃಢೀಕರಣ ಎಚ್ಚರಿಕೆ & ಮೊಬೈಲ್/ಡೆಸ್ಕ್‌ಟಾಪ್: ಎಲ್ಲಾ 6 ವಿಭಾಗಗಳಲ್ಲೂ ಉಳಿಸುವ ಮೊದಲು ಸಂಪೂರ್ಣ ಸಾರಾಂಶ ಎಚ್ಚರಿಕೆ ಬರುತ್ತದೆ. ಬಾಡಿಗೆ/KEB/ಸ್ಟೇಷನರಿಯಲ್ಲಿ 2–3 ತಿಂಗಳು ಒಟ್ಟಿಗೆ ಪಾವತಿಸುವಾಗ ಪ್ರತ್ಯೇಕ Memo ಮಾಡಿ ಒಂದೇ UTR ದಾಖಲಿಸಿ ಅಥವಾ Remarks ನಲ್ಲಿ ವಿವರ ಬರೆಯಿರಿ. ಮೊಬೈಲ್ ಕಾರ್ಡ್ ವೀಕ್ಷಣೆ, Chrome ಪೂರ್ಣ ಟೇಬಲ್, Both (EN+KN) & Esc ಮುಚ್ಚುವಿಕೆ ಲಭ್ಯ.',
      },
    ],
  },
];

const REPORTS_MASTER_GUIDE: Array<{
  moduleEn: string;
  moduleKn: string;
  reportEn: string;
  reportKn: string;
  howEn: string;
  howKn: string;
  outputEn: string;
  outputKn: string;
}> = [
  {
    moduleEn: 'BILL RECEIVE',
    moduleKn: 'ಬಿಲ್ ಸ್ವೀಕಾರ',
    reportEn: 'Manual Application Form (≤ ₹1,000 / > ₹1,000)',
    reportKn: 'ಮ್ಯಾನುಯಲ್ ಅರ್ಜಿ ಫಾರ್ಮ್ (≤ ₹1,000 / > ₹1,000)',
    howEn: 'Open from Bill Receive / Bill Row → Application Form. Fill details or click Clear for Blank Form; Send to Bill Receive.',
    howKn: 'Bill Receive / ಬಿಲ್ ಸಾಲಿನಿಂದ Application Form ತೆರೆಯಿರಿ. ವಿವರ ತುಂಬಿ ಅಥವಾ Clear for Blank Form ಒತ್ತಿ; Send to Bill Receive ಬಳಸಿ.',
    outputEn: 'Official header + live QR (?track= / ?view=track) + Both / EN / ಕನ್ನಡ · ≤ ₹1,000: 2-pg A5 Landscape (Front & Back · Flip Short Edge) · > ₹1,000: 2-pg A4 (7.5mm/9mm, Row 10 Mobile No., 3-col #10, tall MO stamp boxes, single-line footers) · Standardized patientRelations & child age parsing ("Son, 19 yrs", Husband/Wife → Spouse) · Auto Mandatory / Check age (>18) / Not required badges (4 ≤ ₹1k / 7 > ₹1k, incl. + Patient\'s Aadhaar Xerox for family > ₹1k)',
    outputKn: 'ಅಧಿಕೃತ ಶೀರ್ಷಿಕೆ + ಲೈವ್ QR (?track= / ?view=track) + Both / EN / ಕನ್ನಡ · ≤ ₹1,000: 2-ಪುಟ A5 ಲ್ಯಾಂಡ್‌ಸ್ಕೇಪ್ (ಮುಂಭಾಗ & ಹಿಂಭಾಗ · Flip Short Edge) · > ₹1,000: 2-ಪುಟ A4 (7.5mm/9mm, ಸಾಲು 10 ಮೊಬೈಲ್ ಸಂ., 3-ಕಾಲಂ #10, ಉದ್ದ MO ಮುದ್ರೆ ಬಾಕ್ಸ್, ಒಂದೇ ಸಾಲಿನ ಫೂಟರ್) · ಪ್ರಮಾಣಿತ ಸಂಬಂಧ & ವಯಸ್ಸು ("Son, 19 yrs", Husband/Wife → Spouse) · ಸ್ವಯಂ Mandatory / Check age (>18) / Not required ಬ್ಯಾಡ್ಜ್‌ಗಳು (4 ≤ ₹1k / 7 > ₹1k)',
  },
  {
    moduleEn: 'BILL RECEIVE',
    moduleKn: 'ಬಿಲ್ ಸ್ವೀಕಾರ',
    reportEn: 'Grievance Cell Form & Received Persons List',
    reportKn: 'ಗ್ರೀವೆನ್ಸ್ ಸೆಲ್ ಫಾರ್ಮ್ & ಸ್ವೀಕೃತ ಪಟ್ಟಿ',
    howEn: 'Row icon → Grievance Cell Form; top Print button → Received Persons List.',
    howKn: 'ಸಾಲಿನ ಐಕಾನ್ → Grievance Cell Form; ಮೇಲಿನ Print ಬಟನ್ → Received Persons List.',
    outputEn: 'Print Preview (A4 / Legal / A5 / Letter)',
    outputKn: 'ಪ್ರಿಂಟ್ ಪೂರ್ವವೀಕ್ಷಣೆ (A4 / Legal / A5 / Letter)',
  },
  {
    moduleEn: 'BILL RECEIVE',
    moduleKn: 'ಬಿಲ್ ಸ್ವೀಕಾರ',
    reportEn: 'Verification Handoff / Forwarding Sheet',
    reportKn: 'ಪರಿಶೀಲನಾ ಹಸ್ತಾಂತರ / ಫಾರ್ವರ್ಡಿಂಗ್ ಪಟ್ಟಿ',
    howEn: 'Opens automatically after single or bulk "Send to VERIFIER" — permanently archived in MIS REPORT → Handoff Report (filter, Reprint Sheet & Export Excel).',
    howKn: 'ಒಂದೇ ಅಥವಾ ಹಲವು ಬಿಲ್ "Send to VERIFIER" ಮಾಡಿದ ತಕ್ಷಣ ಸ್ವಯಂ ತೆರೆಯುತ್ತದೆ — MIS REPORT → Handoff Report ನಲ್ಲಿ ಶಾಶ್ವತವಾಗಿ ಉಳಿಯುತ್ತದೆ (ಫಿಲ್ಟರ್, Reprint & Export Excel).',
    outputEn: 'Bilingual ESIS letterhead · ≤/＞ ₹10k split · Tick box & Signatures · A4 / Legal / A5 / Letter · Excel (.xlsx)',
    outputKn: 'ದ್ವಿಭಾಷಾ ESIS ಲೆಟರ್‌ಹೆಡ್ · ≤/＞ ₹10k ಸಾರಾಂಶ · ಟಿಕ್ ಬಾಕ್ಸ್ & ಸಹಿ · A4 / Legal / A5 / Letter · Excel (.xlsx)',
  },
  {
    moduleEn: 'BILL RECEIVE',
    moduleKn: 'ಬಿಲ್ ಸ್ವೀಕಾರ',
    reportEn: 'Acknowledgement Slip & QR Code',
    reportKn: 'ಸ್ವೀಕೃತಿ ರಸೀದಿ ಮತ್ತು QR ಕೋಡ್',
    howEn: 'Click Ack Slip / Ack Printed on row, or select multiple same-day bills → Print Acknowledgements.',
    howKn: 'Ack Slip / Ack Printed ಒತ್ತಿ, ಅಥವಾ ಒಂದೇ ದಿನದ ಹಲವು ಬಿಲ್ ಆಯ್ಕೆಮಾಡಿ ಒಟ್ಟಿಗೆ ಮುದ್ರಿಸಿ.',
    outputEn: 'Straight Strip (1) · IP + Office (2) · Full Sheet (8) · Direct ?track= QR',
    outputKn: '1 ಸ್ಟ್ರಿಪ್ · IP + ಕಚೇರಿ (2) · ಪೂರ್ಣ A4 (8) · ನೇರ ?track= QR',
  },
  {
    moduleEn: 'VERIFICATION',
    moduleKn: 'ಪರಿಶೀಲನೆ',
    reportEn: 'Pharmacist Scrutiny Statement / DC Bill (Multi-Copy)',
    reportKn: 'ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲನಾ ಪಟ್ಟಿ / ಡಿ.ಸಿ. ಬಿಲ್ (ಬಹು-ಪ್ರತಿ)',
    howEn: 'VERIFICATION: Step 1 Incoming → Step 2 Verify Queue → Step 3 DC Bill / Scrutiny (Pick Paper Size, Orientation & Copy Set).',
    howKn: 'VERIFICATION: ಹಂತ 1 Incoming → ಹಂತ 2 Verify Queue → ಹಂತ 3 DC Bill / Scrutiny (ಕಾಗದ ಗಾತ್ರ ಮತ್ತು Copy Set ಆಯ್ಕೆಮಾಡಿ).',
    outputEn: '> ₹10k: 3 copies (Sanction MS Mysore / Payment / Office) · ≤ ₹10k: 2 copies (Payment / Office) · Single-copy reprint',
    outputKn: '> ₹10k: 3 ಪ್ರತಿ (ಮಂಜೂರಾತಿ MS ಮೈಸೂರು / ಪಾವತಿ / ಕಚೇರಿ) · ≤ ₹10k: 2 ಪ್ರತಿ (ಪಾವತಿ / ಕಚೇರಿ)',
  },
  {
    moduleEn: 'PAYMENT SECTION',
    moduleKn: 'ಪಾವತಿ ವಿಭಾಗ',
    reportEn: 'Payment Letter & Official Annexure',
    reportKn: 'ಪಾವತಿ ಪತ್ರ ಮತ್ತು ಅಧಿಕೃತ ಅನುಬಂಧ',
    howEn: '4-step view: Step 1 Add / Change Bills (draft & printed stay hidden) → Step 2 Verify Bank & Dates → Step 3 Full Preview, single Save (toolbar / modal), Print & Export Excel → Step 4 Awaiting UTR (enter Date & UTR, Apply to All shortcut; auto-syncs to MIS REPORT & Public QR Tracker).',
    howKn: '4-ಹಂತದ ನೋಟ: ಹಂತ 1 Add / Change Bills (ಡ್ರಾಫ್ಟ್ & ಮುದ್ರಿತ ಮರೆಮಾಚಿರುತ್ತವೆ) → ಹಂತ 2 Verify Bank & Dates → ಹಂತ 3 Full Preview, ಏಕೈಕ Save, Print & Export Excel → ಹಂತ 4 Awaiting UTR (Apply to All ಶಾರ್ಟ್‌ಕಟ್; MIS REPORT & Public QR Tracker ಗೆ ಸ್ವಯಂ ಸಿಂಕ್).',
    outputEn: 'Print (A4 / Legal / A5 / Letter) · Export Excel (ExcelJS Landscape A4 fit-to-wide, Row 9 repeat, AutoFilter, SUM, no ###) · Saved FY archive',
    outputKn: 'ಪ್ರಿಂಟ್ (A4 / Legal / A5 / Letter) · Export Excel (ExcelJS Landscape A4, ಸಾಲು 9 ಮರುಕಳಿಕೆ, AutoFilter, SUM, ### ಇಲ್ಲ) · FY ಆರ್ಕೈವ್',
  },
  {
    moduleEn: 'IP BANK DETAILS',
    moduleKn: 'IP ಬ್ಯಾಂಕ್ ವಿವರಗಳು',
    reportEn: 'IP Bank Details Register',
    reportKn: 'IP ಬ್ಯಾಂಕ್ ವಿವರಗಳ ರಿಜಿಸ್ಟರ್',
    howEn: 'Search/filter records → click Print, Excel, or CSV on top bar.',
    howKn: 'ದಾಖಲೆಗಳನ್ನು ಹುಡುಕಿ/ಫಿಲ್ಟರ್ ಮಾಡಿ → Print, Excel ಅಥವಾ CSV ಒತ್ತಿ.',
    outputEn: 'Print Register (A4 / Legal / A5 / Letter) · Excel · CSV',
    outputKn: 'ಪ್ರಿಂಟ್ ರಿಜಿಸ್ಟರ್ (A4 / Legal / A5 / Letter) · Excel · CSV',
  },
  {
    moduleEn: 'IP BILL BOOK (2 Tabs)',
    moduleKn: 'IP ಬಿಲ್ ಪುಸ್ತಕ (2 ಟ್ಯಾಬ್)',
    reportEn: 'Pending Print Copy & Printed Book (Dedicated Menu)',
    reportKn: 'ಮುದ್ರಣ ಬಾಕಿ ಮತ್ತು ಮುದ್ರಿತ ಪುಸ್ತಕ (ಪ್ರತ್ಯೇಕ ಮೆನು)',
    howEn: 'Separate sidebar menu under Records & Reports → choose Tab 1 Pending Print Copy (Print auto-archives) or Tab 2 Printed Book (reprint anytime; delete moves back to Pending). Filter FY / All FYs & search.',
    howKn: 'Records & Reports ಅಡಿಯಲ್ಲಿ ಪ್ರತ್ಯೇಕ ಮೆನು → ಟ್ಯಾಬ್ 1 Pending Print Copy (Print ಮಾಡಿದರೆ ಸ್ವಯಂ ಆರ್ಕೈವ್) ಅಥವಾ ಟ್ಯಾಬ್ 2 Printed Book (ಮರುಮುದ್ರಣ; ಅಳಿಸಿದರೆ Pending ಗೆ ಮರಳುತ್ತದೆ).',
    outputEn: 'Kannada-header FY DC Bill Register · Print / PDF (unified ESIS letterhead + logo) · Export Excel',
    outputKn: 'ಕನ್ನಡ-ಶೀರ್ಷಿಕೆ FY DC ಬಿಲ್ ರಿಜಿಸ್ಟರ್ · Print / PDF (ಏಕರೂಪ ESIS ಲೆಟರ್‌ಹೆಡ್ + ಲೋಗೋ) · Export Excel',
  },
  {
    moduleEn: 'MIS REPORT (10 Tabs)',
    moduleKn: 'MIS ವರದಿ (10 ಟ್ಯಾಬ್‌ಗಳು)',
    reportEn: 'MIS REPORT (Year-End), Received List, Handoff Report, DC Bills, Grievance, Objections, Spectacles (5-Yr), MS Sanction (>10k), Pending & Budget, All',
    reportKn: 'MIS REPORT (ವರ್ಷಾಂತ್ಯ), Received List, Handoff Report, DC Bills, Grievance, Objections, Spectacles (5-Yr), MS Sanction (>10k), Pending & Budget, All',
    howEn: 'Choose tab → pick Date / Month / Quarter / Year (FY or Calendar) → Filter Bill Type / Slab → click Full Report PDF, Register Only, Print Year-End, or Export Excel.',
    howKn: 'ಟ್ಯಾಬ್ ಆಯ್ಕೆ → ದಿನಾಂಕ / ತಿಂಗಳು / ತ್ರೈಮಾಸಿಕ / ವರ್ಷ (FY/Calendar) → Full Report PDF, Register Only, Print Year-End ಅಥವಾ Export Excel ಒತ್ತಿ.',
    outputEn: 'Print / PDF (unified bilingual ESIS letterhead + logo) · Excel ("Year-End Summary", "Spectacles 5-Yr", "Budget Summary" + Lists)',
    outputKn: 'Print / PDF (ಏಕರೂಪ ದ್ವಿಭಾಷಾ ESIS ಲೆಟರ್‌ಹೆಡ್ + ಲೋಗೋ) · Excel ("Year-End Summary", "Spectacles 5-Yr", "Budget Summary" + ಪಟ್ಟಿಗಳು)',
  },
  {
    moduleEn: 'OFFICE BILLS — Packets',
    moduleKn: 'ಕಚೇರಿ ಬಿಲ್‌ಗಳು — ಪ್ಯಾಕೆಟ್',
    reportEn: 'Bill Print Packet (All 6 Categories)',
    reportKn: 'ಬಿಲ್ ಪ್ರಿಂಟ್ ಪ್ಯಾಕೆಟ್ (ಎಲ್ಲಾ 6 ವಿಭಾಗ)',
    howEn: 'Pick Copy Set (2 Copies default / Payment only / Office only / 3+2 legacy), Language (KN/EN/Both) & Letterhead toggle → Save & Print or Preview.',
    howKn: 'Copy Set (2 ಪ್ರತಿ ಡೀಫಾಲ್ಟ್ / ಪಾವತಿ / ಕಚೇರಿ / 3+2), ಭಾಷೆ ಮತ್ತು ಲೆಟರ್‌ಹೆಡ್ ಆಯ್ಕೆಮಾಡಿ → Save & Print.',
    outputEn: 'A4 Portrait (Attendance Landscape) · 2 labeled copies default · Optional 3+2 · Cash Receipt: NO letterhead',
    outputKn: 'A4 Portrait (ಹಾಜರಾತಿ Landscape) · 2 ಲೇಬಲ್ ಪ್ರತಿ ಡೀಫಾಲ್ಟ್ · ಐಚ್ಛಿಕ 3+2 · Cash Receipt: ಲೆಟರ್‌ಹೆಡ್ ಇಲ್ಲ',
  },
  {
    moduleEn: 'OFFICE BILLS — 5 Reports',
    moduleKn: 'ಕಚೇರಿ ವರದಿಗಳು (5)',
    reportEn: 'Main Register · Category-Wise Summary · Doctor Salary & PT · Pending Payment (UTR) · TDS e-Filing Register',
    reportKn: 'ಮುಖ್ಯ ರಿಜಿಸ್ಟರ್ · ವರ್ಗವಾರು ಸಾರಾಂಶ · ವೈದ್ಯರ ವೇತನ & PT · ಬಾಕಿ ಪಾವತಿ (UTR) · TDS ಇ-ಫೈಲಿಂಗ್',
    howEn: 'Office Bills → Office Reports tab → pick sub-tab → filter Financial Year (10 Yrs), Month, Category & Status.',
    howKn: 'Office Bills → Office Reports → ಉಪ-ಟ್ಯಾಬ್ ಆಯ್ಕೆ → FY (10 ವರ್ಷ), Month, ವರ್ಗ ಮತ್ತು ಸ್ಥಿತಿ ಫಿಲ್ಟರ್.',
    outputEn: 'Print A4 (Landscape, bilingual header) · Excel workbook',
    outputKn: 'A4 Landscape ಪ್ರಿಂಟ್ · Excel ರಫ್ತು',
  },
  {
    moduleEn: 'USERS & ROLES / TRAINING',
    moduleKn: 'ಬಳಕೆದಾರರು / ತರಬೇತಿ',
    reportEn: 'Audit Log CSV · Full JSON Backup · Training PDFs & HR PPT',
    reportKn: 'Audit Log CSV · ಪೂರ್ಣ JSON ಬ್ಯಾಕಪ್ · ತರಬೇತಿ PDF & HR PPT',
    howEn: 'USERS & ROLES → Audit Log (Export CSV) or Tools (Backup). TRAINING GUIDE → Poster PDF, Full Pack PDF, IP Poster PDF, HR PPT (.pptx).',
    howKn: 'USERS & ROLES → Audit Log (CSV) ಅಥವಾ Tools (Backup). TRAINING GUIDE → Poster PDF, Full Pack PDF, IP Poster PDF, HR PPT.',
    outputEn: 'CSV · JSON Backup · A4 PDFs · Editable PowerPoint (.pptx)',
    outputKn: 'CSV · JSON ಬ್ಯಾಕಪ್ · A4 PDF · PowerPoint (.pptx)',
  },
];

const QR_GUIDE_CARDS: Array<{
  icon: React.ComponentType<{ className?: string }>;
  titleEn: string;
  titleKn: string;
  descEn: string;
  descKn: string;
}> = [
  {
    icon: Smartphone,
    titleEn: 'Direct Live Tracking QR (?track=S.No / Ref)',
    titleKn: 'ನೇರ ಲೈವ್ ಟ್ರ್ಯಾಕ್ QR (?track=S.No / Ref)',
    descEn:
      'Both printed Application and Acknowledgement Slip QR codes open the public status portal directly via https://esid-belawadi-mr-application.ai.studio/?track=<serialNumber || referenceNo> (no JSON, no staff URL). Caption: "Scan to track live status · ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಸ್ಕ್ಯಾನ್ ಮಾಡಿ".',
    descKn:
      'ಅರ್ಜಿ ಮತ್ತು ಸ್ವೀಕೃತಿ ರಸೀದಿ ಎರಡರ QR ಕೋಡ್‌ಗಳೂ ನೇರವಾಗಿ ಸಾರ್ವಜನಿಕ ಸ್ಥಿತಿ ಪೋರ್ಟಲ್‌ಗೆ (?track=01202627 ಅಥವಾ PRE-...) ತೆರೆಯುತ್ತವೆ (JSON ಅಥವಾ ಸಿಬ್ಬಂದಿ ಲಿಂಕ್ ಇಲ್ಲ). ಶೀರ್ಷಿಕೆ: "Scan to track live status · ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಸ್ಕ್ಯಾನ್ ಮಾಡಿ".',
  },
  {
    icon: Layers,
    titleEn: 'FY Serial Numbering (01 April – 31 March)',
    titleKn: 'ಭಾರತೀಯ ಹಣಕಾಸು ವರ್ಷದ ಕ್ರಮ ಸಂಖ್ಯೆ (ಏಪ್ರಿಲ್ 1 – ಮಾರ್ಚ್ 31)',
    descEn:
      'Official serialNumber auto-generates without slash as 01202627, 02202627, …, 100202627 (01-04-2026 to 31-03-2027) and resets to 01202728 on 01-04-2027. Accepted Date (DD/MM/YYYY) is recorded automatically.',
    descKn:
      'ಅಧಿಕೃತ ಕ್ರಮ ಸಂಖ್ಯೆ ಸ್ಲ್ಯಾಶ್ ಇಲ್ಲದೆ 01202627, 02202627, …, 100202627 ಆಗಿ ರಚನೆಯಾಗಿ, 01-04-2027 ರಂದು 01202728 ರಿಂದ ಮರುಪ್ರಾರಂಭವಾಗುತ್ತದೆ. ಸ್ವೀಕರಿಸಿದ ದಿನಾಂಕ (DD/MM/YYYY) ಸ್ವಯಂ ದಾಖಲಾಗುತ್ತದೆ.',
  },
  {
    icon: QrCode,
    titleEn: 'Dual-Write Privacy-Safe Status (14 Fields) & Friendly View',
    titleKn: 'ದ್ವಿ-ಸಿಂಕ್ ಗೌಪ್ಯ ಸ್ಥಿತಿ (14 ವಿವರ) ಮತ್ತು ಸುಲಭ ನೋಟ',
    descEn:
      'Every accept/update/DC Bill saves up to 14 privacy-safe fields — including sanctioned amount (blank while pending, ₹0 / Not Approved when rejected, approved ₹ once sanctioned) — with zero phone, address, or medical details, searchable by BOTH Reference No. and Serial No. Portal shows Claimed & Sanctioned Amount (never "Pending" on rejected bills), Both / EN / ಕನ್ನಡ, Step 1–6 bar, Copy Status & Recent chips. Admin can pause/resume it live anytime.',
    descKn:
      'ಪ್ರತಿ ಸ್ವೀಕಾರ/ನವೀಕರಣ/DC ಬಿಲ್‌ನ 14 ಸುರಕ್ಷಿತ ವಿವರಗಳು (ಮಂಜೂರಾದ ಮೊತ್ತ ಸೇರಿ — ಬಾಕಿಯಿದ್ದಾಗ ಖಾಲಿ, ತಿರಸ್ಕೃತವಾದರೆ ₹0 / ಅನುಮೋದನೆಯಾಗಿಲ್ಲ, ಮಂಜೂರಾದಾಗ ₹) ಫೋನ್/ವಿಳಾಸ/ವೈದ್ಯಕೀಯ ಮಾಹಿತಿ ಇಲ್ಲದೆ Reference No. ಮತ್ತು Serial No. ಎರಡರಲ್ಲೂ ಹುಡುಕಲು ಸಿಗುತ್ತವೆ. ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಕ್ಲೈಮ್ & ಮಂಜೂರಾದ ಮೊತ್ತ, Both / EN / ಕನ್ನಡ, Step 1–6, Copy Status ಮತ್ತು Recent ಆಯ್ಕೆಗಳಿವೆ.',
  },
  {
    icon: RefreshCw,
    titleEn: 'Auto Pending Sync, Rejected Fixes & Backfill',
    titleKn: 'ಪೆಂಡಿಂಗ್ ಸ್ವಯಂ ಸಿಂಕ್, ತಿರಸ್ಕೃತ ಸರಿಪಡಿಕೆ & ಬ್ಯಾಕ್‌ಫಿಲ್',
    descEn:
      'When Online Applications loads new pending online submissions (or runs Sync Status), it automatically marks them "Submitted (Awaiting Counter)" only if missing — never overwriting accepted, rejected, returned, sanctioned, or paid statuses. Reject strips accidental "Returned:" prefixes, forwards the rejection reason, shows ₹0.00 · Not Approved with Reference No., and alerts staff if sync fails so they can retry via "Sync Status".',
    descKn:
      'Online Applications ಹೊಸ pending ಅರ್ಜಿಗಳನ್ನು ಲೋಡ್ ಮಾಡುವಾಗ (ಅಥವಾ Sync Status) ದಾಖಲೆ ಇಲ್ಲದಿದ್ದರೆ ಮಾತ್ರ "Submitted (Awaiting Counter)" ಆಗಿ ಸೇರಿಸುತ್ತದೆ — ಈಗಾಗಲೇ ಸ್ವೀಕರಿಸಿದ/ತಿರಸ್ಕರಿಸಿದ/ಪಾವತಿಸಿದ ಸ್ಥಿತಿಗಳನ್ನು ಎಂದಿಗೂ ಬದಲಿಸುವುದಿಲ್ಲ. ತಿರಸ್ಕರಿಸುವಾಗ "Returned:" ಪೂರ್ವಪದ ತೆಗೆದುಹಾಕಿ, ಕಾರಣ ತೋರಿಸುತ್ತದೆ ಮತ್ತು ಸಿಂಕ್ ವಿಫಲವಾದರೆ ಎಚ್ಚರಿಕೆ ನೀಡುತ್ತದೆ.',
  },
];

const DOS_LIST = [
  {
    en: 'Always enter the IP mobile number and verify bank account & IFSC before saving a bill.',
    kn: 'ಬಿಲ್ ಉಳಿಸುವ ಮೊದಲು IP ಮೊಬೈಲ್ ಸಂಖ್ಯೆ, ಬ್ಯಾಂಕ್ ಖಾತೆ ಮತ್ತು IFSC ಪರಿಶೀಲಿಸಿ.',
  },
  {
    en: 'Read duplicate bill warnings carefully: ledger duplicate alerts (same IP + same Amount) and Online Queue yellow "Possible Duplicate" token badges (same IP + Amount + Date). They never auto-delete or block — inspect physical originals before accepting separate bills or rejecting duplicates.',
    kn: 'ನಕಲಿ ಬಿಲ್ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಗಮನದಿಂದ ಓದಿ: ಲೆಡ್ಜರ್ ಎಚ್ಚರಿಕೆ (ಒಂದೇ IP + ಮೊತ್ತ) ಮತ್ತು Online Queue ಹಳದಿ "Possible Duplicate" ಟೋಕನ್ ಬ್ಯಾಡ್ಜ್ (ಒಂದೇ IP + ಮೊತ್ತ + ದಿನಾಂಕ). ಇವು ಸ್ವಯಂ ಅಳಿಸುವುದಿಲ್ಲ/ತಡೆಯುವುದಿಲ್ಲ — ಮೂಲ ಬಿಲ್ ಪರಿಶೀಲಿಸಿ ಮುಂದುವರೆಯಿರಿ.',
  },
  {
    en: 'Pick the next Strip Row (1–8) when printing Ack Slips to reuse one A4 sheet.',
    kn: 'ಒಂದೇ A4 ಹಾಳೆ ಮರುಬಳಕೆ ಮಾಡಲು ಮುಂದಿನ ಸಾಲು (1–8) ಆಯ್ಕೆಮಾಡಿ ಮುದ್ರಿಸಿ.',
  },
  {
    en: 'Always quote the slash-free official FY S.No (e.g. 01202627) when guiding IPs to check bill status online.',
    kn: 'ಆನ್‌ಲೈನ್ ಬಿಲ್ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ವಿಮಾದಾರರಿಗೆ ಸ್ಲ್ಯಾಶ್ ಇಲ್ಲದ ಅಧಿಕೃತ FY ಕ್ರ.ಸಂ. (ಉದಾ: 01202627) ತಿಳಿಸಿ.',
  },
  {
    en: 'Use Sync Status in Online Applications after imports, updates, or any sync-failure warning so new pending PRE-... apps become "Submitted (Awaiting Counter)" safely (without overwriting processed records) and paper S.No FY bills stay synced.',
    kn: 'ಆಮದು, ನವೀಕರಣ ಅಥವಾ ಸಿಂಕ್-ವಿಫಲ ಎಚ್ಚರಿಕೆ ಬಂದಾಗ Online Applications ನಲ್ಲಿ Sync Status ಒತ್ತಿ — ಹೊಸ pending PRE-... ಅರ್ಜಿಗಳು "Submitted (Awaiting Counter)" ಆಗುತ್ತವೆ (ಪ್ರಕ್ರಿಯೆಯಾದ ದಾಖಲೆಗಳಿಗೆ ಧಕ್ಕೆಯಾಗದೆ) ಮತ್ತು ಕಾಗದದ S.No FY ಬಿಲ್‌ಗಳು ಸಿಂಕ್ ಆಗುತ್ತವೆ.',
  },
  {
    en: 'In Payment Section, download the print-ready ExcelJS Annexure (auto-fit Landscape A4, repeating Row 9 header, AutoFilter, live SUM & ###-safe columns) as your clean soft copy alongside printed sheets.',
    kn: 'Payment Section ನಲ್ಲಿ ಮುದ್ರಣ-ಸಿದ್ಧ ExcelJS ಅನುಬಂಧ (Landscape A4, ಮರುಕಳಿಸುವ ಸಾಲು 9 ಶೀರ್ಷಿಕೆ, AutoFilter, ಲೈವ್ SUM & ###-ರಹಿತ ಅಗಲ) ಅನ್ನು ಸಾಫ್ಟ್ ಕಾಪಿಯಾಗಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ.',
  },
  {
    en: 'Check the non-blocking Documents to bring to the counter checklist (4 docs ≤ ₹1,000 / 7 docs > ₹1,000; watch amber highlights for Patient\'s Aadhaar, Study Cert > 18 yrs & Income Certificate — "Required if claiming for Father, Mother, or Spouse. If the wife is the Insured Person and submitting bills for her husband, the husband’s Income Certificate is compulsory."). Always bring: Original cash bills, ESI Hospital reference slip / prescription, and one complete Xerox copy set of all bills, slips, and required documents. Note: Handwritten bills will not be accepted. Only computerized (printed) bills are accepted. Print the Verification Handoff Sheet that auto-opens after sending a single bill or batch to clip onto the physical file.',
    kn: 'ನಿರ್ಬಂಧ-ರಹಿತ ಕೌಂಟರ್‌ಗೆ ತರಬೇಕಾದ ದಾಖಲೆಗಳು (Documents to bring to the counter) ಪಟ್ಟಿಯನ್ನು (≤ ₹1,000 = 4 / > ₹1,000 = 7; ರೋಗಿಯ ಆಧಾರ್, 18+ ವ್ಯಾಸಂಗ ಪ್ರಮಾಣಪತ್ರ & ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ — "ತಂದೆ, ತಾಯಿ ಅಥವಾ ಪತಿ/ಪತ್ನಿಯ ಬಿಲ್‌ಗಳಿಗೆ ಅಗತ್ಯ. ಪತ್ನಿ ವಿಮಾದಾರರಾಗಿದ್ದು ಪತಿಯ ಬಿಲ್‌ಗಳನ್ನು ಸಲ್ಲಿಸಿದರೆ, ಪತಿಯ ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ ಕಡ್ಡಾಯ.") ಪರಿಶೀಲಿಸಿ. ಕಡ್ಡಾಯ: ಮೂಲ ನಗದು ಬಿಲ್ಲುಗಳು, ಇಎಸ್‌ಐ ಆಸ್ಪತ್ರೆಯ ರೆಫರೆನ್ಸ್ ಸ್ಲಿಪ್ / ವೈದ್ಯಕೀಯ ಚೀಟಿ ಮತ್ತು ಎಲ್ಲಾ ಬಿಲ್ಲುಗಳು, ಚೀಟಿಗಳು ಹಾಗೂ ಅಗತ್ಯ ದಾಖಲೆಗಳ ಪೂರ್ಣ ಜೆರಾಕ್ಸ್ ಪ್ರತಿ. ಸೂಚನೆ: ಕೈಬರಹದ ಬಿಲ್ಲುಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ. ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲಿ ಮುದ್ರಿತ (ಕಂಪ್ಯೂಟರೈಸ್ಡ್) ಬಿಲ್ಲುಗಳನ್ನು ಮಾತ್ರ ಸ್ವೀಕರಿಸಲಾಗುತ್ತದೆ. VERIFIER ಗೆ ಕಳುಹಿಸಿದ ತಕ್ಷಣ ತೆರೆಯುವ Verification Handoff Sheet ಮುದ್ರಿಸಿ ಕಡತಕ್ಕೆ ಲಗತ್ತಿಸಿ.',
  },
  {
    en: 'Enter Amount Sanctioned Date & Bank UTR after bank payment to mark bills Settled.',
    kn: 'ಬ್ಯಾಂಕ್ ಪಾವತಿ ನಂತರ ಮಂಜೂರಾದ ದಿನಾಂಕ ಮತ್ತು UTR ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.',
  },
  {
    en: 'For Grievance Cell Bills, record both ESI Hospital, Mysore manual dates (Sent & Approved) before sending to VERIFICATION.',
    kn: 'ಗ್ರೀವೆನ್ಸ್ ಸೆಲ್ ಬಿಲ್‌ಗಳನ್ನು VERIFICATION ಗೆ ಕಳುಹಿಸುವ ಮೊದಲು ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಕಳುಹಿಸಿದ ಮತ್ತು ಅನುಮೋದನೆ ದಿನಾಂಕಗಳನ್ನು ದಾಖಲಿಸಿ.',
  },
  {
    en: 'For Above ₹10,000 bills, record MS, ESI Hospital, Mysore Sent Date, Return/Approved Date (or Objection Date) & Approved Amount (₹) via "MS Sanction" — Payment forwarding stays locked until MS approval is entered.',
    kn: '₹10,000 ಮೇಲ್ಪಟ್ಟ ಬಿಲ್‌ಗಳಿಗೆ "MS Sanction" ನಲ್ಲಿ ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಕಳುಹಿಸಿದ ದಿನಾಂಕ, ಅನುಮೋದನೆ/ಆಕ್ಷೇಪಣೆ ದಿನಾಂಕ ಮತ್ತು ಮಂಜೂರಾದ ಮೊತ್ತ (₹) ದಾಖಲಿಸಿ — ಅನುಮೋದನೆಯಿಲ್ಲದೆ Payment ಗೆ ಕಳುಹಿಸಲು ಆಗುವುದಿಲ್ಲ.',
  },
  {
    en: 'Enter the exact Name as per Bank Account in English only in Bill Receive (it does not auto-copy IP Name) and verify Duplicate A/C, 11-char IFSC & 9-digit MICR warnings.',
    kn: 'ಬಿಲ್ ಸ್ವೀಕರಿಸುವಾಗ ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್ ಹೆಸರನ್ನು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಮಾತ್ರ ನಮೂದಿಸಿ ಮತ್ತು Duplicate A/C, IFSC ಹಾಗೂ MICR ಎಚ್ಚರಿಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
  },
  {
    en: 'In IP Bank Details, preview records before bulk sync, use Sync Open Bills after edits, and use Print Register (A4 / Legal / A5 / Letter with safe 5 mm margins in Chrome).',
    kn: 'IP ಬ್ಯಾಂಕ್ ವಿವರಗಳಲ್ಲಿ ಬಲ್ಕ್ ಸಿಂಕ್ ಮಾಡುವ ಮೊದಲು ಪಟ್ಟಿ ಪರಿಶೀಲಿಸಿ, ಬದಲಾವಣೆ ನಂತರ Sync Open Bills ಬಳಸಿ, ಮತ್ತು A4 / Legal / A5 / Letter (ಸುರಕ್ಷಿತ 5 mm ಅಂಚು) Print Register ಬಳಸಿ.',
  },
  {
    en: 'For Spectacles claims, always enter the exact child name (for Son/Daughter) and check old paper-register date — verify the 5-Yr status in Bill Receive & MIS Spectacles (5-Yr).',
    kn: 'ಕನ್ನಡಕ (Spectacles) ಬಿಲ್‌ಗೆ ಮಕ್ಕಳ ಹೆಸರು ಮತ್ತು ಹಳೆಯ ಪೇಪರ್ ರಿಜಿಸ್ಟರ್ ದಿನಾಂಕ ಪರಿಶೀಲಿಸಿ — Bill Receive ಮತ್ತು MIS Spectacles (5-Yr) ನಲ್ಲಿ ಅರ್ಹತೆ ಖಚಿತಪಡಿಸಿ.',
  },
  {
    en: 'At financial year-end, open MIS Report → Year-wise to reconcile Opening Pending, Settled (with/missing UTR), Remaining ₹ by stage & Closing Pending — export Excel "Year-End Summary" for audit.',
    kn: 'ಆರ್ಥಿಕ ವರ್ಷಾಂತ್ಯದಲ್ಲಿ MIS Report → Year-wise ತೆರೆದು ಆರಂಭಿಕ/ಅಂತ್ಯ ಬಾಕಿ, UTR ಪರಿಶೀಲನೆ, ಮತ್ತು ಹಂತವಾರು ಬಾಕಿ ಪರಿಶೀಲಿಸಿ Excel "Year-End Summary" ಪಡೆಯಿರಿ.',
  },
  {
    en: 'Use the new Official Bilingual Manual Application Forms (Both / EN / ಕನ್ನಡ toggle, default Both, live tracking QR ?track=<Ref || S.No> or ?view=track): ≤ ₹1,000 = 2-pg A5 Landscape (Front & Back · Flip Short Edge); > ₹1,000 = 2-pg A4 (7.5mm/9mm margins, Row 10 Mobile No., 3-col Item #10, tall MO wet-ink stamp boxes, comfortable IP sign boxes, single-line truncated footers).',
    kn: 'ಹೊಸ ಅಧಿಕೃತ ದ್ವಿಭಾಷಾ ಮ್ಯಾನುಯಲ್ ಅರ್ಜಿ ಫಾರ್ಮ್ (Both / EN / ಕನ್ನಡ, ಡೀಫಾಲ್ಟ್ Both, ಲೈವ್ QR ?track=<Ref || S.No> / ?view=track): ≤ ₹1,000 = 2-ಪುಟ A5 ಲ್ಯಾಂಡ್‌ಸ್ಕೇಪ್ (ಮುಂಭಾಗ & ಹಿಂಭಾಗ · Flip Short Edge); > ₹1,000 = 2-ಪುಟ A4 (7.5mm/9mm ಅಂಚು, ಸಾಲು 10 ಮೊಬೈಲ್ ಸಂ., 3-ಕಾಲಂ #10, ಉದ್ದ MO ಮುದ್ರೆ ಬಾಕ್ಸ್, IP ಸಹಿ ಬಾಕ್ಸ್, ಒಂದೇ ಸಾಲಿನ ಫೂಟರ್).',
  },
  {
    en: 'Print all required DC Bill copies: Above ₹10,000 = 3 labeled copies (Sanction — MS, ESI Hospital, Mysore / Payment / Office); ≤ ₹10,000 = 2 labeled copies (Payment / Office).',
    kn: 'DC ಬಿಲ್ ಪ್ರತಿಗಳನ್ನು ಮುದ್ರಿಸಿ: ₹10,000 ಮೇಲೆ = 3 ಪ್ರತಿ (ಮಂಜೂರಾತಿ — ESI ಆಸ್ಪತ್ರೆ ಮೈಸೂರು / ಪಾವತಿ / ಕಚೇರಿ); ≤ ₹10,000 = 2 ಪ್ರತಿ (ಪಾವತಿ / ಕಚೇರಿ).',
  },
  {
    en: 'Press F2 (or Ctrl+K / Cmd+K) anywhere to search instantly by receiving S.No. (exact match first), IP No., Name, UTR, or Office Bill. Use ↑/↓, Enter & Esc (F5 stays Chrome refresh).',
    kn: 'ಯಾವುದೇ ಪುಟದಿಂದ F2 (ಅಥವಾ Ctrl+K) ಒತ್ತಿ ಸ್ವೀಕೃತಿ ಕ್ರ.ಸಂ., IP, ಹೆಸರು, UTR ಅಥವಾ ಕಚೇರಿ ಬಿಲ್ ತಕ್ಷಣ ಹುಡುಕಿ (F5 Chrome ರಿಫ್ರೆಶ್ ಆಗಿರುತ್ತದೆ).',
  },
  {
    en: 'In Google Chrome printing, enable "Background graphics" with Margins: "Default" (5 mm safe margins). All reports, registers & MR IP Bill Book PDF share the unified bilingual ESIS letterhead with logo, FY & address (Ack Slips, Grievance Cell Form & Doctor Cash Receipt keep their special formats). On phones, Verification queues show tap-friendly cards, inputs prevent auto-zoom, and popups support Esc to close.',
    kn: 'Google Chrome ಪ್ರಿಂಟ್ ಮಾಡುವಾಗ "Background graphics" ಆನ್ ಮಾಡಿ ಮತ್ತು Margins: "Default" (5 mm ಸುರಕ್ಷಿತ ಅಂಚು) ಇಡಿ. ಎಲ್ಲಾ ವರದಿಗಳು, ರಿಜಿಸ್ಟರ್‌ಗಳು ಮತ್ತು MR IP Bill Book PDF ಒಂದೇ ದ್ವಿಭಾಷಾ ESIS ಲೆಟರ್‌ಹೆಡ್ (ಲೋಗೋ, FY, ವಿಳಾಸ) ಬಳಸುತ್ತವೆ (Ack Slip, Grievance Cell Form & Cash Receipt ತಮ್ಮ ವಿಶೇಷ ವಿನ್ಯಾಸದಲ್ಲೇ ಇರುತ್ತವೆ).',
  },
  {
    en: 'Use "Load Full Year" (bills) and the "Year" dropdown (Payment Section → Saved / Reports) to find older records across 10 years, and clear amber incomplete-voucher highlights before printing a DC Bill.',
    kn: '10 ವರ್ಷದ ಹಳೆಯ ದಾಖಲೆಗಳನ್ನು ನೋಡಲು "Load Full Year" ಮತ್ತು Payment Section → Saved / Reports ನಲ್ಲಿನ "Year" ಆಯ್ಕೆ ಬಳಸಿ; DC ಬಿಲ್ ಪ್ರಿಂಟ್ ಮಾಡುವ ಮೊದಲು ಹಳದಿ (Amber) ಅಪೂರ್ಣ ವೋಚರ್ ಗುರುತುಗಳನ್ನು ಸರಿಪಡಿಸಿ.',
  },
  {
    en: 'In Office Bills (all 6 categories incl. Rural Doctor Salary), verify the pre-save confirmation warning, enter a unique manual Memo No., type dates compactly (e.g. 05112026 → 05-11-2026), enter KEB Period From/To dates, print default 2 labeled copies (Payment + Office; 3+2 optional; Doctor Cash Receipts have NO letterhead), and record Bank UTR via "Send / UTR".',
    kn: 'ಕಚೇರಿ ಬಿಲ್‌ಗಳಲ್ಲಿ (ಗ್ರಾಮೀಣ ವೈದ್ಯರ ವೇತನ ಸೇರಿ ಎಲ್ಲಾ 6 ವಿಭಾಗ), ಉಳಿಸುವ ಮುನ್ನ ಎಚ್ಚರಿಕೆ ಪರಿಶೀಲಿಸಿ, ಪ್ರತ್ಯೇಕ Memo No. ನಮೂದಿಸಿ, 05112026 ರೀತಿ ದಿನಾಂಕ ನಮೂದಿಸಿ (05-11-2026 ಸ್ವಯಂ ಆಗುತ್ತದೆ), KEB ಅವಧಿ ಪ್ರಾರಂಭ/ಅಂತ್ಯ ಹಾಕಿ, 2 ಲೇಬಲ್ ಪ್ರತಿ ಮುದ್ರಿಸಿ (Cash Receipt ಗೆ ಲೆಟರ್‌ಹೆಡ್ ಇರುವುದಿಲ್ಲ), ಮತ್ತು "Send / UTR" ನಲ್ಲಿ UTR ದಾಖಲಿಸಿ.',
  },
  {
    en: 'Admins: complete Step 2 Double Login (4-digit MPIN or Google re-verify — change MPIN anytime in Security), note auto-logout on app updates or 10 min idle, manage the Public Bill Status ON/OFF toggle & pre-filled EN/KN maintenance messages ("Use Default") in USERS & ROLES → Tools (quick ON/OFF toggle also on Dashboard), take periodic Full JSON Backups, check Audit Log (CSV), and reinstall Windows Chrome app once if an old icon is cached.',
    kn: 'ಆಡಳಿತಾಧಿಕಾರಿಗಳು: ಪ್ರತಿ ಲಾಗಿನ್‌ಗೂ 2ನೇ ಹಂತದ ಡಬಲ್ ಲಾಗಿನ್ (4-ಅಂಕಿ MPIN ಅಥವಾ Google — Security ನಲ್ಲಿ ಬದಲಾಯಿಸಿ) ಪೂರ್ಣಗೊಳಿಸಿ. USERS & ROLES → Tools ನಲ್ಲಿ Public Bill Status ON/OFF & ಪೂರ್ವಭರ್ತಿ EN/KN ನಿರ್ವಹಣಾ ಸಂದೇಶ ("Use Default" ಸಹಿತ) ನಿಯಂತ್ರಿಸಿ (ತ್ವರಿತ ON/OFF ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲೂ ಇದೆ). Full JSON Backup & Audit Log (CSV) ನೋಡಿ.',
  },
];

const DONTS_LIST = [
  {
    en: 'Never share your login password with another staff member.',
    kn: 'ನಿಮ್ಮ ಲಾಗಿನ್ ಪಾಸ್‌ವರ್ಡ್ ಅನ್ನು ಯಾರೊಂದಿಗೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.',
  },
  {
    en: 'Do not leave the IP mobile number blank — those bills are skipped in public QR status.',
    kn: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ಖಾಲಿ ಬಿಡಬೇಡಿ — ಅಂತಹ ಬಿಲ್‌ಗಳು ಆನ್‌ಲೈನ್ QR ಸ್ಥಿತಿಯಲ್ಲಿ ಕಾಣಿಸುವುದಿಲ್ಲ.',
  },
  {
    en: 'Never print QR codes with raw JSON or private staff ledger URLs — always use the built-in public tracking URL (?track=<S.No || Ref>).',
    kn: 'JSON ಅಥವಾ ಖಾಸಗಿ ಸಿಬ್ಬಂದಿ ಲಿಂಕ್ ಇರುವ QR ಮುದ್ರಿಸಬೇಡಿ — ಅಂತರ್ನಿರ್ಮಿತ ಸಾರ್ವಜನಿಕ ಟ್ರ್ಯಾಕ್ ಲಿಂಕ್ (?track=<S.No || Ref>) ಬಳಸಿ.',
  },
  {
    en: 'Do not create a new bill for an objected claim — correct it and re-send to VERIFICATION.',
    kn: 'ಆಕ್ಷೇಪಣೆಯಾದ ಬಿಲ್‌ಗೆ ಹೊಸ ಬಿಲ್ ಮಾಡಬೇಡಿ — ಸರಿಪಡಿಸಿ ಮತ್ತೆ VERIFICATION ಗೆ ಕಳುಹಿಸಿ.',
  },
  {
    en: 'Do not skip the ≤ ₹10,000 vs > ₹10,000 slab rule — only ≤ ₹10,000 gets the red seal, and > ₹10,000 requires 3 copies (incl. MS Sanction copy).',
    kn: '₹10,000 ಮಿತಿ ನಿಯಮ ತಪ್ಪಬೇಡಿ — ಕೆಂಪು ಮುದ್ರೆ ≤ ₹10,000 ಬಿಲ್‌ಗೆ ಮಾತ್ರ, ಹಾಗೂ > ₹10,000 ಗೆ 3 ಪ್ರತಿ (MS ಮಂಜೂರಾತಿ ಸಹಿತ) ಕಡ್ಡಾಯ.',
  },
  {
    en: 'Do not add an office letterhead header to the Doctor Salary Cash Receipt page — it is kept letterhead-free by design.',
    kn: 'ವೈದ್ಯರ ವೇತನದ Cash Receipt ಪುಟಕ್ಕೆ ಕಚೇರಿ ಲೆಟರ್‌ಹೆಡ್ ಶೀರ್ಷಿಕೆ ಸೇರಿಸಬೇಡಿ — ಅದು ಶೀರ್ಷಿಕೆ ರಹಿತವಾಗಿಯೇ ಮುದ್ರಿತವಾಗುತ್ತದೆ.',
  },
  {
    en: 'Do not press F5 expecting Bill Search — F5 refreshes Chrome. Always press F2 or Ctrl+K.',
    kn: 'ಬಿಲ್ ಹುಡುಕಲು F5 ಒತ್ತಬೇಡಿ — F5 ಕ್ರೋಮ್ ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡುತ್ತದೆ. ಯಾವಾಗಲೂ F2 ಅಥವಾ Ctrl+K ಬಳಸಿ.',
  },
  {
    en: 'Do not send a Grievance Cell Bill to VERIFICATION while ESI Hospital, Mysore approval is Pending or under Objection.',
    kn: 'ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಅನುಮೋದನೆ ಬಾಕಿ ಅಥವಾ ಆಕ್ಷೇಪಣೆಯಲ್ಲಿದ್ದಾಗ ಗ್ರೀವೆನ್ಸ್ ಸೆಲ್ ಬಿಲ್ ಅನ್ನು VERIFICATION ಗೆ ಕಳುಹಿಸಬೇಡಿ.',
  },
  {
    en: 'Do not type Kannada in bank fields or assume IP Name is always the bank account name — enter the exact English passbook name.',
    kn: 'ಬ್ಯಾಂಕ್ ವಿವರಗಳಲ್ಲಿ ಕನ್ನಡ ಟೈಪ್ ಮಾಡಬೇಡಿ — ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್‌ನಲ್ಲಿರುವ ನಿಖರ ಇಂಗ್ಲಿಷ್ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',
  },
  {
    en: 'Do not try to re-select a bill that is already in your current Annexure draft, already printed in a Payment Letter, or saved in another DC Bill — the app hides those automatically so each bill is processed only once.',
    kn: 'ಈಗಾಗಲೇ Annexure ಡ್ರಾಫ್ಟ್‌ನಲ್ಲಿರುವ, ಮುದ್ರಿತ Payment Letter ನಲ್ಲಿರುವ, ಅಥವಾ ಬೇರೆ DC ಬಿಲ್‌ನಲ್ಲಿ ಉಳಿಸಿರುವ ಬಿಲ್ ಅನ್ನು ಮತ್ತೆ ಆಯ್ಕೆ ಮಾಡಲು ಪ್ರಯತ್ನಿಸಬೇಡಿ — ಪ್ರತಿ ಬಿಲ್ ಒಮ್ಮೆ ಮಾತ್ರ ಪ್ರಕ್ರಿಯೆಯಾಗಲು ಆ್ಯಪ್ ಅವುಗಳನ್ನು ಸ್ವಯಂ ಮರೆಮಾಚುತ್ತದೆ.',
  },
  {
    en: 'Do not ignore duplicate Bill, Bill No. + Date, duplicate UTR, Payment Letter overwrite, or Public Status sync-failure warnings on Reject / Return / Re-open — retry with "Sync Status" before informing the IP.',
    kn: 'ನಕಲಿ ಬಿಲ್, ಬಿಲ್ ಸಂಖ್ಯೆ + ದಿನಾಂಕ, ನಕಲಿ UTR, Payment Letter ತಿದ್ದುಪಡಿ ಅಥವಾ ತಿರಸ್ಕರಣೆ/ಹಿಂತಿರುಗಿಸುವಿಕೆ ವೇಳೆ ಬರುವ Public Status ಸಿಂಕ್-ವಿಫಲ ಎಚ್ಚರಿಕೆಗಳನ್ನು ನಿರ್ಲಕ್ಷಿಸಬೇಡಿ — IP ಗೆ ತಿಳಿಸುವ ಮೊದಲು "Sync Status" ಮೂಲಕ ಮರುಪ್ರಯತ್ನಿಸಿ.',
  },
];

const QUIZ_ITEMS = [
  {
    qEn: 'What happens when a VERIFIER raises an Objection on a bill?',
    qKn: 'ಪರಿಶೀಲಕರು ಬಿಲ್ ಮೇಲೆ ಆಕ್ಷೇಪಣೆ ಎತ್ತಿದರೆ ಏನಾಗುತ್ತದೆ?',
    aEn: 'It returns to BILL RECEIVE so the Case Worker can correct it and re-send to the VERIFICATION tab.',
    aKn: 'ಅದು BILL RECEIVE ವಿಭಾಗಕ್ಕೆ ಹಿಂತಿರುಗುತ್ತದೆ; ಕೇಸ್ ವರ್ಕರ್ ಸರಿಪಡಿಸಿ ಮತ್ತೆ VERIFICATION ಟ್ಯಾಬ್‌ಗೆ ಕಳುಹಿಸುತ್ತಾರೆ.',
  },
  {
    qEn: 'How many pages and what features do the new Official Manual Application Forms have?',
    qKn: 'ಹೊಸ ಅಧಿಕೃತ ಮ್ಯಾನುಯಲ್ ಅರ್ಜಿ ಫಾರ್ಮ್‌ಗಳು ಎಷ್ಟು ಪುಟ ಮತ್ತು ಯಾವ ವೈಶಿಷ್ಟ್ಯಗಳನ್ನು ಹೊಂದಿವೆ?',
    aEn: 'Both slabs carry the official Belawadi bilingual header, ESIS emblem, live tracking QR (?track=<Ref || S.No>, else ?view=track) & Both / EN / ಕನ್ನಡ toggle. ≤ ₹1,000 = strictly 2-page A5 Landscape (Front & Back · Flip Short Edge); > ₹1,000 = strictly 2-page A4 (7.5mm/9mm, Row 10 Mobile No., 3-col #10, Undertaking, tall MO stamp boxes, single-line footers).',
    aKn: 'ಎರಡೂ ಫಾರ್ಮ್‌ಗಳಲ್ಲಿ ಬೆಳವಾಡಿ ದ್ವಿಭಾಷಾ ಶೀರ್ಷಿಕೆ, ESIS ಚಿಹ್ನೆ, ಲೈವ್ QR (?track=<Ref || S.No> / ?view=track) & Both / EN / ಕನ್ನಡ ಇರುತ್ತದೆ. ≤ ₹1,000 = 2-ಪುಟ A5 ಲ್ಯಾಂಡ್‌ಸ್ಕೇಪ್ (ಮುಂಭಾಗ & ಹಿಂಭಾಗ · Flip Short Edge); > ₹1,000 = 2-ಪುಟ A4 (7.5mm/9mm, ಸಾಲು 10 ಮೊಬೈಲ್ ಸಂ., 3-ಕಾಲಂ #10, ಮುಚ್ಚಳಿಕೆ, ಉದ್ದ MO ಮುದ್ರೆ ಬಾಕ್ಸ್, ಒಂದೇ ಸಾಲಿನ ಫೂಟರ್).',
  },
  {
    qEn: 'How many labeled DC Bill copies print for > ₹10,000 vs ≤ ₹10,000?',
    qKn: '₹10,000 ಮೇಲೆ ಮತ್ತು ≤ ₹10,000 ಡಿ.ಸಿ. ಬಿಲ್‌ಗಳಿಗೆ ಎಷ್ಟು ಲೇಬಲ್ ಪ್ರತಿಗಳು ಮುದ್ರಿತವಾಗುತ್ತವೆ?',
    aEn: 'Above ₹10,000 = 3 copies (Sanction — MS, ESI Hospital, Mysore / Payment / Office). ≤ ₹10,000 = 2 copies (Payment / Office), with red sanction seal.',
    aKn: '₹10,000 ಮೇಲೆ = 3 ಪ್ರತಿ (ಮಂಜೂರಾತಿ — ESI ಆಸ್ಪತ್ರೆ ಮೈಸೂರು / ಪಾವತಿ / ಕಚೇರಿ). ≤ ₹10,000 = 2 ಪ್ರತಿ (ಪಾವತಿ / ಕಚೇರಿ) ಮತ್ತು ಕೆಂಪು ಮುದ್ರೆ.',
  },
  {
    qEn: 'Which keyboard shortcut searches any bill by receiving S.No. immediately?',
    qKn: 'ಯಾವುದೇ ಪುಟದಿಂದ ಸ್ವೀಕೃತಿ ಕ್ರ.ಸಂ. ಮೂಲಕ ಬಿಲ್ ಹುಡುಕುವ ಶಾರ್ಟ್‌ಕಟ್ ಯಾವುದು?',
    aEn: 'Press F2 (or Ctrl+K / Cmd+K). F5 stays reserved for normal Chrome page refresh.',
    aKn: 'F2 (ಅಥವಾ Ctrl+K) ಒತ್ತಿ. F5 ಕ್ರೋಮ್ ಪುಟ ರಿಫ್ರೆಶ್ ಮಾಡಲು ಇರುತ್ತದೆ.',
  },
  {
    qEn: 'Where does the Net Amount (ನಿವ್ವಳ ಮೊತ್ತ) column take its value from?',
    qKn: 'ನಿವ್ವಳ ಮೊತ್ತ (NET AMOUNT) ಕಾಲಮ್ ಮೊತ್ತವನ್ನು ಎಲ್ಲಿಂದ ಪಡೆಯುತ್ತದೆ?',
    aEn: 'Automatically summed from Sanction Amt. for each claim and matched in the grand total.',
    aKn: 'ಪ್ರತಿ ಬಿಲ್‌ನ ಮಂಜೂರಾತಿ ಮೊತ್ತದಿಂದ (Sanction Amt.) ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಒಟ್ಟು ಮಾಡುತ್ತದೆ.',
  },
  {
    qEn: 'How do you avoid wasting A4 paper when printing Ack Slips?',
    qKn: 'ಸ್ವೀಕೃತಿ ರಸೀದಿ ಮುದ್ರಿಸುವಾಗ A4 ಹಾಳೆ ವ್ಯರ್ಥವಾಗದಂತೆ ಏನು ಮಾಡಬೇಕು?',
    aEn: 'Use Straight-Cut A4 Strips and pick the next Row (1–8) to reuse the same sheet.',
    aKn: 'ನೇರ-ಕಟ್ A4 ಸ್ಟ್ರಿಪ್ ಆಯ್ಕೆಮಾಡಿ ಮುಂದಿನ ಸಾಲು (1–8) ಬಳಸಿ ಅದೇ ಹಾಳೆ ಮರುಬಳಕೆ ಮಾಡಿ.',
  },
  {
    qEn: 'What does scanning the Application or Acknowledgement Slip QR code open?',
    qKn: 'ಅರ್ಜಿ ಅಥವಾ ಸ್ವೀಕೃತಿ ರಸೀದಿ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿದರೆ ಏನು ತೆರೆಯುತ್ತದೆ?',
    aEn: 'It opens the public portal Track Status popup directly via ?track=<serialNumber || referenceNo> (e.g. ?track=01202627 once accepted), showing non-sensitive live status with no JSON or staff login URL.',
    aKn: 'ಅದು ನೇರವಾಗಿ ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್‌ನ Track Status ಪುಟವನ್ನು ?track=<serialNumber || referenceNo> (ಉದಾ: ?track=01202627) ಮೂಲಕ ತೆರೆಯುತ್ತದೆ; ಯಾವುದೇ ಫೋನ್/ವಿಳಾಸ/ವೈದ್ಯಕೀಯ ಮಾಹಿತಿ ತೋರಿಸುವುದಿಲ್ಲ.',
  },
  {
    qEn: 'How are official bill serial numbers formatted and when do they reset?',
    qKn: 'ಅಧಿಕೃತ ಬಿಲ್ ಕ್ರಮ ಸಂಖ್ಯೆಯ ಸ್ವರೂಪವೇನು ಮತ್ತು ಯಾವಾಗ ಮರುಪ್ರಾರಂಭವಾಗುತ್ತದೆ?',
    aEn: 'Format is <2-digit-padded-SNo><FYstartYYYY><FYendYY> with no slash: 01202627, 02202627, …, 100202627 (01-04-2026 to 31-03-2027), resetting automatically to 01202728 on 01-04-2027.',
    aKn: 'ಸ್ಲ್ಯಾಶ್ ಇಲ್ಲದೆ <SNo><FYstartYYYY><FYendYY>: 01202627, 02202627, …, 100202627 (01-04-2026 ರಿಂದ 31-03-2027), ಮತ್ತು 01-04-2027 ರಂದು 01202728 ರಿಂದ ಸ್ವಯಂ ಮರುಪ್ರಾರಂಭವಾಗುತ್ತದೆ.',
  },
  {
    qEn: 'When can a Grievance Cell Bill be sent from Bill Receive to VERIFICATION?',
    qKn: 'ಗ್ರೀವೆನ್ಸ್ ಸೆಲ್ ಬಿಲ್ ಅನ್ನು ಯಾವಾಗ VERIFICATION ಗೆ ಕಳುಹಿಸಬಹುದು?',
    aEn: 'Only after entering the Sent to ESI Hospital, Mysore date, selecting Approved by ESI Hospital, Mysore, and entering the manual approval date.',
    aKn: 'ESI ಆಸ್ಪತ್ರೆ, ಮೈಸೂರು ಕಳುಹಿಸಿದ ದಿನಾಂಕ, ಅನುಮೋದಿತ ಸ್ಥಿತಿ ಮತ್ತು ಅನುಮೋದನೆ ದಿನಾಂಕ ನಮೂದಿಸಿದ ನಂತರವೇ.',
  },
  {
    qEn: 'What happens to bill data when Admin switches Public Portal to OFF / Paused?',
    qKn: 'ಆಡಳಿತಾಧಿಕಾರಿ Public Portal ಅನ್ನು OFF / Paused ಮಾಡಿದರೆ ಬಿಲ್ ಡೇಟಾಗೆ ಏನಾಗುತ್ತದೆ?',
    aEn: 'Nothing is deleted. The shared Public Portal setting immediately pauses public lookups via security rules, logs who changed it and when ("Last changed by <staff> on <date/time>"), and shows visitors your custom EN/KN pause message (max 300 chars) or the default maintenance notice. The staff Login page stays clean ("Official Staff Workspace · Authorised Access Only").',
    aKn: 'ಯಾವುದೇ ಡೇಟಾ ಅಳಿಸುವುದಿಲ್ಲ. ಈ ಹಂಚಿಕೆ ಸೆಟ್ಟಿಂಗ್ ತಕ್ಷಣವೇ security rules ಮೂಲಕ ಸಾರ್ವಜನಿಕ ಪರಿಶೀಲನೆಯನ್ನು ತಡೆಹಿಡಿಯುತ್ತದೆ, ಬದಲಾಯಿಸಿದ ಸಿಬ್ಬಂದಿ ಮತ್ತು ಸಮಯವನ್ನು ("Last changed by...") ತೋರಿಸುತ್ತದೆ, ಮತ್ತು ಸಂದರ್ಶಕರಿಗೆ ನಿಮ್ಮ ಐಚ್ಛಿಕ EN/KN ವಿರಾಮ ಸಂದೇಶ (ಗರಿಷ್ಠ 300 ಅಕ್ಷರ) ಅಥವಾ ಡೀಫಾಲ್ಟ್ ನಿರ್ವಹಣಾ ಸೂಚನೆ ತೋರಿಸುತ್ತದೆ. ಲಾಗಿನ್ ಪುಟ ಸ್ವಚ್ಛವಾಗಿರುತ್ತದೆ.',
  },
  {
    qEn: 'Why must "Name as per Bank Account" be entered separately in English in Bill Receive?',
    qKn: 'ಬಿಲ್ ಸ್ವೀಕರಿಸುವಾಗ "Name as per Bank Account" ಅನ್ನು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಪ್ರತ್ಯೇಕವಾಗಿ ಏಕೆ ನಮೂದಿಸಬೇಕು?',
    aEn: 'Bank accounts may differ in spelling or holder name (Kannada is not supported in bank fields). The entered English name auto-fetches directly into the Payment Annexure.',
    aKn: 'ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್ ಹೆಸರು ಅಥವಾ ಅಕ್ಷರಗಳು ವಿಭಿನ್ನವಾಗಿರಬಹುದು (ಬ್ಯಾಂಕ್ ವಿವರದಲ್ಲಿ ಕನ್ನಡ ಬೆಂಬಲಿಸುವುದಿಲ್ಲ). ಈ ಇಂಗ್ಲಿಷ್ ಹೆಸರು ನೇರವಾಗಿ ಪಾವತಿ ಅನುಬಂಧಕ್ಕೆ ಸ್ವಯಂ ಸೇರುತ್ತದೆ.',
  },
  {
    qEn: 'Where do I enter Bank UTR & Sanctioned Date after printing a Payment Annexure?',
    qKn: 'Payment Annexure ಮುದ್ರಿಸಿ ಕಳುಹಿಸಿದ ನಂತರ ಬ್ಯಾಂಕ್ UTR & ಮಂಜೂರಾದ ದಿನಾಂಕ ಎಲ್ಲಿ ನಮೂದಿಸಬೇಕು?',
    aEn: 'Right inside Payment Section → Step 4: Awaiting UTR. Pick the printed Payment Letter, use "Apply Date / UTR to All" if credited in one batch, and click Save & Mark Settled — it writes directly to the same records shown in MIS REPORT → Saved DC Bill Reports and updates the Public QR Status Tracker automatically.',
    aKn: 'Payment Section → Step 4: Awaiting UTR ನಲ್ಲಿಯೇ ನಮೂದಿಸಿ. ಮುದ್ರಿತ Payment Letter ಆಯ್ಕೆಮಾಡಿ, ಒಂದೇ ಬ್ಯಾಚ್‌ನಲ್ಲಿ ಬಂದಿದ್ದರೆ "Apply Date / UTR to All" ಬಳಸಿ Save & Mark Settled ಕ್ಲಿಕ್ ಮಾಡಿ — ಅದು MIS REPORT → Saved DC Bill Reports ಮತ್ತು Public QR Status Tracker ಎರಡನ್ನೂ ಸ್ವಯಂ ನವೀಕರಿಸುತ್ತದೆ.',
  },
  {
    qEn: 'In Office Bills, how many copies print by default and which page has no letterhead?',
    qKn: 'ಕಚೇರಿ ಬಿಲ್‌ಗಳಲ್ಲಿ ಡೀಫಾಲ್ಟ್ ಆಗಿ ಎಷ್ಟು ಪ್ರತಿಗಳು ಮುದ್ರಿತವಾಗುತ್ತವೆ ಮತ್ತು ಯಾವ ಪುಟದಲ್ಲಿ ಲೆಟರ್‌ಹೆಡ್ ಇರುವುದಿಲ್ಲ?',
    aEn: 'Default prints 2 labeled copies (Copy 1/2 Payment Copy + Copy 2/2 Office Copy) across all 6 categories; 3+2 remains optional. Both Contract & Rural Doctor Salary Cash Receipts have NO office letterhead header.',
    aKn: 'ಎಲ್ಲಾ 6 ವಿಭಾಗಗಳಲ್ಲೂ ಡೀಫಾಲ್ಟ್ 2 ಲೇಬಲ್ ಪ್ರತಿಗಳು (ಪಾವತಿ + ಕಚೇರಿ); 3+2 ಐಚ್ಛಿಕವಾಗಿರುತ್ತದೆ. ಗುತ್ತಿಗೆ & ಗ್ರಾಮೀಣ ವೈದ್ಯರ ವೇತನದ Cash Receipt ನಲ್ಲಿ ಲೆಟರ್‌ಹೆಡ್ ಇರುವುದಿಲ್ಲ.',
  },
  {
    qEn: 'How are Memo Numbers and salary deductions handled in Office Bills?',
    qKn: 'ಕಚೇರಿ ಬಿಲ್‌ಗಳಲ್ಲಿ ಜ್ಞಾಪನ ಸಂಖ್ಯೆ (Memo Number) ಮತ್ತು ವೇತನ ಕಡಿತವನ್ನು ಹೇಗೆ ನಿರ್ವಹಿಸಲಾಗುತ್ತದೆ?',
    aEn: 'Memo Number must be entered manually on every bill (duplicates in the same FY are blocked, and Copy clears it). Only ಗೈ.ಹಾ. (Absent) deducts salary, and PT ₹200 applies strictly when Gross > ₹15,000 for both Contract & Rural Doctor Salary.',
    aKn: 'ಪ್ರತಿ ಬಿಲ್‌ಗೂ ಜ್ಞಾಪನ ಸಂಖ್ಯೆಯನ್ನು ಕೈಯಿಂದ ನಮೂದಿಸಬೇಕು (ಅದೇ FY ನಕಲಿ ಸಂಖ್ಯೆಗೆ ನಿರ್ಬಂಧವಿದೆ; Copy ಮಾಡಿದಾಗ ಖಾಲಿಯಾಗುತ್ತದೆ). ಗೈ.ಹಾ. ದಿನಕ್ಕೆ ಮಾತ್ರ ವೇತನ ಕಡಿತ ಮತ್ತು Gross > ₹15,000 ಇದ್ದಾಗ ಮಾತ್ರ PT ₹200 ಕಡಿತ (ಗುತ್ತಿಗೆ & ಗ್ರಾಮೀಣ ಇಬ್ಬರಿಗೂ).',
  },
  {
    qEn: 'How do Rural Doctor Salary orders, KEB Period dates, and compact dates work?',
    qKn: 'ಗ್ರಾಮೀಣ ವೈದ್ಯರ ಆದೇಶ, KEB ಅವಧಿ ದಿನಾಂಕಗಳು ಮತ್ತು ಸಂಕ್ಷಿಪ್ತ ದಿನಾಂಕ (05112026) ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತವೆ?',
    aEn: 'Rural Doctor Salary keeps the Govt. Notification/Order blank & editable in Payee Directory (empty Ref text stays hidden on prints until filled). KEB uses Period From & To dates (e.g. 05-11-2026 to 04-12-2026 / ಅವಧಿಯ) instead of a single month. Typing 05112026 auto-formats to 05-11-2026 in ALL Office Bills date fields.',
    aKn: 'ಗ್ರಾಮೀಣ ವೈದ್ಯರ ಸರ್ಕಾರಿ ಆದೇಶವನ್ನು Payee Directory ನಲ್ಲಿ ನಂತರ ಸೇರಿಸಬಹುದು (ಖಾಲಿ ಇದ್ದಾಗ ಪ್ರಿಂಟ್‌ನಲ್ಲಿ ಉಲ್ಲೇಖ ಕಾಣಿಸುವುದಿಲ್ಲ). KEB ತಿಂಗಳ ಬದಲು ಅವಧಿ ಪ್ರಾರಂಭ–ಅಂತ್ಯ (05-11-2026 ರಿಂದ 04-12-2026) ಬಳಸುತ್ತದೆ. ಎಲ್ಲಾ Office Bills ದಿನಾಂಕ ಫೀಲ್ಡ್‌ಗಳಲ್ಲಿ 05112026 ಟೈಪ್ ಮಾಡಿದರೆ 05-11-2026 ಆಗಿ ಸ್ವಯಂ ಬದಲಾಗುತ್ತದೆ.',
  },
  {
    qEn: 'How do we handle 2 or 3 months paid together in Office Bills due to budget shortage?',
    qKn: 'ಬಜೆಟ್ ಕೊರತೆಯಿಂದ ಕಚೇರಿ ಬಿಲ್‌ಗಳಲ್ಲಿ 2–3 ತಿಂಗಳು ಒಟ್ಟಿಗೆ ಪಾವತಿಸುವಾಗ ಹೇಗೆ ದಾಖಲಿಸಬೇಕು?',
    aEn: 'Doctor Salary already supports adding 2–3+ months inside one Memo via "Add Month" (each month tracks its own attendance, PT & appears separately in the PT Register). Rent, KEB & Stationery are currently single-month entries — either create separate monthly memos with the same UTR once paid, or enter the combined amount with extra bill numbers noted in Remarks.',
    aKn: 'ವೈದ್ಯರ ವೇತನದಲ್ಲಿ "Add Month" ಮೂಲಕ ಒಂದೇ Memo ನಲ್ಲಿ 2–3+ ತಿಂಗಳು ಸೇರಿಸಬಹುದು (ಪ್ರತಿ ತಿಂಗಳ ಹಾಜರಾತಿ & PT ವರದಿ ಪ್ರತ್ಯೇಕವಾಗಿರುತ್ತದೆ). ಬಾಡಿಗೆ, KEB, ಸ್ಟೇಷನರಿ ಪ್ರಸ್ತುತ ಏಕ-ತಿಂಗಳ ನಮೂನೆ — ಪ್ರತ್ಯೇಕ Memo ಮಾಡಿ ಒಂದೇ UTR ದಾಖಲಿಸಿ, ಅಥವಾ Remarks ನಲ್ಲಿ ಇತರ ಬಿಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.',
  },
  {
    qEn: 'Where can Admins check office-wide bill edits and restore missing records from a backup?',
    qKn: 'ಆಡಳಿತಾಧಿಕಾರಿಗಳು ಎಲ್ಲಾ ಬಿಲ್ ಬದಲಾವಣೆಗಳನ್ನು ಎಲ್ಲಿ ನೋಡಬಹುದು ಮತ್ತು ಬ್ಯಾಕಪ್‌ನಿಂದ ಕಳೆದ ದಾಖಲೆಗಳನ್ನು ಹೇಗೆ ಮರುಸ್ಥಾಪಿಸಬಹುದು?',
    aEn: 'Open USERS & ROLES → Audit Log (with search, filter & CSV export) to view edits, and use Tools → Restore Backup (.json) to restore missing records safely without overwriting existing ones.',
    aKn: 'USERS & ROLES → Audit Log ನಲ್ಲಿ (ಹುಡುಕಾಟ, ಫಿಲ್ಟರ್ & CSV ರಫ್ತು ಸಹಿತ) ಬದಲಾವಣೆಗಳನ್ನು ನೋಡಿ ಮತ್ತು Tools → Restore Backup (.json) ಮೂಲಕ ಇರುವ ದಾಖಲೆಗಳಿಗೆ ಧಕ್ಕೆಯಾಗದಂತೆ ಕಳೆದ ದಾಖಲೆಗಳನ್ನು ಮರುಸ್ಥಾಪಿಸಿ.',
  },
  {
    qEn: 'What does the Public Portal show for a new pending online application vs. a rejected application?',
    qKn: 'ಹೊಸ pending ಆನ್‌ಲೈನ್ ಅರ್ಜಿ ಹಾಗೂ ತಿರಸ್ಕೃತ ಅರ್ಜಿಗೆ ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್ ಏನನ್ನು ತೋರಿಸುತ್ತದೆ?',
    aEn: 'Pending online apps automatically appear as "Submitted (Awaiting Counter)" without overwriting already processed records. Rejected apps show ₹0.00 · Not Approved (never "Pending"), the Rejection Reason, and Reference No. (plus Serial No. if assigned). If Reject/Return warns that sync failed, click "Sync Status" to retry.',
    aKn: 'Pending ಆನ್‌ಲೈನ್ ಅರ್ಜಿಗಳು "Submitted (Awaiting Counter)" ಆಗಿ ಸ್ವಯಂ ಕಾಣಿಸುತ್ತವೆ (ಈಗಾಗಲೇ ಪ್ರಕ್ರಿಯೆಯಾದ ಸ್ಥಿತಿಯನ್ನು ಬದಲಿಸದೆ). ತಿರಸ್ಕೃತ ಅರ್ಜಿಗಳು ₹0.00 · ಅನುಮೋದನೆಯಾಗಿಲ್ಲ, ತಿರಸ್ಕಾರ ಕಾರಣ & Reference No. ತೋರಿಸುತ್ತವೆ. ಸಿಂಕ್ ವಿಫಲ ಎಚ್ಚರಿಕೆ ಬಂದರೆ "Sync Status" ಒತ್ತಿ.',
  },
  {
    qEn: 'What happens with Documents to bring to the counter and the Verification Handoff Sheet?',
    qKn: 'ಕೌಂಟರ್‌ಗೆ ತರಬೇಕಾದ ದಾಖಲೆಗಳು ಪಟ್ಟಿ ಮತ್ತು Verification Handoff Sheet ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತವೆ?',
    aEn: 'Online Queue pending cards and Bill Receive show a non-blocking Documents to bring to the counter checklist (4 docs ≤ ₹1,000 / 7 docs > ₹1,000, auto-highlighting Patient\'s Aadhaar for family > ₹1,000, Study Cert for Son/Daughter > 18 yrs & Income Certificate: "Required if claiming for Father, Mother, or Spouse. If the wife is the Insured Person and submitting bills for her husband, the husband’s Income Certificate is compulsory." — kept local only, never saved online). Always bring: Original cash bills, ESI Hospital reference slip / prescription, and one complete Xerox copy set of all bills, slips, and required documents. Note: Handwritten bills will not be accepted. Only computerized (printed) bills are accepted. When you send a single bill or bulk batch to VERIFIER, the printable Verification Handoff Sheet opens automatically for manual handover with signatures.',
    aKn: 'Online Queue pending ಕಾರ್ಡ್ ಮತ್ತು Bill Receive ನಲ್ಲಿ ನಿರ್ಬಂಧ-ರಹಿತ ಕೌಂಟರ್‌ಗೆ ತರಬೇಕಾದ ದಾಖಲೆಗಳು ಪಟ್ಟಿ (≤ ₹1,000 = 4 / > ₹1,000 = 7) ಕಾಣಿಸುತ್ತದೆ — ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ: "ತಂದೆ, ತಾಯಿ ಅಥವಾ ಪತಿ/ಪತ್ನಿಯ ಬಿಲ್‌ಗಳಿಗೆ ಅಗತ್ಯ. ಪತ್ನಿ ವಿಮಾದಾರರಾಗಿದ್ದು ಪತಿಯ ಬಿಲ್‌ಗಳನ್ನು ಸಲ್ಲಿಸಿದರೆ, ಪತಿಯ ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ ಕಡ್ಡಾಯ." (ಆನ್‌ಲೈನ್‌ಗೆ ಉಳಿಯುವುದಿಲ್ಲ). ಕಡ್ಡಾಯ: ಮೂಲ ನಗದು ಬಿಲ್ಲುಗಳು, ಇಎಸ್‌ಐ ಆಸ್ಪತ್ರೆಯ ರೆಫರೆನ್ಸ್ ಸ್ಲಿಪ್ / ವೈದ್ಯಕೀಯ ಚೀಟಿ ಮತ್ತು ಎಲ್ಲಾ ಬಿಲ್ಲುಗಳು, ಚೀಟಿಗಳು ಹಾಗೂ ಅಗತ್ಯ ದಾಖಲೆಗಳ ಪೂರ್ಣ ಜೆರಾಕ್ಸ್ ಪ್ರತಿ. ಸೂಚನೆ: ಕೈಬರಹದ ಬಿಲ್ಲುಗಳನ್ನು ಸ್ವೀಕರಿಸುವುದಿಲ್ಲ. ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲಿ ಮುದ್ರಿತ (ಕಂಪ್ಯೂಟರೈಸ್ಡ್) ಬಿಲ್ಲುಗಳನ್ನು ಮಾತ್ರ ಸ್ವೀಕರಿಸಲಾಗುತ್ತದೆ. ಒಂದೇ ಅಥವಾ ಹಲವು ಬಿಲ್ VERIFIER ಗೆ ಕಳುಹಿಸಿದ ತಕ್ಷಣ ಸಹಿ ಸ್ಥಳ ಸಹಿತ ಮುದ್ರಣ-ಸಿದ್ಧ Verification Handoff Sheet ಸ್ವಯಂ ತೆರೆಯುತ್ತದೆ.',
  },
];

const IP_GUIDE_STEPS: Array<{
  step: number;
  icon: React.ComponentType<{ className?: string }>;
  titleEn: string;
  titleKn: string;
  descEn: string;
  descKn: string;
  accent: string;
}> = [
  {
    step: 1,
    icon: QrCode,
    titleEn: 'Scan the QR Code',
    titleKn: 'QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ',
    descEn: 'Open your phone camera and scan the QR printed on your Application or Ack Slip. No app download needed.',
    descKn: 'ನಿಮ್ಮ ಫೋನ್ ಕ್ಯಾಮೆರಾ ತೆರೆದು ಅರ್ಜಿ ಅಥವಾ Ack Slip ಮೇಲಿರುವ QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ. ಯಾವುದೇ ಆ್ಯಪ್ ಅಗತ್ಯವಿಲ್ಲ.',
    accent: 'border-t-teal-600 bg-teal-50/40',
  },
  {
    step: 2,
    icon: FileCheck2,
    titleEn: 'Track Status Opens Directly',
    titleKn: 'ಟ್ರ್ಯಾಕ್ ಸ್ಥಿತಿ ನೇರವಾಗಿ ತೆರೆಯುತ್ತದೆ',
    descEn: 'The public status portal opens straight to your bill via ?track=01202627 (S.No FY) or ?track=PRE-… (online Ref).',
    descKn: 'ನಿಮ್ಮ S.No FY (ಉದಾ: 01202627) ಅಥವಾ PRE-… ಉಲ್ಲೇಖ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಸಾರ್ವಜನಿಕ ಸ್ಥಿತಿ ಪುಟ ನೇರವಾಗಿ ತೆರೆಯುತ್ತದೆ.',
    accent: 'border-t-cyan-600 bg-cyan-50/40',
  },
  {
    step: 3,
    icon: Smartphone,
    titleEn: 'Pick Language & Read Next Step',
    titleKn: 'ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ ಮುಂದಿನ ಕ್ರಮ ನೋಡಿ',
    descEn: 'Switch between Both / EN / ಕನ್ನಡ anytime and read the color-coded "What to do next" banner & Step 1–6 bar.',
    descKn: 'Both / EN / ಕನ್ನಡ ಆಯ್ಕೆಮಾಡಿ ಬಣ್ಣದ ಸೂಚನಾ ಬ್ಯಾನರ್ ಹಾಗೂ ಹಂತ 1–6 ಪ್ರಗತಿ ಪಟ್ಟಿಯನ್ನು ಸುಲಭವಾಗಿ ಓದಿ.',
    accent: 'border-t-sky-600 bg-sky-50/40',
  },
  {
    step: 4,
    icon: CheckCircle2,
    titleEn: 'See Amounts, Remarks & Copy Status',
    titleKn: 'ಮೊತ್ತ, ಕಾರಣ & ಸ್ಥಿತಿ ಕಾಪಿ ಮಾಡಿ',
    descEn: 'View Claimed & Sanctioned Amount (rejected bills show ₹0.00 · Not Approved + reason, never "Pending"), accepted date, DC Bill no., Copy Status & Recent shortcuts.',
    descKn: 'ಕ್ಲೈಮ್ & ಮಂಜೂರಾದ ಮೊತ್ತ (ತಿರಸ್ಕೃತವಾಗಿದ್ದರೆ ₹0.00 · ಅನುಮೋದನೆಯಾಗಿಲ್ಲ + ಕಾರಣ), ದಿನಾಂಕ, DC ಬಿಲ್ ಸಂ., Copy Status ಮತ್ತು Recent ಶಾರ್ಟ್‌ಕಟ್ ನೋಡಿ.',
    accent: 'border-t-emerald-600 bg-emerald-50/40',
  },
];

const IP_STATUS_MEANINGS: Array<{
  en: string;
  kn: string;
  noteEn: string;
  noteKn: string;
  badgeClass: string;
  pdfBg: readonly [number, number, number];
  pdfBorder: readonly [number, number, number];
}> = [
  {
    en: 'Submitted (Awaiting Counter)',
    kn: 'ಸಲ್ಲಿಸಲಾಗಿದೆ (ಕೌಂಟರ್ ಸ್ವೀಕಾರ ಬಾಕಿ)',
    noteEn: 'Online form submitted; awaiting counter acceptance & S.No.',
    noteKn: 'ಆನ್‌ಲೈನ್ ಅರ್ಜಿ ಸಲ್ಲಿಕೆಯಾಗಿದೆ; ಕೌಂಟರ್ ಸ್ವೀಕಾರ & ಕ್ರ.ಸಂ. ಬಾಕಿ.',
    badgeClass: 'bg-slate-50 text-slate-900 border-slate-300',
    pdfBg: [248, 250, 252],
    pdfBorder: [203, 213, 225],
  },
  {
    en: 'Bill Received',
    kn: 'ಬಿಲ್ ಸ್ವೀಕರಿಸಲಾಗಿದೆ',
    noteEn: 'Your bill is accepted and Ack Slip / S.No issued.',
    noteKn: 'ನಿಮ್ಮ ಬಿಲ್ ಸ್ವೀಕರಿಸಿದ್ದು ರಸೀದಿ / ಕ್ರ.ಸಂ. ನೀಡಲಾಗಿದೆ.',
    badgeClass: 'bg-sky-50 text-sky-900 border-sky-200',
    pdfBg: [240, 249, 255],
    pdfBorder: [186, 230, 253],
  },
  {
    en: 'Under Verification',
    kn: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
    noteEn: 'Staff are checking bills & prescriptions.',
    noteKn: 'ಸಿಬ್ಬಂದಿ ಬಿಲ್ ಮತ್ತು ದಾಖಲೆ ಪರಿಶೀಲಿಸುತ್ತಿದ್ದಾರೆ.',
    badgeClass: 'bg-indigo-50 text-indigo-900 border-indigo-200',
    pdfBg: [238, 242, 255],
    pdfBorder: [199, 210, 254],
  },
  {
    en: 'Objection / Document Needed',
    kn: 'ಆಕ್ಷೇಪಣೆ / ದಾಖಲೆ ಅಗತ್ಯವಿದೆ',
    noteEn: 'Bring the missing document or correction to the counter.',
    noteKn: 'ಕೊರತೆಯಿರುವ ದಾಖಲೆಯನ್ನು ಚಿಕಿತ್ಸಾಲಯಕ್ಕೆ ತನ್ನಿ.',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    pdfBg: [255, 251, 235],
    pdfBorder: [253, 230, 138],
  },
  {
    en: 'DC Bill Prepared',
    kn: 'ಡಿಸಿ ಬಿಲ್ ಸಿದ್ಧವಾಗಿದೆ',
    noteEn: 'Sanctioned DC Bill is ready with approved amount.',
    noteKn: 'ಮಂಜೂರಾತಿ ಮೊತ್ತದೊಂದಿಗೆ ಡಿಸಿ ಬಿಲ್ ಸಿದ್ಧವಾಗಿದೆ.',
    badgeClass: 'bg-teal-50 text-teal-900 border-teal-200',
    pdfBg: [240, 253, 250],
    pdfBorder: [153, 246, 228],
  },
  {
    en: 'Sent to Payment Section',
    kn: 'ಪಾವತಿ ವಿಭಾಗಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ',
    noteEn: 'Forwarded for bank payment release.',
    noteKn: 'ಬ್ಯಾಂಕ್ ಪಾವತಿಗಾಗಿ ಕಳುಹಿಸಲಾಗಿದೆ.',
    badgeClass: 'bg-cyan-50 text-cyan-900 border-cyan-200',
    pdfBg: [236, 254, 255],
    pdfBorder: [165, 243, 252],
  },
  {
    en: 'Paid / Settled',
    kn: 'ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ',
    noteEn: 'Sanctioned amount processed to your bank account.',
    noteKn: 'ಮಂಜೂರಾದ ಮೊತ್ತವು ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಖಾತೆಗೆ ಜಮೆಯಾಗಿದೆ.',
    badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    pdfBg: [236, 253, 245],
    pdfBorder: [167, 243, 208],
  },
  {
    en: 'Rejected (Not Approved)',
    kn: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ (ಅನುಮೋದನೆಯಾಗಿಲ್ಲ)',
    noteEn: 'Shows ₹0.00 · Not Approved & Rejection Reason. Bring Reference No.',
    noteKn: '₹0.00 · ಅನುಮೋದನೆಯಾಗಿಲ್ಲ & ಕಾರಣ ತೋರಿಸುತ್ತದೆ. Ref No. ತನ್ನಿ.',
    badgeClass: 'bg-rose-50 text-rose-900 border-rose-200',
    pdfBg: [255, 241, 242],
    pdfBorder: [254, 205, 211],
  },
];

const IP_HELP_TIPS: Array<{ en: string; kn: string }> = [
  {
    en: 'Check anytime right after online submission ("Submitted — Awaiting Counter") using PRE-YYYYMMDD-XXXXXX, or use your slash-free S.No FY (e.g. 01202627) once accepted.',
    kn: 'ಆನ್‌ಲೈನ್ ಅರ್ಜಿ ಸಲ್ಲಿಸಿದ ತಕ್ಷಣ PRE-YYYYMMDD-XXXXXX ಮೂಲಕ ("Submitted — Awaiting Counter") ಅಥವಾ ಸ್ವೀಕರಿಸಿದ ನಂತರ S.No FY (01202627) ಮೂಲಕ ಪರಿಶೀಲಿಸಿ.',
  },
  {
    en: 'If your bill is Rejected, you will see Sanctioned Amount: ₹0.00 (Not Approved) and the Rejection Reason — bring your Reference No. (and Serial No., if issued) to the counter.',
    kn: 'ಬಿಲ್ ತಿರಸ್ಕೃತವಾದರೆ ಮಂಜೂರಾದ ಮೊತ್ತ ₹0.00 (ಅನುಮೋದನೆಯಾಗಿಲ್ಲ) ಮತ್ತು ತಿರಸ್ಕಾರ ಕಾರಣ ಕಾಣಿಸುತ್ತದೆ — ನಿಮ್ಮ Reference No. (ಹಾಗೂ ಇದ್ದರೆ Serial No.) ಜೊತೆ ಕೌಂಟರ್‌ಗೆ ಭೇಟಿ ನೀಡಿ.',
  },
  {
    en: 'Private & Secure: Your full name, phone number, address, bank account, and medical details are never shown publicly.',
    kn: 'ಗೌಪ್ಯ ಮತ್ತು ಸುರಕ್ಷಿತ: ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು, ಫೋನ್ ಸಂಖ್ಯೆ, ವಿಳಾಸ, ಬ್ಯಾಂಕ್ ಖಾತೆ ಮತ್ತು ವೈದ್ಯಕೀಯ ವಿವರಗಳನ್ನು ತೋರಿಸುವುದಿಲ್ಲ.',
  },
  {
    en: 'Lost your slip or status not found? Visit the dispensary counter with your IP Number to reprint your Ack Slip or sync status.',
    kn: 'ರಸೀದಿ ಕಳೆದುಹೋದರೆ ಅಥವಾ ಸ್ಥಿತಿ ಕಾಣಿಸದಿದ್ದರೆ, ನಿಮ್ಮ IP ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಚಿಕಿತ್ಸಾಲಯದ ಕೌಂಟರ್‌ಗೆ ಭೇಟಿ ನೀಡಿ.',
  },
  {
    en: 'Switch language anytime: Use Both / EN / ಕನ್ನಡ at the top of the status page; Recent chips are saved only on your phone.',
    kn: 'ಮೇಲ್ಭಾಗದಲ್ಲಿ Both / EN / ಕನ್ನಡ ಆಯ್ಕೆಮಾಡಿ; Recent ಶಾರ್ಟ್‌ಕಟ್‌ಗಳು ನಿಮ್ಮ ಫೋನ್‌ನಲ್ಲಿ ಮಾತ್ರ ಉಳಿಯುತ್ತವೆ.',
  },
];

async function loadLogoDataUrl(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 256;
        canvas.height = img.naturalHeight || 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function renderWrappedTextPng(
  text: string,
  opts: {
    widthPx: number;
    fontPx: number;
    color: string;
    bold?: boolean;
    lineHeight?: number;
    align?: 'left' | 'center';
  }
): { dataUrl: string; widthMm: number; heightMm: number } {
  const scale = 3;
  const lineH = Math.round(opts.fontPx * (opts.lineHeight ?? 1.32));
  const font = `${opts.bold ? '700' : '500'} ${opts.fontPx}px "Noto Sans Kannada", "Nirmala UI", system-ui, sans-serif`;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;
  mctx.font = font;

  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (mctx.measureText(test).width > opts.widthPx && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(opts.widthPx * scale));
  canvas.height = Math.max(1, Math.ceil((lines.length * lineH + 4) * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.font = font;
  ctx.fillStyle = opts.color;
  ctx.textBaseline = 'top';
  ctx.textAlign = opts.align === 'center' ? 'center' : 'left';

  lines.forEach((line, idx) => {
    const x = opts.align === 'center' ? opts.widthPx / 2 : 0;
    ctx.fillText(line, x, idx * lineH + 2);
  });

  // 1mm ~= 3.7795px at 96dpi
  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthMm: opts.widthPx / 3.7795,
    heightMm: (lines.length * lineH + 4) / 3.7795,
  };
}

export const TrainingGuideView: React.FC = () => {
  const { uiLang } = useNudi();
  const [guideTab, setGuideTab] = useState<GuideTab>('staff');
  const [displayLang, setDisplayLang] = useState<DisplayLang>(uiLang);
  const [showQuizAnswers, setShowQuizAnswers] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingPackPdf, setDownloadingPackPdf] = useState(false);
  const [downloadingIpPdf, setDownloadingIpPdf] = useState(false);
  const [printNotice, setPrintNotice] = useState<PrintMode | null>(null);

  useEffect(() => {
    setDisplayLang(uiLang);
  }, [uiLang]);

  const showEn = displayLang === 'both' || displayLang === 'en';
  const showKn = displayLang === 'both' || displayLang === 'kn';

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove(
        'printing-a4-training',
        'printing-training-poster',
        'printing-training-full',
        'printing-training-ip'
      );
      document.getElementById('training-print-page-style')?.remove();
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const handlePrint = (mode: PrintMode) => {
    const styleId = 'training-print-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildPrintPageStyle(
      'a4',
      mode === 'poster' ? 'landscape' : 'portrait',
      mode === 'poster' ? '7mm 8mm' : '8mm 10mm',
      7,
      'none'
    );

    document.body.classList.remove(
      'printing-a4-training',
      'printing-training-poster',
      'printing-training-full',
      'printing-training-ip'
    );
    const modeClass =
      mode === 'poster'
        ? 'printing-training-poster'
        : mode === 'ip_guide'
          ? 'printing-training-ip'
          : 'printing-training-full';
    document.body.classList.add('printing-a4-training', modeClass);

    setPrintNotice(mode);
    const guideFileLabel =
      mode === 'poster'
        ? 'ESIS-Training-Workflow-Poster'
        : mode === 'ip_guide'
          ? 'ESIS-IP-Bill-Status-Guide'
          : 'ESIS-Training-Full-Pack';
    const restoreTitle = setTempPrintTitle(guideFileLabel);
    attachSafePrintCleanup(() => {
      restoreTitle();
      document.body.classList.remove(
        'printing-a4-training',
        'printing-training-poster',
        'printing-training-full',
        'printing-training-ip'
      );
      document.getElementById('dynamic-print-page-size')?.remove();
    });
    try {
      window.print();
    } catch {
      restoreTitle();
      // Preview iframe or WebView blocked window.print() — notice offers direct PDF download
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const drawWorkflowPageOnDoc = (doc: any, logoUrl: string | null) => {
    const pageW = 297;
    const pageH = 210;
    const marginX = 10;
    const usableW = pageW - marginX * 2; // 277mm

    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageW, pageH, 'F');

    if (logoUrl) {
      doc.addImage(logoUrl, 'PNG', marginX, 8, 16, 16);
    }
    const titleX = logoUrl ? marginX + 20 : marginX;
    let hy = 8.5;
    if (showKn) {
      const knHdr = renderWrappedTextPng(
        `${KANNADA_OFFICE_INFO.title} · ${KANNADA_OFFICE_INFO.dispensary}`,
        { widthPx: 820, fontPx: 16, color: '#115e59', bold: true }
      );
      doc.addImage(knHdr.dataUrl, 'PNG', titleX, hy, knHdr.widthMm, knHdr.heightMm);
      hy += knHdr.heightMm + 0.5;
    }
    if (showEn) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${OFFICE_INFO.title} · ${OFFICE_INFO.dispensary}`, titleX, hy + 3.5);
      hy += 5.2;
    }
    const subText =
      showEn && showKn
        ? 'INSURED PERSON (IP) MR LEDGER — Staff Training Workflow  |  ಸಿಬ್ಬಂದಿ ತರಬೇತಿ ಕಾರ್ಯವಿಧಾನ ಮಾರ್ಗದರ್ಶಿ'
        : showEn
          ? 'INSURED PERSON (IP) MR LEDGER — Staff Training Workflow'
          : 'ಸಿಬ್ಬಂದಿ ತರಬೇತಿ ಕಾರ್ಯವಿಧಾನ ಮಾರ್ಗದರ್ಶಿ';
    const subPng = renderWrappedTextPng(subText, {
      widthPx: 850,
      fontPx: 11.5,
      color: '#475569',
    });
    doc.addImage(subPng.dataUrl, 'PNG', titleX, hy, subPng.widthMm, subPng.heightMm);

    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(0.7);
    doc.line(marginX, 27, pageW - marginX, 27);

    const drawCardRow = (items: FlowStep[], startY: number, cardH: number) => {
      const gap = 7;
      const cardW = (usableW - gap * 3) / 4;
      const textWidthPx = Math.round((cardW - 6) * 3.7795);

      items.forEach((item, idx) => {
        const x = marginX + idx * (cardW + gap);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.35);
        doc.roundedRect(x, startY, cardW, cardH, 2.5, 2.5, 'FD');

        doc.setFillColor(15, 118, 110);
        doc.rect(x, startY, cardW, 2.2, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(15, 118, 110);
        doc.text(`STEP ${item.step}`, x + 3, startY + 7);

        let cy = startY + 9.2;
        if (showEn) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(15, 23, 42);
          doc.text(`${item.step}. ${item.enTitle}`, x + 3, cy + 3.2);
          cy += 4.8;
        }
        if (showKn) {
          const knTitlePng = renderWrappedTextPng(item.knTitle, {
            widthPx: textWidthPx,
            fontPx: 12.5,
            color: '#115e59',
            bold: true,
          });
          doc.addImage(knTitlePng.dataUrl, 'PNG', x + 3, cy, knTitlePng.widthMm, knTitlePng.heightMm);
          cy += knTitlePng.heightMm + 1.2;
        }
        if (showEn) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.6);
          doc.setTextColor(51, 65, 85);
          const wrapped = doc.splitTextToSize(item.enDesc, cardW - 6);
          doc.text(wrapped, x + 3, cy + 2.6);
          cy += wrapped.length * 3.3 + 1.5;
        }
        if (showKn) {
          const knDescPng = renderWrappedTextPng(item.knDesc, {
            widthPx: textWidthPx,
            fontPx: 10.2,
            color: '#475569',
            lineHeight: 1.35,
          });
          const maxH = Math.max(4, startY + cardH - 9 - cy);
          doc.addImage(knDescPng.dataUrl, 'PNG', x + 3, cy, knDescPng.widthMm, Math.min(knDescPng.heightMm, maxH));
        }

        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);
        doc.line(x + 3, startY + cardH - 7, x + cardW - 3, startY + cardH - 7);
        const roleText =
          showEn && showKn
            ? `${item.roleEn} · ${item.roleKn}`
            : showEn
              ? item.roleEn
              : item.roleKn;
        const rolePng = renderWrappedTextPng(roleText, {
          widthPx: textWidthPx,
          fontPx: 9.5,
          color: '#475569',
          bold: true,
        });
        doc.addImage(
          rolePng.dataUrl,
          'PNG',
          x + 3,
          startY + cardH - 5.8,
          rolePng.widthMm,
          Math.min(rolePng.heightMm, 4.8)
        );

        if (idx < items.length - 1) {
          const ax1 = x + cardW + 1.2;
          const ax2 = x + cardW + gap - 1.2;
          const ay = startY + cardH / 2;
          doc.setDrawColor(15, 118, 110);
          doc.setLineWidth(0.6);
          doc.line(ax1, ay, ax2, ay);
          doc.line(ax2 - 1.6, ay - 1.4, ax2, ay);
          doc.line(ax2 - 1.6, ay + 1.4, ax2, ay);
        }
      });
    };

    drawCardRow(FLOW_ROW_1, 33, 62);

    const midY = 103.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(marginX, midY, pageW - marginX, midY);
    const pillW = showEn && showKn ? 118 : 78;
    doc.setFillColor(15, 118, 110);
    doc.roundedRect((pageW - pillW) / 2, midY - 4, pillW, 8, 4, 4, 'F');
    const divLabel =
      showEn && showKn
        ? 'PROCEED TO VERIFICATION  ·  ಪರಿಶೀಲನಾ ಹಂತಕ್ಕೆ ಮುಂದುವರೆಯಿರಿ'
        : showEn
          ? 'PROCEED TO VERIFICATION'
          : 'ಪರಿಶೀಲನಾ ಹಂತಕ್ಕೆ ಮುಂದುವರೆಯಿರಿ';
    const divPng = renderWrappedTextPng(divLabel, {
      widthPx: Math.round((pillW - 6) * 3.7795),
      fontPx: 10.5,
      color: '#ffffff',
      bold: true,
      align: 'center',
    });
    doc.addImage(divPng.dataUrl, 'PNG', (pageW - divPng.widthMm) / 2, midY - divPng.heightMm / 2, divPng.widthMm, divPng.heightMm);

    drawCardRow(FLOW_ROW_2, 112, 62);

    const callY = 179;
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(252, 211, 77);
    doc.setLineWidth(0.4);
    doc.roundedRect(marginX, callY, usableW, 14, 2, 2, 'FD');
    const objText =
      showEn && showKn
        ? 'Objection Loop: Issue found at Step 5 -> Raise Objection -> Returns to Step 2 (BILL RECEIVE) -> Correct & Re-send.  |  ಆಕ್ಷೇಪಣೆ ಪ್ರಕ್ರಿಯೆ: ಹಂತ 5 -> ಆಕ್ಷೇಪಣೆ -> ಹಂತ 2 ಕ್ಕೆ ಹಿಂತಿರುಗಿ -> ಸರಿಪಡಿಸಿ ಮತ್ತೆ ಕಳುಹಿಸಿ.'
        : showEn
          ? 'Objection Loop: If an issue is found at Step 5 (VERIFICATION), raise an Objection -> Returns to Step 2 (BILL RECEIVE) -> Fix details & Re-send to Step 5. Do not enter a duplicate bill.'
          : 'ಆಕ್ಷೇಪಣೆ ಪ್ರಕ್ರಿಯೆ: ಹಂತ 5 ರಲ್ಲಿ ತೊಂದರೆ ಕಂಡುಬಂದರೆ ಆಕ್ಷೇಪಣೆ ಎತ್ತಿ -> ಬಿಲ್ ಹಂತ 2 (ಬಿಲ್ ಸ್ವೀಕರಿಸಿ) ಗೆ ಹಿಂತಿರುಗುತ್ತದೆ -> ಸರಿಪಡಿಸಿ ಮತ್ತೆ ಹಂತ 5 ಕ್ಕೆ ಕಳುಹಿಸಿ.';
    const objPng = renderWrappedTextPng(objText, {
      widthPx: Math.round((usableW - 8) * 3.7795),
      fontPx: 10.5,
      color: '#78350f',
      bold: true,
      align: 'center',
    });
    doc.addImage(objPng.dataUrl, 'PNG', marginX + 4, callY + (14 - objPng.heightMm) / 2, objPng.widthMm, Math.min(objPng.heightMm, 11.5));

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    doc.text('Roles: Admin • Case Worker • VERIFIER (VERIFICATION Tab) • MIS  |  Quick Search: F2 / Ctrl+K (F5 = Refresh)', marginX, 201);
    doc.text('DC Bill: >10k = 3 Copies, <=10k = 2 Copies + Red Seal  |  Office Bills: 2 Copies Default', pageW - marginX, 201, { align: 'right' });
  };

  const handleDownloadPosterPdf = async () => {
    setDownloadingPdf(true);
    try {
      const [{ jsPDF }, logoUrl] = await Promise.all([
        import('jspdf'),
        loadLogoDataUrl(OFFICE_INFO.logoPath),
      ]);
      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      });
      drawWorkflowPageOnDoc(doc, logoUrl);
      doc.save('ESIS_Training_Workflow_Poster.pdf');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDownloadFullPackPdf = async () => {
    setDownloadingPackPdf(true);
    try {
      const [{ jsPDF }, logoUrl, posterUrl] = await Promise.all([
        import('jspdf'),
        loadLogoDataUrl(OFFICE_INFO.logoPath),
        loadLogoDataUrl(trainingPosterImg),
      ]);

      // Page 1: Landscape Workflow Poster
      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      });
      drawWorkflowPageOnDoc(doc, logoUrl);

      // Page 2: Portrait Role Checklist + Visual Quick-Reference Poster
      doc.addPage('a4', 'portrait');
      const marginX = 12;
      const pageW = 210;
      const usableW = pageW - marginX * 2;
      const drawTitle = (en: string, kn: string, y: number) => {
        const text = showEn && showKn ? `${en}  ·  ${kn}` : showEn ? en : kn;
        const png = renderWrappedTextPng(text, {
          widthPx: Math.round(usableW * 3.7795),
          fontPx: 16,
          color: '#0f172a',
          bold: true,
        });
        doc.addImage(png.dataUrl, 'PNG', marginX, y, png.widthMm, png.heightMm);
        const ny = y + png.heightMm + 1.5;
        doc.setDrawColor(15, 118, 110);
        doc.setLineWidth(0.5);
        doc.line(marginX, ny, pageW - marginX, ny);
        return ny + 4;
      };

      let py = drawTitle('Role-by-Role Staff Checklist', 'ಪಾತ್ರವಾರು ಸಿಬ್ಬಂದಿ ಜವಾಬ್ದಾರಿಗಳು', 12);
      const colGap = 5;
      const cardW = (usableW - colGap) / 2;
      const textPx = Math.round((cardW - 6) * 3.7795);
      ROLE_CARDS.forEach((card, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = marginX + col * (cardW + colGap);
        const y = py + row * 48;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.3);
        doc.roundedRect(x, y, cardW, 44, 2, 2, 'FD');
        doc.setFillColor(15, 118, 110);
        doc.rect(x, y, 1.8, 44, 'F');
        const hdr = showEn && showKn ? `${card.roleEn} / ${card.roleKn}` : showEn ? card.roleEn : card.roleKn;
        const hdrPng = renderWrappedTextPng(hdr, { widthPx: textPx, fontPx: 11.5, color: '#0f172a', bold: true });
        doc.addImage(hdrPng.dataUrl, 'PNG', x + 3.5, y + 2.5, hdrPng.widthMm, hdrPng.heightMm);
        let iy = y + 3.5 + hdrPng.heightMm + 1.5;
        card.items.forEach((it) => {
          const line = showEn && showKn ? `• ${it.en}\n  ${it.kn}` : showEn ? `• ${it.en}` : `• ${it.kn}`;
          const parts = line.split('\n');
          parts.forEach((p, pIdx) => {
            const pPng = renderWrappedTextPng(p, {
              widthPx: textPx,
              fontPx: pIdx === 0 ? 9.5 : 9,
              color: pIdx === 0 ? '#1e293b' : '#475569',
            });
            if (iy + pPng.heightMm < y + 42) {
              doc.addImage(pPng.dataUrl, 'PNG', x + 3.5, iy, pPng.widthMm, pPng.heightMm);
              iy += pPng.heightMm + 0.8;
            }
          });
          iy += 1.2;
        });
      });

      if (posterUrl) {
        const imgY = py + 102;
        const imgH = (usableW * 9) / 16;
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.3);
        doc.rect(marginX, imgY, usableW, imgH);
        doc.addImage(posterUrl, 'PNG', marginX + 1, imgY + 1, usableW - 2, imgH - 2);
      }

      // Page 3: Updated DC Bill Format & Straight-Cut A4 Slips
      doc.addPage('a4', 'portrait');
      py = drawTitle(
        'Updated DC Bill Format & A4 Receipt Slips',
        'ಡಿ.ಸಿ. ಬಿಲ್ ಸ್ವರೂಪ ಮತ್ತು A4 ಸ್ವೀಕೃತಿ ರಸೀದಿ',
        12
      );
      const cols = [
        ['1', 'Sl. No.', 'ಕ್ರ.ಸಂ.'],
        ['2', 'Rec. Sl. & Date', 'ಸ್ವೀಕೃತಿ'],
        ['3', 'IP No. & Name', 'ವಿಮಾ ಸಂ.'],
        ['4', 'Patient & Rel.', 'ರೋಗಿ'],
        ['5', 'Claim Amt.', 'ಕ್ಲೈಮ್'],
        ['6', 'Bill No. & Date', 'ಬಿಲ್ ಸಂ.'],
        ['7', 'Bill Type', 'ಬಿಲ್ ವಿಧ'],
        ['8', 'Sanction Amt.', 'ಮಂಜೂರಾತಿ'],
        ['9', 'NET AMOUNT', 'ನಿವ್ವಳ ಮೊತ್ತ'],
      ];
      const cw = usableW / cols.length;
      cols.forEach(([n, en, kn], i) => {
        const x = marginX + i * cw;
        doc.setFillColor(n === '7' ? 255 : n === '9' ? 240 : 241, n === '7' ? 251 : n === '9' ? 253 : 245, n === '7' ? 235 : n === '9' ? 250 : 249);
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.25);
        doc.rect(x, py, cw, 18, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);
        doc.text(`(${n})`, x + cw / 2, py + 4, { align: 'center' });
        const knPng = renderWrappedTextPng(kn, {
          widthPx: Math.round((cw - 1.5) * 3.7795),
          fontPx: 8.5,
          color: '#0f172a',
          bold: true,
          align: 'center',
        });
        doc.addImage(knPng.dataUrl, 'PNG', x + 0.75, py + 5.5, knPng.widthMm, Math.min(knPng.heightMm, 6.5));
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.text(en, x + cw / 2, py + 15.5, { align: 'center' });
      });
      py += 24;

      const slabNotes: Array<{
        title: string;
        body: string;
        bg: readonly [number, number, number];
        border: readonly [number, number, number];
      }> = [
        {
          title: 'Rs. 10,000 & Below Slab — 2 Labeled Copies',
          body: 'Prints red Sanction Stamp Seal + 2 copies automatically: Copy 1/2 Payment Copy & Copy 2/2 Office Copy. Reprint any single copy from Preview.',
          bg: [254, 242, 242],
          border: [220, 38, 38],
        },
        {
          title: 'Above Rs. 10,000 Slab — 3 Labeled Copies',
          body: 'Same 9-column table (no red seal). Prints 3 copies: Copy 1/3 Sanction Copy (MS, ESI Hospital, Mysore), Copy 2/3 Payment Copy & Copy 3/3 Office Copy.',
          bg: [248, 250, 252],
          border: [71, 85, 105],
        },
      ];
      slabNotes.forEach(({ title, body, bg, border }, i) => {
        const x = marginX + i * (cardW + colGap);
        doc.setFillColor(bg[0], bg[1], bg[2]);
        doc.setDrawColor(border[0], border[1], border[2]);
        doc.roundedRect(x, py, cardW, 20, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        doc.text(title, x + 3, py + 6);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.text(doc.splitTextToSize(body, cardW - 6), x + 3, py + 11.5);
      });
      py += 29;

      py = drawTitle('Straight-Cut A4 Reusable Acknowledgement Slips', 'ನೇರ-ಕಟ್ A4 ಮರುಬಳಕೆ ಸ್ವೀಕೃತಿ ರಸೀದಿ', py);
      const modes = [
        ['Straight Strip (1)', 'Prints 1 clean 190x32 mm slip across A4 width. Make 1 straight cut and reuse Rows 2-8.'],
        ['IP + Office (2)', 'Prints both IP Copy & Office Copy side-by-side in a single straight cut.'],
        ['Full Sheet (8)', 'Prints 8 slips filling one full A4 sheet for busy days or batch printing.'],
      ];
      const mW = (usableW - 6) / 3;
      modes.forEach(([title, desc], i) => {
        const x = marginX + i * (mW + 3);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(x, py, mW, 26, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 118, 110);
        doc.text(title, x + 3, py + 6.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.6);
        doc.setTextColor(51, 65, 85);
        doc.text(doc.splitTextToSize(desc, mW - 6), x + 3, py + 12);
      });

      py += 34;

      py = drawTitle(
        'FY Serials (01202627), Direct ?track= QR & Public Status Sync',
        'FY ಕ್ರಮ ಸಂಖ್ಯೆ (01202627), ನೇರ ?track= QR ಮತ್ತು ಸಾರ್ವಜನಿಕ ಸ್ಥಿತಿ ಸಿಂಕ್',
        py
      );
      QR_GUIDE_CARDS.forEach((card, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = marginX + col * (cardW + colGap);
        const y = py + row * 47;
        doc.setFillColor(240, 253, 250);
        doc.setDrawColor(153, 246, 228);
        doc.setLineWidth(0.3);
        doc.roundedRect(x, y, cardW, 43, 2, 2, 'FD');
        doc.setFillColor(15, 118, 110);
        doc.rect(x, y, 1.8, 43, 'F');
        const qHdr = showEn && showKn ? `${card.titleEn} / ${card.titleKn}` : showEn ? card.titleEn : card.titleKn;
        const qHdrPng = renderWrappedTextPng(qHdr, { widthPx: textPx, fontPx: 10.5, color: '#0f172a', bold: true });
        doc.addImage(qHdrPng.dataUrl, 'PNG', x + 3.5, y + 2.5, qHdrPng.widthMm, Math.min(qHdrPng.heightMm, 9.5));
        let iy = y + 3.5 + Math.min(qHdrPng.heightMm, 9.5) + 1.2;
        if (showEn) {
          const enPng = renderWrappedTextPng(card.descEn, { widthPx: textPx, fontPx: 8.6, color: '#1e293b', lineHeight: 1.32 });
          doc.addImage(enPng.dataUrl, 'PNG', x + 3.5, iy, enPng.widthMm, Math.min(enPng.heightMm, 15));
          iy += Math.min(enPng.heightMm, 15) + 1.2;
        }
        if (showKn && iy < y + 40) {
          const knPng = renderWrappedTextPng(card.descKn, { widthPx: textPx, fontPx: 8.5, color: '#115e59', lineHeight: 1.32 });
          doc.addImage(knPng.dataUrl, 'PNG', x + 3.5, iy, knPng.widthMm, Math.min(knPng.heightMm, y + 41 - iy));
        }
      });
      py += 98;
      doc.setFillColor(15, 118, 110);
      doc.roundedRect(marginX, py, usableW, 15, 2, 2, 'F');
      const portalBanner = renderWrappedTextPng(
        'Public Status Portal Title: Insured Person (IP) Medical Reimbursement Bill Status  |  ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ',
        {
          widthPx: Math.round((usableW - 8) * 3.7795),
          fontPx: 9.8,
          color: '#ffffff',
          bold: true,
          align: 'center',
        }
      );
      doc.addImage(portalBanner.dataUrl, 'PNG', marginX + 4, py + (15 - Math.min(portalBanner.heightMm, 12)) / 2, portalBanner.widthMm, Math.min(portalBanner.heightMm, 12));

      // Page 4+: Complete Paginated DO's, DON'Ts & Staff Quick Quiz (nothing clipped or dropped)
      doc.addPage('a4', 'portrait');
      py = drawTitle("DO's — Best Practices", 'ಮಾಡಬೇಕಾದ್ದು', 12);
      const drawFlowList = (
        items: Array<{ en: string; kn: string }>,
        bullet: string,
        fill: readonly [number, number, number],
        border: readonly [number, number, number]
      ) => {
        items.forEach((it) => {
          const txt =
            showEn && showKn ? `${bullet} ${it.en}\n   ${it.kn}` : showEn ? `${bullet} ${it.en}` : `${bullet} ${it.kn}`;
          const lines = txt.split('\n');
          const rendered = lines.map((line, li) =>
            renderWrappedTextPng(line, {
              widthPx: Math.round((usableW - 7) * 3.7795),
              fontPx: li === 0 ? 8.3 : 7.9,
              color: li === 0 ? '#0f172a' : '#475569',
              lineHeight: 1.25,
            })
          );
          const blockH = rendered.reduce((sum, r) => sum + r.heightMm + 0.6, 0) + 2.8;
          if (py + blockH > 285) {
            doc.addPage('a4', 'portrait');
            py = 14;
          }
          doc.setFillColor(fill[0], fill[1], fill[2]);
          doc.setDrawColor(border[0], border[1], border[2]);
          doc.setLineWidth(0.2);
          doc.roundedRect(marginX, py, usableW, blockH, 1.5, 1.5, 'FD');
          let ly = py + 1.5;
          rendered.forEach((r) => {
            doc.addImage(r.dataUrl, 'PNG', marginX + 3.5, ly, r.widthMm, r.heightMm);
            ly += r.heightMm + 0.6;
          });
          py += blockH + 1.6;
        });
      };
      drawFlowList(DOS_LIST, '✓', [236, 253, 245], [167, 243, 208]);

      py += 4;
      if (py > 250) {
        doc.addPage('a4', 'portrait');
        py = 14;
      }
      py = drawTitle("DON'Ts — Avoid These", 'ಮಾಡಬಾರದ್ದು', py);
      drawFlowList(DONTS_LIST, '✕', [254, 242, 242], [254, 202, 202]);

      doc.addPage('a4', 'portrait');
      py = drawTitle('Staff Training Quick Quiz', 'ಸಿಬ್ಬಂದಿ ಅಭ್ಯಾಸ ಪ್ರಶ್ನೆಗಳು', 12);
      QUIZ_ITEMS.forEach((q, i) => {
        const blocks: Array<{ text: string; bold?: boolean; color: string; size: number }> = [];
        if (showEn) blocks.push({ text: `Q${i + 1}. ${q.qEn}`, bold: true, color: '#0f172a', size: 8.6 });
        if (showKn) blocks.push({ text: `${showEn ? '   ' : `Q${i + 1}. `}${q.qKn}`, bold: !showEn, color: '#0f766e', size: 8.2 });
        if (showQuizAnswers) {
          if (showEn) blocks.push({ text: `Ans: ${q.aEn}`, color: '#065f46', size: 8.0 });
          if (showKn) blocks.push({ text: `${showEn ? '   ' : 'ಉತ್ತರ: '}${q.aKn}`, color: '#334155', size: 7.8 });
        }
        const rendered = blocks.map((b) =>
          renderWrappedTextPng(b.text, {
            widthPx: Math.round((usableW - 7) * 3.7795),
            fontPx: b.size,
            color: b.color,
            bold: b.bold,
            lineHeight: 1.25,
          })
        );
        const blockH = rendered.reduce((s, r) => s + r.heightMm + 0.6, 0) + 3.2;
        if (py + blockH > 285) {
          doc.addPage('a4', 'portrait');
          py = 14;
        }
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.25);
        doc.roundedRect(marginX, py, usableW, blockH, 1.5, 1.5, 'FD');
        let qy = py + 1.6;
        rendered.forEach((r) => {
          doc.addImage(r.dataUrl, 'PNG', marginX + 3.5, qy, r.widthMm, r.heightMm);
          qy += r.heightMm + 0.6;
        });
        py += blockH + 2;
      });

      // Next Page(s): Deep-Dive Cards (EN + KN both rendered cleanly when EN+KN selected)
      doc.addPage('a4', 'portrait');
      py = drawTitle('Complete Workflow Deep-Dive (MIS, Manual Forms, DC Copies, F2, Office Bills)', 'ಸಂಪೂರ್ಣ ಕಾರ್ಯವಿಧಾನ ವಿವರ', 12);
      for (const card of MIS_DEEP_DIVE_CARDS) {
        const renderedPts = card.points.map((pt) => {
          const enPng = showEn
            ? renderWrappedTextPng(`• ${pt.en}`, {
                widthPx: Math.round((usableW - 7) * 3.7795),
                fontPx: 7.6,
                color: '#0f172a',
                lineHeight: 1.24,
              })
            : null;
          const knPng = showKn
            ? renderWrappedTextPng(`${showEn ? '  ' : '• '}${pt.kn}`, {
                widthPx: Math.round((usableW - 7) * 3.7795),
                fontPx: 7.3,
                color: '#475569',
                lineHeight: 1.24,
              })
            : null;
          return { enPng, knPng };
        });
        const cardTitle = showEn && showKn ? `${card.badge} — ${card.titleEn} · ${card.titleKn}` : showEn ? `${card.badge} — ${card.titleEn}` : `${card.badge} — ${card.titleKn}`;
        const titlePng = renderWrappedTextPng(cardTitle, {
          widthPx: Math.round((usableW - 7) * 3.7795),
          fontPx: 8.6,
          color: '#1e3a8a',
          bold: true,
        });
        const totalH =
          titlePng.heightMm +
          3 +
          renderedPts.reduce(
            (sum, p) => sum + (p.enPng ? p.enPng.heightMm + 0.5 : 0) + (p.knPng ? p.knPng.heightMm + 0.8 : 0.4),
            0
          ) +
          3.5;
        if (py + Math.min(totalH, 45) > 282) {
          doc.addPage('a4', 'portrait');
          py = 14;
        }
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.25);
        doc.roundedRect(marginX, py, usableW, Math.min(totalH, 285 - py), 2, 2, 'FD');
        let cy = py + 2;
        doc.addImage(titlePng.dataUrl, 'PNG', marginX + 3.5, cy, titlePng.widthMm, titlePng.heightMm);
        cy += titlePng.heightMm + 1.5;
        for (const p of renderedPts) {
          const itemH = (p.enPng ? p.enPng.heightMm + 0.5 : 0) + (p.knPng ? p.knPng.heightMm + 0.8 : 0.4);
          if (cy + itemH > 284) {
            doc.addPage('a4', 'portrait');
            cy = 14;
            py = 14;
          }
          if (p.enPng) {
            doc.addImage(p.enPng.dataUrl, 'PNG', marginX + 3.5, cy, p.enPng.widthMm, p.enPng.heightMm);
            cy += p.enPng.heightMm + 0.5;
          }
          if (p.knPng) {
            doc.addImage(p.knPng.dataUrl, 'PNG', marginX + 3.5, cy, p.knPng.widthMm, p.knPng.heightMm);
            cy += p.knPng.heightMm + 0.8;
          }
        }
        py = cy + 3.5;
      }

      // Final Page(s): Every Report & Printout Master Guide
      doc.addPage('a4', 'portrait');
      py = drawTitle('Every Report, Printout & Export Guide', 'ಎಲ್ಲಾ ವರದಿಗಳು, ಪ್ರಿಂಟ್ ಮತ್ತು ರಫ್ತು ಮಾರ್ಗದರ್ಶಿ', 12);
      REPORTS_MASTER_GUIDE.forEach((row) => {
        const modText = showEn && showKn ? `${row.moduleEn} · ${row.moduleKn}` : showEn ? row.moduleEn : row.moduleKn;
        const repText = showEn && showKn ? `${row.reportEn} · ${row.reportKn}` : showEn ? row.reportEn : row.reportKn;
        const howText = showEn && showKn ? `${row.howEn} / ${row.howKn}` : showEn ? row.howEn : row.howKn;
        const outText = showEn && showKn ? `${row.outputEn} / ${row.outputKn}` : showEn ? row.outputEn : row.outputKn;
        const modPng = renderWrappedTextPng(`[${modText}]  ${repText}`, {
          widthPx: Math.round((usableW - 7) * 3.7795),
          fontPx: 8.2,
          color: '#0f172a',
          bold: true,
        });
        const howPng = renderWrappedTextPng(`${showEn ? 'How:' : 'ವಿಧಾನ:'} ${howText}`, {
          widthPx: Math.round((usableW - 7) * 3.7795),
          fontPx: 7.5,
          color: '#334155',
        });
        const outPng = renderWrappedTextPng(`${showEn ? 'Output:' : 'ಔಟ್‌ಪುಟ್:'} ${outText}`, {
          widthPx: Math.round((usableW - 7) * 3.7795),
          fontPx: 7.5,
          color: '#0f766e',
          bold: true,
        });
        const boxH = modPng.heightMm + howPng.heightMm + outPng.heightMm + 5.2;
        if (py + boxH > 285) {
          doc.addPage('a4', 'portrait');
          py = 14;
        }
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.25);
        doc.roundedRect(marginX, py, usableW, boxH, 1.5, 1.5, 'FD');
        let ry = py + 1.6;
        doc.addImage(modPng.dataUrl, 'PNG', marginX + 3.5, ry, modPng.widthMm, modPng.heightMm);
        ry += modPng.heightMm + 0.8;
        doc.addImage(howPng.dataUrl, 'PNG', marginX + 3.5, ry, howPng.widthMm, howPng.heightMm);
        ry += howPng.heightMm + 0.8;
        doc.addImage(outPng.dataUrl, 'PNG', marginX + 3.5, ry, outPng.widthMm, outPng.heightMm);
        py += boxH + 2;
      });

      doc.save('ESIS_Training_Full_Pack.pdf');
    } finally {
      setDownloadingPackPdf(false);
    }
  };

  const handleDownloadIpGuidePdf = async () => {
    setDownloadingIpPdf(true);
    try {
      const [{ jsPDF }, logoUrl] = await Promise.all([
        import('jspdf'),
        loadLogoDataUrl(OFFICE_INFO.logoPath),
      ]);
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      const pageW = 210;
      const marginX = 12;
      const usableW = pageW - marginX * 2; // 186mm

      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, pageW, 297, 'F');
      doc.setFillColor(15, 118, 110);
      doc.rect(0, 0, pageW, 4, 'F');

      if (logoUrl) {
        doc.addImage(logoUrl, 'PNG', marginX, 9, 15, 15);
      }
      const titleX = logoUrl ? marginX + 19 : marginX;
      let hy = 9;
      if (showKn) {
        const knH = renderWrappedTextPng(
          `${KANNADA_OFFICE_INFO.title} · ${KANNADA_OFFICE_INFO.dispensary}`,
          { widthPx: 620, fontPx: 14, color: '#115e59', bold: true }
        );
        doc.addImage(knH.dataUrl, 'PNG', titleX, hy, knH.widthMm, knH.heightMm);
        hy += knH.heightMm + 0.5;
      }
      if (showEn) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${OFFICE_INFO.title} · ${OFFICE_INFO.dispensary}`, titleX, hy + 3.2);
        hy += 5.2;
      }
      doc.setDrawColor(15, 118, 110);
      doc.setLineWidth(0.6);
      doc.line(marginX, 27, pageW - marginX, 27);

      // Main Title Banner
      let py = 30;
      doc.setFillColor(240, 253, 250);
      doc.setDrawColor(153, 246, 228);
      doc.setLineWidth(0.4);
      doc.roundedRect(marginX, py, usableW, 20.5, 2.5, 2.5, 'FD');
      const mainText =
        showEn && showKn
          ? 'Insured Person (IP) Medical Reimbursement Bill Status'
          : showEn
            ? 'Insured Person (IP) Medical Reimbursement Bill Status'
            : 'ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ';
      const mainPng = renderWrappedTextPng(mainText, {
        widthPx: Math.round((usableW - 10) * 3.7795),
        fontPx: 15,
        color: '#0f172a',
        bold: true,
        align: 'center',
      });
      doc.addImage(mainPng.dataUrl, 'PNG', marginX + 5, py + 2.2, mainPng.widthMm, Math.min(mainPng.heightMm, 8.5));
      if (showEn && showKn) {
        const subKn = renderWrappedTextPng(
          'ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ — ಹಂತ ಹಂತದ ಮಾರ್ಗದರ್ಶಿ',
          {
            widthPx: Math.round((usableW - 10) * 3.7795),
            fontPx: 11.5,
            color: '#115e59',
            bold: true,
            align: 'center',
          }
        );
        doc.addImage(subKn.dataUrl, 'PNG', marginX + 5, py + 11, subKn.widthMm, Math.min(subKn.heightMm, 7.8));
      } else {
        const subGuide = renderWrappedTextPng(
          showEn
            ? 'How to Check Your Bill Status Online (QR Code Guide)'
            : 'QR ಕೋಡ್ ಮೂಲಕ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸುವ ವಿಧಾನ',
          {
            widthPx: Math.round((usableW - 10) * 3.7795),
            fontPx: 10.8,
            color: '#115e59',
            bold: true,
            align: 'center',
          }
        );
        doc.addImage(subGuide.dataUrl, 'PNG', marginX + 5, py + 11.2, subGuide.widthMm, Math.min(subGuide.heightMm, 7.5));
      }
      py += 24.5;

      // 4 Steps 2x2 Grid
      const gap = 5;
      const cardW = (usableW - gap) / 2;
      const textPx = Math.round((cardW - 8) * 3.7795);
      IP_GUIDE_STEPS.forEach((st, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = marginX + col * (cardW + gap);
        const y = py + row * 43;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.35);
        doc.roundedRect(x, y, cardW, 40, 2.5, 2.5, 'FD');
        doc.setFillColor(15, 118, 110);
        doc.rect(x, y, cardW, 2.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(15, 118, 110);
        doc.text(`STEP ${st.step}`, x + 4, y + 6.5);
        let cy = y + 8.2;
        if (showEn) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.8);
          doc.setTextColor(15, 23, 42);
          doc.text(st.titleEn, x + 4, cy + 3);
          cy += 4.5;
        }
        if (showKn) {
          const knT = renderWrappedTextPng(st.titleKn, {
            widthPx: textPx,
            fontPx: 10.6,
            color: '#115e59',
            bold: true,
          });
          doc.addImage(knT.dataUrl, 'PNG', x + 4, cy, knT.widthMm, Math.min(knT.heightMm, 6.5));
          cy += Math.min(knT.heightMm, 6.5) + 1;
        }
        if (showEn) {
          const enD = renderWrappedTextPng(st.descEn, {
            widthPx: textPx,
            fontPx: 8.4,
            color: '#1e293b',
            lineHeight: 1.24,
          });
          doc.addImage(enD.dataUrl, 'PNG', x + 4, cy, enD.widthMm, Math.min(enD.heightMm, 11.2));
          cy += Math.min(enD.heightMm, 11.2) + 0.8;
        }
        if (showKn && cy < y + 38.6) {
          const knD = renderWrappedTextPng(st.descKn, {
            widthPx: textPx,
            fontPx: 8.2,
            color: '#475569',
            lineHeight: 1.24,
          });
          doc.addImage(knD.dataUrl, 'PNG', x + 4, cy, knD.widthMm, Math.min(knD.heightMm, y + 38.6 - cy));
        }
      });
      py += 89;

      // Status Legend (8 statuses: 2x4 grid)
      const legTitle =
        showEn && showKn
          ? 'What Each Status Means  ·  ಪ್ರತಿ ಸ್ಥಿತಿಯ ಅರ್ಥ'
          : showEn
            ? 'What Each Status Means'
            : 'ಪ್ರತಿ ಸ್ಥಿತಿಯ ಅರ್ಥ';
      const legPng = renderWrappedTextPng(legTitle, {
        widthPx: Math.round(usableW * 3.7795),
        fontPx: 12.2,
        color: '#0f172a',
        bold: true,
      });
      doc.addImage(legPng.dataUrl, 'PNG', marginX, py, legPng.widthMm, legPng.heightMm);
      py += legPng.heightMm + 1.2;
      doc.setDrawColor(15, 118, 110);
      doc.setLineWidth(0.5);
      doc.line(marginX, py, pageW - marginX, py);
      py += 3;

      const sW = (usableW - gap) / 2;
      const sTextPx = Math.round((sW - 6) * 3.7795);
      IP_STATUS_MEANINGS.forEach((st, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = marginX + col * (sW + gap);
        const y = py + row * 19.2;
        doc.setFillColor(st.pdfBg[0], st.pdfBg[1], st.pdfBg[2]);
        doc.setDrawColor(st.pdfBorder[0], st.pdfBorder[1], st.pdfBorder[2]);
        doc.setLineWidth(0.3);
        doc.roundedRect(x, y, sW, 17.2, 1.8, 1.8, 'FD');
        const label = showEn && showKn ? `${st.en} · ${st.kn}` : showEn ? st.en : st.kn;
        const lPng = renderWrappedTextPng(label, { widthPx: sTextPx, fontPx: 8.8, color: '#0f172a', bold: true });
        doc.addImage(lPng.dataUrl, 'PNG', x + 3, y + 1.6, lPng.widthMm, Math.min(lPng.heightMm, 6));
        const note = showEn && showKn ? `${st.noteEn} / ${st.noteKn}` : showEn ? st.noteEn : st.noteKn;
        const nPng = renderWrappedTextPng(note, { widthPx: sTextPx, fontPx: 7.7, color: '#334155', lineHeight: 1.2 });
        doc.addImage(nPng.dataUrl, 'PNG', x + 3, y + 7.8, nPng.widthMm, Math.min(nPng.heightMm, 8.2));
      });
      const statusRows = Math.ceil(IP_STATUS_MEANINGS.length / 2);
      py += statusRows * 19.2 + 2.5;

      // Privacy & Helpful Tips Box
      const tipBoxH = Math.max(40, 283.5 - py);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, py, usableW, tipBoxH, 2.5, 2.5, 'FD');
      const tipHdr =
        showEn && showKn
          ? 'Important Information for Insured Persons  ·  ವಿಮಾದಾರರಿಗೆ ಪ್ರಮುಖ ಮಾಹಿತಿ'
          : showEn
            ? 'Important Information for Insured Persons'
            : 'ವಿಮಾದಾರರಿಗೆ ಪ್ರಮುಖ ಮಾಹಿತಿ';
      const tipHdrPng = renderWrappedTextPng(tipHdr, {
        widthPx: Math.round((usableW - 8) * 3.7795),
        fontPx: 10.2,
        color: '#0f766e',
        bold: true,
      });
      doc.addImage(tipHdrPng.dataUrl, 'PNG', marginX + 4, py + 2.5, tipHdrPng.widthMm, tipHdrPng.heightMm);
      let ty = py + 3.2 + tipHdrPng.heightMm + 1.2;
      IP_HELP_TIPS.forEach((tip) => {
        const txt = showEn && showKn ? `• ${tip.en}  (${tip.kn})` : showEn ? `• ${tip.en}` : `• ${tip.kn}`;
        const tPng = renderWrappedTextPng(txt, {
          widthPx: Math.round((usableW - 8) * 3.7795),
          fontPx: 7.4,
          color: '#1e293b',
          lineHeight: 1.22,
        });
        if (ty + tPng.heightMm < py + tipBoxH - 1.2) {
          doc.addImage(tPng.dataUrl, 'PNG', marginX + 4, ty, tPng.widthMm, tPng.heightMm);
          ty += tPng.heightMm + 1;
        }
      });

      // Footer
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${OFFICE_INFO.dispensary}  •  ${OFFICE_INFO.address}`, pageW / 2, 289, { align: 'center' });

      doc.save('ESIS_IP_Bill_Status_Guide.pdf');
    } finally {
      setDownloadingIpPdf(false);
    }
  };

  const renderPosterHeader = (isPrint: boolean) => (
    <div
      className={`flex items-center justify-between gap-3 border-b-2 border-teal-700 ${
        isPrint ? 'pb-2 mb-3' : 'pb-3 mb-4'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <img
          src={OFFICE_INFO.logoPath}
          alt="ESIS Logo"
          className={`${isPrint ? 'w-11 h-11' : 'w-12 h-12 sm:w-14 sm:h-14'} object-contain shrink-0`}
        />
        <div className="min-w-0">
          {showKn && (
            <p
              className={`${
                isPrint ? 'text-[11px]' : 'text-xs sm:text-sm'
              } font-bold text-teal-800 leading-tight`}
            >
              {KANNADA_OFFICE_INFO.title} · {KANNADA_OFFICE_INFO.dispensary}
            </p>
          )}
          {showEn && (
            <p
              className={`${
                isPrint ? 'text-[10px]' : 'text-[11px] sm:text-xs'
              } font-bold text-slate-900 uppercase tracking-tight leading-tight`}
            >
              {OFFICE_INFO.title} · {OFFICE_INFO.dispensary}
            </p>
          )}
          <p className={`${isPrint ? 'text-[8.5px]' : 'text-[11px]'} text-slate-600 mt-0.5`}>
            {showEn ? 'INSURED PERSON (IP) MR LEDGER — Staff Training Workflow' : ''}
            {showEn && showKn ? '  |  ' : ''}
            {showKn ? 'ಸಿಬ್ಬಂದಿ ತರಬೇತಿ ಕಾರ್ಯವಿಧಾನ ಮಾರ್ಗದರ್ಶಿ' : ''}
          </p>
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-teal-50 border border-teal-200 text-teal-900 text-[10px] font-bold uppercase tracking-wide">
          <GraduationCap className="w-3.5 h-3.5" />
          <span>
            {showEn && showKn
              ? 'Training Chart · ತರಬೇತಿ ನಕ್ಷೆ'
              : showEn
                ? 'Training Chart'
                : 'ತರಬೇತಿ ನಕ್ಷೆ'}
          </span>
        </div>
      </div>
    </div>
  );

  const renderStepCard = (item: FlowStep, isPrint: boolean) => {
    const Icon = item.icon;
    return (
      <div
        className={`flex flex-col justify-between rounded-xl border border-slate-300 border-t-4 ${item.accent} ${
          isPrint ? 'p-2.5' : 'p-3'
        } min-w-0`}
      >
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span
              className={`${
                isPrint ? 'w-7 h-7' : 'w-8 h-8'
              } rounded-full bg-white border border-slate-200 flex items-center justify-center text-teal-700 shrink-0`}
            >
              <Icon className={isPrint ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            </span>
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase">
              Step {item.step}
            </span>
          </div>
          {showEn && (
            <h3
              className={`${
                isPrint ? 'text-[10px]' : 'text-xs'
              } font-bold text-slate-900 leading-tight`}
            >
              {item.step}. {item.enTitle}
            </h3>
          )}
          {showKn && (
            <p
              className={`${
                isPrint ? 'text-[9.5px]' : 'text-[11.5px]'
              } font-bold text-teal-900 leading-snug mt-0.5`}
            >
              {item.knTitle}
            </p>
          )}
          {showEn && (
            <p
              className={`${
                isPrint ? 'text-[8px] leading-[1.3]' : 'text-[11px] leading-snug'
              } text-slate-700 mt-1`}
            >
              {item.enDesc}
            </p>
          )}
          {showKn && (
            <p
              className={`${
                isPrint ? 'text-[7.8px] leading-[1.32]' : 'text-[11px] leading-snug'
              } text-slate-600 mt-0.5`}
            >
              {item.knDesc}
            </p>
          )}
        </div>
        <div
          className={`mt-2 pt-1.5 border-t border-slate-200/80 flex items-center justify-between gap-1 ${
            isPrint ? 'text-[7.5px]' : 'text-[10px]'
          } font-semibold text-slate-600`}
        >
          <span>
            {showEn ? item.roleEn : ''}
            {showEn && showKn ? ' · ' : ''}
            {showKn ? item.roleKn : ''}
          </span>
        </div>
      </div>
    );
  };

  const renderWorkflowPoster = (isPrint: boolean) => (
    <section
      className={`bg-white ${
        isPrint ? 'p-1' : 'border border-slate-200 rounded-xl p-4 sm:p-5'
      }`}
    >
      {renderPosterHeader(isPrint)}

      {/* Row 1 */}
      <div
        className={`grid ${
          isPrint
            ? 'grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] gap-1.5 items-stretch'
            : 'grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] gap-2 items-stretch'
        }`}
      >
        {FLOW_ROW_1.map((item, idx) => (
          <React.Fragment key={item.step}>
            {renderStepCard(item, isPrint)}
            {idx < FLOW_ROW_1.length - 1 && (
              <div
                className={`flex items-center justify-center text-teal-700 ${
                  isPrint ? '' : 'py-0.5 md:py-0'
                }`}
              >
                <ArrowRight
                  className={`${
                    isPrint ? 'w-4 h-4' : 'w-4 h-4 rotate-90 md:rotate-0'
                  } shrink-0`}
                />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Transition Divider */}
      <div className={`flex items-center gap-3 ${isPrint ? 'my-2.5' : 'my-3.5'}`}>
        <div className="flex-1 border-t border-slate-300" />
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-700 text-white text-[10px] font-bold tracking-wide">
          <ArrowDown className="w-3.5 h-3.5" />
          <span>
            {showEn ? 'PROCEED TO VERIFICATION' : ''}
            {showEn && showKn ? '  ·  ' : ''}
            {showKn ? 'ಪರಿಶೀಲನಾ ಹಂತಕ್ಕೆ ಮುಂದುವರೆಯಿರಿ' : ''}
          </span>
          <ArrowDown className="w-3.5 h-3.5" />
        </div>
        <div className="flex-1 border-t border-slate-300" />
      </div>

      {/* Row 2 */}
      <div
        className={`grid ${
          isPrint
            ? 'grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] gap-1.5 items-stretch'
            : 'grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] gap-2 items-stretch'
        }`}
      >
        {FLOW_ROW_2.map((item, idx) => (
          <React.Fragment key={item.step}>
            {renderStepCard(item, isPrint)}
            {idx < FLOW_ROW_2.length - 1 && (
              <div
                className={`flex items-center justify-center text-teal-700 ${
                  isPrint ? '' : 'py-0.5 md:py-0'
                }`}
              >
                <ArrowRight
                  className={`${
                    isPrint ? 'w-4 h-4' : 'w-4 h-4 rotate-90 md:rotate-0'
                  } shrink-0`}
                />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Objection Loop Callout */}
      <div
        className={`${
          isPrint ? 'mt-2.5 px-3 py-2' : 'mt-4 px-3.5 py-2.5'
        } rounded-lg bg-amber-50 border border-amber-300 flex items-start sm:items-center gap-2.5`}
      >
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
        <div className={`${isPrint ? 'text-[8.5px]' : 'text-xs'} text-amber-950 leading-snug`}>
          {showEn && (
            <p className="font-semibold">
              <span className="inline-flex items-center gap-1 mr-1">
                <RotateCcw className="w-3 h-3 inline" />
                Objection Loop:
              </span>
              If an issue is found at Step 5 (VERIFICATION tab), raise an Objection → Bill returns to Step 2 (BILL RECEIVE) → Fix details &amp; Re-send to Step 5. Do not enter a duplicate bill.
            </p>
          )}
          {showKn && (
            <p className="font-medium mt-0.5">
              <strong>ಆಕ್ಷೇಪಣೆ ಪ್ರಕ್ರಿಯೆ:</strong> ಹಂತ 5 (ಪರಿಶೀಲನೆ ಟ್ಯಾಬ್) ರಲ್ಲಿ ತೊಂದರೆ ಕಂಡುಬಂದರೆ ಆಕ್ಷೇಪಣೆ ಎತ್ತಿ → ಬಿಲ್ ಹಂತ 2 (ಬಿಲ್ ಸ್ವೀಕರಿಸಿ) ಗೆ ಹಿಂತಿರುಗುತ್ತದೆ → ಸರಿಪಡಿಸಿ ಮತ್ತೆ ಹಂತ 5 ಕ್ಕೆ ಕಳುಹಿಸಿ (ಹೊಸ ಬಿಲ್ ದಾಖಲಿಸಬೇಡಿ).
            </p>
          )}
        </div>
      </div>

      {/* Compact Roles Legend */}
      <div
        className={`${
          isPrint ? 'mt-2 pt-1.5 text-[8px]' : 'mt-3 pt-2.5 text-[11px]'
        } border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-slate-600 font-medium`}
      >
        <span>
          {showEn
            ? 'Roles: Office Administrator • Case Worker (SDA/FDA) • VERIFIER (VERIFICATION Tab) • MIS Report'
            : 'ಪಾತ್ರಗಳು: ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿ • ಕೇಸ್ ವರ್ಕರ್ • ಪರಿಶೀಲಕರು (ಪರಿಶೀಲನೆ ಟ್ಯಾಬ್) • MIS ವರದಿ'}
        </span>
        {showEn && showKn && (
          <span className="text-slate-500">
            F2 / Ctrl+K = Search · &gt; ₹10k = 3 Copies · ≤ ₹10k = 2 Copies + Red Seal · Office Bills = 2 Copies Default
          </span>
        )}
      </div>
    </section>
  );

  const renderRoleGuideAndImage = (isPrint: boolean) => (
    <section
      className={`bg-white ${
        isPrint ? 'p-1 break-before-page' : 'border border-slate-200 rounded-xl p-4 sm:p-5'
      } space-y-4`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div>
          <h2 className={`${isPrint ? 'text-sm' : 'text-sm sm:text-base'} font-bold text-slate-900`}>
            {showEn ? 'Role-by-Role Staff Checklist' : ''}
            {showEn && showKn ? ' · ' : ''}
            {showKn ? 'ಪಾತ್ರವಾರು ಸಿಬ್ಬಂದಿ ಜವಾಬ್ದಾರಿಗಳು' : ''}
          </h2>
          <p className="text-[11px] text-slate-500">
            {showEn
              ? 'Each login only shows the tools needed for that role.'
              : 'ಪ್ರತಿ ಲಾಗಿನ್‌ನಲ್ಲಿ ಸಂಬಂಧಿತ ಪಾತ್ರಕ್ಕೆ ಬೇಕಾದ ವಿಭಾಗಗಳು ಮಾತ್ರ ಕಾಣಿಸುತ್ತವೆ.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {ROLE_CARDS.map((card) => (
          <div
            key={card.roleEn}
            className={`border border-slate-200 border-l-4 ${card.color} rounded-lg p-3 bg-slate-50/40 break-inside-avoid`}
          >
            <h3 className="text-xs font-bold text-slate-900">
              {showEn ? card.roleEn : ''}
              {showEn && showKn ? ' / ' : ''}
              {showKn ? card.roleKn : ''}
            </h3>
            <ul className="mt-2 space-y-1.5 text-[11px] text-slate-700 leading-snug">
              {card.items.map((it, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    {showEn && <span className="block font-medium text-slate-800">{it.en}</span>}
                    {showKn && <span className="block text-slate-600">{it.kn}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border border-slate-200 rounded-lg overflow-hidden break-inside-avoid">
        <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-700">
          <span>
            {showEn && showKn
              ? 'Visual Quick-Reference Poster (PowerPoint) · ಚಿತ್ರ ರೂಪದ ಮಾರ್ಗದರ್ಶಿ'
              : showEn
                ? 'Visual Quick-Reference Poster (English — ready for PowerPoint)'
                : 'ಚಿತ್ರ ರೂಪದ ಮಾರ್ಗದರ್ಶಿ (PowerPoint ಬಳಕೆಗೆ)'}
          </span>
        </div>
        <div className="bg-white p-2 flex justify-center">
          <img
            src={trainingPosterImg}
            alt="ESIS Staff Training Workflow Overview Poster"
            className={`w-full ${isPrint ? 'max-h-[340px]' : 'max-w-4xl'} object-contain rounded`}
          />
        </div>
      </div>
    </section>
  );

  const renderFormatsReference = (isPrint: boolean) => (
    <section
      className={`bg-white ${
        isPrint ? 'p-1 break-before-page' : 'border border-slate-200 rounded-xl p-4 sm:p-5'
      } space-y-4`}
    >
      <div className="border-b border-slate-200 pb-2">
        <h2 className={`${isPrint ? 'text-sm' : 'text-sm sm:text-base'} font-bold text-slate-900`}>
          {showEn ? 'Updated DC Bill Format & Straight-Cut A4 Receipt Slip' : ''}
          {showEn && showKn ? ' · ' : ''}
          {showKn ? 'ಡಿ.ಸಿ. ಬಿಲ್ ಸ್ವರೂಪ ಮತ್ತು A4 ಸ್ವೀಕೃತಿ ರಸೀದಿ' : ''}
        </h2>
      </div>

      {/* DC Bill Columns mini diagram */}
      <div className="border border-slate-200 rounded-lg p-3 space-y-2.5 break-inside-avoid">
        <h3 className="text-xs font-bold text-slate-900">
          {showEn && showKn
            ? 'A. DC Bill Table Columns (≤ ₹10,000 & > ₹10,000) · ಡಿ.ಸಿ. ಬಿಲ್ ಕಾಲಮ್ ಕ್ರಮ'
            : showEn
              ? 'A. DC Bill Table Columns (applies to BOTH ≤ ₹10,000 & > ₹10,000)'
              : 'A. ಡಿ.ಸಿ. ಬಿಲ್ ಕಾಲಮ್ ಕ್ರಮ (₹10,000 ಒಳಗೆ ಮತ್ತು ಮೇಲೆ ಎರಡಕ್ಕೂ)'}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-[10px]">
            <thead>
              <tr className="bg-slate-100 text-slate-900">
                {[
                  ['1', 'Sl. No.', 'ಕ್ರ.ಸಂ.'],
                  ['2', 'Bill Rec. Sl. & Date', 'ಸ್ವೀಕೃತಿ ಕ್ರ.ಸಂ.'],
                  ['3', 'IP No. & Name', 'ವಿಮಾ ಸಂ. & ಹೆಸರು'],
                  ['4', 'Patient & Rel.', 'ರೋಗಿ & ಸಂಬಂಧ'],
                  ['5', 'Claim Amt. (Rs.)', 'ಕ್ಲೈಮ್ ಮೊತ್ತ'],
                  ['6', 'Bill No. & Date', 'ಬಿಲ್ ಸಂ. & ದಿನಾಂಕ'],
                  ['7', 'Bill Type', 'ಬಿಲ್ ವಿಧ'],
                  ['8', 'Sanction Amt. (Rs.)', 'ಮಂಜೂರಾತಿ ಮೊತ್ತ'],
                  ['9', 'NET AMOUNT (Rs.)', 'ನಿವ್ವಳ ಮೊತ್ತ'],
                ].map(([num, en, kn]) => (
                  <th
                    key={num}
                    className={`border border-slate-300 px-1.5 py-1.5 text-center align-middle ${
                      num === '7'
                        ? 'bg-amber-50 text-amber-950'
                        : num === '9'
                          ? 'bg-teal-50 text-teal-950'
                          : ''
                    }`}
                  >
                    <div className="font-mono text-[9px] text-slate-500">({num})</div>
                    {showKn && <div className="font-bold">{kn}</div>}
                    {showEn && <div className="font-semibold">{en}</div>}
                  </th>
                ))}
              </tr>
            </thead>
          </table>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
          <div className="rounded-lg border border-red-200 bg-red-50/40 p-2.5">
            <p className="font-bold text-red-900">
              {showEn && showKn
                ? '₹10,000 & Below Slab — 2 Labeled Copies · ₹10,000 ಒಳಗೆ — 2 ಪ್ರತಿ'
                : showEn
                  ? '₹10,000 & Below Slab — 2 Labeled Copies'
                  : '₹10,000 ಮತ್ತು ಕಡಿಮೆ — 2 ಲೇಬಲ್ ಪ್ರತಿ'}
            </p>
            <p className="text-red-800 mt-0.5">
              {showEn && showKn
                ? 'Red Sanction Stamp Seal + 2 copies automatically: Copy 1/2 Payment Copy (ಪಾವತಿ ಪ್ರತಿ) & Copy 2/2 Office Copy (ಕಚೇರಿ ಪ್ರತಿ).'
                : showEn
                  ? 'Includes red Sanction Stamp Seal and prints 2 labeled copies: Copy 1/2 Payment Copy & Copy 2/2 Office Copy.'
                  : 'ಕೆಂಪು ಮಂಜೂರಾತಿ ಮುದ್ರೆ (Seal) ಸಹಿತ 2 ಪ್ರತಿಗಳು: ಪ್ರತಿ 1/2 ಪಾವತಿ ಪ್ರತಿ & ಪ್ರತಿ 2/2 ಕಚೇರಿ ಪ್ರತಿ.'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <p className="font-bold text-slate-900">
              {showEn && showKn
                ? 'Above ₹10,000 Slab — 3 Labeled Copies · ₹10,000 ಮೇಲೆ — 3 ಪ್ರತಿ'
                : showEn
                  ? 'Above ₹10,000 Slab — 3 Labeled Copies'
                  : '₹10,000 ಕ್ಕಿಂತ ಹೆಚ್ಚು — 3 ಲೇಬಲ್ ಪ್ರತಿ'}
            </p>
            <p className="text-slate-700 mt-0.5">
              {showEn && showKn
                ? 'No red seal. Prints 3 copies: Copy 1/3 Sanction Copy — MS, ESI Hospital, Mysore (ಮಂಜೂರಾತಿ), Copy 2/3 Payment (ಪಾವತಿ) & Copy 3/3 Office (ಕಚೇರಿ).'
                : showEn
                  ? 'No red seal. Prints 3 labeled copies: Copy 1/3 Sanction Copy (MS, ESI Hospital, Mysore), Copy 2/3 Payment Copy & Copy 3/3 Office Copy.'
                  : 'ಕೆಂಪು ಮುದ್ರೆ ಇರುವುದಿಲ್ಲ. 3 ಪ್ರತಿಗಳು: ಪ್ರತಿ 1/3 ಮಂಜೂರಾತಿ (ESI ಆಸ್ಪತ್ರೆ ಮೈಸೂರು), ಪ್ರತಿ 2/3 ಪಾವತಿ & ಪ್ರತಿ 3/3 ಕಚೇರಿ.'}
            </p>
          </div>
        </div>
      </div>

      {/* Straight-cut A4 strip guide */}
      <div className="border border-slate-200 rounded-lg p-3 space-y-2 break-inside-avoid">
        <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Scissors className="w-3.5 h-3.5 text-teal-700" />
          <span>
            {showEn && showKn
              ? 'B. Straight-Cut A4 Reusable Acknowledgement Slips · ನೇರ-ಕಟ್ A4 ಮರುಬಳಕೆ ಸ್ವೀಕೃತಿ ರಸೀದಿ'
              : showEn
                ? 'B. Straight-Cut A4 Reusable Acknowledgement Slips'
                : 'B. ನೇರ-ಕಟ್ A4 ಮರುಬಳಕೆ ಸ್ವೀಕೃತಿ ರಸೀದಿ'}
          </span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
          {[
            {
              titleEn: 'Straight Strip (1)',
              titleKn: 'ಒಂದು ಪ್ರತಿ ಸ್ಟ್ರಿಪ್ (1)',
              descEn: 'Prints 1 clean 190×32 mm slip across A4 with bilingual QR scan instructions & 10 mm safe top margin. Cut once and reuse Rows 2–8.',
              descKn: 'A4 ಅಗಲದಲ್ಲಿ 1 ನೇರ ಸ್ಟ್ರಿಪ್ (QR ಸ್ಕ್ಯಾನ್ ಸೂಚನೆ ಮತ್ತು ಸುರಕ್ಷಿತ 10 mm ಅಂಚಿನೊಂದಿಗೆ) ಮುದ್ರಿಸುತ್ತದೆ. 1 ಕಟ್ ಮಾಡಿ ಸಾಲು 2–8 ಮರುಬಳಕೆ ಮಾಡಿ.',
            },
            {
              titleEn: 'IP + Office (2)',
              titleKn: 'ವಿಮಾದಾರರ + ಕಚೇರಿ ಪ್ರತಿ (2)',
              descEn: 'Prints both IP Copy (with QR scan guide) & Office Copy side-by-side in 1 straight cut with unclipped Kannada headers.',
              descKn: 'ವಿಮಾದಾರರ ಪ್ರತಿ (QR ಸ್ಕ್ಯಾನ್ ಸೂಚನೆ ಸಹಿತ) ಮತ್ತು ಕಚೇರಿ ಪ್ರತಿಯನ್ನು ಒಂದೇ ಕಟ್‌ನಲ್ಲಿ ಸ್ಪಷ್ಟ ಕನ್ನಡ ಶೀರ್ಷಿಕೆಯೊಂದಿಗೆ ಮುದ್ರಿಸುತ್ತದೆ.',
            },
            {
              titleEn: 'Full Sheet (8)',
              titleKn: 'ಪೂರ್ಣ A4 ಹಾಳೆ (8)',
              descEn: 'Prints 8 slips filling one full A4 sheet (10 mm top/bottom safe margin, no running page header overlapping Row 1).',
              descKn: 'ಒಂದು A4 ಹಾಳೆಯಲ್ಲಿ 8 ರಸೀದಿಗಳನ್ನು ಒಟ್ಟಿಗೆ ಮುದ್ರಿಸುತ್ತದೆ (10 mm ಸುರಕ್ಷಿತ ಅಂಚು, ಸಾಲು 1 ಕಟ್ ಆಗದಂತೆ).',
            },
          ].map((m) => (
            <div key={m.titleEn} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
              {showEn && <p className="font-bold text-slate-900">{m.titleEn}</p>}
              {showKn && <p className="font-bold text-teal-800">{m.titleKn}</p>}
              {showEn && <p className="text-slate-700 mt-1">{m.descEn}</p>}
              {showKn && <p className="text-slate-600 mt-0.5">{m.descKn}</p>}
            </div>
          ))}
        </div>
      </div>

      {/* FY Serials, Direct Tracking QR & Dual-Write Public Status */}
      <div className="border border-teal-200 bg-teal-50/30 rounded-lg p-3 space-y-2.5 break-inside-avoid">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5 text-teal-700" />
            <span>
              {showEn
                ? 'C. FY Serials (01202627), Direct ?track= QR & Public Status Sync'
                : 'C. FY ಕ್ರಮ ಸಂಖ್ಯೆ (01202627), ನೇರ ?track= QR ಮತ್ತು ಸಾರ್ವಜನಿಕ ಸ್ಥಿತಿ ಸಿಂಕ್'}
            </span>
          </h3>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-700 text-white text-[10px] font-semibold">
            <Link2 className="w-3 h-3" />
            <span>?track=01202627 + Dual Sync</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px]">
          {QR_GUIDE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.titleEn}
                className="rounded-lg border border-teal-200/80 border-l-4 border-l-teal-700 bg-white p-2.5 space-y-1"
              >
                <div className="flex items-start gap-2">
                  <span className="w-6 h-6 rounded-md bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 shrink-0 mt-0.5">
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    {showEn && <p className="font-bold text-slate-900 leading-snug">{card.titleEn}</p>}
                    {showKn && <p className="font-bold text-teal-800 leading-snug">{card.titleKn}</p>}
                  </div>
                </div>
                {showEn && <p className="text-slate-700 leading-snug">{card.descEn}</p>}
                {showKn && <p className="text-slate-600 leading-snug">{card.descKn}</p>}
              </div>
            );
          })}
        </div>

        <div className="rounded-lg bg-teal-800 text-white px-3 py-2 text-center text-[11px] leading-snug">
          {showEn && (
            <p className="font-bold">
              Public Status Portal: Insured Person (IP) Medical Reimbursement Bill Status
            </p>
          )}
          {showKn && (
            <p className="font-semibold text-teal-100">
              ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ
            </p>
          )}
        </div>
      </div>
    </section>
  );

  const renderMisDeepDive = (isPrint: boolean) => (
    <section
      className={`bg-white ${
        isPrint ? 'p-1 break-before-page' : 'border border-indigo-200 rounded-xl p-4 sm:p-5'
      } space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-indigo-100">
        <div>
          <span className="inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-indigo-100 text-indigo-900 border border-indigo-200">
            DEEP DIVE TRAINING · ಪ್ರಮುಖ MIS ತರಬೇತಿ
          </span>
          <h2 className="mt-1 text-sm sm:text-base font-bold text-slate-900">
            {showEn ? 'MIS Report, Pending Budget, MS Sanction (>10k) & Spectacles 5-Yr Rule' : ''}
            {showEn && showKn ? ' · ' : ''}
            {showKn ? 'MIS ವರದಿ, ಬಜೆಟ್, MS ಅನುಮೋದನೆ (>10k) ಮತ್ತು ಕನ್ನಡಕ 5 ವರ್ಷದ ನಿಯಮ' : ''}
          </h2>
          {showEn && (
            <p className="text-[11px] text-slate-600 mt-0.5">
              Complete step-by-step guide for MIS staff, Verifier, Bill Receive &amp; Office Admin — including exact reconciliation formulas, duplicate prevention, and Chrome multi-size printouts.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {MIS_DEEP_DIVE_CARDS.map((card) => (
          <div
            key={card.badge}
            className={`border border-slate-200 border-l-4 ${card.accent} rounded-lg p-3 break-inside-avoid space-y-1.5`}
          >
            <div className="text-[9.5px] font-mono font-bold text-slate-600 uppercase tracking-wide">
              {card.badge}
            </div>
            <h3 className="text-xs font-bold text-slate-900 leading-snug">
              {showEn && <span>{card.titleEn}</span>}
              {showEn && showKn && <span className="text-slate-400"> · </span>}
              {showKn && <span className="text-slate-700 font-semibold">{card.titleKn}</span>}
            </h3>
            <ul className="space-y-1 text-[10.5px] text-slate-800 leading-snug">
              {card.points.map((pt, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="text-indigo-700 font-bold shrink-0">•</span>
                  <span>
                    {showEn && <span className="block">{pt.en}</span>}
                    {showKn && <span className="block text-slate-600">{pt.kn}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="rounded-lg bg-slate-900 text-white px-3 py-2 text-[10.5px] leading-snug break-inside-avoid">
        {showEn && (
          <p className="font-semibold">
            Quick Audit Formula: Opening Pending + Received This Year − Settled (UTR + Missing UTR) − Rejected = Closing Pending Carry-Forward · Spectacles: 1 claim / 5 yrs / member (Son/Daughter separated by name; Rejected ignored).
          </p>
        )}
        {showKn && (
          <p className="text-slate-200 mt-0.5">
            ಸಮನ್ವಯ ಸೂತ್ರ: ಆರಂಭಿಕ ಬಾಕಿ + ಸ್ವೀಕೃತ − ಇತ್ಯರ್ಥ − ತಿರಸ್ಕೃತ = ಅಂತ್ಯ ಬಾಕಿ · ಕನ್ನಡಕ: 5 ವರ್ಷಕ್ಕೆ ಒಬ್ಬರಿಗೆ 1 ಬಾರಿ (ತಿರಸ್ಕೃತ ಬಿಲ್ ಅಡ್ಡಿಯಾಗುವುದಿಲ್ಲ).
          </p>
        )}
      </div>
    </section>
  );

  const renderReportsMasterGuide = (isPrint: boolean) => (
    <section
      className={`bg-white ${
        isPrint ? 'p-1 break-before-page' : 'border border-teal-200 rounded-xl p-4 sm:p-5'
      } space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-teal-100">
        <div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-teal-50 text-teal-900 border border-teal-200">
            <FileSpreadsheet className="w-3 h-3" />
            <span>
              {showEn && showKn
                ? 'EVERY REPORT & PRINTOUT · ಎಲ್ಲಾ ವರದಿ & ಪ್ರಿಂಟ್'
                : showEn
                  ? 'EVERY REPORT & PRINTOUT'
                  : 'ಎಲ್ಲಾ ವರದಿ & ಪ್ರಿಂಟ್'}
            </span>
          </span>
          <h2 className="mt-1 text-sm sm:text-base font-bold text-slate-900">
            {showEn ? 'Complete Reports, Printouts & Exports Guide' : ''}
            {showEn && showKn ? ' · ' : ''}
            {showKn ? 'ಎಲ್ಲಾ ವರದಿಗಳು, ಪ್ರಿಂಟ್ ಮತ್ತು ರಫ್ತು ಮಾರ್ಗದರ್ಶಿ' : ''}
          </h2>
          <p className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span>
              {showEn
                ? 'Press F2 / Ctrl+K anywhere to find any bill by S.No. before printing (F5 stays Chrome refresh).'
                : ''}
              {showEn && showKn ? ' · ' : ''}
              {showKn
                ? 'ಪ್ರಿಂಟ್ ಮಾಡುವ ಮೊದಲು F2 / Ctrl+K ಒತ್ತಿ ಕ್ರ.ಸಂ. ಮೂಲಕ ಬಿಲ್ ಹುಡುಕಿ (F5 Chrome ರಿಫ್ರೆಶ್).'
                : ''}
            </span>
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] border-collapse text-[10.5px]">
          <thead>
            <tr className="bg-slate-100 text-slate-900 text-left">
              <th className="border border-slate-300 px-2 py-1.5 font-bold w-[16%]">
                {showEn && showKn ? 'Menu / ಮೆನು' : showEn ? 'Menu' : 'ಮೆನು'}
              </th>
              <th className="border border-slate-300 px-2 py-1.5 font-bold w-[26%]">
                {showEn && showKn ? 'Report / Printout · ವರದಿ' : showEn ? 'Report / Printout' : 'ವರದಿ / ಪ್ರಿಂಟ್'}
              </th>
              <th className="border border-slate-300 px-2 py-1.5 font-bold w-[31%]">
                {showEn && showKn ? 'How to Open / ತೆರೆಯುವ ವಿಧಾನ' : showEn ? 'How to Open' : 'ತೆರೆಯುವ ವಿಧಾನ'}
              </th>
              <th className="border border-slate-300 px-2 py-1.5 font-bold w-[27%]">
                {showEn && showKn ? 'Output / Copies · ಔಟ್‌ಪುಟ್' : showEn ? 'Output / Copies' : 'ಔಟ್‌ಪುಟ್ / ಪ್ರತಿ'}
              </th>
            </tr>
          </thead>
          <tbody>
            {REPORTS_MASTER_GUIDE.map((row, idx) => (
              <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                <td className="border border-slate-300 px-2 py-1.5 align-top font-bold text-slate-900">
                  {showEn && <div className="leading-snug">{row.moduleEn}</div>}
                  {showKn && <div className="text-teal-800 font-semibold leading-snug">{row.moduleKn}</div>}
                </td>
                <td className="border border-slate-300 px-2 py-1.5 align-top font-semibold text-slate-800">
                  {showEn && <div className="leading-snug">{row.reportEn}</div>}
                  {showKn && <div className="text-slate-600 leading-snug">{row.reportKn}</div>}
                </td>
                <td className="border border-slate-300 px-2 py-1.5 align-top text-slate-700">
                  {showEn && <div className="leading-snug">{row.howEn}</div>}
                  {showKn && <div className="text-slate-600 leading-snug">{row.howKn}</div>}
                </td>
                <td className="border border-slate-300 px-2 py-1.5 align-top text-teal-900 font-medium">
                  {showEn && <div className="leading-snug">{row.outputEn}</div>}
                  {showKn && <div className="text-slate-600 leading-snug">{row.outputKn}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-[10.5px] text-amber-950 leading-snug break-inside-avoid">
        {showEn && (
          <p className="font-semibold">
            Chrome Print Tips: Enable &ldquo;Background graphics&rdquo; · Keep Margins: &ldquo;Default&rdquo; · Portrait for Application Forms, Letters &amp; Office Bill Packets · Landscape for wide MIS Registers, Attendance &amp; all 5 Office Reports.
          </p>
        )}
        {showKn && (
          <p className="text-amber-900 mt-0.5">
            Chrome ಪ್ರಿಂಟ್ ಸಲಹೆ: &ldquo;Background graphics&rdquo; ಆನ್ ಮಾಡಿ · Margins: &ldquo;Default&rdquo; ಇಡಿ · ಅರ್ಜಿ, ಪತ್ರ ಮತ್ತು Office Bill ಪ್ಯಾಕೆಟ್‌ಗೆ Portrait · MIS ರಿಜಿಸ್ಟರ್, ಹಾಜರಾತಿ ಮತ್ತು 5 Office Reports ಗೆ Landscape ಬಳಸಿ.
          </p>
        )}
      </div>
    </section>
  );

  const renderDosDontsAndQuiz = (isPrint: boolean, revealAnswers: boolean) => (
    <section
      className={`bg-white ${
        isPrint ? 'p-1 break-before-page' : 'border border-slate-200 rounded-xl p-4 sm:p-5'
      } space-y-4`}
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 break-inside-avoid">
        <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-3">
          <h3 className="text-xs font-bold text-emerald-900 flex items-center gap-1.5 mb-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>
              {showEn ? "DO's — Best Practices" : ''}
              {showEn && showKn ? ' · ' : ''}
              {showKn ? 'ಮಾಡಬೇಕಾದ್ದು' : ''}
            </span>
          </h3>
          <ul className="space-y-1.5 text-[11px] text-slate-800 leading-snug">
            {DOS_LIST.map((item, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span className="text-emerald-700 font-bold shrink-0">✓</span>
                <span>
                  {showEn && <span className="block font-medium">{item.en}</span>}
                  {showKn && <span className="block text-slate-600">{item.kn}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="border border-red-200 bg-red-50/40 rounded-lg p-3">
          <h3 className="text-xs font-bold text-red-900 flex items-center gap-1.5 mb-2">
            <XCircle className="w-4 h-4 text-red-700" />
            <span>
              {showEn ? "DON'Ts — Avoid These" : ''}
              {showEn && showKn ? ' · ' : ''}
              {showKn ? 'ಮಾಡಬಾರದ್ದು' : ''}
            </span>
          </h3>
          <ul className="space-y-1.5 text-[11px] text-slate-800 leading-snug">
            {DONTS_LIST.map((item, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span className="text-red-700 font-bold shrink-0">✕</span>
                <span>
                  {showEn && <span className="block font-medium">{item.en}</span>}
                  {showKn && <span className="block text-slate-600">{item.kn}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Staff Practice Quiz */}
      <div className="border border-slate-200 rounded-lg p-3 space-y-2.5 break-inside-avoid">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <HelpCircle className="w-4 h-4 text-teal-700" />
            <span>
              {showEn ? 'Staff Training Quick Quiz' : ''}
              {showEn && showKn ? ' · ' : ''}
              {showKn ? 'ಸಿಬ್ಬಂದಿ ಅಭ್ಯಾಸ ಪ್ರಶ್ನೆಗಳು' : ''}
            </span>
          </h3>
          {!isPrint && (
            <button
              type="button"
              onClick={() => setShowQuizAnswers((v) => !v)}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
            >
              {showQuizAnswers
                ? showEn && showKn
                  ? 'Hide Answers · ಉತ್ತರ ಮುಚ್ಚಿ'
                  : showEn
                    ? 'Hide Answers'
                    : 'ಉತ್ತರ ಮುಚ್ಚಿ'
                : showEn && showKn
                  ? 'Show Answers · ಉತ್ತರ ತೋರಿಸಿ'
                  : showEn
                    ? 'Show Answers'
                    : 'ಉತ್ತರ ತೋರಿಸಿ'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {QUIZ_ITEMS.map((item, i) => (
            <div key={i} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-[11px]">
              {showEn && (
                <p className="font-bold text-slate-900">
                  Q{i + 1}. {item.qEn}
                </p>
              )}
              {showKn && (
                <p className="font-semibold text-teal-900 mt-0.5">{item.qKn}</p>
              )}
              {revealAnswers && (
                <div className="mt-1.5 pt-1.5 border-t border-slate-200 text-emerald-900">
                  {showEn && <p className="font-medium">Ans: {item.aEn}</p>}
                  {showKn && <p className="text-slate-700">{item.aKn}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );

  const renderIpGuide = (isPrint: boolean) => (
    <section
      className={`bg-white ${
        isPrint ? 'p-1' : 'border border-slate-200 rounded-xl p-4 sm:p-6'
      } space-y-5`}
    >
      {/* Dispensary Header */}
      <div
        className={`flex items-center justify-between gap-3 border-b-2 border-teal-700 ${
          isPrint ? 'pb-2' : 'pb-3'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={OFFICE_INFO.logoPath}
            alt="ESIS Logo"
            className={`${isPrint ? 'w-12 h-12' : 'w-12 h-12 sm:w-14 sm:h-14'} object-contain shrink-0`}
          />
          <div className="min-w-0">
            {showKn && (
              <p className={`${isPrint ? 'text-xs' : 'text-xs sm:text-sm'} font-bold text-teal-800 leading-tight`}>
                {KANNADA_OFFICE_INFO.title} · {KANNADA_OFFICE_INFO.dispensary}
              </p>
            )}
            {showEn && (
              <p className={`${isPrint ? 'text-[10.5px]' : 'text-[11px] sm:text-xs'} font-bold text-slate-900 uppercase tracking-tight leading-tight`}>
                {OFFICE_INFO.title} · {OFFICE_INFO.dispensary}
              </p>
            )}
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">{OFFICE_INFO.address}</p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-teal-50 border border-teal-200 text-teal-900 text-[10px] font-bold uppercase tracking-wide">
            <Users className="w-3.5 h-3.5" />
            <span>
              {showEn && showKn
                ? 'IP Guide · IP ಮಾರ್ಗದರ್ಶಿ'
                : showEn
                  ? 'IP Guide'
                  : 'IP ಮಾರ್ಗದರ್ಶಿ'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Title Banner */}
      <div className="rounded-xl bg-teal-50 border border-teal-200 px-4 py-3.5 text-center space-y-1">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-teal-200 text-teal-800 text-[10.5px] font-semibold">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>
            {showEn && showKn
              ? 'How to Check Your Bill Status Online · ಆನ್‌ಲೈನ್ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸುವ ವಿಧಾನ'
              : showEn
                ? 'How to Check Your Bill Status Online'
                : 'ಆನ್‌ಲೈನ್ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸುವ ವಿಧಾನ'}
          </span>
        </div>
        {showEn && (
          <h2 className={`${isPrint ? 'text-base' : 'text-base sm:text-xl'} font-bold text-slate-900 leading-snug`}>
            Insured Person (IP) Medical Reimbursement Bill Status
          </h2>
        )}
        {showKn && (
          <p className={`${isPrint ? 'text-sm' : 'text-sm sm:text-base'} font-bold text-teal-800 leading-snug`}>
            ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ
          </p>
        )}
      </div>

      {/* 4 Simple Visual Steps */}
      <div className={`grid ${isPrint ? 'grid-cols-2 gap-3' : 'grid-cols-1 md:grid-cols-2 gap-3.5'}`}>
        {IP_GUIDE_STEPS.map((st) => {
          const Icon = st.icon;
          return (
            <div
              key={st.step}
              className={`rounded-xl border border-slate-200 border-t-4 ${st.accent} ${
                isPrint ? 'p-3' : 'p-4'
              } space-y-1.5 break-inside-avoid`}
            >
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-teal-700 shrink-0">
                  <Icon className="w-4 h-4" />
                </span>
                <div>
                  <span className="text-[10px] font-mono font-bold text-teal-700 uppercase block">
                    Step {st.step}
                  </span>
                  {showEn && (
                    <h3 className={`${isPrint ? 'text-xs' : 'text-sm'} font-bold text-slate-900 leading-tight`}>
                      {st.titleEn}
                    </h3>
                  )}
                </div>
              </div>
              {showKn && (
                <p className={`${isPrint ? 'text-[11px]' : 'text-xs'} font-bold text-teal-900 leading-snug`}>
                  {st.titleKn}
                </p>
              )}
              {showEn && (
                <p className={`${isPrint ? 'text-[10px]' : 'text-xs'} text-slate-700 leading-relaxed`}>
                  {st.descEn}
                </p>
              )}
              {showKn && (
                <p className={`${isPrint ? 'text-[10px]' : 'text-xs'} text-slate-600 leading-relaxed`}>
                  {st.descKn}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Status Meanings Legend */}
      <div className="space-y-2.5 break-inside-avoid">
        <h3 className={`${isPrint ? 'text-xs' : 'text-sm'} font-bold text-slate-900 border-b border-slate-200 pb-1.5`}>
          {showEn ? 'What Each Status Means' : ''}
          {showEn && showKn ? ' · ' : ''}
          {showKn ? 'ಪ್ರತಿ ಸ್ಥಿತಿಯ ಅರ್ಥ' : ''}
        </h3>
        <div className={`grid ${isPrint ? 'grid-cols-2 gap-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5'}`}>
          {IP_STATUS_MEANINGS.map((st) => (
            <div key={st.en} className={`rounded-lg border p-2.5 ${st.badgeClass}`}>
              {showEn && <p className="text-xs font-bold leading-snug">{st.en}</p>}
              {showKn && <p className="text-[11.5px] font-bold leading-snug">{st.kn}</p>}
              {showEn && <p className="text-[11px] opacity-90 mt-0.5 leading-snug">{st.noteEn}</p>}
              {showKn && <p className="text-[10.5px] opacity-85 leading-snug">{st.noteKn}</p>}
            </div>
          ))}
        </div>
      </div>

      {/* Helpful Tips & Privacy Reassurance */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-4 space-y-2 break-inside-avoid">
        <h3 className="text-xs sm:text-sm font-bold text-teal-900 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
          <span>
            {showEn ? 'Important Information for Insured Persons' : ''}
            {showEn && showKn ? ' · ' : ''}
            {showKn ? 'ವಿಮಾದಾರರಿಗೆ ಪ್ರಮುಖ ಮಾಹಿತಿ' : ''}
          </span>
        </h3>
        <ul className="space-y-1.5 text-[11px] sm:text-xs text-slate-700 leading-snug">
          {IP_HELP_TIPS.map((tip, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="text-teal-700 font-bold shrink-0">•</span>
              <span>
                {showEn && <span className="block font-medium text-slate-900">{tip.en}</span>}
                {showKn && <span className="block text-slate-600">{tip.kn}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      {/* Top Action Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {guideTab === 'hr_ppt' ? (
                <Presentation className="w-5 h-5 text-teal-700 shrink-0" />
              ) : (
                <GraduationCap className="w-5 h-5 text-teal-700 shrink-0" />
              )}
              <h1 className="text-sm sm:text-base font-bold text-slate-900">
                {guideTab === 'staff'
                  ? 'Training Guide & Workflow Chart'
                  : guideTab === 'ip'
                    ? 'IP Guide — How to Check Bill Status'
                    : 'HR Presentation Builder (.pptx)'}
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {guideTab === 'staff'
                ? 'Bilingual English & Kannada printable poster and staff training pack.'
                : guideTab === 'ip'
                  ? 'Simple bilingual A4 notice-board poster for Insured Persons (ವಿಮಾದಾರರಿಗೆ ಮಾರ್ಗದರ್ಶಿ).'
                  : `Upload screenshots and download a ready ${HR_PPT_TOTAL_SLIDES}-slide PowerPoint deck for HR submission.`}
            </p>
          </div>

          <div
            className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-100 p-0.5 gap-0.5"
            role="tablist"
            aria-label="Training section"
          >
            <button
              type="button"
              role="tab"
              aria-selected={guideTab === 'staff'}
              onClick={() => {
                setGuideTab('staff');
                setPrintNotice(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                guideTab === 'staff'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Staff Training</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={guideTab === 'ip'}
              onClick={() => {
                setGuideTab('ip');
                setPrintNotice(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                guideTab === 'ip'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>IP Guide (Check Status)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={guideTab === 'hr_ppt'}
              onClick={() => {
                setGuideTab('hr_ppt');
                setPrintNotice(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 ${
                guideTab === 'hr_ppt'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Presentation className="w-3.5 h-3.5" />
              <span>HR PPT (.pptx)</span>
            </button>
          </div>
        </div>

        {guideTab !== 'hr_ppt' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
            <div
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
              role="group"
              aria-label="Guide language"
            >
              {(
                [
                  ['both', 'EN + KN'],
                  ['en', 'English'],
                  ['kn', 'ಕನ್ನಡ'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setDisplayLang(val)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    displayLang === val
                      ? 'bg-white text-teal-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {guideTab === 'staff' ? (
                <>
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadPosterPdf()}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-teal-700 bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingPdf ? 'Saving...' : 'Poster PDF (A4)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingPackPdf}
                    onClick={() => void handleDownloadFullPackPdf()}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-teal-700 bg-white text-teal-800 hover:bg-teal-50 disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingPackPdf ? 'Saving...' : 'Full Pack PDF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePrint('poster')}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Poster (A4)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePrint('full_pack')}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Full Pack</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={downloadingIpPdf}
                    onClick={() => void handleDownloadIpGuidePdf()}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-teal-700 bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingIpPdf ? 'Saving...' : 'Download IP Poster PDF (A4)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePrint('ip_guide')}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print IP Poster (A4)</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {printNotice && (
        <div className="no-print bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <span>
            If the browser print dialog did not open inside this preview or mobile screen, download the print-ready PDF instead:
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void (printNotice === 'poster'
                  ? handleDownloadPosterPdf()
                  : printNotice === 'ip_guide'
                    ? handleDownloadIpGuidePdf()
                    : handleDownloadFullPackPdf())
              }
              className="px-2.5 py-1 text-[11px] font-bold rounded-md bg-teal-700 text-white hover:bg-teal-800 inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span>
                {printNotice === 'poster'
                  ? 'Save Poster PDF (A4)'
                  : printNotice === 'ip_guide'
                    ? 'Save IP Poster PDF (A4)'
                    : 'Save Full Pack PDF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPrintNotice(null)}
              className="px-2 py-1 text-[11px] font-semibold text-amber-900 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Screen Preview */}
      {guideTab === 'staff' ? (
        <>
          {renderWorkflowPoster(false)}
          {renderRoleGuideAndImage(false)}
          {renderFormatsReference(false)}
          {renderReportsMasterGuide(false)}
          {renderMisDeepDive(false)}
          {renderDosDontsAndQuiz(false, showQuizAnswers)}
        </>
      ) : guideTab === 'ip' ? (
        renderIpGuide(false)
      ) : (
        <HrPresentationBuilder />
      )}

      {/* Always-mounted isolated Print Portal so window.print() fires synchronously */}
      {createPortal(
        <div
          id="a4-training-print-portal"
          className="hidden print:block bg-white text-slate-900"
        >
          <div className="training-staff-pages">
            {renderWorkflowPoster(true)}
            <div className="training-extra-pages">
              {renderRoleGuideAndImage(true)}
              {renderFormatsReference(true)}
              {renderReportsMasterGuide(true)}
              {renderMisDeepDive(true)}
              {renderDosDontsAndQuiz(true, showQuizAnswers)}
            </div>
          </div>
          <div className="training-ip-pages">
            {renderIpGuide(true)}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
