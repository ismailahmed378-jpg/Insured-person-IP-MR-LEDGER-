// Built-in Kannada Nudi 6.0 Engine (KaGaPa Direct Keymap & Phonetic Unicode Transliteration)

export type NudiLayoutMode = 'phonetic' | 'kagapa';
export type UiLanguage = 'en' | 'kn' | 'both';

const KANNADA_CONSONANTS_RANGE_START = 0x0c95;
const KANNADA_CONSONANTS_RANGE_END = 0x0cb9;
const HALANT = '\u0ccd';

function isKannadaConsonant(ch: string): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= KANNADA_CONSONANTS_RANGE_START &&
      code <= KANNADA_CONSONANTS_RANGE_END) ||
    code === 0x0cb3 || // ಳ
    code === 0x0cb1 // ಱ
  );
}

// Official Karnataka Nudi 6.0 / KaGaPa single-key consonant map
const KAGAPA_CONSONANTS: Record<string, string> = {
  k: 'ಕ',
  K: 'ಖ',
  g: 'ಗ',
  G: 'ಘ',
  Z: 'ಙ',
  c: 'ಚ',
  C: 'ಛ',
  j: 'ಜ',
  J: 'ಝ',
  z: 'ಞ',
  q: 'ಟ',
  Q: 'ಠ',
  w: 'ಡ',
  W: 'ಢ',
  N: 'ಣ',
  t: 'ತ',
  T: 'ಥ',
  d: 'ದ',
  D: 'ಧ',
  n: 'ನ',
  p: 'ಪ',
  P: 'ಫ',
  b: 'ಬ',
  B: 'ಭ',
  m: 'ಮ',
  y: 'ಯ',
  r: 'ರ',
  R: 'ಱ',
  l: 'ಲ',
  v: 'ವ',
  S: 'ಶ',
  x: 'ಷ',
  s: 'ಸ',
  h: 'ಹ',
  L: 'ಳ',
};

// Official Nudi 6.0 / KaGaPa vowel signs (when following a consonant) & standalone vowels
const KAGAPA_MATRAS: Record<string, string> = {
  a: 'ಾ',
  i: 'ಿ',
  I: 'ೀ',
  u: 'ು',
  U: 'ೂ',
  X: 'ೃ',
  e: 'ೆ',
  E: 'ೇ',
  Y: 'ೈ',
  o: 'ೊ',
  O: 'ೋ',
  V: 'ೌ',
  f: HALANT,
  M: 'ಂ',
  H: 'ಃ',
};

const KAGAPA_VOWELS: Record<string, string> = {
  A: 'ಅ',
  a: 'ಆ',
  i: 'ಇ',
  I: 'ಈ',
  u: 'ಉ',
  U: 'ಊ',
  X: 'ಋ',
  e: 'ಎ',
  E: 'ಏ',
  Y: 'ಐ',
  o: 'ಒ',
  O: 'ಓ',
  V: 'ಔ',
  M: 'ಂ',
  H: 'ಃ',
};

// Phonetic transliteration table (Nudi 6 Phonetic / Baraha compatible)
const PHONETIC_CONSONANTS: Array<[string, string]> = [
  ['ksh', 'ಕ್ಷ'],
  ['j~n', 'ಜ್ಞ'],
  ['jny', 'ಜ್ಞ'],
  ['gny', 'ಜ್ಞ'],
  ['chh', 'ಛ'],
  ['kh', 'ಖ'],
  ['gh', 'ಘ'],
  ['ng', 'ಙ'],
  ['ch', 'ಚ'],
  ['jh', 'ಝ'],
  ['ny', 'ಞ'],
  ['Th', 'ಠ'],
  ['Dh', 'ಢ'],
  ['th', 'ಥ'],
  ['dh', 'ಧ'],
  ['ph', 'ಫ'],
  ['bh', 'ಭ'],
  ['sh', 'ಶ'],
  ['Sh', 'ಷ'],
  ['k', 'ಕ'],
  ['g', 'ಗ'],
  ['c', 'ಚ'],
  ['j', 'ಜ'],
  ['T', 'ಟ'],
  ['D', 'ಡ'],
  ['N', 'ಣ'],
  ['t', 'ತ'],
  ['d', 'ದ'],
  ['n', 'ನ'],
  ['p', 'ಪ'],
  ['f', 'ಫ'],
  ['b', 'ಬ'],
  ['m', 'ಮ'],
  ['y', 'ಯ'],
  ['r', 'ರ'],
  ['l', 'ಲ'],
  ['v', 'ವ'],
  ['w', 'ವ'],
  ['S', 'ಷ'],
  ['s', 'ಸ'],
  ['h', 'ಹ'],
  ['L', 'ಳ'],
];

