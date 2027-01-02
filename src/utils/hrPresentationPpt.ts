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
  speakerNotes?: string;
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
      'Staff sign in using Admin-issued 7-digit Username & Password (Show/Hide + Caps Lock alert).',
      'Office Admin signs in using verified Google Email ID only (2-step Double Login).',
      'Clean login card with dispensary header & address; when Public Portal is paused, displays "Official Staff Workspace · Authorised Access Only" (no paused banner on login).',
    ],
    exampleLabel: 'Example Login',
    exampleLines: [
      'Staff Username: @2480179',
      'Role Access: Auto-loaded per user',
      'When Paused: Clean Staff Workspace note',
    ],
    highlights: ['Verified Admin Google lock', 'Zero self-registration'],
    speakerNotes:
      'Explain that only Admin-created 7-digit staff usernames can sign in, and Admin uses verified Google Email ID. When the Public Portal is paused, the login screen stays clean with "Official Staff Workspace · Authorised Access Only", while QR scans still show the maintenance page inside the status portal.',
  },
  {
    id: 'first_login',
    slideNumber: 5,
    title: 'First-Login Setup, MPIN & Admin Double Login',
    subtitle: 'Forced password change, Admin 2-step verification & auto-logout',
    captureHint: 'Capture the First-Login Password screen, Admin Double Verify screen, or MPIN Lock overlay.',
    setupSteps: [
      'New staff replace default password on first login; Staff screens auto-lock with 4-digit MPIN (5–30 min).',
      'Admin login requires 2-step Double Login every sign-in (4-digit MPIN or Google re-verification).',
      'Admin auto-logs out immediately on app updates and after 10 minutes of inactivity.',
    ],
    exampleLabel: 'Security Defaults',
    exampleLines: [
      'Admin: 2-Step Login · 10-min hard logout',
      'Admin: Auto-logout on every app update',
      'Staff MPIN Lock: 5 / 10 / 15 / 30 min',
    ],
    highlights: ['Protects bank & claim data', 'Admin Double Login enforced'],
    speakerNotes:
      'Highlight security: new staff must replace their default password on first login and get a configurable 5–30 min 4-digit MPIN lock. Admin accounts enforce stricter protection: mandatory 2-step Double Login every sign-in (4-digit MPIN — changeable anytime in Security menu — or Google re-verification), automatic logout on app updates, and hard auto-logout after 10 minutes of inactivity.',
  },
  {
    id: 'dashboard',
    slideNumber: 6,
    title: 'Dashboard & Admin Quick Controls',
    subtitle: 'Live summary, ESI Hospital approval banner & ₹10,000 slab tracking',
    captureHint: 'Capture the Dashboard showing KPI cards, pipeline bar & Quick Actions.',
    setupSteps: [
      'Switch between Today, This Month, or All Records; press F2 / Ctrl+K anywhere for fast S.No. search (F5 stays refresh).',
      'Grievance Cell banner + clickable Office Bills status strip (Draft / Sent / Paid) & Quick Action.',
      'Admin toggles Public Portal: Live / Paused; printed slips include automatic tracking QR codes.',
    ],
    exampleLabel: 'Sample KPI Snapshot',
    exampleLines: [
      'Quick Search: F2 / Ctrl+K (Exact S.No. first)',
      'Slab 01 (> ₹10,000): 4 bills · ₹62,400',
      'Office Bills: Draft 1 · Sent 2 · Paid 8',
    ],
    highlights: ['F2 / Ctrl+K quick S.No. search', 'Office Bills + Portal Controls'],
    speakerNotes:
      'Walk through the Dashboard KPIs: live counts split by > ₹10,000 and ≤ ₹10,000, separate ESI Hospital Mysore approval banner, clickable Office Bills status strip (Draft / Sent / Paid), global F2 / Ctrl+K search across IP Claims and Office Bills (exact receiving S.No. ranked first; F5 stays Chrome refresh), and one-click Admin toggle to pause or resume the Public Status portal.',
  },
  {
    id: 'bill_receive',
    slideNumber: 7,
    title: 'Bill Receive, Manual Forms & Grievance Cell',
    subtitle: 'Official Bilingual Forms, Hold in Bill Receive & permanent Handoff Report',
    captureHint: 'Capture the Bill Receive form (with Documents to bring to the counter) or Handoff Sheet print preview.',
    setupSteps: [
      'Manual Forms (Both / EN / ಕನ್ನಡ, QR ?track=<Ref || S.No>): ≤ ₹1k = 2-pg A5 Landscape (F&B); > ₹1k = 2-pg A4 (Row 10 Mobile, 3-col #10, tall MO stamp boxes).',
      'Standardized relations & age parsing ("Son, 19 yrs"; Husband/Wife → Spouse) auto-set Mandatory / Check age (>18) / Not required badges (4 ≤ ₹1k / 7 > ₹1k) + duplicate badge.',
      'Hold in Bill Receive (default — stays days/weeks, no auto-send timer). Sending 1 or bulk auto-opens Handoff Sheet & saves permanently to MIS REPORT → Handoff Report.',
    ],
    exampleLabel: 'Forms, Hold & Handoff',
    exampleLines: [
      'Checklist: 4 (≤₹1k) · 7 (>₹1k) · Auto Badges',
      'Hold: Days/Weeks · No auto-send timer',
      'Handoff: Auto Print + MIS Handoff Report',
    ],
    highlights: ['Auto Checklist & Age Badges', 'Hold + MIS Handoff Report'],
    speakerNotes:
      'Show the official bilingual Manual Application Forms: exact Belawadi header, ESIS emblem, live tracking QR (?track=<Ref || S.No>, else ?view=track), and Both / EN / ಕನ್ನಡ toggle (default Both). Below ₹1,000 prints strictly 2-page A5 Landscape (Front & Back, Flip on Short Edge); Above ₹1,000 prints strictly 2-page A4 (7.5mm T/B, 9mm L/R margins, Row 10 Mobile Number, 3-column Checklist #10, comfortable IP signature boxes, tall wet-ink MO signature/stamp boxes, single-line truncated footers, DC Bill No./Date, MO Remarks, Referred Hospital, and 23-item checklist counts). Highlight standardized patientRelations (Husband/Wife → Spouse) and pair-aware child age parsing (e.g., "Son, 19 yrs"), driving automatic Mandatory / Check age (>18) / Not required badges across 4 docs ≤ ₹1,000 and 7 docs > ₹1,000 — including + Patient’s Aadhaar Xerox: Mandatory for family bills > ₹1,000, Study Certificate for Son/Daughter age > 18, and the exact Income Certificate rule: "Required if claiming for Father, Mother, or Spouse. If the wife is the Insured Person and submitting bills for her husband, the husband’s Income Certificate is compulsory." / "ತಂದೆ, ತಾಯಿ ಅಥವಾ ಪತಿ/ಪತ್ನಿಯ ಬಿಲ್‌ಗಳಿಗೆ ಅಗತ್ಯ. ಪತ್ನಿ ವಿಮಾದಾರರಾಗಿದ್ದು ಪತಿಯ ಬಿಲ್‌ಗಳನ್ನು ಸಲ್ಲಿಸಿದರೆ, ಪತಿಯ ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ ಕಡ್ಡಾಯ." Always bring: Original cash bills, ESI Hospital reference slip / prescription, and one complete Xerox copy set of all bills, slips, and required documents. Note: Handwritten bills will not be accepted. Only computerized (printed) bills are accepted. Explain Hold in Bill Receive (default — holds bills for 2–3 days, 1 week, or longer with no auto-send timer until manually forwarded), and show that every single or bulk send auto-opens the printable Verification Handoff Sheet AND permanently logs to MIS REPORT → Handoff Report (with filters, Reprint Sheet & Export Excel).',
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
    exampleLabel: 'Direct Live Tracking QR',
    exampleLines: [
      'URL: ?track=<serialNumber || referenceNo>',
      'FY S.No (no slash): 01202627 → resets 01202728',
      'Caption: Scan to track live status (EN + KN)',
    ],
    highlights: ['Direct phone-camera QR link', 'Cuts paper waste by 8x'],
    speakerNotes:
      'Point out the paper savings and direct tracking: up to 8 straight-cut acknowledgement slips fit on one reusable A4 sheet. Both Application and Acknowledgement QR codes open the public Track Status portal directly via ?track=01202627 or PRE-..., with zero JSON or staff URLs.',
  },
  {
    id: 'verifier',
    slideNumber: 9,
    title: 'VERIFICATION (3-Step) & Pharmacist Scrutiny Statement',
    subtitle: 'Incoming → Verify Queue → Pharmacist Scrutiny Statement & DC Bill Print',
    captureHint: 'Capture the VERIFICATION (Pharmacy Officer) 3-step screen.',
    setupSteps: [
      'Step 1 — Incoming: review bills forwarded from Bill Receive, raise objection back if needed, or advance.',
      'Step 2 — Verify Queue: check claimed vs sanctioned ₹ and enforce the > ₹10,000 MS, ESI Hospital, Mysore sanction gate.',
      'Step 3 — DC Bill / Scrutiny: ≤ ₹10k groups up to ₹9,999 (2 copies + red seal); > ₹10k = 1 claim, up to 30 split vouchers (3 copies incl. MS Mysore).',
    ],
    exampleLabel: '3-Step Flow & Copy Sets',
    exampleLines: [
      '1. Incoming  →  2. Verify Queue  →  3. DC Bill',
      '> ₹10k: 3 Copies (Sanction / Payment / Office)',
      '≤ ₹10k: 2 Copies (Payment / Office) + Red Seal',
    ],
    highlights: ['3 clear step-by-step screens', 'Saved bills never reappear'],
    speakerNotes:
      'Explain all 3 steps of VERIFICATION in detail: Step 1 (Incoming) lets staff review bills forwarded from Bill Receive, raise an objection back to Bill Receive if incomplete, or advance forward. Step 2 (Verify Queue) checks itemized claimed vs sanctioned amounts and enforces the > ₹10,000 MS, ESI Hospital, Mysore sanction gate before Payment. Step 3 (DC Bill / Scrutiny Statement) groups ≤ ₹10,000 claims up to ₹9,999 (2 copies + Red Seal) or creates 1 DC Bill per > ₹10,000 claim with up to 30 split vouchers (3 copies: Sanction MS Mysore, Payment, Office). Saved bills stay hidden from earlier steps even when editing another saved DC Bill.',
  },
  {
    id: 'payment',
    slideNumber: 10,
    title: 'Payment Section (4-Step) & UTR Settlement',
    subtitle: 'Add / Change Bills → Verify Bank & Dates → Preview, Save, Print / Excel → Awaiting UTR',
    captureHint: 'Capture the Payment Section 4-step bar or Step 4 Awaiting UTR screen.',
    setupSteps: [
      'Step 1 — Add / Change Bills (draft & printed stay hidden) → Step 2 — Verify Bank & Dates (English-only bank details).',
      'Step 3 — Full Preview, single Save (toolbar or modal — no duplicate Save buttons), Print & Export Excel (fit-to-wide ExcelJS Annexure).',
      'Step 4 — Awaiting UTR: enter Sanctioned Date & Bank UTR with Apply to All shortcut — auto-syncs to MIS REPORT & Public QR Tracker.',
    ],
    exampleLabel: '4-Step Payment & UTR Safety',
    exampleLines: [
      'Add/Change → Bank → Save/Print/XLSX → UTR',
      'Save: Single toolbar & Full Preview button',
      'Export Excel: A4 Landscape · Row 9 · SUM',
    ],
    highlights: ['Updated clean Save & Export Excel', 'Apply to All UTR + live QR sync'],
    speakerNotes:
      'Walk through all 4 steps of the Payment Section using the updated button labels: Step 1 (Add / Change Bills) picks pending DC Bills while draft and printed DC Bills stay hidden so nothing is picked twice. Step 2 (Verify Bank & Dates) confirms English-only bank details and bill rows. Step 3 uses Full Preview, the single Save button (in the toolbar or inside Full Preview — redundant Save buttons were removed), Print, and Export Excel (fit-to-1-page-wide Landscape A4 ExcelJS Annexure with repeating Row 9 header, frozen panes, AutoFilter, thin borders, wrapText, ###-safe padding, text-safe A/C/IP/IFSC & live SUM). Step 4 (Awaiting UTR) records Sanctioned Date and Bank UTR with the Apply to All batch shortcut, automatically marking claims Settled and syncing to MIS REPORT and the Public QR Tracker.',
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
    speakerNotes:
      'Show that bank details are saved once per IP (up to 5,000 records ready for 10 years) in English only, with duplicate account, 11-character IFSC, and 9-digit MICR validation.',
  },
  {
    id: 'reports',
    slideNumber: 12,
    title: 'MIS Reports: Deep-Dive & Year-End Summary',
    subtitle: 'Exact reconciliation, 4-stage split, 12-Month ₹ & multi-size Chrome print',
    captureHint: 'Capture the MIS Reports Year-wise view showing the Year-End Settlement Summary.',
    setupSteps: [
      '10 tabs incl. Handoff Report (permanent batch & single sends, reprint & Export Excel), Year-End, MS >10k, DC Bills, Grievance, Objections & Spectacles (5-Yr).',
      'Live Pending & Budget tab, Aging Buckets (0–15d / 16–30d / 31–60d / 60+d) & 3M/6M slab toggles.',
      'Separate IP BILL BOOK menu (Records & Reports): Tab 1 Pending Print Copy (Print archives copy) · Tab 2 Printed Book (reprint anytime; delete returns to Pending).',
    ],
    exampleLabel: 'Handoff Report & Separate Bill Book',
    exampleLines: [
      '• Handoff Report: Batch/single + Reprint/XLSX',
      '• Separate Menu: IP BILL BOOK (2 Tabs)',
      '• Archive: Load Older / Full Year (10 FYs)',
    ],
    highlights: ['Handoff Report (Batch & Single)', 'Separate IP BILL BOOK (2 Tabs)'],
    speakerNotes:
      'Explain all 10 tabs inside MIS Reports: Year-End Summary, Received List, the new Handoff Report (permanent history of every single or bulk batch send from Bill Receive → VERIFIER with date/month/quarter/FY/verifier filters, Reprint Sheet & Export Excel), Saved DC Bills, Grievance Cell History, Objections, Spectacles (5-Yr), MS Sanction (>10k), Pending & Budget, and All. Explicitly note that IP BILL BOOK has been moved out of MIS Reports into its own dedicated menu under Records & Reports with 2 tabs: Tab 1 Pending Print Copy (FY filter/All FYs, search, Kannada headers; Print/PDF auto-archives a copy; Export Excel) and Tab 2 Printed Book (reprint anytime; deleting a record moves its DC Bills safely back to Pending).',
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
    speakerNotes:
      'Walk through the 5-year Spectacles rule across Self, Spouse, Son, Daughter, Father, and Mother. When a repeat bill arrives within 5 years, the app automatically pulls the prior DC Bill No., Date, Amount, UTR, and next eligible date.',
  },
  {
    id: 'team_roles',
    slideNumber: 14,
    title: 'USERS & ROLES — Multi-Role Access Control',
    subtitle: 'Admin-managed staff accounts with granular permissions',
    captureHint: 'Capture the USERS & ROLES management tab.',
    setupSteps: [
      'Admin creates 7-digit staff logins, assigns roles & reviews edits in the Audit Log tab (search, CSV export, clickable S.No.).',
      'Under Tools → Starting Bill Numbers, Admin sets next Bill S.No., DC Bill No. & Payment Letter No. (Office Memo No. is manual).',
      'Under Tools: Public Bill Status Portal ON/OFF card (optional EN/KN pause messages & "Last changed by"), Starting Numbers & Backup/Restore.',
    ],
    exampleLabel: 'Roles & Admin Controls',
    exampleLines: [
      '• Public Status Portal ON/OFF + audit line',
      '• Audit Log (search, filter, CSV export)',
      '• Full JSON Backup & Starting Numbers',
    ],
    highlights: ['Audit trail & safe restore', 'Live public portal control'],
    speakerNotes:
      'Explain how Admin controls staff accounts, toggles the Public Bill Status Portal ON/OFF with optional EN/KN pause messages (showing who last changed it and when), reviews the Audit Log (CSV export), runs Full JSON Backup & Safe Restore, and sets Starting Bill Numbers.',
  },
  {
    id: 'public_status',
    slideNumber: 15,
    title: 'Public IP Bill Status & Dual-Write Sync',
    subtitle: 'Direct ?track= QR portal with 14 privacy-safe summary fields',
    captureHint: 'Capture the Public Bill Status lookup result and 6-step timeline.',
    setupSteps: [
      'Phone scan opens ?track=<serialNumber || referenceNo>. New pending online apps automatically show "Submitted (Awaiting Counter)" (never overwriting processed records).',
      'Dual-write sync shares up to 14 safe fields (claimed & sanctioned amount, status, dates — zero phone, address, or medical data).',
      'Rejected bills strip accidental "Returned:" prefix, show ₹0.00 · Not Approved + Rejection Reason & Ref No., and alert staff to retry via "Sync Status" on sync failure.',
    ],
    exampleLabel: 'Sample Lookup & Safety',
    exampleLines: [
      'Pending: Submitted (Awaiting Counter)',
      'Rejected: ₹0.00 · Not Approved + Reason',
      'By S.No FY: 01202627 · Ref: PRE-...',
    ],
    highlights: ['Auto pending & rejected accuracy', '14 safe fields · Zero PII'],
    speakerNotes:
      'Emphasize privacy and status accuracy: scanning any printed Application or Acknowledgement Slip opens the public status portal directly via ?track=01202627 or PRE-.... Only 14 safe summary fields are shared publicly (including sanctioned amount — blank while pending, ₹0 / Not Approved when rejected, and approved ₹ once sanctioned), never phone numbers, addresses, or medical details. Pending online applications automatically appear as "Submitted (Awaiting Counter)" without overwriting accepted, rejected, returned, sanctioned, or paid records, and rejected online applications clearly show ₹0.00 · Not Approved with the Rejection Reason and Reference No. (never "Pending"), plus staff receive a clear warning to retry via Sync Status if a write fails.',
  },
  {
    id: 'standalone_site',
    slideNumber: 16,
    title: 'Public Portal Control & Pause Rules',
    subtitle: 'Shared office-wide ON/OFF switch backed by security rules',
    captureHint: 'Capture the Public Bill Status Portal ON/OFF card in Tools.',
    setupSteps: [
      'Toggle ON / OFF anytime from Dashboard or USERS & ROLES → Tools (no bill data is ever deleted).',
      'Add optional custom English & Kannada pause messages (up to 300 chars each).',
      'Security rules immediately block public lookups when OFF and record "Last changed by <staff> on <date/time>".',
    ],
    exampleLabel: 'Office-Wide Control',
    exampleLines: [
      'Doc: publicSettings/statusPortal',
      'Rules: Live get-gating, list: false',
      'Login Screen: Stays clean & professional',
    ],
    highlights: ['Instant rule-level pause', 'Full staff change audit'],
    speakerNotes:
      'Explain that Admins can pause the public status portal immediately without deleting any data. Visitors see the custom EN/KN pause message (or default maintenance notice), Firestore rules block lookups live, and Tools records who changed the setting and when.',
  },
  {
    id: 'bilingual_training',
    slideNumber: 17,
    title: 'Bilingual (EN/KN), Nudi 6 & Training Pack',
    subtitle: 'Unified Public Sans fonts, Kannada typing & printable guides',
    captureHint: 'Capture the Training Guide (Staff Training or IP Notice-Board Poster).',
    setupSteps: [
      'Toggle EN, ಕನ್ನಡ, or Both; type Kannada using built-in Nudi 6 (Phonetic / KaGaPa) or virtual keypad.',
      'Admin Language Editor customizes EN/KN wording — incl. DC Bill Format & Office Bills labels.',
      'Training Guide (Cards 01–09 + Quiz) covers ExcelJS autofit, 14-field publicStatus, Reject/Pending rules, Office Bills & Backup/Restore.',
    ],
    exampleLabel: 'Included Tools & Guides',
    exampleLines: [
      '• Language Editor (DC Bill + Office Bills)',
      '• Staff Guide (A4) + ExcelJS + Sync Quiz',
      '• IP Poster (A4 · 8 Statuses incl. Rejected)',
    ],
    highlights: ['Editable Kannada & English', 'Updated IP & Staff guides'],
    speakerNotes:
      'Show the Language Editor: if any Kannada or English label needs adjustment—on DC Bill footers or Office Bills—Admin edits it once without touching code. Highlight the updated Staff Training Guide (ExcelJS whole-batch autofit, 14-field publicStatus, pending auto-sync & rejected fixes) and the 1-page bilingual IP Notice-Board Poster covering all 8 statuses including "Submitted (Awaiting Counter)" and "Rejected (Not Approved)".',
  },
  {
    id: 'office_bills',
    slideNumber: 18,
    title: 'Office Bills & Recurring Expenses',
    subtitle: '6 categories (incl. Rural Doctor), KEB period, 05112026 auto-dates & 2-copy default',
    captureHint: 'Capture the Office Bills Entry or Saved Bills screen with common letterhead.',
    setupSteps: [
      '6 categories: Contract Doctor Salary, Rural Doctor Salary (editable order), KEB (Period From/To), Rent, Stationery & TDS e-Filing.',
      'Universal compact dates (05112026 -> 05-11-2026) across all fields; Doctor Salary "Add Month", PT ₹200 > ₹15k & shared PT Register filter.',
      'Pre-save warning on all 6, default 2 copies (Payment + Office; 3+2 optional), mobile cards + Both (EN+KN) & no-header Doctor Cash Receipts.',
    ],
    exampleLabel: 'Copy Sets & Print Standard',
    exampleLines: [
      '• 6 Categories (incl. Rural Doctor Salary)',
      '• KEB Period: 05-11-2026 to 04-12-2026',
      '• Default 2 Copies · Receipt: NO header',
    ],
    highlights: ['Rural Doctor + KEB Period', '05112026 auto-date format'],
    speakerNotes:
      'Walk through the Office Bills module: 6 recurring categories — Contract Doctor Salary, Rural Doctor Salary (same attendance/PT/print workflow; Govt. Notification/Order starts blank & editable in Payee Directory), KEB Electricity (date-to-date Period From & To like 05-11-2026 to 04-12-2026 instead of single month), Building Rent, Stationery, and TDS e-Filing. Highlight universal compact date auto-formatting (05112026 -> 05-11-2026) on every date field, required manual Memo Number, pre-save confirmation warnings on all 6 categories, shared Doctor Salary & PT Register with Contract/Rural filter, default 2 labeled copies (Payment + Office; 3+2 optional), and letterhead-free Doctor Cash Receipts.',
  },
  {
    id: 'mobile_pwa',
    slideNumber: 19,
    title: 'Mobile, Bilingual Nav & Windows Chrome PWA',
    subtitle: 'Stacked EN/KN navigation, borderless app icons & responsive mobile view',
    captureHint: 'Capture the app on a phone screen (or narrow browser window).',
    setupSteps: [
      'Install on Android, iPhone, iPad (iPadOS), or Windows Chrome with updated borderless, safe-padded app icons.',
      'Desktop sidebar & mobile drawer stack English + Kannada cleanly in Both mode with phone safe-area padding.',
      '5-tab bottom nav, no-zoom 16px inputs, card view in VERIFICATION & sticky Save buttons (Esc to close).',
    ],
    exampleLabel: 'Chrome & Mobile Polish',
    exampleLines: [
      '• Borderless Windows Chrome 256/512 icons',
      '• Stacked EN + KN nav (zero truncation)',
      '• 5-tab mobile bar + safe 90dvh popups',
    ],
    highlights: ['Crisp Windows & Mobile Icons', 'Zero Play Store needed'],
    speakerNotes:
      'Remind HR that this is an installable web app (PWA): works cleanly in Chrome on Windows desktop, Android phones, iPhones (with notch safe-area support), and iPadOS. Updated borderless icons prevent edge cropping on Windows Chrome (reinstall once if cached). Navigation stacks English and Kannada cleanly with zero truncation.',
  },
];

