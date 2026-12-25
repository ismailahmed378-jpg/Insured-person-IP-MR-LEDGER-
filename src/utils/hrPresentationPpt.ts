import { OFFICE_INFO } from '../types/claims';
import { KANNADA_OFFICE_INFO } from './nudiKannada';

export interface HrPptSlideSlot {
  id: string;
  slideNumber: number;
  title: string;
  subtitle: string;
  captureHint: string;
  setupSteps: string[];
  exampleLabel: string;
  exampleLines: string[];
  highlights: string[];
}

export interface HrPptMeta {
  submittedBy: string;
  designation: string;
  submissionDate: string;
  officeName: string;
  portalUrl: string;
}

export interface UploadedScreenshot {
  dataUrl: string;
  fileName: string;
  width: number;
  height: number;
}

export const HR_PPT_SCREENSHOT_SLOTS: HrPptSlideSlot[] = [
  {
    id: 'login',
    slideNumber: 4,
    title: 'Login Page & Role-Based Entry',
    subtitle: 'Secure staff sign-in with public status shortcut',
    captureHint: 'Capture the full Login page before signing in.',
    setupSteps: [
      'Staff sign in using Admin-issued 7-digit Username & Password.',
      'Office Admin signs in using verified Google Email ID only.',
      'Public visitors tap Check Bill Status without any login.',
    ],
    exampleLabel: 'Example Login',
    exampleLines: [
      'Staff Username: @2480179',
      'Role Access: Auto-loaded per user',
      'Public Lookup: Hidden when Status is OFF',
    ],
    highlights: ['Verified Admin Google lock', 'Zero self-registration'],
  },
  {
    id: 'first_login',
    slideNumber: 5,
    title: 'First-Login Setup & MPIN Lock',
    subtitle: 'Forced credential change and idle privacy protection',
    captureHint: 'Capture the First-Login Password screen or MPIN Lock overlay.',
    setupSteps: [
      'New staff must replace the default password on first login.',
      'Optional 7-digit preferred username confirmation.',
      '4-digit MPIN auto-locks idle screens after 10 minutes.',
    ],
    exampleLabel: 'Security Defaults',
    exampleLines: [
      'Idle Auto-Lock: 5 / 10 / 15 / 30 min',
      'Privacy Wall: Blurs when switching tabs',
      'MPIN Change: Security menu (top bar)',
    ],
    highlights: ['Protects bank & claim data', 'Per-user MPIN hash'],
  },
  {
    id: 'dashboard',
    slideNumber: 6,
    title: 'Dashboard & Admin Quick Controls',
    subtitle: 'Live summary, ESI Hospital approval banner & ₹10,000 slab tracking',
    captureHint: 'Capture the Dashboard showing KPI cards, pipeline bar & Quick Actions.',
    setupSteps: [
      'Switch between Today, This Month, or All Records (shows Rejected stage when present).',
      'Grievance Cell bills awaiting ESI Hospital, Mysore approval appear in a separate banner.',
      'Admin sets QR Link once and toggles Public Portal: Live / Paused.',
    ],
    exampleLabel: 'Sample KPI Snapshot',
    exampleLines: [
      'Date Filter: All Records (Current FY)',
      'Slab 01 (> ₹10,000): 4 bills · ₹62,400',
      'Slab 02 (≤ ₹10,000): 11 bills · ₹48,900',
    ],
    highlights: ['Zero manual tallying', 'Public Portal: Live / Paused'],
  },
  {
    id: 'bill_receive',
    slideNumber: 7,
    title: 'Bill Receive & Grievance Cell Approval',
    subtitle: '10-digit IP lock, auto bank lookup & ESI Hospital, Mysore tracking',
    captureHint: 'Capture the Bill Receive form filled with a sample/test bill.',
    setupSteps: [
      'Auto-generates S.No, Financial Year & Received Date; bank details link by IP.',
      'Name as per Bank Account is entered in English only (never auto-copied) & auto-fetches to Annexure.',
      'Grievance Cell Form: ERC File No. & Token No. optional; all other fields (incl. MLC & empty ddmmyy → dd-mm-yyyy Reg. Date) mandatory; holds until MS approval date.',
    ],
    exampleLabel: 'Sample Grievance Flow',
    exampleLines: [
      'Sent to ESI Hospital, Mysore (Manual Date)',
      'Status: Approved / Objection (Manual Date)',
      'Official logo form · A4 / Legal / A5 print',
    ],
    highlights: ['Hospital approval gate', 'Single-page form + logo'],
  },
  {
    id: 'ack_slip',
    slideNumber: 8,
    title: 'A4 Acknowledgement Slips & QR Code',
    subtitle: 'Straight-cut receipts with reusable A4 sheet printing',
    captureHint: 'Capture the Acknowledgement Slip preview modal showing the QR code.',
    setupSteps: [
      'Choose Single Strip, Double Copy, or Full Sheet (8 per A4).',
      'Tick multiple bills of the same IP to Combine into 1 slip.',
      'Pick Row 1–8 to reuse A4 cleanly (10 mm safe top margin, full Kannada spacing).',
    ],
    exampleLabel: 'QR Guide & Reprint',
    exampleLines: [
      'QR Label: Scan QR · Last 4 / Scan All (N)',
      'Footer: Built-in EN + KN camera/Lens scan guide',
      'Output: Direct Print (no Row 1 header) or A4 PDF',
    ],
    highlights: ['Bilingual EN + KN + QR guide', 'Cuts paper waste by 8x'],
  },
  {
    id: 'verifier',
    slideNumber: 9,
    title: 'Verifier, Objections & DC Bill Prep',
    subtitle: 'Scrutiny workflow, objection tracking & sanction statements',
    captureHint: 'Capture the Verifier / Pharmacist Case Work screen.',
    setupSteps: [
      'Review prescriptions, bills & documents sent from Bill Receive.',
      'Raise Objection with reason — returns bill to Bill Receive automatically.',
      'For > ₹10,000 bills, log MS, ESI Hospital, Mysore Sent, Return/Approved or Objection Date & Approved ₹ (Payment locked until approved).',
      'Prepare sanctioned DC Bills grouped by ₹10,000 slab.',
    ],
    exampleLabel: 'Sample Objection Flow',
    exampleLines: [
      'Reason: Original hospital bill missing',
      'Status: Returned → Objection Bills tab',
      'Public View: Shows exact reason to IP',
    ],
    highlights: ['MS (>10k) Payment Gate', 'Slab-wise sanction totals'],
  },
  {
    id: 'payment',
    slideNumber: 10,
    title: 'Payment Section & UTR Settlement',
    subtitle: 'End-to-end payment forwarding and release tracking',
    captureHint: 'Capture the Payment Section table or print preview.',
    setupSteps: [
      'Receive approved DC Bills from the Verifier stage.',
      'Generate Payment Section print sheets for accounts processing.',
      'Mark bills settled with payment date and UTR reference (auto-syncs Claim status & Public Tracker).',
    ],
    exampleLabel: 'Sample Settlement',
    exampleLines: [
      'Approved Amount: ₹11,800.00',
      'Payment Status: Sent → Paid / Settled',
      'Public Display: Masked A/C ••••4321 only',
    ],
    highlights: ['No full bank digits publicly', 'Complete settlement record'],
  },
  {
    id: 'bank_directory',
    slideNumber: 11,
    title: 'IP Bank Details Directory',
    subtitle: 'English-only bank records with duplicate checks & Sync Open Bills',
    captureHint: 'Capture the IP Bank Details directory (use dummy/blurred records).',
    setupSteps: [
      'Stores Name as per Bank Account (EN only), A/C No., Bank, Branch, IFSC & MICR once per IP.',
      'Flags Duplicate A/C, incomplete 11-char IFSC / 9-digit MICR, & bill mismatches.',
      'Includes filter chips, CSV & Excel (.xlsx) Export, Print Register (A4/Legal/A5/Letter, safe 5 mm margins), Sync Open Bills & mobile cards.',
    ],
    exampleLabel: 'Sample Masked Entry',
    exampleLines: [
      'IP: 4901234567 · SBI, Belawadi Branch',
      'A/C: ••••••••4321 · IFSC: SBIN0001234',
      'Auto-fetches to Payment Annexure (EN only)',
    ],
    highlights: ['Duplicate A/C & IFSC checks', 'CSV + Excel + Sync Open Bills'],
  },
  {
    id: 'reports',
    slideNumber: 12,
    title: 'MIS Reports: Deep-Dive & Year-End Summary',
    subtitle: 'Exact reconciliation, 4-stage split, 12-Month ₹ & multi-size Chrome print',
    captureHint: 'Capture the MIS Reports Year-wise view showing the Year-End Settlement Summary.',
    setupSteps: [
      'Live Pending & Budget tab + Dashboard Action Strip: Pending Bills, Budget Required (₹), Aging Buckets (0–15d / 16–30d / 31–60d / 60+d) & Overdue alerts.',
      '1-click Slab Period Toggles: "≤ ₹10,000 · 3 Months" & "> ₹10,000 · 6 Months" + Year-wise Opening/Settled/Closing reconciliation.',
      'All registers in one hub: MS Sanction (>10k), DC Bills, MR/IP Bill Book, Grievance History, Objections & Spectacles (5-Yr).',
    ],
    exampleLabel: 'Export & Audit Tools',
    exampleLines: [
      '• Print: A4 / Legal / A5 / Letter (5 mm safe)',
      '• Excel: Budget Summary, Year-End & MS >10k',
      '• Period Toggle: All Time vs Active Period',
    ],
    highlights: ['3M (≤10k) / 6M (>10k) toggles', 'Audit-ready Year-End & Aging'],
  },
  {
    id: 'spectacles_5yr',
    slideNumber: 13,
    title: 'Spectacles 5-Year Rule & Auto DC Objection',
    subtitle: 'Prevents repeat claims & auto-fills last 5-yr DC Bill details in Objection',
    captureHint: 'Capture the Spectacles (5-Yr) MIS tab or Bill Receive auto-objection box.',
    setupSteps: [
      'Enforces 1 Spectacles claim every 5 yrs per IP & member (Son/Daughter separated by name; Rejected ignored).',
      'On repeat within 5 yrs, auto-fetches previous S.No, DC Bill No./Date, Claim/Sanctioned ₹, UTR & Next Eligible Date.',
      'Pre-fills Objection column directly in Bill Receive & Verifier Objection Modal (1-click "Object (Auto DC Details)").',
    ],
    exampleLabel: 'Auto-Fetched Objection Details',
    exampleLines: [
      '• Prev S.No, DC Bill No. & DC Bill Date',
      '• Claim / Sanctioned ₹, Status & Bank UTR',
      '• Next Eligible Date (+5 yrs) & Days Left',
    ],
    highlights: ['Zero manual DC Bill lookup', 'Audit-ready Objection column'],
  },
  {
    id: 'team_roles',
    slideNumber: 14,
    title: 'Usernames & Multi-Role Access Control',
    subtitle: 'Admin-managed staff accounts with granular permissions',
    captureHint: 'Capture the Usernames & Roles management tab.',
    setupSteps: [
      'Admin creates 7-digit staff logins with default password.',
      'Assign one or multiple roles per staff member + view the Role Permission Matrix (incl. MS Sanction >10k) & export Staff CSV.',
      'Activate, deactivate, or reset staff passwords instantly.',
    ],
    exampleLabel: 'Available Roles',
    exampleLines: [
      '• Bill Receive (Intake & Ack Slips)',
      '• Verifier / Pharmacist (DC Bills & Pay)',
      '• MIS Report · Admin (Full Control)',
    ],
    highlights: ['Least-privilege security', 'Instant deactivation'],
  },
  {
    id: 'public_status',
    slideNumber: 15,
    title: 'Public IP Bill Status (3-Factor Lock)',
    subtitle: 'Self-service tracking with strong privacy protection',
    captureHint: 'Capture the Public Bill Status lookup result and 6-step timeline.',
    setupSteps: [
      'IP scans QR slip (or opens link) and enters Last 4 Mobile digits.',
      'Lookup uses SHA-256 hash — zero mobile digits stored publicly.',
      'Combined multi-bill slips display every bill together.',
    ],
    exampleLabel: 'Sample Lookup Check',
    exampleLines: [
      'Inputs: IP 4901234567 + 12/2026-2027',
      'Lock: Last 4 Mobile digits (masked ••••)',
      'Shows: Stage, Claim/Sanction, Objection',
    ],
    highlights: ['Bilingual EN + KN timeline', 'No staff login required'],
  },
  {
    id: 'standalone_site',
    slideNumber: 16,
    title: 'Standalone Status Site & QR Link Setup',
    subtitle: 'Public-only website with zero staff login or internal code',
    captureHint: 'Capture the QR Link Settings modal or standalone status page.',
    setupSteps: [
      'Open Dashboard → QR Link to download index.html & logo.',
      'Host free on Firebase Hosting, Netlify Drop, or Cloudflare Pages.',
      'Paste the live https:// URL once & Save for All Computers.',
    ],
    exampleLabel: 'Office-Wide Control',
    exampleLines: [
      'Syncs across every counter PC via cloud',
      'Public Portal: Live / Paused (Maintenance notice)',
      'No staff data or bank info in public code',
    ],
    highlights: ['Strongest public separation', 'Free zero-build hosting'],
  },
  {
    id: 'bilingual_training',
    slideNumber: 17,
    title: 'Bilingual (EN/KN), Nudi 6 & Training Pack',
    subtitle: 'Unified Public Sans fonts, Kannada typing & printable guides',
    captureHint: 'Capture the Training Guide (Staff Training or IP Notice-Board Poster).',
    setupSteps: [
      'Toggle EN, ಕನ್ನಡ, or Both — clean two-line stacked labels on desktop & mobile.',
      'Type Kannada with built-in Nudi 6 (Phonetic / KaGaPa) or virtual keypad.',
      'Print A4 Staff Training Pack (incl. MIS Deep-Dive & Spectacles 5-Yr) & IP Notice-Board Poster.',
    ],
    exampleLabel: 'Included Guides',
    exampleLines: [
      '• Staff Workflow Poster (A4 PDF)',
      '• MIS Deep-Dive + Spectacles 5-Yr Guide',
      '• Separate IP Notice-Board Poster (A4)',
    ],
    highlights: ['Unified Public Sans fonts', 'Synced Both-language mode'],
  },
  {
    id: 'mobile_pwa',
    slideNumber: 18,
    title: 'Mobile, Tablet & Installable PWA View',
    subtitle: 'Responsive design built for phones, tablets & desktops',
    captureHint: 'Capture the app on a phone screen (or narrow browser window).',
    setupSteps: [
      'Install directly on Android, iPhone, or Desktop Chrome as a PWA app.',
      'Bottom thumb navigation with safe padding & wrapped MIS tabs on desktop laptops.',
      'No-zoom 16px mobile inputs, card view in Verifier & sticky Save buttons (Esc to close).',
    ],
    exampleLabel: 'Chrome & Mobile Polish',
    exampleLines: [
      '• Card view: Dashboard, Intake, Verifier, Bank',
      '• Chrome print: Background graphics · Default margins',
      '• Safe 90dvh popups + Esc close & no-zoom inputs',
    ],
    highlights: ['Works anywhere securely', 'Zero Play Store needed'],
  },
];

