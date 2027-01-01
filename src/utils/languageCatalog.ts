import { OFFICE_INFO } from '../types/claims';
import {
  KANNADA_OFFICE_INFO,
  UI_LABELS,
  UiLanguage,
} from './nudiKannada';

export type LanguageCategory =
  | 'office'
  | 'navigation'
  | 'intake'
  | 'dcbill'
  | 'officeBills'
  | 'auth'
  | 'common';

export interface WordReplacementRule {
  id: string;
  find: string;
  replace: string;
  enabled: boolean;
}

export interface LanguageCatalogEntry {
  key: string;
  category: LanguageCategory;
  label: string;
  defaultEn: string;
  defaultKn: string;
  hint?: string;
}

export interface LanguageOverridesPayload {
  overrides: Record<string, string>; // key format: `${entryKey}.en` or `${entryKey}.kn`
  wordRules: WordReplacementRule[];
}

export const LANGUAGE_CATEGORY_LABELS: Record<
  LanguageCategory,
  { en: string; kn: string }
> = {
  office: { en: 'Office Header', kn: 'ಕಚೇರಿ ಶೀರ್ಷಿಕೆ' },
  navigation: { en: 'Sidebar & Menu', kn: 'ಮೆನು ಮತ್ತು ನ್ಯಾವಿಗೇಶನ್' },
  intake: { en: 'Bill Receive Form', kn: 'ಬಿಲ್ ಸ್ವೀಕೃತಿ ಫಾರ್ಮ್' },
  dcbill: { en: 'DC Bill Format', kn: 'ಡಿಸಿ ಬಿಲ್ ನಮೂನೆ' },
  officeBills: { en: 'Office Bills Format', kn: 'ಕಚೇರಿ ಬಿಲ್ ನಮೂನೆ' },
  auth: { en: 'Login Screen', kn: 'ಲಾಗಿನ್ ಪುಟ' },
  common: { en: 'Common Buttons', kn: 'ಸಾಮಾನ್ಯ ಬಟನ್‌ಗಳು' },
};