const PHONETIC_VOWELS: Array<[string, string, string]> = [
  // [token, standalone, matra]
  ['aa', 'ಆ', 'ಾ'],
  ['ee', 'ಈ', 'ೀ'],
  ['ii', 'ಈ', 'ೀ'],
  ['oo', 'ಊ', 'ೂ'],
  ['uu', 'ಊ', 'ೂ'],
  ['ai', 'ಐ', 'ೈ'],
  ['au', 'ಔ', 'ೌ'],
  ['ou', 'ಔ', 'ೌ'],
  ['Ru', 'ಋ', 'ೃ'],
  ['A', 'ಆ', 'ಾ'],
  ['a', 'ಅ', ''],
  ['I', 'ಈ', 'ೀ'],
  ['i', 'ಇ', 'ಿ'],
  ['U', 'ಊ', 'ೂ'],
  ['u', 'ಉ', 'ು'],
  ['E', 'ಏ', 'ೇ'],
  ['e', 'ಎ', 'ೆ'],
  ['O', 'ಓ', 'ೋ'],
  ['o', 'ಒ', 'ೊ'],
  ['R', 'ಋ', 'ೃ'],
];

/**
 * Convert an entire ASCII phonetic string to Kannada Unicode (preserving existing Kannada/punctuation).
 */