const NAVY = '0F3D5E';
const TEAL = '0F766E';
const TEAL_SOFT = 'EFF6FA';
const TEAL_BG = 'F0FDFA';
const SLATE_900 = '0F172A';
const SLATE_700 = '334155';
const SLATE_500 = '64748B';
const SLATE_300 = 'CBD5E1';
const SLATE_200 = 'E2E8F0';
const CANVAS = 'F6F7F9';
const WHITE = 'FFFFFF';
const AMBER_BG = 'FFFBEB';
const AMBER_TEXT = '92400E';
const EMERALD_BG = 'ECFDF5';
const EMERALD_TEXT = '065F46';

const FONT = 'Calibri';

async function loadImageAsDataUrl(url: string): Promise<UploadedScreenshot | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(blob);
    });
    const dims = await getImageDimensions(dataUrl);
    return {
      dataUrl,
      fileName: 'logo.png',
      width: dims.width,
      height: dims.height,
    };
  } catch {
    return null;
  }
}

export function getImageDimensions(
  dataUrl: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || 1600,
        height: img.naturalHeight || 900,
      });
    img.onerror = () => resolve({ width: 1600, height: 900 });
    img.src = dataUrl;
  });
}

function fitContain(
  imgW: number,
  imgH: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): { x: number; y: number; w: number; h: number } {
  const safeW = Math.max(1, imgW);
  const safeH = Math.max(1, imgH);
  const imgRatio = safeW / safeH;
  const boxRatio = boxW / boxH;
  let w = boxW;
  let h = boxH;
  if (imgRatio > boxRatio) {
    w = boxW;
    h = boxW / imgRatio;
  } else {
    h = boxH;
    w = boxH * imgRatio;
  }
  return {
    x: boxX + (boxW - w) / 2,
    y: boxY + (boxH - h) / 2,
    w,
    h,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function addSlideChrome(slide: any, pageNum: number, totalPages: number, kicker: string, title: string, subtitle?: string) {
  slide.background = { color: CANVAS };

  // Top accent bar
  slide.addShape('rect', {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.08,
    fill: { color: TEAL },
    line: { type: 'none' },
  });

  // Header band
  slide.addShape('rect', {
    x: 0,
    y: 0.08,
    w: 13.333,
    h: 1.02,
    fill: { color: WHITE },
    line: { color: SLATE_200, width: 0.75 },
  });

  slide.addText(kicker.toUpperCase(), {
    x: 0.5,
    y: 0.18,
    w: 10.5,
    h: 0.22,
    fontFace: FONT,
    fontSize: 9.5,
    bold: true,
    color: TEAL,
    charSpacing: 1.2,
  });

  slide.addText(title, {
    x: 0.5,
    y: 0.38,
    w: 11.4,
    h: 0.42,
    fontFace: FONT,
    fontSize: 21,
    bold: true,
    color: NAVY,
  });

  if (subtitle) {
    slide.addText(subtitle, {
      x: 0.5,
      y: 0.77,
      w: 11.4,
      h: 0.24,
      fontFace: FONT,
      fontSize: 10.5,
      color: SLATE_500,
    });
  }

  // Slide number pill in header right
  slide.addShape('roundRect', {
    x: 11.95,
    y: 0.36,
    w: 0.88,
    h: 0.42,
    fill: { color: TEAL_SOFT },
    line: { color: 'B6D5E7', width: 0.75 },
    rectRadius: 0.08,
  });
  slide.addText(`${pageNum} / ${totalPages}`, {
    x: 11.95,
    y: 0.36,
    w: 0.88,
    h: 0.42,
    fontFace: FONT,
    fontSize: 10,
    bold: true,
    color: NAVY,
    align: 'center',
    valign: 'middle',
  });

  // Footer
  slide.addShape('line', {
    x: 0.5,
    y: 7.06,
    w: 12.333,
    h: 0,
    line: { color: SLATE_200, width: 0.6 },
  });
  slide.addText(`${OFFICE_INFO.dispensary}  |  INSURED PERSON (IP) MR LEDGER`, {
    x: 0.5,
    y: 7.12,
    w: 9.5,
    h: 0.25,
    fontFace: FONT,
    fontSize: 8.5,
    color: SLATE_500,
  });
  slide.addText('HR Project Submission Deck', {
    x: 10.0,
    y: 7.12,
    w: 2.833,
    h: 0.25,
    fontFace: FONT,
    fontSize: 8.5,
    color: SLATE_500,
    align: 'right',
  });
}

export async function generateHrPresentationPptx(
  meta: HrPptMeta,
  screenshots: Record<string, UploadedScreenshot>,
  onProgress?: (status: string) => void
): Promise<void> {
  onProgress?.('Loading PowerPoint engine...');
  const pptxMod = await import('pptxgenjs');
  const PptxGenJS = pptxMod.default;
  const pptx = new PptxGenJS();

  pptx.layout = 'LAYOUT_WIDE'; // 13.333" x 7.5"
  pptx.author = meta.submittedBy || OFFICE_INFO.dispensary;
  pptx.company = OFFICE_INFO.dispensary;
  pptx.subject = 'Insured Person (IP) Medical Reimbursement Digital Ledger';
  pptx.title = 'INSURED PERSON (IP) MR LEDGER — HR Project Presentation';

  const TOTAL_SLIDES = 18;
  const logo = await loadImageAsDataUrl(OFFICE_INFO.logoPath);

  // ---------------------------------------------------------------------------
  // SLIDE 1: COVER SLIDE
  // ---------------------------------------------------------------------------
  onProgress?.(`Building slide 1 of ${TOTAL_SLIDES}...`);
  const s1 = pptx.addSlide();
  s1.background = { color: NAVY };

  // Decorative teal right panel
  s1.addShape('rect', {
    x: 9.35,
    y: 0,
    w: 3.983,
    h: 7.5,
    fill: { color: TEAL },
    line: { type: 'none' },
  });
  s1.addShape('rect', {
    x: 0,
    y: 0,
    w: 9.35,
    h: 0.14,
    fill: { color: '14B8A6' },
    line: { type: 'none' },
  });

  // White card for logo on right panel
  s1.addShape('roundRect', {
    x: 10.18,
    y: 1.55,
    w: 2.35,
    h: 2.35,
    fill: { color: WHITE },
    line: { type: 'none' },
    rectRadius: 0.18,
  });
  if (logo) {
    const fitted = fitContain(logo.width, logo.height, 10.43, 1.8, 1.85, 1.85);
    s1.addImage({
      data: logo.dataUrl,
      x: fitted.x,
      y: fitted.y,
      w: fitted.w,
      h: fitted.h,
    });
  }

  s1.addText('PROJECT HIGHLIGHTS', {
    x: 9.85,
    y: 4.35,
    w: 3.0,
    h: 0.28,
    fontFace: FONT,
    fontSize: 9.5,
    bold: true,
    color: 'CCFBF1',
    charSpacing: 1.4,
    align: 'center',
  });
  s1.addText(
    [
      { text: '100% Paper-Saving Ack Slips\n', options: { breakLine: false } },
      { text: 'Bilingual (English + Kannada)\n', options: { breakLine: false } },
      { text: '3-Factor Public QR Tracking\n', options: { breakLine: false } },
      { text: 'Auto MIS & DC Bill Reports\n', options: { breakLine: false } },
      { text: 'Desktop & Mobile PWA App', options: { breakLine: false } },
    ],
    {
      x: 9.8,
      y: 4.72,
      w: 3.1,
      h: 1.7,
      fontFace: FONT,
      fontSize: 12.5,
      color: WHITE,
      align: 'center',
      lineSpacingMultiple: 1.35,
    }
  );

  // Left main cover content
  s1.addText(OFFICE_INFO.government.toUpperCase(), {
    x: 0.75,
    y: 0.9,
    w: 8.1,
    h: 0.3,
    fontFace: FONT,
    fontSize: 11,
    bold: true,
    color: '99F6E4',
    charSpacing: 1.2,
  });
  s1.addText(meta.officeName || OFFICE_INFO.dispensary, {
    x: 0.75,
    y: 1.22,
    w: 8.1,
    h: 0.32,
    fontFace: FONT,
    fontSize: 13.5,
    bold: true,
    color: WHITE,
  });
  s1.addText(KANNADA_OFFICE_INFO.dispensary, {
    x: 0.75,
    y: 1.54,
    w: 8.1,
    h: 0.28,
    fontFace: 'Noto Sans Kannada',
    fontSize: 11.5,
    color: 'CBD5E1',
  });

  s1.addText('INSURED PERSON (IP)\nMEDICAL REIMBURSEMENT\nDIGITAL LEDGER', {
    x: 0.75,
    y: 2.25,
    w: 8.2,
    h: 2.05,
    fontFace: FONT,
    fontSize: 34,
    bold: true,
    color: WHITE,
    lineSpacingMultiple: 1.12,
  });

  s1.addText(
    'Complete Setup Guide, Screenshots & Worked Examples — HR Project Submission',
    {
      x: 0.75,
      y: 4.45,
      w: 7.9,
      h: 0.45,
      fontFace: FONT,
      fontSize: 14,
      color: 'CCFBF1',
    }
  );

  // Metadata card at bottom-left
  s1.addShape('roundRect', {
    x: 0.75,
    y: 5.25,
    w: 7.95,
    h: 1.45,
    fill: { color: '144B70' },
    line: { color: '2B6B94', width: 0.75 },
    rectRadius: 0.12,
  });
  const submitterText = [
    meta.submittedBy ? `Submitted By: ${meta.submittedBy}` : 'Submitted By: Office Administration',
    meta.designation ? `Designation: ${meta.designation}` : 'Department: ESI Medical Services',
    meta.submissionDate ? `Date: ${meta.submissionDate}` : '',
    meta.portalUrl ? `Live Portal: ${meta.portalUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  s1.addText(submitterText, {
    x: 1.0,
    y: 5.42,
    w: 7.45,
    h: 1.12,
    fontFace: FONT,
    fontSize: 11.5,
    color: WHITE,
    valign: 'middle',
    lineSpacingMultiple: 1.32,
  });

  // ---------------------------------------------------------------------------
  // SLIDE 2: EXECUTIVE SUMMARY (BEFORE VS AFTER)
  // ---------------------------------------------------------------------------
  onProgress?.(`Building slide 2 of ${TOTAL_SLIDES}...`);
  const s2 = pptx.addSlide();
  addSlideChrome(
    s2,
    2,
    TOTAL_SLIDES,
    'Executive Summary',
    'Why We Built the Digital MR Bill Ledger',
    'Replacing manual registers with a secure, bilingual, trackable reimbursement portal'
  );

  // Before Card
  s2.addShape('roundRect', {
    x: 0.55,
    y: 1.45,
    w: 5.95,
    h: 4.15,
    fill: { color: WHITE },
    line: { color: 'FECACA', width: 1.2 },
    rectRadius: 0.12,
  });
  s2.addShape('rect', {
    x: 0.55,
    y: 1.45,
    w: 5.95,
    h: 0.52,
    fill: { color: 'FEF2F2' },
    line: { type: 'none' },
  });
  s2.addText('BEFORE  ·  Manual Register Process', {
    x: 0.8,
    y: 1.54,
    w: 5.4,
    h: 0.34,
    fontFace: FONT,
    fontSize: 13.5,
    bold: true,
    color: '991B1B',
  });
  const beforeItems = [
    'Handwritten bill entry caused duplicate IP & bank typos.',
    'Full paper sheets used for tiny acknowledgement slips.',
    'Insured Persons visited the counter repeatedly just to ask status.',
    'Objection reasons and return tracking required searching registers.',
    'Monthly ₹10,000 slab totals and DC Bills compiled manually in Excel.',
    'No role-based login, audit trail, or idle screen lock.',
  ];
  s2.addText(
    beforeItems.map((t) => ({ text: t, options: { bullet: true } })),
    {
      x: 0.8,
      y: 2.15,
      w: 5.45,
      h: 3.2,
      fontFace: FONT,
      fontSize: 12.5,
      color: SLATE_700,
      lineSpacingMultiple: 1.4,
      paraSpaceAfter: 6,
    }
  );

  // After Card
  s2.addShape('roundRect', {
    x: 6.83,
    y: 1.45,
    w: 5.95,
    h: 4.15,
    fill: { color: WHITE },
    line: { color: '99F6E4', width: 1.2 },
    rectRadius: 0.12,
  });
  s2.addShape('rect', {
    x: 6.83,
    y: 1.45,
    w: 5.95,
    h: 0.52,
    fill: { color: EMERALD_BG },
    line: { type: 'none' },
  });
  s2.addText('AFTER  ·  INSURED PERSON (IP) MR LEDGER', {
    x: 7.08,
    y: 1.54,
    w: 5.4,
    h: 0.34,
    fontFace: FONT,
    fontSize: 13.5,
    bold: true,
    color: EMERALD_TEXT,
  });
  const afterItems = [
    '10-digit IP lock + automatic bank detail linking per Insured Person.',
    '8 straight-cut Ack Slips per A4 sheet with Row 1–8 reuse & QR code.',
    '24/7 private QR bill status check protected by Last-4 Mobile lock.',
    'Built-in Objection workflow clearly informs both staff and IPs.',
    'Instant ₹10,000 slab summary, DC Bills, Payment Prints & MIS PDFs.',
    'Admin-only Google login, 7-digit staff accounts & 4-digit MPIN lock.',
  ];
  s2.addText(
    afterItems.map((t) => ({ text: t, options: { bullet: true } })),
    {
      x: 7.08,
      y: 2.15,
      w: 5.45,
      h: 3.2,
      fontFace: FONT,
      fontSize: 12.5,
      color: SLATE_900,
      lineSpacingMultiple: 1.4,
      paraSpaceAfter: 6,
    }
  );

  // Bottom 4 impact cards
  const metrics = [
    { val: '8×', lbl: 'Slips per A4 Sheet' },
    { val: '3-Factor', lbl: 'SHA-256 QR Lock' },
    { val: 'EN + KN', lbl: 'Bilingual & Nudi 6' },
    { val: '100%', lbl: 'Desktop & Mobile PWA' },
  ];
  metrics.forEach((m, idx) => {
    const x = 0.55 + idx * 3.11;
    s2.addShape('roundRect', {
      x,
      y: 5.88,
      w: 2.9,
      h: 0.92,
      fill: { color: NAVY },
      line: { type: 'none' },
      rectRadius: 0.1,
    });
    s2.addText(m.val, {
      x,
      y: 5.98,
      w: 2.9,
      h: 0.4,
      fontFace: FONT,
      fontSize: 20,
      bold: true,
      color: '99F6E4',
      align: 'center',
    });
    s2.addText(m.lbl, {
      x,
      y: 6.4,
      w: 2.9,
      h: 0.28,
      fontFace: FONT,
      fontSize: 10.5,
      color: WHITE,
      align: 'center',
    });
  });

  // ---------------------------------------------------------------------------
  // SLIDE 3: END-TO-END WORKFLOW DIAGRAM
  // ---------------------------------------------------------------------------
  onProgress?.(`Building slide 3 of ${TOTAL_SLIDES}...`);
  const s3 = pptx.addSlide();
  addSlideChrome(
    s3,
    3,
    TOTAL_SLIDES,
    'System Architecture & Workflow',
    'End-to-End Medical Reimbursement Bill Lifecycle',
    'How a single bill moves securely from counter receipt to bank payment & public tracking'
  );

  const flowSteps = [
    { num: '01', title: 'Bill Receive', desc: '10-digit IP lock,\nauto bank fill,\nauto S.No & date', color: NAVY },
    { num: '02', title: 'Ack Slip + QR', desc: 'Straight-cut A4,\ncombine same IP,\nRow 1–8 reuse', color: TEAL },
    { num: '03', title: 'Verifier', desc: 'Scrutiny check,\nobjection return,\n₹10k slab split', color: '1D4ED8' },
    { num: '04', title: 'DC Bill Prep', desc: 'Sanction amount,\nprint statements,\nauto numbering', color: '0369A1' },
    { num: '05', title: 'Payment / UTR', desc: 'Accounts sheet,\nbank release,\nUTR settled', color: 'B45309' },
    { num: '06', title: 'IP Status Check', desc: 'Scan QR + Last 4\nmobile digits,\n6-step timeline', color: '047857' },
  ];

  flowSteps.forEach((st, i) => {
    const x = 0.45 + i * 2.1;
    s3.addShape('roundRect', {
      x,
      y: 1.85,
      w: 1.9,
      h: 2.35,
      fill: { color: WHITE },
      line: { color: st.color, width: 1.5 },
      rectRadius: 0.12,
    });
    s3.addShape('rect', {
      x,
      y: 1.85,
      w: 1.9,
      h: 0.48,
      fill: { color: st.color },
      line: { type: 'none' },
    });
    s3.addText(st.num, {
      x,
      y: 1.92,
      w: 1.9,
      h: 0.34,
      fontFace: FONT,
      fontSize: 13,
      bold: true,
      color: WHITE,
      align: 'center',
    });
    s3.addText(st.title, {
      x: x + 0.08,
      y: 2.48,
      w: 1.74,
      h: 0.45,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: SLATE_900,
      align: 'center',
      valign: 'middle',
    });
    s3.addText(st.desc, {
      x: x + 0.1,
      y: 3.0,
      w: 1.7,
      h: 1.0,
      fontFace: FONT,
      fontSize: 10.5,
      color: SLATE_500,
      align: 'center',
      lineSpacingMultiple: 1.3,
    });

    if (i < flowSteps.length - 1) {
      s3.addText('→', {
        x: x + 1.88,
        y: 2.75,
        w: 0.24,
        h: 0.45,
        fontFace: FONT,
        fontSize: 18,
        bold: true,
        color: SLATE_500,
        align: 'center',
        valign: 'middle',
      });
    }
  });

  // Lower architecture strip: 3 layers
  const layers = [
    {
      heading: 'STAFF WORKSPACE (PRIVATE)',
      body: 'Protected by verified Admin Google Sign-In & 7-digit staff accounts. Hosts Bill Receive, Verifier, Payment, Bank Details, MIS Reports & Role Management.',
      bg: TEAL_SOFT,
      border: 'B6D5E7',
      color: NAVY,
    },
    {
      heading: 'CLOUD DATABASE & RULES',
      body: 'Cloud Firestore with strict role-based security rules. Public lookup documents hold zero full names, zero full bank digits, and zero mobile digits.',
      bg: AMBER_BG,
      border: 'FDE68A',
      color: AMBER_TEXT,
    },
    {
      heading: 'PUBLIC STATUS PORTAL (READ-ONLY)',
      body: 'Standalone public-only page with zero staff code. Admin toggles Public Portal: Live / Paused (shows Online Bill Status Under Maintenance notice) and manages the QR Link centrally.',
      bg: TEAL_BG,
      border: '99F6E4',
      color: TEAL,
    },
  ];
  layers.forEach((l, i) => {
    const x = 0.5 + i * 4.18;
    s3.addShape('roundRect', {
      x,
      y: 4.78,
      w: 3.96,
      h: 1.85,
      fill: { color: l.bg },
      line: { color: l.border, width: 1.1 },
      rectRadius: 0.12,
    });
    s3.addText(l.heading, {
      x: x + 0.22,
      y: 4.98,
      w: 3.52,
      h: 0.3,
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color: l.color,
      charSpacing: 0.6,
    });
    s3.addText(l.body, {
      x: x + 0.22,
      y: 5.34,
      w: 3.52,
      h: 1.12,
      fontFace: FONT,
      fontSize: 10.8,
      color: SLATE_700,
      lineSpacingMultiple: 1.32,
    });
  });

  // ---------------------------------------------------------------------------
  // SLIDES 4–17: FEATURE & SCREENSHOT SLIDES
  // ---------------------------------------------------------------------------
  for (const slot of HR_PPT_SCREENSHOT_SLOTS) {
    onProgress?.(`Building slide ${slot.slideNumber} of ${TOTAL_SLIDES}...`);
    const slide = pptx.addSlide();
    const shot = screenshots[slot.id];

    addSlideChrome(
      slide,
      slot.slideNumber,
      TOTAL_SLIDES,
      `Setup & Feature Walkthrough  ·  Module ${slot.slideNumber - 3} of ${HR_PPT_SCREENSHOT_SLOTS.length}`,
      slot.title,
      slot.subtitle
    );

    // Left panel: Setup steps + Worked Example + Highlights
    slide.addShape('roundRect', {
      x: 0.5,
      y: 1.35,
      w: 4.25,
      h: 5.45,
      fill: { color: WHITE },
      line: { color: SLATE_200, width: 0.9 },
      rectRadius: 0.12,
    });

    slide.addText('SETUP / HOW TO USE', {
      x: 0.72,
      y: 1.56,
      w: 3.8,
      h: 0.24,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: TEAL,
      charSpacing: 0.8,
    });

    slide.addText(
      slot.setupSteps.map((step, idx) => ({
        text: `${idx + 1}. ${step}`,
        options: { breakLine: idx < slot.setupSteps.length - 1 },
      })),
      {
        x: 0.72,
        y: 1.88,
        w: 3.82,
        h: 2.15,
        fontFace: FONT,
        fontSize: 11.2,
        color: SLATE_900,
        lineSpacingMultiple: 1.3,
        paraSpaceAfter: 7,
      }
    );

    // Example Box
    slide.addShape('roundRect', {
      x: 0.7,
      y: 4.18,
      w: 3.85,
      h: 1.55,
      fill: { color: TEAL_SOFT },
      line: { color: 'B6D5E7', width: 0.8 },
      rectRadius: 0.08,
    });
    slide.addText(slot.exampleLabel.toUpperCase(), {
      x: 0.88,
      y: 4.3,
      w: 3.5,
      h: 0.24,
      fontFace: FONT,
      fontSize: 9,
      bold: true,
      color: NAVY,
      charSpacing: 0.6,
    });
    slide.addText(slot.exampleLines.join('\n'), {
      x: 0.88,
      y: 4.58,
      w: 3.5,
      h: 1.02,
      fontFace: 'Consolas',
      fontSize: 9.8,
      color: SLATE_900,
      lineSpacingMultiple: 1.35,
    });

    // Bottom highlight tags
    slot.highlights.slice(0, 2).forEach((tag, tIdx) => {
      const ty = 5.95 + tIdx * 0.36;
      slide.addShape('roundRect', {
        x: 0.7,
        y: ty,
        w: 3.85,
        h: 0.3,
        fill: { color: EMERALD_BG },
        line: { color: 'A7F3D0', width: 0.6 },
        rectRadius: 0.06,
      });
      slide.addText(`✓  ${tag}`, {
        x: 0.82,
        y: ty,
        w: 3.6,
        h: 0.3,
        fontFace: FONT,
        fontSize: 9.5,
        bold: true,
        color: EMERALD_TEXT,
        valign: 'middle',
      });
    });

    // Right panel: Live Screenshot frame
    const frameX = 5.0;
    const frameY = 1.35;
    const frameW = 7.83;
    const frameH = 5.45;

    slide.addShape('roundRect', {
      x: frameX,
      y: frameY,
      w: frameW,
      h: frameH,
      fill: { color: WHITE },
      line: { color: shot ? SLATE_300 : '94A3B8', width: shot ? 1 : 1.2, dashType: shot ? 'solid' : 'dash' },
      rectRadius: 0.12,
    });

    // Subtle caption bar inside frame top
    slide.addShape('rect', {
      x: frameX + 0.02,
      y: frameY + 0.02,
      w: frameW - 0.04,
      h: 0.34,
      fill: { color: 'F1F5F9' },
      line: { type: 'none' },
    });
    slide.addText(
      shot ? `SCREENSHOT  ·  ${slot.title}` : `SCREENSHOT SLOT  ·  ${slot.title}`,
      {
        x: frameX + 0.2,
        y: frameY + 0.02,
        w: frameW - 0.4,
        h: 0.34,
        fontFace: FONT,
        fontSize: 8.8,
        bold: true,
        color: SLATE_500,
        valign: 'middle',
      }
    );

    if (shot) {
      const fitted = fitContain(
        shot.width,
        shot.height,
        frameX + 0.14,
        frameY + 0.46,
        frameW - 0.28,
        frameH - 0.6
      );
      slide.addImage({
        data: shot.dataUrl,
        x: fitted.x,
        y: fitted.y,
        w: fitted.w,
        h: fitted.h,
      });
    } else {
      slide.addShape('roundRect', {
        x: frameX + 0.85,
        y: frameY + 1.55,
        w: frameW - 1.7,
        h: 2.35,
        fill: { color: CANVAS },
        line: { color: SLATE_300, width: 1, dashType: 'dash' },
        rectRadius: 0.12,
      });
      slide.addText('Paste or Insert Live Screenshot Here', {
        x: frameX + 1.0,
        y: frameY + 2.05,
        w: frameW - 2.0,
        h: 0.42,
        fontFace: FONT,
        fontSize: 16,
        bold: true,
        color: NAVY,
        align: 'center',
      });
      slide.addText(slot.captureHint, {
        x: frameX + 1.15,
        y: frameY + 2.55,
        w: frameW - 2.3,
        h: 0.6,
        fontFace: FONT,
        fontSize: 11,
        color: SLATE_500,
        align: 'center',
      });
      slide.addText('Tip: Use dummy / test entries or blur real IP, mobile & bank digits.', {
        x: frameX + 1.15,
        y: frameY + 3.22,
        w: frameW - 2.3,
        h: 0.35,
        fontFace: FONT,
        fontSize: 9.5,
        italic: true,
        color: AMBER_TEXT,
        align: 'center',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // SLIDE 18: SUMMARY, SECURITY & HR SIGN-OFF
  // ---------------------------------------------------------------------------
  onProgress?.(`Building slide ${TOTAL_SLIDES} of ${TOTAL_SLIDES}...`);
  const s18 = pptx.addSlide();
  addSlideChrome(
    s18,
    TOTAL_SLIDES,
    TOTAL_SLIDES,
    'Summary & Submission Checklist',
    'Operational Impact, Privacy Controls & Next Steps',
    'Ready for daily dispensary counter operations and HR review'
  );

  const pillars = [
    {
      title: 'Efficiency & Accuracy',
      color: NAVY,
      items: [
        'Auto S.No, Financial Year & received date',
        '10-digit IP lock + auto bank detail lookup',
        '8 straight-cut Ack Slips per A4 sheet',
        'Instant ₹10,000 slab totals & MIS PDFs',
      ],
    },
    {
      title: 'Privacy & Security',
      color: TEAL,
      items: [
        'Verified Admin email + 7-digit staff logins',
        '4-digit MPIN idle lock & tab privacy shield',
        '3-factor SHA-256 public QR verification',
        'Zero mobile / full bank digits in public view',
      ],
    },
    {
      title: 'Rollout Checklist',
      color: '047857',
      items: [
        'Confirm Published URL & save in QR Link',
        'Click Sync IP Status to publish active bills',
        'Print IP Notice-Board Poster for counter',
        'Create staff logins & run 5-min demo',
      ],
    },
  ];

  pillars.forEach((p, idx) => {
    const x = 0.5 + idx * 4.18;
    s18.addShape('roundRect', {
      x,
      y: 1.55,
      w: 3.96,
      h: 3.35,
      fill: { color: WHITE },
      line: { color: SLATE_200, width: 1 },
      rectRadius: 0.12,
    });
    s18.addShape('rect', {
      x,
      y: 1.55,
      w: 3.96,
      h: 0.5,
      fill: { color: p.color },
      line: { type: 'none' },
    });
    s18.addText(p.title, {
      x: x + 0.2,
      y: 1.63,
      w: 3.56,
      h: 0.34,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: WHITE,
    });
    s18.addText(
      p.items.map((item) => ({ text: item, options: { bullet: true } })),
      {
        x: x + 0.24,
        y: 2.28,
        w: 3.48,
        h: 2.35,
        fontFace: FONT,
        fontSize: 11.8,
        color: SLATE_700,
        lineSpacingMultiple: 1.4,
        paraSpaceAfter: 6,
      }
    );
  });

  // Thank you / Sign-off banner
  s18.addShape('roundRect', {
    x: 0.5,
    y: 5.25,
    w: 12.333,
    h: 1.42,
    fill: { color: NAVY },
    line: { type: 'none' },
    rectRadius: 0.14,
  });
  s18.addText('Thank You — Ready for HR Review & Approval', {
    x: 0.85,
    y: 5.48,
    w: 11.6,
    h: 0.48,
    fontFace: FONT,
    fontSize: 21,
    bold: true,
    color: WHITE,
    align: 'center',
  });
  const signOffLine = [
    meta.officeName || OFFICE_INFO.dispensary,
    meta.submittedBy ? `Prepared by ${meta.submittedBy}${meta.designation ? ` (${meta.designation})` : ''}` : '',
    meta.portalUrl || '',
  ]
    .filter(Boolean)
    .join('   ·   ');
  s18.addText(signOffLine, {
    x: 0.85,
    y: 6.02,
    w: 11.6,
    h: 0.36,
    fontFace: FONT,
    fontSize: 11.5,
    color: '99F6E4',
    align: 'center',
  });

  onProgress?.('Generating .pptx download...');
  const safeName = 'ESIS_IP_MR_Ledger_HR_Presentation.pptx';
  await pptx.writeFile({ fileName: safeName });
}