export const LANGUAGE_CATALOG: LanguageCatalogEntry[] = [
  // Office Header & Print Titles
  {
    key: 'office.government',
    category: 'office',
    label: 'Government Name',
    defaultEn: OFFICE_INFO.government,
    defaultKn: KANNADA_OFFICE_INFO.government,
    hint: 'Shown on Login crest, Dashboard letterhead, and Acknowledgement slip',
  },
  {
    key: 'office.title',
    category: 'office',
    label: 'Office Title',
    defaultEn: OFFICE_INFO.title,
    defaultKn: KANNADA_OFFICE_INFO.title,
  },
  {
    key: 'office.dispensary',
    category: 'office',
    label: 'Dispensary Name',
    defaultEn: OFFICE_INFO.dispensary,
    defaultKn: KANNADA_OFFICE_INFO.dispensary,
  },
  {
    key: 'office.address',
    category: 'office',
    label: 'Office Address',
    defaultEn: OFFICE_INFO.address,
    defaultKn: KANNADA_OFFICE_INFO.address,
  },
  {
    key: 'office.acknowledgementTitle',
    category: 'office',
    label: 'Acknowledgement Slip Title',
    defaultEn: 'Bill Acknowledgement Receipt',
    defaultKn: KANNADA_OFFICE_INFO.acknowledgementTitle,
  },

  // DC Bill Official Statement Footer & Total Labels
  {
    key: 'dcbill.grandTotal',
    category: 'dcbill',
    label: 'DC Bill Grand Total Label',
    defaultEn: 'Total Amount (Rs.)',
    defaultKn: 'ಒಟ್ಟು ಮೊತ್ತ (ರೂ.)',
    hint: 'Printed at the bottom total row of the DC Bill statement',
  },
  {
    key: 'dcbill.verified',
    category: 'dcbill',
    label: 'DC Bill Verified Text',
    defaultEn: 'Verified.',
    defaultKn: 'ಪರಿಶೀಲಿಸಿದೆ.',
    hint: 'Printed above the amount in words in the DC Bill footer box',
  },
  {
    key: 'dcbill.pharmacyOfficer',
    category: 'dcbill',
    label: 'Left Signature Designation',
    defaultEn: 'Pharmacy Officer',
    defaultKn: 'ಫಾರ್ಮಸಿ ಅಧಿಕಾರಿ',
    hint: 'Printed on the left side of the DC Bill signature block',
  },
  {
    key: 'dcbill.amoOfficer',
    category: 'dcbill',
    label: 'Right Signature Designation',
    defaultEn: 'Administrative Insurance Medical Officer',
    defaultKn: 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ',
    hint: 'Printed on the right side of the DC Bill signature block',
  },
  {
    key: 'dcbill.clinicLine',
    category: 'dcbill',
    label: 'Signature Clinic Line',
    defaultEn: 'ESI Dispensary Belawadi, Mysore - 570018',
    defaultKn: 'ಕಾರಾವಿ ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು - 570018',
    hint: 'Printed under both signature designations on the DC Bill footer',
  },

  // Office Bills Headings & Signature Block Labels
  {
    key: 'officeBills.pageTitle',
    category: 'officeBills',
    label: 'Office Bills Page Heading',
    defaultEn: 'Office Bills',
    defaultKn: 'ಕಚೇರಿ ಬಿಲ್‌ಗಳು',
    hint: 'Heading shown at the top of the Office Bills workspace',
  },
  {
    key: 'officeBills.amoOfficer',
    category: 'officeBills',
    label: 'Office Memo Signature Designation',
    defaultEn: 'Administrative Insurance Medical Officer,',
    defaultKn: 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ,',
    hint: 'Printed on the right side of every Office Bill Memorandum',
  },
  {
    key: 'officeBills.clinicLine',
    category: 'officeBills',
    label: 'Office Memo Clinic Line',
    defaultEn: 'ESI Dispensary Belawadi, Mysore - 570018',
    defaultKn: 'ಕಾರಾವಿ ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು - 570018',
    hint: 'Printed below the signature designation on Office Memorandums',
  },
  {
    key: 'officeBills.copyToTitle',
    category: 'officeBills',
    label: 'Copy To Heading',
    defaultEn: 'Copy to:',
    defaultKn: 'ಪ್ರತಿಯನ್ನು:',
  },
  {
    key: 'officeBills.officeCopyLine',
    category: 'officeBills',
    label: 'Office Copy Line',
    defaultEn: '1. Office Copy.',
    defaultKn: '1. ಕಚೇರಿ ಪ್ರತಿ.',
  },
  {
    key: 'officeBills.verifiedText',
    category: 'officeBills',
    label: 'Annexure Bank Verification Note',
    defaultEn:
      '* Certified that the above Beneficiary Name, Bank Name, Account Number, and IFSC Code are verified and correct.',
    defaultKn:
      '* ಮೇಲೆ ನಮೂದಿಸಿರುವ ಫಲಾನುಭವಿಯ ಹೆಸರು, ಬ್ಯಾಂಕ್ ಹೆಸರು, ಬ್ಯಾಂಕ್ ಖಾತೆ ಸಂಖ್ಯೆ, IFSC ಕೋಡ್ ಸರಿ ಇದೆ ಎಂದು ದೃಢೀಕರಿಸಲಾಗಿದೆ.',
    hint: 'Printed at the bottom of Annexure-1 across all 5 Office Bill categories',
  },
  {
    key: 'officeBills.clerkSign',
    category: 'officeBills',
    label: 'Annexure Left Signature',
    defaultEn: 'Clerical Staff Signature',
    defaultKn: 'ಲಿಪಿಕ ನೌಕರರ ಸಹಿ',
  },
  {
    key: 'officeBills.imoSign',
    category: 'officeBills',
    label: 'Annexure Right Signature',
    defaultEn: 'Insurance Medical Officer',
    defaultKn: 'ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿ ಸಹಿ',
  },

  // Sidebar & Navigation
  {
    key: 'nav.queue',
    category: 'navigation',
    label: 'Dashboard Menu',
    defaultEn: UI_LABELS.en.navQueue,
    defaultKn: UI_LABELS.kn.navQueue,
  },
  {
    key: 'nav.intake',
    category: 'navigation',
    label: 'Bill Receive Menu',
    defaultEn: UI_LABELS.en.navIntake,
    defaultKn: UI_LABELS.kn.navIntake,
  },
  {
    key: 'nav.casework',
    category: 'navigation',
    label: 'Verifier Menu',
    defaultEn: UI_LABELS.en.navCaseWork,
    defaultKn: UI_LABELS.kn.navCaseWork,
  },
  {
    key: 'nav.payment',
    category: 'navigation',
    label: 'Payment Section Menu',
    defaultEn: UI_LABELS.en.navPayment,
    defaultKn: UI_LABELS.kn.navPayment,
  },
  {
    key: 'nav.bank',
    category: 'navigation',
    label: 'IP Bank Details Menu',
    defaultEn: UI_LABELS.en.navBank,
    defaultKn: UI_LABELS.kn.navBank,
  },
  {
    key: 'nav.reports',
    category: 'navigation',
    label: 'MIS Report Menu',
    defaultEn: UI_LABELS.en.navReports,
    defaultKn: UI_LABELS.kn.navReports,
  },
  {
    key: 'nav.team',
    category: 'navigation',
    label: 'Usernames & Roles Menu',
    defaultEn: UI_LABELS.en.navTeam,
    defaultKn: UI_LABELS.kn.navTeam,
  },
  {
    key: 'nav.training',
    category: 'navigation',
    label: 'Training Guide Menu',
    defaultEn: UI_LABELS.en.navTraining,
    defaultKn: UI_LABELS.kn.navTraining,
  },

  // Bill Receive Form
  {
    key: 'intake.receiveNewBill',
    category: 'intake',
    label: 'Receive New Bill Button',
    defaultEn: UI_LABELS.en.receiveNewBill,
    defaultKn: UI_LABELS.kn.receiveNewBill,
  },
  {
    key: 'intake.receivePageTitle',
    category: 'intake',
    label: 'Bill Receive Page Heading',
    defaultEn: UI_LABELS.en.receivePageTitle,
    defaultKn: UI_LABELS.kn.receivePageTitle,
  },
  {
    key: 'intake.insuredName',
    category: 'intake',
    label: 'Insured Person Name Field',
    defaultEn: UI_LABELS.en.insuredName,
    defaultKn: UI_LABELS.kn.insuredName,
  },
  {
    key: 'intake.insuredNumber',
    category: 'intake',
    label: 'Insured Number (IP) Field',
    defaultEn: UI_LABELS.en.insuredNumber,
    defaultKn: UI_LABELS.kn.insuredNumber,
  },
  {
    key: 'intake.mobileNumber',
    category: 'intake',
    label: 'Mobile Number Field',
    defaultEn: UI_LABELS.en.mobileNumber,
    defaultKn: UI_LABELS.kn.mobileNumber,
  },
  {
    key: 'intake.claimAmount',
    category: 'intake',
    label: 'Claim Amount Field',
    defaultEn: UI_LABELS.en.claimAmount,
    defaultKn: UI_LABELS.kn.claimAmount,
  },
  {
    key: 'intake.relationToIp',
    category: 'intake',
    label: 'Relation to IP Field',
    defaultEn: UI_LABELS.en.relationToIp,
    defaultKn: UI_LABELS.kn.relationToIp,
  },
  {
    key: 'intake.billType',
    category: 'intake',
    label: 'Bill Type Field',
    defaultEn: UI_LABELS.en.billType,
    defaultKn: UI_LABELS.kn.billType,
  },
  {
    key: 'intake.bankSection',
    category: 'intake',
    label: 'Bank Details Section Heading',
    defaultEn: UI_LABELS.en.bankSection,
    defaultKn: UI_LABELS.kn.bankSection,
  },
  {
    key: 'intake.billsSection',
    category: 'intake',
    label: 'Bills Submitted Section Heading',
    defaultEn: UI_LABELS.en.billsSection,
    defaultKn: UI_LABELS.kn.billsSection,
  },
  {
    key: 'intake.addBillRow',
    category: 'intake',
    label: 'Add Another Bill Button',
    defaultEn: UI_LABELS.en.addBillRow,
    defaultKn: UI_LABELS.kn.addBillRow,
  },
  {
    key: 'intake.recordBills',
    category: 'intake',
    label: 'Save Bills Button',
    defaultEn: UI_LABELS.en.recordBills,
    defaultKn: UI_LABELS.kn.recordBills,
  },

  // Login Screen
  {
    key: 'auth.heading',
    category: 'auth',
    label: 'Login Heading',
    defaultEn: 'Sign in to your account',
    defaultKn: 'ನಿಮ್ಮ ಖಾತೆಗೆ ಲಾಗಿನ್ ಆಗಿ',
  },
  {
    key: 'auth.subtitle',
    category: 'auth',
    label: 'Login Subtitle',
    defaultEn: 'Select Staff or Administrator login to continue.',
    defaultKn: 'ಮುಂದುವರಿಯಲು ಸಿಬ್ಬಂದಿ ಅಥವಾ ಆಡಳಿತಾಧಿಕಾರಿ ಲಾಗಿನ್ ಆಯ್ಕೆಮಾಡಿ.',
  },
  {
    key: 'auth.staffTab',
    category: 'auth',
    label: 'Staff Login Tab',
    defaultEn: 'Staff Login',
    defaultKn: 'ಸಿಬ್ಬಂದಿ ಲಾಗಿನ್',
  },
  {
    key: 'auth.adminTab',
    category: 'auth',
    label: 'Admin Login Tab',
    defaultEn: 'Admin Login',
    defaultKn: 'ಆಡಳಿತ ಲಾಗಿನ್',
  },
  {
    key: 'auth.username',
    category: 'auth',
    label: 'Username Label',
    defaultEn: 'Username',
    defaultKn: 'ಬಳಕೆದಾರರ ಹೆಸರು',
  },
  {
    key: 'auth.password',
    category: 'auth',
    label: 'Password Label',
    defaultEn: 'Password',
    defaultKn: 'ಪಾಸ್‌ವರ್ಡ್',
  },
  {
    key: 'auth.signIn',
    category: 'auth',
    label: 'Sign In Button',
    defaultEn: 'Sign In',
    defaultKn: 'ಸೈನ್ ಇನ್',
  },
  {
    key: 'auth.googleSignIn',
    category: 'auth',
    label: 'Google Sign-In Button',
    defaultEn: 'Continue with Google',
    defaultKn: 'ಗೂಗಲ್ ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ',
  },
  {
    key: 'auth.forgotHelp',
    category: 'auth',
    label: 'Forgot Password Help Text',
    defaultEn: 'Forgot password? Contact the Office Administrator to reset.',
    defaultKn: 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿದ್ದರೆ, ರೀಸೆಟ್ ಮಾಡಲು ಕಚೇರಿ ಆಡಳಿತಾಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.',
  },
  {
    key: 'auth.checkBillStatus',
    category: 'auth',
    label: 'Check Bill Status Button',
    defaultEn: 'Check Bill Status (Insured Person)',
    defaultKn: 'ಬಿಲ್ಲಿನ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ (ವಿಮಾದಾರರು)',
  },
  {
    key: 'auth.portalTitle',
    category: 'auth',
    label: 'Portal Name (Left Panel)',
    defaultEn: 'Medical Reimbursement Portal',
    defaultKn: 'ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಪೋರ್ಟಲ್',
  },

  // Common Buttons & Labels
  {
    key: 'common.logout',
    category: 'common',
    label: 'Logout Button',
    defaultEn: 'Logout',
    defaultKn: 'ಲಾಗ್‌ಔಟ್',
  },
  {
    key: 'common.options',
    category: 'common',
    label: 'Options Button',
    defaultEn: 'Options',
    defaultKn: 'ಆಯ್ಕೆಗಳು',
  },
  {
    key: 'common.save',
    category: 'common',
    label: 'Save Label',
    defaultEn: 'Save',
    defaultKn: 'ಉಳಿಸಿ',
  },
];

