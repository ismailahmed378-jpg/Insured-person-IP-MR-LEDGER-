import {
  clearIndexedDbPersistence,
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  terminate,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { db, isOfflineFirestoreError } from '../lib/firebase';

export const FIREBASE_DB_CONSOLE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
export const FIREBASE_AUTH_USERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/users`;

export type AppHealthStatus = 'fast' | 'slow' | 'quota' | 'down';

export interface ConnectionCheckResult {
  status: AppHealthStatus;
  online: boolean;
  latencyMs: number | null;
  message: string;
  suggestion: string;
  checkedAtLabel: string;
}

const SLOW_THRESHOLD_MS = 1000;

export async function checkAppConnection(
  userUid: string
): Promise<ConnectionCheckResult> {
  const checkedAtLabel = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'down',
      online: false,
      latencyMs: null,
      message: 'No internet connection detected on this device.',
      suggestion:
        'Check Wi-Fi or mobile data, then click Reconnect Database or Check Connection again.',
      checkedAtLabel,
    };
  }

  const startedAt =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    await getDocFromServer(doc(db, 'staffPublic', userUid));
    const finishedAt =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(finishedAt - startedAt));

    if (latencyMs >= SLOW_THRESHOLD_MS) {
      return {
        status: 'slow',
        online: true,
        latencyMs,
        message: `Connected, but responding slowly (${latencyMs} ms).`,
        suggestion:
          'Try "Clear App Cache" or "Reconnect Database". If slowness continues, reset the local device cache or check your internet speed.',
        checkedAtLabel,
      };
    }

    return {
      status: 'fast',
      online: true,
      latencyMs,
      message: `Database is online and responding normally (${latencyMs} ms).`,
      suggestion:
        'If a specific screen still feels slow, use "Clear App Cache" or "Fresh Reload App".',
      checkedAtLabel,
    };
  } catch (err) {
    const raw =
      err instanceof Error ? err.message : String(err ?? 'Unknown error');
    const lower = raw.toLowerCase();

    if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
      return {
        status: 'quota',
        online: true,
        latencyMs: null,
        message: 'Daily free database usage quota has been reached.',
        suggestion:
          'Free daily quotas reset automatically at midnight Pacific Time. Open the Database Usage link below to check status or upgrade.',
        checkedAtLabel,
      };
    }

    if (isOfflineFirestoreError(err)) {
      return {
        status: 'down',
        online: typeof navigator !== 'undefined' ? navigator.onLine : false,
        latencyMs: null,
        message: 'Cannot reach the cloud database right now.',
        suggestion:
          'Try "Reconnect Database", check your internet connection, or click "Reset Local Cache & Reload" if the local sync is stuck.',
        checkedAtLabel,
      };
    }

    return {
      status: 'down',
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      latencyMs: null,
      message: `Database check returned an error: ${raw}`,
      suggestion:
        'Try "Reconnect Database" or "Fresh Reload App". If the issue continues, sign out and log back in.',
      checkedAtLabel,
    };
  }
}

export async function reconnectDatabase(): Promise<void> {
  await disableNetwork(db);
  await new Promise((resolve) => setTimeout(resolve, 250));
  await enableNetwork(db);
}

export interface BrowserCacheClearResult {
  cachesCleared: number;
  workersUpdated: number;
  tempKeysCleared: number;
}

const TEMP_LOCAL_PREFIXES = ['esi_profile_cache_', 'rxclaim_profile_cache_v1:'];
const TEMP_LOCAL_KEYS = ['esi_cache_version', 'rxclaim_cache_version'];

export async function clearBrowserCachesOnly(): Promise<BrowserCacheClearResult> {
  let cachesCleared = 0;
  let workersUpdated = 0;
  let tempKeysCleared = 0;

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(
        keys.map(async (key) => {
          const deleted = await window.caches.delete(key);
          if (deleted) cachesCleared += 1;
        })
      );
    } catch {
      // Ignore browser cache access restrictions
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          try {
            await reg.update();
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
            workersUpdated += 1;
          } catch {
            // Ignore individual worker update errors
          }
        })
      );
    } catch {
      // Ignore SW errors in restricted iframes
    }
  }

  if (typeof window !== 'undefined') {
    try {
      for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        if (
          TEMP_LOCAL_KEYS.includes(key) ||
          TEMP_LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix))
        ) {
          window.localStorage.removeItem(key);
          tempKeysCleared += 1;
        }
      }
      window.sessionStorage.removeItem('rxclaim_chunk_reload_at');
      window.sessionStorage.removeItem('esi_reload_guard');
    } catch {
      // Ignore storage access errors
    }
  }

  return { cachesCleared, workersUpdated, tempKeysCleared };
}

export async function resetLocalDatabaseCacheAndReload(): Promise<void> {
  await clearBrowserCachesOnly();
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
  } catch {
    // Even if another tab holds the IndexedDB lock, reload cleanly
  }
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export function hardRefreshApp(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem('rxclaim_chunk_reload_at');
    window.sessionStorage.removeItem('esi_reload_guard');
  } catch {
    // Ignore storage access errors
  }
  window.location.reload();
}
