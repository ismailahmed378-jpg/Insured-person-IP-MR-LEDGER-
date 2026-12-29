import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const RELOAD_GUARD_KEY = 'ipmr_chunk_reload_once';
const LEGACY_RELOAD_GUARD_KEY = 'rxclaim_chunk_reload_once';
const LEGACY_CACHE_VERSION_KEY = 'rxclaim_cache_version';

function attemptOneTimeChunkReload(): void {
  try {
    if (!sessionStorage.getItem(RELOAD_GUARD_KEY)) {
      sessionStorage.setItem(RELOAD_GUARD_KEY, '1');
      window.location.reload();
    }
  } catch {
    // Ignore storage access errors
  }
}

function isChunkLoadErrorMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('loading chunk') ||
    lower.includes('unable to preload css') ||
    lower.includes('outdated optimize dep')
  );
}

// Auto-recover once if a stale cached HTML references a previous build's chunk hash
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  attemptOneTimeChunkReload();
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const msg =
    typeof reason === 'string'
      ? reason
      : reason instanceof Error
        ? reason.message
        : '';
  if (msg && isChunkLoadErrorMessage(msg)) {
    event.preventDefault();
    attemptOneTimeChunkReload();
  }
});

window.addEventListener(
  'error',
  (event) => {
    const target = event.target;
    if (
      target instanceof HTMLScriptElement &&
      target.src &&
      target.src.startsWith(window.location.origin) &&
      target.src.includes('/assets/')
    ) {
      attemptOneTimeChunkReload();
      return;
    }
    if (event.message && isChunkLoadErrorMessage(event.message)) {
      attemptOneTimeChunkReload();
    }
  },
  true
);

// Manage Service Worker cleanly: unregister in dev preview, network-first updates in production
if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const registration of registrations) {
          registration.unregister().catch(() => {});
        }
      })
      .catch(() => {});

    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => {
          for (const key of keys) {
            if (
              key.includes('workbox') ||
              key.includes('vite') ||
              key.includes('precache') ||
              key.includes('app-html') ||
              key.includes('google-fonts') ||
              key.includes('gstatic-fonts')
            ) {
              caches.delete(key).catch(() => {});
            }
          }
        })
        .catch(() => {});
    }
  } else {
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) {
        try {
          localStorage.setItem('ipmr_admin_update_logout', '1');
        } catch {
          // Ignore storage access errors
        }
        window.dispatchEvent(new CustomEvent('ipmr:app-updated'));
        attemptOneTimeChunkReload();
      }
      hadController = true;
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              reg.update().catch(() => {});
            }
          });
        })
        .catch(() => {});
    });
  }
}

// One-time cleanup of stale browser caches when app version advances
const APP_CACHE_VERSION = 'ipmr-2026-12-28-v4';
const APP_CACHE_VERSION_KEY = 'ipmr_cache_version';
try {
  const prevVersion = localStorage.getItem(APP_CACHE_VERSION_KEY);
  if (prevVersion !== APP_CACHE_VERSION) {
    localStorage.setItem(APP_CACHE_VERSION_KEY, APP_CACHE_VERSION);
    if (prevVersion) {
      // Flag active Admin sessions to sign out cleanly after an app update
      localStorage.setItem('ipmr_admin_update_logout', '1');
      window.dispatchEvent(new CustomEvent('ipmr:app-updated'));
    }
    localStorage.removeItem(LEGACY_CACHE_VERSION_KEY);
    // Remove obsolete reload guards or stale temp keys while preserving user settings & drafts
    sessionStorage.removeItem(RELOAD_GUARD_KEY);
    sessionStorage.removeItem(LEGACY_RELOAD_GUARD_KEY);
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => {
          for (const key of keys) {
            caches.delete(key).catch(() => {});
          }
        })
        .catch(() => {});
    }
  }
} catch {
  // Ignore storage access errors
}

// Clear one-time reload guard once app boots cleanly
try {
  window.setTimeout(() => {
    sessionStorage.removeItem(RELOAD_GUARD_KEY);
  }, 5000);
} catch {
  // Ignore storage access errors
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