export function convertPhoneticToKannada(input: string): string {
  let out = '';
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    // Preserve non-ASCII, whitespace, or digits directly
    if (!/[a-zA-Z~]/.test(ch)) {
      out += ch;
      i += 1;
      continue;
    }

    // Special anusvara/visarga
    if (ch === 'M') {
      out += 'ಂ';
      i += 1;
      continue;
    }
    if (ch === 'H') {
      out += 'ಃ';
      i += 1;
      continue;
    }

    // Try consonant match first
    let matchedCons = '';
    let consLen = 0;
    for (const [pat, kn] of PHONETIC_CONSONANTS) {
      if (input.startsWith(pat, i)) {
        matchedCons = kn;
        consLen = pat.length;
        break;
      }
    }

    if (matchedCons) {
      i += consLen;
      // Check if followed by another consonant cluster (conjunct) before a vowel
      const clusterParts = [matchedCons];
      while (i < input.length) {
        // Peek if next starts with a vowel
        let nextIsVowel = false;
        for (const [vPat] of PHONETIC_VOWELS) {
          if (input.startsWith(vPat, i)) {
            nextIsVowel = true;
            break;
          }
        }
        if (nextIsVowel) break;

        let nextCons = '';
        let nextConsLen = 0;
        for (const [pat, kn] of PHONETIC_CONSONANTS) {
          if (input.startsWith(pat, i)) {
            nextCons = kn;
            nextConsLen = pat.length;
            break;
          }
        }
        if (!nextCons) break;
        clusterParts.push(nextCons);
        i += nextConsLen;
      }

      // Now check for following vowel
      let vowelMatra = HALANT;
      let vowelMatched = false;
      for (const [vPat, , matra] of PHONETIC_VOWELS) {
        if (input.startsWith(vPat, i)) {
          vowelMatra = matra;
          vowelMatched = true;
          i += vPat.length;
          break;
        }
      }

      out += clusterParts.join(HALANT) + (vowelMatched ? vowelMatra : HALANT);
      continue;
    }

    // Try standalone vowel
    let vowelFound = false;
    for (const [vPat, standalone] of PHONETIC_VOWELS) {
      if (input.startsWith(vPat, i)) {
        out += standalone;
        i += vPat.length;
        vowelFound = true;
        break;
      }
    }
    if (vowelFound) continue;

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Process a single typed character in Nudi 6 KaGaPa mode at the current cursor position.
 */
export function applyNudi6KagapaKey(
  currentValue: string,
  selectionStart: number,
  selectionEnd: number,
  key: string
): { nextValue: string; nextCursor: number } | null {
  if (key.length !== 1) return null;

  const before = currentValue.slice(0, selectionStart);
  const after = currentValue.slice(selectionEnd);
  const prevChar = before.slice(-1);

  if (KAGAPA_CONSONANTS[key]) {
    const ch = KAGAPA_CONSONANTS[key];
    const nextValue = before + ch + after;
    return { nextValue, nextCursor: before.length + ch.length };
  }

  if (KAGAPA_MATRAS[key] !== undefined && isKannadaConsonant(prevChar)) {
    const matra = KAGAPA_MATRAS[key];
    const nextValue = before + matra + after;
    return { nextValue, nextCursor: before.length + matra.length };
  }

  if (KAGAPA_VOWELS[key]) {
    const v = KAGAPA_VOWELS[key];
    const nextValue = before + v + after;
    return { nextValue, nextCursor: before.length + v.length };
  }

  return null;
}

/**
 * Process live input change for Nudi 6 Phonetic mode (converts trailing ASCII run before cursor).
 */
export function applyNudi6PhoneticInput(
  rawValue: string,
  cursorPos: number
): { nextValue: string; nextCursor: number } {
  const before = rawValue.slice(0, cursorPos);
  const after = rawValue.slice(cursorPos);

  // Only convert completed words/syllables or ASCII characters cleanly when followed by space/punctuation,
  // OR provide explicit live conversion of any ASCII token on word boundary.
  // Live-converting immediately after space or vowel works smoothly without cursor jumps:
  const match = before.match(/([a-zA-Z~]+)([^a-zA-Z~])$/);
  if (match) {
    const prefix = before.slice(0, before.length - match[0].length);
    const converted = convertPhoneticToKannada(match[1]) + match[2];
    const nextBefore = prefix + converted;
    return {
      nextValue: nextBefore + after,
      nextCursor: nextBefore.length,
    };
  }

  return { nextValue: rawValue, nextCursor: cursorPos };
}

export const NUDI_QUICK_CHARS: Array<{ label: string; value: string }> = [
  { label: 'ಅ', value: 'ಅ' },
  { label: 'ಆ', value: 'ಆ' },
  { label: 'ಇ', value: 'ಇ' },
  { label: 'ಈ', value: 'ಈ' },
  { label: 'ಉ', value: 'ಉ' },
  { label: 'ಊ', value: 'ಊ' },
  { label: 'ಎ', value: 'ಎ' },
  { label: 'ಏ', value: 'ಏ' },
  { label: 'ಐ', value: 'ಐ' },
  { label: 'ಒ', value: 'ಒ' },
  { label: 'ಓ', value: 'ಓ' },
  { label: 'ಔ', value: 'ಔ' },
  { label: 'ಕ', value: 'ಕ' },
  { label: 'ಖ', value: 'ಖ' },
  { label: 'ಗ', value: 'ಗ' },
  { label: 'ಘ', value: 'ಘ' },
  { label: 'ಚ', value: 'ಚ' },
  { label: 'ಜ', value: 'ಜ' },
  { label: 'ಟ', value: 'ಟ' },
  { label: 'ಡ', value: 'ಡ' },
  { label: 'ಣ', value: 'ಣ' },
  { label: 'ತ', value: 'ತ' },
  { label: 'ದ', value: 'ದ' },
  { label: 'ನ', value: 'ನ' },
  { label: 'ಪ', value: 'ಪ' },
  { label: 'ಬ', value: 'ಬ' },
  { label: 'ಭ', value: 'ಭ' },
  { label: 'ಮ', value: 'ಮ' },
  { label: 'ಯ', value: 'ಯ' },
  { label: 'ರ', value: 'ರ' },
  { label: 'ಲ', value: 'ಲ' },
  { label: 'ವ', value: 'ವ' },
  { label: 'ಶ', value: 'ಶ' },
  { label: 'ಷ', value: 'ಷ' },
  { label: 'ಸ', value: 'ಸ' },
  { label: 'ಹ', value: 'ಹ' },
  { label: 'ಳ', value: 'ಳ' },
  { label: 'ಾ', value: 'ಾ' },
  { label: 'ಿ', value: 'ಿ' },
  { label: 'ೀ', value: 'ೀ' },
  { label: 'ು', value: 'ು' },
  { label: 'ೂ', value: 'ೂ' },
  { label: 'ೆ', value: 'ೆ' },
  { label: 'ೇ', value: 'ೇ' },
  { label: 'ೈ', value: 'ೈ' },
  { label: 'ೊ', value: 'ೊ' },
  { label: 'ೋ', value: 'ೋ' },
  { label: '್', value: '್' },
  { label: 'ಂ', value: 'ಂ' },
];

export const KANNADA_OFFICE_INFO = {
  government: 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ',
  title: 'ಆಡಳಿತ ವಿಮಾ ವೈದ್ಯಾಧಿಕಾರಿಗಳ ಕಚೇರಿ',
  dispensary: 'ಕಾರಾವಿ ಚಿಕಿತ್ಸಾಲಯ, ಬೆಳವಾಡಿ, ಮೈಸೂರು - 570018',
  address: 'ಹುಣಸೂರು ಮುಖ್ಯ ರಸ್ತೆ, ಎಸ್.ಆರ್.ಎಸ್. ಹೂಟಗಳ್ಳಿ, ಮೈಸೂರು 570018.',
  acknowledgementTitle: 'ಬಿಲ್ ಸ್ವೀಕೃತಿ ರಸೀದಿ',
};

export const UI_LABELS = {
  en: {
    navQueue: 'DASHBOARD',
    navCaseWork: 'VERIFICATION',
    navPayment: 'PAYMENT SECTION',
    navIntake: 'BILL RECEIVE',
    navBank: 'IP BANK DETAILS',
    navReports: 'MIS REPORT',
    navTeam: 'USERS & ROLES',
    navTraining: 'TRAINING GUIDE',
    receiveNewBill: 'Receive New Bill',
    receivePageTitle: 'Receive Insured Person (IP) Reimbursement Bills',
    insuredName: 'Insured Person Name (IP)',
    insuredNumber: 'Insured Number (IP)',
    mobileNumber: 'Mobile Number',
    claimAmount: 'Claim Amount (Rs.)',
    relationToIp: 'Relation to Insured Person (IP)',
    billType: 'Bill Type',
    bankSection: 'INSURED PERSON (IP) BANK DETAILS',
    billsSection: '02. Bills Submitted in This Visit (IP Relationship)',
    addBillRow: 'Add Another Bill',
    recordBills: 'Save',
  },
  kn: {
    navQueue: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    navCaseWork: 'ಪರಿಶೀಲನೆ',
    navPayment: 'ಪಾವತಿ ವಿಭಾಗ',
    navIntake: 'ಬಿಲ್ ಸ್ವೀಕರಿಸಿ',
    navBank: 'ವಿಮಾದಾರರ ಬ್ಯಾಂಕ್ ವಿವರಗಳು',
    navReports: 'MIS ವರದಿ',
    navTeam: 'ಬಳಕೆದಾರರು ಮತ್ತು ಪಾತ್ರಗಳು',
    navTraining: 'ತರಬೇತಿ ಮಾರ್ಗದರ್ಶಿ',
    receiveNewBill: 'ಹೊಸ ಬಿಲ್ ಸ್ವೀಕರಿಸಿ',
    receivePageTitle: 'ವಿಮಾದಾರರ (IP) ವೈದ್ಯಕೀಯ ಮರುಪಾವತಿ ಬಿಲ್ ಸ್ವೀಕೃತಿ',
    insuredName: 'ವಿಮಾದಾರರ ಹೆಸರು',
    insuredNumber: 'ವಿಮಾ ಸಂಖ್ಯೆ',
    mobileNumber: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    claimAmount: 'ಕ್ಲೈಮ್ ಮೊತ್ತ (ರೂ.)',
    relationToIp: 'ವಿಮಾದಾರರೊಂದಿಗಿನ ಸಂಬಂಧ',
    billType: 'ಬಿಲ್ ವಿಧ',
    bankSection: 'ವಿಮಾದಾರರ ಬ್ಯಾಂಕ್ ವಿವರಗಳು',
    billsSection: '02. ಈ ಭೇಟಿಯಲ್ಲಿ ಸಲ್ಲಿಸಿದ ಬಿಲ್‌ಗಳು',
    addBillRow: 'ಮತ್ತೊಂದು ಬಿಲ್ ಸೇರಿಸಿ',
    recordBills: 'ದಾಖಲಿಸಿ ಮತ್ತು ಸ್ವೀಕೃತಿ ರಸೀದಿ ಪಡೆಯಿರಿ',
  },
  both: {
    navQueue: 'DASHBOARD · ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    navCaseWork: 'VERIFICATION · ಪರಿಶೀಲನೆ',
    navPayment: 'PAYMENT SECTION · ಪಾವತಿ ವಿಭಾಗ',
    navIntake: 'BILL RECEIVE · ಬಿಲ್ ಸ್ವೀಕರಿಸಿ',
    navBank: 'IP BANK DETAILS · ಬ್ಯಾಂಕ್ ವಿವರಗಳು',
    navReports: 'MIS REPORT · MIS ವರದಿ',
    navTeam: 'USERS & ROLES · ಬಳಕೆದಾರರು ಮತ್ತು ಪಾತ್ರಗಳು',
    navTraining: 'TRAINING GUIDE · ತರಬೇತಿ ಮಾರ್ಗದರ್ಶಿ',
    receiveNewBill: 'Receive New Bill · ಹೊಸ ಬಿಲ್ ಸ್ವೀಕರಿಸಿ',
    receivePageTitle:
      'Receive IP Reimbursement Bills · ವಿಮಾದಾರರ (IP) ಬಿಲ್ ಸ್ವೀಕೃತಿ',
    insuredName: 'Insured Person Name (IP) · ವಿಮಾದಾರರ ಹೆಸರು',
    insuredNumber: 'Insured Number (IP) · ವಿಮಾ ಸಂಖ್ಯೆ',
    mobileNumber: 'Mobile Number · ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    claimAmount: 'Claim Amount (Rs.) · ಕ್ಲೈಮ್ ಮೊತ್ತ (ರೂ.)',
    relationToIp: 'Relation to IP · ವಿಮಾದಾರರೊಂದಿಗಿನ ಸಂಬಂಧ',
    billType: 'Bill Type · ಬಿಲ್ ವಿಧ',
    bankSection: 'IP BANK DETAILS · ವಿಮಾದಾರರ ಬ್ಯಾಂಕ್ ವಿವರಗಳು',
    billsSection: '02. Bills Submitted · ಸಲ್ಲಿಸಿದ ಬಿಲ್‌ಗಳು',
    addBillRow: 'Add Another Bill · ಮತ್ತೊಂದು ಬಿಲ್ ಸೇರಿಸಿ',
    recordBills: 'Save · ದಾಖಲಿಸಿ',
  },
} as const;
