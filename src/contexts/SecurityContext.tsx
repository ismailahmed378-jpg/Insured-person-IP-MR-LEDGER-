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

export type IdleLockMinutes = 0 | 5 | 15 | 30;

const IDLE_STORAGE_KEY = 'esi_security_idle_min_v1';
const BLUR_STORAGE_KEY = 'esi_security_privacy_blur_v1';
const SENSITIVE_LOCAL_DRAFT_KEYS = ['esi_dc_bill_draft_v1'];

export function clearSensitiveLocalData(): void {
  try {
    for (const key of SENSITIVE_LOCAL_DRAFT_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

interface SecurityContextValue {
  isLocked: boolean;
  isAppHidden: boolean;
  idleMinutes: IdleLockMinutes;
  privacyBlur: boolean;
  unlockError: string | null;
  unlocking: boolean;
  setIdleMinutes: (minutes: IdleLockMinutes) => void;
  setPrivacyBlur: (enabled: boolean) => void;
  lockNow: () => void;
  unlockWithGoogle: (user: User) => Promise<boolean>;
  secureSignOut: () => Promise<void>;
}

const SecurityContext = createContext<SecurityContextValue | null>(null);

function readStoredIdle(): IdleLockMinutes {
  try {
    const raw = localStorage.getItem(IDLE_STORAGE_KEY);
    if (raw === '0' || raw === '5' || raw === '15' || raw === '30') {
      return Number(raw) as IdleLockMinutes;
    }
  } catch {
    // Ignore storage errors
  }
  return 15;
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

  const lastActivityRef = useRef<number>(Date.now());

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
      lastActivityRef.current = Date.now();
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, bumpActivity, { passive: true });
    }

    const interval = window.setInterval(() => {
      if (auth.currentUser && Date.now() - lastActivityRef.current >= timeoutMs) {
        setUnlockError(null);
        setIsLocked(true);
      }
    }, 15000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, bumpActivity);
      }
      window.clearInterval(interval);
    };
  }, [idleMinutes]);

  // Privacy veil only when switching browser tabs or minimizing installed PWA
  useEffect(() => {
    const handleVisibility = () => {
      if (!privacyBlur) {
        setIsAppHidden(false);
        return;
      }
      setIsAppHidden(document.visibilityState === 'hidden');
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [privacyBlur]);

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
      lastActivityRef.current = Date.now();
      setIsLocked(false);
      setIsAppHidden(false);
      return true;
    } catch {
      setUnlockError(
        'Could not verify your Google account. Allow popups and try again, or sign out.'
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
        setIdleMinutes,
        setPrivacyBlur,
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