export const HR_PPT_TOTAL_SLIDES = 3 + HR_PPT_SCREENSHOT_SLOTS.length + 5;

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

  const TOTAL_SLIDES = HR_PPT_TOTAL_SLIDES;
  const logo = await loadImageAsDataUrl(OFFICE_INFO.logoPath);

  // ---------------------------------------------------------------------------
  // SLIDE 1: COVER SLIDE
  // ---------------------------------------------------------------------------
  onProgress?.(`Building slide 1 of ${TOTAL_SLIDES}...`);
  const s1 = pptx.addSlide();
  s1.addNotes(
    `Welcome HR / reviewing officers. This ${TOTAL_SLIDES}-slide deck explains the Insured Person (IP) Medical Reimbursement Digital Ledger end-to-end: how every bill moves from Bill Receive to UTR settlement, how Office Bills run, how double-entry errors are prevented, and how 10+ years of records run free on Google Cloud / Firebase.`
  );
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
      { text: 'Direct ?track= QR Tracking\n', options: { breakLine: false } },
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
  s2.addNotes(
    'Summarize the key shift from paper registers to a cloud ledger: zero lost slips, automatic ₹10,000 slab separation, locked serial numbers, cross-staff duplicate warnings, and instant MIS / Year-End reconciliation.'
  );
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
    '24/7 direct QR bill status check (?track=) with privacy-safe summary.',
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
    { val: 'QR ?track=', lbl: '14-Field Safe View' },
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
  s3.addNotes(
    'Walk briefly across the end-to-end journey: Bill Receive → Acknowledgement Slip / QR → Verify Queue → Pharmacist Scrutiny Statement & DC Bill → Weekly Payment Section → UTR Settlement → Live Public IP Status.'
  );
  addSlideChrome(
    s3,
    3,
    TOTAL_SLIDES,
    'System Architecture & Workflow',
    'End-to-End Medical Reimbursement Bill Lifecycle',
    'How a single bill moves securely from counter receipt to bank payment & public tracking'
  );

  const flowSteps = [
    { num: '01', title: 'Bill Receive', desc: '1/2-pg Manual Form,\n10-digit IP lock,\nauto S.No & F2 search', color: NAVY },
    { num: '02', title: 'Ack Slip + QR', desc: 'Straight-cut A4,\ncombine same IP,\nRow 1–8 reuse', color: TEAL },
    { num: '03', title: 'VERIFICATION', desc: 'Verify Queue,\nPharmacist Scrutiny\nStatement & slab split', color: '1D4ED8' },
    { num: '04', title: 'DC Bill Copies', desc: '>10k: 3 Copies\n≤10k: 2 + Red Seal\nup to 30 vouchers', color: '0369A1' },
    { num: '05', title: 'Payment / UTR', desc: 'Accounts sheet,\nbank release,\nUTR settled', color: 'B45309' },
    { num: '06', title: 'Reports & QR', desc: '11 MIS + 5 Office,\nOffice 2 Copies,\nDirect QR ?track=', color: '047857' },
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
      body: 'Standalone public-only page with zero staff code. Admin toggles Public Portal: Live / Paused ("Online bill status tracking is temporarily paused for maintenance."). Printed QR codes link straight to it.',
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
    if (slot.speakerNotes) {
      slide.addNotes(slot.speakerNotes);
    }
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
  // WORKED REAL-WORLD FLOWS (BELOW ₹10k vs ABOVE ₹10k)
  // ---------------------------------------------------------------------------
  const workedFlowsSlideNum = 3 + HR_PPT_SCREENSHOT_SLOTS.length + 1;
  onProgress?.(`Building slide ${workedFlowsSlideNum} of ${TOTAL_SLIDES}...`);
  const s19 = pptx.addSlide();
  s19.addNotes(
    'Walk HR through our two exact real-world cases side by side. Left: Below ₹10,000 bills like a ₹1,200 Spectacles bill arrive individually, wait until the batch nears ₹9,999, then go as 1 DC Bill to Payment and UTR. Right: Above ₹10,000 hospital cases take 1 claim per DC Bill and split into up to 30 vouchers (1 main + 29 sub-bills), still stored as 1 DC Bill No.'
  );
  addSlideChrome(
    s19,
    workedFlowsSlideNum,
    TOTAL_SLIDES,
    'End-to-End Real Examples  ·  Office Workflow',
    'Two Real-World Bill Flows: Below ₹10,000 vs. Above ₹10,000',
    'Exact dispensary process from Bill Receive through DC Bill, Weekly Payment & UTR'
  );

  const flowCards = [
    {
      badge: 'FLOW A  ·  BELOW ₹10,000 BATCH (₹9,999 CAP)',
      title: 'Individual Bills → Wait to ~₹9,999 → 1 DC Bill',
      color: TEAL,
      bg: 'F0FDFA',
      steps: [
        '1. Receive individually (e.g., 1 Spectacles bill of ₹1,200).',
        '   App saves safely & checks duplicates + 5-Yr Spectacles.',
        '2. Hold waiting bills until the combined total nears ₹9,999.',
        '   Batch-receive busy days cleanly (up to 20–25 bills at once).',
        '3. Verify the batch → create 1 DC Bill statement (Below ₹10k).',
        '   Auto-enforces ₹9,999 cap · prints 2 copies (Payment + Office) + red seal.',
        '4. Send weekly to Payment Section (up to 500 rows / letter).',
        '5. Record Bank UTR → auto-marks Settled & updates IP Status.',
      ],
      foot: 'Typical volume: ~400 DC Bill statements / year  ·  2 labeled copies per DC Bill',
    },
    {
      badge: 'FLOW B  ·  ABOVE ₹10,000 SINGLE HOSPITAL CASE',
      title: '1 Claim → MS Approval → Up to 30 Split Vouchers',
      color: NAVY,
      bg: 'EFF6FF',
      steps: [
        '1. Receive single hospital claim (> ₹10,000) with IP & bank info.',
        '   Or fill 2-page Manual Form (both EN+KN) → Send to Bill Receive.',
        '2. Log MS, ESI Hospital, Mysore Sent, Return/Approved & Amount.',
        '   Forwarding to Payment stays locked until MS Approved is saved.',
        '3. Open DC Bill (Above ₹10k) — 1 claim per DC Bill No. (up to 30 vouchers).',
        '   Auto-prints 3 copies: Sanction (MS Mysore), Payment & Office.',
        '4. Live "X / 30 vouchers", amber missing-field flags & clean Page 2.',
        '5. Send weekly to Payment → record Bank UTR (duplicate blocked).',
      ],
      foot: 'Typical volume: ~300 DC Bill statements / year  ·  3 labeled copies per DC Bill',
    },
  ];

  flowCards.forEach((fc, idx) => {
    const x = 0.5 + idx * 6.28;
    s19.addShape('roundRect', {
      x,
      y: 1.48,
      w: 6.05,
      h: 5.2,
      fill: { color: WHITE },
      line: { color: SLATE_200, width: 1 },
      rectRadius: 0.14,
    });
    s19.addShape('rect', {
      x,
      y: 1.48,
      w: 6.05,
      h: 0.72,
      fill: { color: fc.color },
      line: { type: 'none' },
    });
    s19.addText(fc.badge, {
      x: x + 0.24,
      y: 1.57,
      w: 5.55,
      h: 0.2,
      fontFace: FONT,
      fontSize: 8.5,
      bold: true,
      color: 'CCFBF1',
      charSpacing: 0.7,
    });
    s19.addText(fc.title, {
      x: x + 0.24,
      y: 1.79,
      w: 5.55,
      h: 0.34,
      fontFace: FONT,
      fontSize: 13,
      bold: true,
      color: WHITE,
    });
    s19.addText(
      fc.steps.map((ln) => ({ text: ln, options: { breakLine: true } })),
      {
        x: x + 0.28,
        y: 2.38,
        w: 5.5,
        h: 3.55,
        fontFace: FONT,
        fontSize: 10.6,
        color: SLATE_700,
        lineSpacingMultiple: 1.4,
        paraSpaceAfter: 3,
      }
    );
    s19.addShape('roundRect', {
      x: x + 0.22,
      y: 6.02,
      w: 5.61,
      h: 0.46,
      fill: { color: fc.bg },
      line: { color: fc.color, width: 0.6 },
      rectRadius: 0.08,
    });
    s19.addText(fc.foot, {
      x: x + 0.34,
      y: 6.07,
      w: 5.38,
      h: 0.36,
      fontFace: FONT,
      fontSize: 9.2,
      bold: true,
      color: fc.color,
      align: 'center',
      valign: 'middle',
    });
  });

  // ---------------------------------------------------------------------------
  // EVERY REPORT, PRINTOUT & EXPORT GUIDE
  // ---------------------------------------------------------------------------
  const reportsGuideSlideNum = 3 + HR_PPT_SCREENSHOT_SLOTS.length + 2;
  onProgress?.(`Building slide ${reportsGuideSlideNum} of ${TOTAL_SLIDES}...`);
  const sRep = pptx.addSlide();
  sRep.addNotes(
    'Reference sheet for every report, printout, PDF, Excel, and CSV export across the entire application — including the new Official Bilingual Manual Application Forms (2-page A5 Landscape F&B ≤ ₹1,000 / 2-page A4 > ₹1,000 with live QR & Both / EN / ಕನ್ನಡ toggle), DC Bill 2/3-copy sets, all 11 MIS Report tabs, Office Bills 2-copy packets (Option B + optional 3+2, Cash Receipt without letterhead), all 5 Office Reports (Landscape + Excel), Audit Log CSV, and Training PDFs. Tip: press F2 or Ctrl+K anywhere to find a bill by receiving S.No. before printing (F5 refreshes Chrome).'
  );
  addSlideChrome(
    sRep,
    reportsGuideSlideNum,
    TOTAL_SLIDES,
    'Master Print & Export Reference',
    'Every Report, Printout & Export Across the App',
    'Where to open, filter & print — Chrome: Background graphics ON · Margins: Default · Quick Search: F2 / Ctrl+K'
  );

  const repRows: Array<[string, string, string]> = [
    ['BILL RECEIVE', 'Official Manual Forms (+QR, Both/EN/KN) · Grievance · Received List · Ack Slip · Handoff Sheet', '≤₹1k: 2-pg A5 F&B · >₹1k: 2-pg A4 · Strips 1/2/8 · Auto Handoff Print'],
    ['VERIFICATION', 'Pharmacist Scrutiny Statement / DC Bill (Copy Set selector)', '>₹10k: 3 Copies (Sanction MS / Payment / Office) · ≤₹10k: 2 Copies + Red Seal'],
    ['PAYMENT SECTION', 'Payment Letter & Official Annexure (Add/Change → Bank → Full Preview/Save → UTR)', 'Print A4 / Legal / A5 / Letter · Export Excel (fit-wide, Row 9, SUM, no ###)'],
    ['IP BANK DETAILS', 'IP Bank Details Register', 'Print Register (A4 / Legal / A5 / Letter) · Excel · CSV'],
    ['IP BILL BOOK', 'Separate menu: Pending Print Copy & Printed Book (Kannada-header FY register)', 'Print / PDF (unified ESIS letterhead + logo) · Excel'],
    ['MIS REPORT (10 Tabs)', 'Summary (Year-End), Received, Handoff Report, DC Bills, Grievance, Objections, Spectacles 5-Yr, MS >10k, Pending & Budget, All', 'Date / Month / Quarter / FY · Unified ESIS letterhead + logo PDF/Print · Multi-sheet Excel'],
    ['OFFICE BILLS (Packets)', 'All 6 Categories (incl. Rural Doctor, KEB Period, EN/KN/Both)', 'Default: 2 Copies (Payment + Office) · Optional 3+2 · Cash Receipt: NO header'],
    ['OFFICE BILLS (5 Reports)', 'Main Register · Category Summary · Doctor PT · Pending UTR · TDS', '10-Yr FY + Month filter · Print A4 Landscape · Excel workbook'],
    ['USERS & ROLES / GUIDE', 'Audit Log CSV · Full JSON Backup · Training PDFs & HR PPT', 'CSV · JSON Backup · Poster PDF · Full Pack PDF · IP Poster · .pptx'],
  ];

  sRep.addShape('rect', { x: 0.45, y: 1.48, w: 12.43, h: 0.42, fill: { color: NAVY }, line: { type: 'none' } });
  sRep.addText('MENU / MODULE', { x: 0.6, y: 1.56, w: 2.35, h: 0.26, fontFace: FONT, fontSize: 9.2, bold: true, color: WHITE });
  sRep.addText('REPORTS & PRINTOUTS', { x: 3.05, y: 1.56, w: 5.0, h: 0.26, fontFace: FONT, fontSize: 9.2, bold: true, color: WHITE });
  sRep.addText('OUTPUT / COPIES / FORMAT', { x: 8.2, y: 1.56, w: 4.55, h: 0.26, fontFace: FONT, fontSize: 9.2, bold: true, color: WHITE });

  repRows.forEach((r, idx) => {
    const y = 1.9 + idx * 0.5;
    const bg = idx % 2 === 0 ? WHITE : 'F8FAFC';
    sRep.addShape('rect', { x: 0.45, y, w: 12.43, h: 0.5, fill: { color: bg }, line: { color: SLATE_200, width: 0.5 } });
    sRep.addText(r[0], { x: 0.6, y: y + 0.05, w: 2.35, h: 0.4, fontFace: FONT, fontSize: 8.8, bold: true, color: NAVY, valign: 'middle' });
    sRep.addText(r[1], { x: 3.05, y: y + 0.04, w: 5.0, h: 0.42, fontFace: FONT, fontSize: 8.6, color: SLATE_700, valign: 'middle' });
    sRep.addText(r[2], { x: 8.2, y: y + 0.04, w: 4.55, h: 0.42, fontFace: FONT, fontSize: 8.6, bold: true, color: TEAL, valign: 'middle' });
  });

  sRep.addShape('roundRect', { x: 0.45, y: 6.52, w: 12.43, h: 0.45, fill: { color: 'FEF3C7' }, line: { color: 'F59E0B', width: 0.8 }, rectRadius: 0.08 });
  sRep.addText(
    'Chrome Print Tip:  Background graphics ON  ·  Margins: Default  ·  Unified bilingual ESIS letterhead + logo on reports & Bill Book PDF (Ack Slip, Grievance Form & Cash Receipt keep special formats)  ·  Shortcut: F2 / Ctrl+K',
    { x: 0.6, y: 6.59, w: 12.13, h: 0.3, fontFace: FONT, fontSize: 8.9, bold: true, color: '78350F', align: 'center', valign: 'middle' }
  );

  // ---------------------------------------------------------------------------
  // DOUBLE-ENTRY & ERROR PREVENTION MATRIX
  // ---------------------------------------------------------------------------
  const matrixSlideNum = 3 + HR_PPT_SCREENSHOT_SLOTS.length + 3;
  onProgress?.(`Building slide ${matrixSlideNum} of ${TOTAL_SLIDES}...`);
  const s20 = pptx.addSlide();
  s20.addNotes(
    'This single slide answers audit questions about human error and double payment. Every check runs automatically across ALL staff and ALL years—while protecting bank account numbers from intake-only staff.'
  );
  addSlideChrome(
    s20,
    matrixSlideNum,
    TOTAL_SLIDES,
    'Audit Controls  ·  Error Prevention',
    'Double-Entry & Fraud Protection Matrix (8 Automatic Checks)',
    'Database-wide checks running across all staff accounts, Office Bills & financial years'
  );

  const matrixRows: Array<[string, string, string, string]> = [
    ['01', 'IP + Amount Duplicate', 'Online Queue & Bill Receive', 'Yellow "Possible Duplicate" token badge (IP+Amt+Date) & save warning'],
    ['02', 'IP + Bill Type Today', 'Bill Receive (all staff & years)', 'Flags same-day repeat bill entry immediately'],
    ['03', 'Locked Auto Counters', 'Bill S.No / DC No. / Letter No.', 'Two staff saving together never share a number'],
    ['04', 'Bill No. + Date Check', 'DC Bill (main + 29 sub-bills)', 'Catches duplicate hospital/pharmacy voucher slips'],
    ['05', 'Duplicate Bank UTR', 'Saved DC Bills (all years)', 'Stops same UTR being used on two different claims'],
    ['06', 'Payment Letter Overwrite', 'Payment Section (save print)', 'Warns before replacing an existing letter number'],
    ['07', '5-Yr Spectacles Tracker', 'Bill Receive & Verifier', 'Blocks repeat claim & auto-fills prior DC details'],
    ['08', 'Office Memo & UTR Check', 'Office Bills (same FY / all bills)', 'Blocks blank/duplicate Memo No. & duplicate Office UTR'],
  ];

  // Table header
  const mCols = [0.65, 2.85, 3.15, 5.68];
  const mX = [0.5, 1.15, 4.0, 7.15];
  s20.addShape('rect', {
    x: 0.5,
    y: 1.52,
    w: 12.33,
    h: 0.46,
    fill: { color: NAVY },
    line: { type: 'none' },
  });
  ['#', 'Automatic Protection', 'Where It Runs', 'What It Prevents'].forEach((h, i) => {
    s20.addText(h, {
      x: mX[i] + 0.14,
      y: 1.59,
      w: mCols[i] - 0.2,
      h: 0.32,
      fontFace: FONT,
      fontSize: 10.5,
      bold: true,
      color: WHITE,
    });
  });

  matrixRows.forEach((row, rIdx) => {
    const y = 1.98 + rIdx * 0.53;
    s20.addShape('rect', {
      x: 0.5,
      y,
      w: 12.33,
      h: 0.53,
      fill: { color: rIdx % 2 === 0 ? WHITE : CANVAS },
      line: { color: SLATE_200, width: 0.6 },
    });
    row.forEach((cell, cIdx) => {
      s20.addText(cell, {
        x: mX[cIdx] + 0.14,
        y: y + 0.08,
        w: mCols[cIdx] - 0.24,
        h: 0.37,
        fontFace: FONT,
        fontSize: cIdx === 1 ? 10.5 : 10.0,
        bold: cIdx <= 1,
        color: cIdx === 0 ? TEAL : cIdx === 1 ? NAVY : SLATE_700,
        valign: 'middle',
      });
    });
  });

  s20.addShape('roundRect', {
    x: 0.5,
    y: 6.32,
    w: 12.33,
    h: 0.46,
    fill: { color: 'ECFDF5' },
    line: { color: '10B981', width: 0.8 },
    rectRadius: 0.08,
  });
  s20.addText(
    'Privacy Safe: Cross-staff duplicate checks use a lightweight non-bank index, so Intake-only users never see other staff bank account numbers.',
    {
      x: 0.72,
      y: 6.36,
      w: 11.9,
      h: 0.38,
      fontFace: FONT,
      fontSize: 10.2,
      bold: true,
      color: '065F46',
      align: 'center',
      valign: 'middle',
    }
  );

  // ---------------------------------------------------------------------------
  // 10-YEAR CAPACITY & FREE TIER (GOOGLE CLOUD / FIREBASE)
  // ---------------------------------------------------------------------------
  const capacitySlideNum = 3 + HR_PPT_SCREENSHOT_SLOTS.length + 4;
  onProgress?.(`Building slide ${capacitySlideNum} of ${TOTAL_SLIDES}...`);
  const s21 = pptx.addSlide();
  s21.addNotes(
    'Use this slide if HR asks about ongoing cost or storage. Everything runs on Google Cloud / Firebase free tier. At 1,200 bills and 700 DC Bills per year, 10 years uses roughly 50–80 MB—less than 10% of the 1 GB free storage. Every public IP status check costs only 1 read.'
  );
  addSlideChrome(
    s21,
    capacitySlideNum,
    TOTAL_SLIDES,
    'Hosting, Scale & Cost  ·  Google Cloud / Firebase',
    '10-Year Storage Capacity & Zero Monthly Cost',
    'Engineered for 1,200+ bills & 700+ DC Bills per year inside Firebase free tier'
  );

  const statCards = [
    { label: 'ANNUAL BILLS', big: '1,200 / yr', sub: 'Fits 1,500 / FY loader', color: NAVY },
    { label: 'ANNUAL DC BILLS', big: '700 / yr', sub: '400 (≤10k) + 300 (>10k)', color: TEAL },
    { label: '10-YEAR STORAGE', big: '~50–80 MB', sub: 'Under 10% of 1 GB free', color: '047857' },
    { label: 'IP STATUS CHECK', big: '1 read', sub: 'Exact single-record lookup', color: 'B45309' },
  ];

  statCards.forEach((sc, idx) => {
    const x = 0.5 + idx * 3.12;
    s21.addShape('roundRect', {
      x,
      y: 1.52,
      w: 2.95,
      h: 1.55,
      fill: { color: WHITE },
      line: { color: SLATE_200, width: 1 },
      rectRadius: 0.12,
    });
    s21.addShape('rect', {
      x,
      y: 1.52,
      w: 2.95,
      h: 0.1,
      fill: { color: sc.color },
      line: { type: 'none' },
    });
    s21.addText(sc.label, {
      x: x + 0.18,
      y: 1.74,
      w: 2.59,
      h: 0.24,
      fontFace: FONT,
      fontSize: 8.8,
      bold: true,
      color: SLATE_500,
      charSpacing: 0.8,
    });
    s21.addText(sc.big, {
      x: x + 0.18,
      y: 2.02,
      w: 2.59,
      h: 0.54,
      fontFace: FONT,
      fontSize: 22,
      bold: true,
      color: sc.color,
    });
    s21.addText(sc.sub, {
      x: x + 0.18,
      y: 2.62,
      w: 2.59,
      h: 0.28,
      fontFace: FONT,
      fontSize: 9.8,
      color: SLATE_700,
    });
  });

  // Two detail boxes below
  const capBoxes = [
    {
      title: 'Firebase Free Daily Limits (Reset Daily)',
      color: NAVY,
      lines: [
        '• 50,000 reads / day  (opening & searching records)',
        '• 40,000 writes / day  (saving, editing & deleting)',
        '• 50,000 live updates / day  (auto screen sync)',
        '• 1 GB permanent database storage (never expires)',
        '• Typical daily office use: ~4–5 bills & ~2–3 DC Bills/day',
        '• Weekly Payment Letters: 1 write per saved copy (≤500 rows)',
      ],
    },
    {
      title: 'How the App Stays Fast for 10+ Years',
      color: TEAL,
      lines: [
        '• Hosted on Google Cloud Run + Firebase Firestore & Auth',
        '• Default view loads recent 2 FYs with smart caching',
        '• Load Older / Load Full Year pulls any FY (10 years)',
        '• 30 vouchers inside 1 DC Bill = still 1 single record (~4 KB)',
        '• Printing open bills uses 0 database reads (browser print)',
        '• Installable PWA in Chrome — zero Play Store or APK cost',
      ],
    },
  ];

  capBoxes.forEach((cb, idx) => {
    const x = 0.5 + idx * 6.28;
    s21.addShape('roundRect', {
      x,
      y: 3.35,
      w: 6.05,
      h: 3.15,
      fill: { color: WHITE },
      line: { color: SLATE_200, width: 1 },
      rectRadius: 0.12,
    });
    s21.addShape('rect', {
      x,
      y: 3.35,
      w: 6.05,
      h: 0.48,
      fill: { color: cb.color },
      line: { type: 'none' },
    });
    s21.addText(cb.title, {
      x: x + 0.22,
      y: 3.43,
      w: 5.6,
      h: 0.32,
      fontFace: FONT,
      fontSize: 12.2,
      bold: true,
      color: WHITE,
    });
    s21.addText(
      cb.lines.map((l) => ({ text: l, options: { breakLine: true } })),
      {
        x: x + 0.26,
        y: 4.02,
        w: 5.55,
        h: 2.3,
        fontFace: FONT,
        fontSize: 11,
        color: SLATE_700,
        lineSpacingMultiple: 1.48,
        paraSpaceAfter: 4,
      }
    );
  });

  // ---------------------------------------------------------------------------
  // SLIDE 22: SUMMARY, SECURITY & HR SIGN-OFF
  // ---------------------------------------------------------------------------
  onProgress?.(`Building slide ${TOTAL_SLIDES} of ${TOTAL_SLIDES}...`);
  const s18 = pptx.addSlide();
  s18.addNotes(
    'Close with the rollout checklist: confirm the Public Status Portal is Live, set Starting Bill Numbers under Usernames & Roles → Tools to continue from the paper register, sync IP status, print the IP Notice-Board Poster, and create staff logins.'
  );
  addSlideChrome(
    s18,
    TOTAL_SLIDES,
    TOTAL_SLIDES,
    'Summary & Submission Checklist',
    'Operational Impact, Privacy Controls & Next Steps',
    'Ready for daily dispensary counter operations and 10+ year HR review'
  );

  const pillars = [
    {
      title: 'Efficiency & 10-Yr Scale',
      color: NAVY,
      items: [
        'Locked S.No, DC No. & Payment Letter No.',
        '₹9,999 batch & 30-voucher (>₹10k) DC Bills',
        'ExcelJS autofit Annexure (Landscape A4)',
        '10-year FY loading on Firebase free tier',
      ],
    },
    {
      title: 'Privacy & Double-Entry Safety',
      color: TEAL,
      items: [
        '8 automatic checks across staff & years',
        'Admin Double Login & 10-min / update logout',
        '14-field publicStatus + live portal toggle',
        'Auto pending sync & accurate rejected status',
        'Zero mobile / full bank digits in public view',
      ],
    },
    {
      title: 'Rollout Checklist',
      color: '047857',
      items: [
        'Set Starting Bill Numbers in Admin → Tools',
        'Confirm Public Status Portal is Live',
        'Run Sync Status in Online Applications',
        'Print 8-status IP Poster & create staff logins',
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