export const EMPTY_LANGUAGE_PAYLOAD: LanguageOverridesPayload = {
  overrides: {},
  wordRules: [],
};

export function applyWordReplacements(
  text: string,
  wordRules: WordReplacementRule[]
): string {
  if (!text || !Array.isArray(wordRules) || wordRules.length === 0) {
    return text;
  }
  let out = text;
  for (const rule of wordRules) {
    if (!rule || !rule.enabled) continue;
    const findStr = rule.find;
    if (!findStr) continue;
    if (out.includes(findStr)) {
      out = out.split(findStr).join(rule.replace);
    }
  }
  return out;
}

export function getCatalogOverride(
  overrides: Record<string, string>,
  key: string,
  lang: 'en' | 'kn',
  fallback: string,
  wordRules: WordReplacementRule[]
): string {
  const raw = overrides[`${key}.${lang}`];
  const base = typeof raw === 'string' && raw.trim() !== '' ? raw : fallback;
  return applyWordReplacements(base, wordRules);
}

export function getMergedOfficeEn(
  overrides: Record<string, string>,
  wordRules: WordReplacementRule[]
) {
  return {
    government: getCatalogOverride(
      overrides,
      'office.government',
      'en',
      OFFICE_INFO.government,
      wordRules
    ),
    title: getCatalogOverride(
      overrides,
      'office.title',
      'en',
      OFFICE_INFO.title,
      wordRules
    ),
    dispensary: getCatalogOverride(
      overrides,
      'office.dispensary',
      'en',
      OFFICE_INFO.dispensary,
      wordRules
    ),
    address: getCatalogOverride(
      overrides,
      'office.address',
      'en',
      OFFICE_INFO.address,
      wordRules
    ),
    acknowledgementTitle: getCatalogOverride(
      overrides,
      'office.acknowledgementTitle',
      'en',
      'Bill Acknowledgement Receipt',
      wordRules
    ),
  };
}

