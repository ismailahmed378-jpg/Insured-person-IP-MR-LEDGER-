import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  enableNetwork,
  Firestore,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

const FIRESTORE_TRANSPORT_SETTINGS = {
  experimentalForceLongPolling: true,
  experimentalLongPollingOptions: { timeoutSeconds: 20 },
} as const;

const FIRESTORE_MEM_FALLBACK_KEY = 'esi_firestore_mem_cache_fallback';

function shouldUseMemoryCacheFallback(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.sessionStorage.getItem(FIRESTORE_MEM_FALLBACK_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export function markFirestoreAssertionFallback(): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(FIRESTORE_MEM_FALLBACK_KEY, '1');
    }
  } catch {
    // Ignore storage access errors
  }
}

let dbInstance: Firestore;
const useMemoryFallback = shouldUseMemoryCacheFallback();
try {
  dbInstance = initializeFirestore(
    app,
    {
      ...FIRESTORE_TRANSPORT_SETTINGS,
      localCache: useMemoryFallback
        ? memoryLocalCache()
        : persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  try {
    dbInstance = initializeFirestore(
      app,
      {
        ...FIRESTORE_TRANSPORT_SETTINGS,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = dbInstance;

let autoReconnectPaused = false;
let firestoreFatalAssertionHit = false;
let lastReconnectAttemptAt = 0;

export function setFirestoreAutoReconnectPaused(paused: boolean): void {
  autoReconnectPaused = paused;
}

// Automatically restore Firestore connectivity after transient drops or tab sleep,
// paused during bulk deletes and debounced so active streams aren't disrupted.
if (typeof window !== 'undefined') {
  const tryReconnect = (force = false) => {
    if (autoReconnectPaused || firestoreFatalAssertionHit) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const now = Date.now();
    if (!force && now - lastReconnectAttemptAt < 15000) return;
    lastReconnectAttemptAt = now;
    void enableNetwork(db).catch(() => {
      // Ignore transient reconnect failures; SDK will retry automatically.
    });
  };
  window.addEventListener('online', () => tryReconnect(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tryReconnect(false);
    }
  });
}

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'IsmailAhmed378@gmail.com';
export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'IsmailAhmed378@gmail.com',
] as const;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isOfflineFirestoreError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('network')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isFirestoreInternalAssertionError(error)) {
    firestoreFatalAssertionHit = true;
    markFirestoreAssertionFallback();
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}


export function isFirestoreInternalAssertionError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes('internal assertion failed') ||
    msg.includes('unexpected state (id: b815)') ||
    msg.includes('unexpected state (id: ca9)') ||
    msg.includes('unexpected state (id:')
  );
}

export function formatFriendlyError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : '';
  if (!raw) return fallback;
  let message = raw;
  let path = '';
  try {
    const parsed = JSON.parse(raw) as { error?: string; path?: string };
    if (parsed.error) {
      message = parsed.error;
      path = parsed.path || '';
    }
  } catch {
    // Plain error message
  }
  if (isFirestoreInternalAssertionError(message)) {
    return path
      ? `Sync cache hit a temporary conflict while updating "${path}". Please click "Reset Cache & Reload" and try again.`
      : 'Sync cache hit a temporary conflict. Please click "Reset Cache & Reload" and try again.';
  }
  return path ? `${message} (${path})` : message;
}
