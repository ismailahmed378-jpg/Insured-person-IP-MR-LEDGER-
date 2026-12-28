import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { reauthenticateWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export type IdleLockMinutes = 0 | 5 | 10 | 15 | 30;

export const DEFAULT_MPIN = '1234';
export const DEFAULT_IDLE_LOCK_MINUTES: IdleLockMinutes = 10;
const MAX_MPIN_ATTEMPTS = 5;
const MPIN_LOCKOUT_MS = 30 * 1000;

const IDLE_STORAGE_KEY = 'esi_security_idle_min_v2';
const BLUR_STORAGE_KEY = 'esi_security_privacy_blur_v1';
const MPIN_STORAGE_PREFIX = 'esi_security_mpin_v1_';
const SENSITIVE_LOCAL_DRAFT_KEYS = [
  'esi_dc_bill_draft_v1',
  'esi_payment_draft_v1',
  'esi_ip_bill_book_draft_v1',
  'esi_payment_annexure_meta_v1',
  'esi_payment_annexure_edits_v1',
  'esi_payment_annexure_manual_v1',
];
const SENSITIVE_LOCAL_DRAFT_PREFIXES = [
  'esi_dc_bill_draft_v1_',
];

interface StoredMpinRecord {
  salt: string;
  hash: string;
}

export function clearSensitiveLocalData(): void {
  try {
    for (const key of SENSITIVE_LOCAL_DRAFT_KEYS) {
      localStorage.removeItem(key);
    }
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && SENSITIVE_LOCAL_DRAFT_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        localStorage.removeItem(k);
      }
    }
    sessionStorage.clear();
  } catch {
    // Ignore storage access errors
  }
}

function isValidMpinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic mixing if WebCrypto is unavailable in a restricted context
  let h1 = 0xdeadbeef ^ bytes.length;
  let h2 = 0x41c6ce57 ^ bytes.length;
  for (let i = 0; i < bytes.length; i += 1) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2, 10)}`;
}

function readStoredMpin(uid?: string | null): StoredMpinRecord | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${MPIN_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredMpinRecord>;
    if (
      typeof parsed.salt === 'string' &&
      parsed.salt.length > 0 &&
      typeof parsed.hash === 'string' &&
      parsed.hash.length > 0
    ) {
      return { salt: parsed.salt, hash: parsed.hash };
    }
  } catch {
    // Ignore parse/storage errors
  }
  return null;
}

function writeStoredMpin(uid: string, record: StoredMpinRecord): void {
  try {
    localStorage.setItem(`${MPIN_STORAGE_PREFIX}${uid}`, JSON.stringify(record));
  } catch {
    // Ignore storage errors
  }
}

interface VerifyMpinResult {
  ok: boolean;
  error?: string;
  cooldownSeconds?: number;
}

interface SecurityContextValue {
  isLocked: boolean;
  isAppHidden: boolean;
  idleMinutes: IdleLockMinutes;
  privacyBlur: boolean;
  unlockError: string | null;
  unlocking: boolean;
  failedAttempts: number;
  cooldownSeconds: number;
  setIdleMinutes: (minutes: IdleLockMinutes) => void;
  setPrivacyBlur: (enabled: boolean) => void;
  hasCustomMpin: (uid?: string | null) => boolean;
  verifyAndUnlockWithMpin: (uid: string, pin: string) => Promise<VerifyMpinResult>;
  changeMpin: (
    uid: string,
    currentPin: string,
    newPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  lockNow: () => void;
  unlockWithGoogle: (user: User) => Promise<boolean>;
  secureSignOut: () => Promise<void>;
}

const SecurityContext = createContext<SecurityContextValue | null>(null);

function readStoredIdle(): IdleLockMinutes {
  try {
    const raw = localStorage.getItem(IDLE_STORAGE_KEY);
    if (
      raw === '0' ||
      raw === '5' ||
      raw === '10' ||
      raw === '15' ||
      raw === '30'
    ) {
      return Number(raw) as IdleLockMinutes;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_IDLE_LOCK_MINUTES;
}

function readStoredBlur(): boolean {
  try {
    const raw = localStorage.getItem(BLUR_STORAGE_KEY);
    if (raw === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

export const SecurityProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [isLocked, setIsLocked] = useState(false);
  const [isAppHidden, setIsAppHidden] = useState(false);
  const [idleMinutes, setIdleMinutesState] =
    useState<IdleLockMinutes>(readStoredIdle);
  const [privacyBlur, setPrivacyBlurState] = useState<boolean>(readStoredBlur);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const lastActivityRef = useRef<number>(Date.now());
  const lastMoveBumpRef = useRef<number>(0);

  // Update countdown ticker when MPIN attempts are temporarily locked out
  useEffect(() => {
    if (lockoutUntil <= Date.now()) {
      setCooldownSeconds(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000));
      setCooldownSeconds(remaining);
      if (remaining === 0) {
        setLockoutUntil(0);
        setFailedAttempts(0);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutUntil]);

  const setIdleMinutes = useCallback((minutes: IdleLockMinutes) => {
    setIdleMinutesState(minutes);
    lastActivityRef.current = Date.now();
    try {
      localStorage.setItem(IDLE_STORAGE_KEY, String(minutes));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setPrivacyBlur = useCallback((enabled: boolean) => {
    setPrivacyBlurState(enabled);
    try {
      localStorage.setItem(BLUR_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const lockNow = useCallback(() => {
    setUnlockError(null);
    setIsLocked(true);
  }, []);

  // Track idle timeout cleanly across desktop web & mobile app interactions
  useEffect(() => {
    if (idleMinutes === 0) return;
    const timeoutMs = idleMinutes * 60 * 1000;

    const bumpActivity = () => {
      if (!isLocked) {
        lastActivityRef.current = Date.now();
      }
    };

    const bumpMouseMove = () => {
      const now = Date.now();
      if (now - lastMoveBumpRef.current > 2000 && !isLocked) {
        lastMoveBumpRef.current = now;
        lastActivityRef.current = now;
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ];
    for (const ev of events) {
      window.addEventListener(ev, bumpActivity, { passive: true });
    }
    window.addEventListener('mousemove', bumpMouseMove, { passive: true });

    const interval = window.setInterval(() => {
      if (auth.currentUser && Date.now() - lastActivityRef.current >= timeoutMs) {
        setUnlockError(null);
        setIsLocked(true);
      }
    }, 10000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, bumpActivity);
      }
      window.removeEventListener('mousemove', bumpMouseMove);
      window.clearInterval(interval);
    };
  }, [idleMinutes, isLocked]);

  // Privacy veil when switching browser tabs or minimizing installed PWA
  useEffect(() => {
    const handleVisibility = () => {
      if (!privacyBlur) {
        setIsAppHidden(false);
        return;
      }
      setIsAppHidden(document.visibilityState === 'hidden');
    };

    const handleWindowBlur = () => {
      if (privacyBlur && document.visibilityState === 'hidden') {
        setIsAppHidden(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [privacyBlur]);

  const hasCustomMpin = useCallback((uid?: string | null) => {
    return readStoredMpin(uid) !== null;
  }, []);

  const checkMpinMatch = useCallback(async (uid: string, pin: string): Promise<boolean> => {
    const stored = readStoredMpin(uid);
    if (!stored) {
      return pin === DEFAULT_MPIN;
    }
    const candidateHash = await sha256Hex(`${uid}:${stored.salt}:${pin}`);
    return candidateHash === stored.hash;
  }, []);

  const verifyAndUnlockWithMpin = useCallback(
    async (uid: string, pin: string): Promise<VerifyMpinResult> => {
      const now = Date.now();
      if (lockoutUntil > now) {
        const secs = Math.ceil((lockoutUntil - now) / 1000);
        const msg = `Too many wrong MPIN attempts. Wait ${secs}s before trying again.`;
        setUnlockError(msg);
        return { ok: false, error: msg, cooldownSeconds: secs };
      }

      const cleaned = pin.replace(/\D/g, '');
      if (!isValidMpinFormat(cleaned)) {
        const msg = 'Enter a valid 4-digit MPIN.';
        setUnlockError(msg);
        return { ok: false, error: msg };
      }

      setUnlocking(true);
      setUnlockError(null);
      try {
        const matched = await checkMpinMatch(uid, cleaned);
        if (!matched) {
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          if (nextAttempts >= MAX_MPIN_ATTEMPTS) {
            const until = Date.now() + MPIN_LOCKOUT_MS;
            setLockoutUntil(until);
            const msg = 'Too many wrong MPIN attempts. Locked for 30 seconds.';
            setUnlockError(msg);
            return { ok: false, error: msg, cooldownSeconds: 30 };
          }
          const remaining = MAX_MPIN_ATTEMPTS - nextAttempts;
          const msg = `Incorrect MPIN. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`;
          setUnlockError(msg);
          return { ok: false, error: msg };
        }
        setFailedAttempts(0);
        setLockoutUntil(0);
        setCooldownSeconds(0);
        lastActivityRef.current = Date.now();
        setIsLocked(false);
        setIsAppHidden(false);
        setUnlockError(null);
        return { ok: true };
      } finally {
        setUnlocking(false);
      }
    },
    [checkMpinMatch, failedAttempts, lockoutUntil]
  );

  const changeMpin = useCallback(
    async (
      uid: string,
      currentPin: string,
      newPin: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const cleanCurr = currentPin.replace(/\D/g, '');
      const cleanNew = newPin.replace(/\D/g, '');
      if (!isValidMpinFormat(cleanCurr)) {
        return { ok: false, error: 'Current MPIN must be 4 digits.' };
      }
      if (!isValidMpinFormat(cleanNew)) {
        return { ok: false, error: 'New MPIN must be exactly 4 digits.' };
      }
      const matched = await checkMpinMatch(uid, cleanCurr);
      if (!matched) {
        return {
          ok: false,
          error: hasCustomMpin(uid)
            ? 'Current MPIN is incorrect.'
            : `Current MPIN is incorrect (default MPIN is ${DEFAULT_MPIN}).`,
        };
      }
      const salt = generateSalt();
      const hash = await sha256Hex(`${uid}:${salt}:${cleanNew}`);
      writeStoredMpin(uid, { salt, hash });
      return { ok: true };
    },
    [checkMpinMatch, hasCustomMpin]
  );

  const unlockWithGoogle = useCallback(async (user: User): Promise<boolean> => {
    setUnlocking(true);
    setUnlockError(null);
    try {
      const result = await reauthenticateWithPopup(user, googleProvider);
      if (
        user.email &&
        result.user.email &&
        result.user.email.toLowerCase() !== user.email.toLowerCase()
      ) {
        setUnlockError(
          'Please verify with the same Google account that is currently signed in.'
        );
        return false;
      }
      setFailedAttempts(0);
      setLockoutUntil(0);
      setCooldownSeconds(0);
      lastActivityRef.current = Date.now();
      setIsLocked(false);
      setIsAppHidden(false);
      return true;
    } catch {
      setUnlockError(
        'Could not verify your Google account. Allow popups and try again, or logout.'
      );
      return false;
    } finally {
      setUnlocking(false);
    }
  }, []);

  const secureSignOut = useCallback(async () => {
    clearSensitiveLocalData();
    setIsLocked(false);
    setIsAppHidden(false);
    setUnlockError(null);
    setFailedAttempts(0);
    setLockoutUntil(0);
    await signOut(auth);
  }, []);

  return (
    <SecurityContext.Provider
      value={{
        isLocked,
        isAppHidden,
        idleMinutes,
        privacyBlur,
        unlockError,
        unlocking,
        failedAttempts,
        cooldownSeconds,
        setIdleMinutes,
        setPrivacyBlur,
        hasCustomMpin,
        verifyAndUnlockWithMpin,
        changeMpin,
        lockNow,
        unlockWithGoogle,
        secureSignOut,
      }}
    >
      {children}
    </SecurityContext.Provider>
  );
};

export function useSecurity(): SecurityContextValue {
  const ctx = useContext(SecurityContext);
  if (!ctx) {
    throw new Error('useSecurity must be used within SecurityProvider');
  }
  return ctx;
}