export function getMergedOfficeKn(
  overrides: Record<string, string>,
  wordRules: WordReplacementRule[]
) {
  return {
    government: getCatalogOverride(
      overrides,
      'office.government',
      'kn',
      KANNADA_OFFICE_INFO.government,
      wordRules
    ),
    title: getCatalogOverride(
      overrides,
      'office.title',
      'kn',
      KANNADA_OFFICE_INFO.title,
      wordRules
    ),
    dispensary: getCatalogOverride(
      overrides,
      'office.dispensary',
      'kn',
      KANNADA_OFFICE_INFO.dispensary,
      wordRules
    ),
    address: getCatalogOverride(
      overrides,
      'office.address',
      'kn',
      KANNADA_OFFICE_INFO.address,
      wordRules
    ),
    acknowledgementTitle: getCatalogOverride(
      overrides,
      'office.acknowledgementTitle',
      'kn',
      KANNADA_OFFICE_INFO.acknowledgementTitle,
      wordRules
    ),
  };
}

export function getMergedUiLabels(
  uiLang: UiLanguage,
  overrides: Record<string, string>,
  wordRules: WordReplacementRule[]
): Record<keyof typeof UI_LABELS.en, string> {
  const en = {
    navQueue: getCatalogOverride(overrides, 'nav.queue', 'en', UI_LABELS.en.navQueue, wordRules),
    navCaseWork: getCatalogOverride(overrides, 'nav.casework', 'en', UI_LABELS.en.navCaseWork, wordRules),
    navPayment: getCatalogOverride(overrides, 'nav.payment', 'en', UI_LABELS.en.navPayment, wordRules),
    navIntake: getCatalogOverride(overrides, 'nav.intake', 'en', UI_LABELS.en.navIntake, wordRules),
    navBank: getCatalogOverride(overrides, 'nav.bank', 'en', UI_LABELS.en.navBank, wordRules),
    navReports: getCatalogOverride(overrides, 'nav.reports', 'en', UI_LABELS.en.navReports, wordRules),
    navTeam: getCatalogOverride(overrides, 'nav.team', 'en', UI_LABELS.en.navTeam, wordRules),
    navTraining: getCatalogOverride(overrides, 'nav.training', 'en', UI_LABELS.en.navTraining, wordRules),
    receiveNewBill: getCatalogOverride(overrides, 'intake.receiveNewBill', 'en', UI_LABELS.en.receiveNewBill, wordRules),
    receivePageTitle: getCatalogOverride(overrides, 'intake.receivePageTitle', 'en', UI_LABELS.en.receivePageTitle, wordRules),
    insuredName: getCatalogOverride(overrides, 'intake.insuredName', 'en', UI_LABELS.en.insuredName, wordRules),
    insuredNumber: getCatalogOverride(overrides, 'intake.insuredNumber', 'en', UI_LABELS.en.insuredNumber, wordRules),
    mobileNumber: getCatalogOverride(overrides, 'intake.mobileNumber', 'en', UI_LABELS.en.mobileNumber, wordRules),
    claimAmount: getCatalogOverride(overrides, 'intake.claimAmount', 'en', UI_LABELS.en.claimAmount, wordRules),
    relationToIp: getCatalogOverride(overrides, 'intake.relationToIp', 'en', UI_LABELS.en.relationToIp, wordRules),
    billType: getCatalogOverride(overrides, 'intake.billType', 'en', UI_LABELS.en.billType, wordRules),
    bankSection: getCatalogOverride(overrides, 'intake.bankSection', 'en', UI_LABELS.en.bankSection, wordRules),
    billsSection: getCatalogOverride(overrides, 'intake.billsSection', 'en', UI_LABELS.en.billsSection, wordRules),
    addBillRow: getCatalogOverride(overrides, 'intake.addBillRow', 'en', UI_LABELS.en.addBillRow, wordRules),
    recordBills: getCatalogOverride(overrides, 'intake.recordBills', 'en', UI_LABELS.en.recordBills, wordRules),
  };

  if (uiLang === 'en') return en;

  const kn = {
    navQueue: getCatalogOverride(overrides, 'nav.queue', 'kn', UI_LABELS.kn.navQueue, wordRules),
    navCaseWork: getCatalogOverride(overrides, 'nav.casework', 'kn', UI_LABELS.kn.navCaseWork, wordRules),
    navPayment: getCatalogOverride(overrides, 'nav.payment', 'kn', UI_LABELS.kn.navPayment, wordRules),
    navIntake: getCatalogOverride(overrides, 'nav.intake', 'kn', UI_LABELS.kn.navIntake, wordRules),
    navBank: getCatalogOverride(overrides, 'nav.bank', 'kn', UI_LABELS.kn.navBank, wordRules),
    navReports: getCatalogOverride(overrides, 'nav.reports', 'kn', UI_LABELS.kn.navReports, wordRules),
    navTeam: getCatalogOverride(overrides, 'nav.team', 'kn', UI_LABELS.kn.navTeam, wordRules),
    navTraining: getCatalogOverride(overrides, 'nav.training', 'kn', UI_LABELS.kn.navTraining, wordRules),
    receiveNewBill: getCatalogOverride(overrides, 'intake.receiveNewBill', 'kn', UI_LABELS.kn.receiveNewBill, wordRules),
    receivePageTitle: getCatalogOverride(overrides, 'intake.receivePageTitle', 'kn', UI_LABELS.kn.receivePageTitle, wordRules),
    insuredName: getCatalogOverride(overrides, 'intake.insuredName', 'kn', UI_LABELS.kn.insuredName, wordRules),
    insuredNumber: getCatalogOverride(overrides, 'intake.insuredNumber', 'kn', UI_LABELS.kn.insuredNumber, wordRules),
    mobileNumber: getCatalogOverride(overrides, 'intake.mobileNumber', 'kn', UI_LABELS.kn.mobileNumber, wordRules),
    claimAmount: getCatalogOverride(overrides, 'intake.claimAmount', 'kn', UI_LABELS.kn.claimAmount, wordRules),
    relationToIp: getCatalogOverride(overrides, 'intake.relationToIp', 'kn', UI_LABELS.kn.relationToIp, wordRules),
    billType: getCatalogOverride(overrides, 'intake.billType', 'kn', UI_LABELS.kn.billType, wordRules),
    bankSection: getCatalogOverride(overrides, 'intake.bankSection', 'kn', UI_LABELS.kn.bankSection, wordRules),
    billsSection: getCatalogOverride(overrides, 'intake.billsSection', 'kn', UI_LABELS.kn.billsSection, wordRules),
    addBillRow: getCatalogOverride(overrides, 'intake.addBillRow', 'kn', UI_LABELS.kn.addBillRow, wordRules),
    recordBills: getCatalogOverride(overrides, 'intake.recordBills', 'kn', UI_LABELS.kn.recordBills, wordRules),
  };

  if (uiLang === 'kn') return kn;

  return {
    navQueue: `${en.navQueue} · ${kn.navQueue}`,
    navCaseWork: `${en.navCaseWork} · ${kn.navCaseWork}`,
    navPayment: `${en.navPayment} · ${kn.navPayment}`,
    navIntake: `${en.navIntake} · ${kn.navIntake}`,
    navBank: `${en.navBank} · ${kn.navBank}`,
    navReports: `${en.navReports} · ${kn.navReports}`,
    navTeam: `${en.navTeam} · ${kn.navTeam}`,
    navTraining: `${en.navTraining} · ${kn.navTraining}`,
    receiveNewBill: `${en.receiveNewBill} · ${kn.receiveNewBill}`,
    receivePageTitle: `${en.receivePageTitle} · ${kn.receivePageTitle}`,
    insuredName: `${en.insuredName} · ${kn.insuredName}`,
    insuredNumber: `${en.insuredNumber} · ${kn.insuredNumber}`,
    mobileNumber: `${en.mobileNumber} · ${kn.mobileNumber}`,
    claimAmount: `${en.claimAmount} · ${kn.claimAmount}`,
    relationToIp: `${en.relationToIp} · ${kn.relationToIp}`,
    billType: `${en.billType} · ${kn.billType}`,
    bankSection: `${en.bankSection} · ${kn.bankSection}`,
    billsSection: `${en.billsSection} · ${kn.billsSection}`,
    addBillRow: `${en.addBillRow} · ${kn.addBillRow}`,
    recordBills: `${en.recordBills} · ${kn.recordBills}`,
  };
}

export function sanitizeLanguagePayload(raw: unknown): LanguageOverridesPayload {
  const overrides: Record<string, string> = {};
  const wordRules: WordReplacementRule[] = [];
  if (!raw || typeof raw !== 'object') {
    return { overrides, wordRules };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.overrides && typeof obj.overrides === 'object' && !Array.isArray(obj.overrides)) {
    for (const [k, v] of Object.entries(obj.overrides as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string' && k.length <= 120 && v.trim() !== '') {
        overrides[k] = v.slice(0, 400);
      }
    }
  }
  if (Array.isArray(obj.wordRules)) {
    for (const item of obj.wordRules.slice(0, 200)) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const find = typeof r.find === 'string' ? r.find.slice(0, 120) : '';
      const replace = typeof r.replace === 'string' ? r.replace.slice(0, 160) : '';
      if (!find) continue;
      wordRules.push({
        id:
          typeof r.id === 'string' && r.id.trim()
            ? r.id.trim().slice(0, 60)
            : `rule_${wordRules.length + 1}`,
        find,
        replace,
        enabled: r.enabled !== false,
      });
    }
  }
  return { overrides, wordRules };
}
