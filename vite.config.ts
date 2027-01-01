import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeManifestIcons: false,
        manifest: {
          id: '/',
          name: 'INSURED PERSON (IP) MR LEDGER',
          short_name: 'IP MR LEDGER',
          description:
            'Secure office portal for receiving insured person medical reimbursement bills, preparing DC bills, and generating official reports on web and mobile app.',
          theme_color: '#0f3d5e',
          background_color: '#f8fafc',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-256x256.png',
              sizes: '256x256',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: null,
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2,jpg}'],
          globIgnores: [
            '**/sw.js',
            '**/workbox-*.js',
            '**/registerSW.js',
            '**/assets/aistudio/**',
            '**/src/assets/**',
            '**/status-portal/**',
            '**/assets/xlsx-*.js',
            '**/assets/exceljs*.js',
            '**/assets/jspdf*.js',
            '**/assets/html2canvas-*.js',
            '**/assets/purify.es-*.js',
            '**/assets/index.es-*.js',
            '**/assets/pptxgen*.js',
            '**/assets/esis_training_chart*.jpg',
            '**/assets/ReportsView-*.js',
            '**/assets/TrainingGuideView-*.js',
            '**/assets/OfficeBillsView-*.js',
            '**/assets/TeamRolesView-*.js',
            '**/assets/PharmacistCaseWorkView-*.js',
            '**/assets/PaymentSectionView-*.js',
            '**/assets/GrievanceCellFormModal-*.js',
            '**/assets/LanguageEditorView-*.js',
          ],
          runtimeCaching: [
            // Runtime-cache heavy PDF/Excel/PPT export libraries only after the user clicks export
            {
              urlPattern: /\/assets\/(xlsx|exceljs|jspdf|html2canvas|purify\.es|index\.es|pptxgen).*\.js$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'export-libs-cache',
                expiration: {
                  maxEntries: 16,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // Runtime-cache secondary views & training poster only when opened (still fast & offline after 1st visit)
            {
              urlPattern: /\/assets\/(ReportsView|TrainingGuideView|OfficeBillsView|TeamRolesView|PharmacistCaseWorkView|PaymentSectionView|GrievanceCellFormModal|LanguageEditorView|esis_training_chart).*\.(js|jpg)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'secondary-views-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // Always try network first for HTML navigations so updated builds never serve stale chunk references
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'app-html-cache',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // Never cache authenticated Firebase / Firestore traffic in the Service Worker HTTP cache
            {
              urlPattern:
                /^https:\/\/(firestore|identitytoolkit|securetoken|firebaseinstallations|firebase|firebasestorage)\.googleapis\.com\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/.*\.firebaseapp\.com\/__\/auth\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle React and Firebase libraries at boot so lazy discovery
    // with HMR disabled cannot split chunks across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'react-vendor';
            }
            if (
              id.includes('/node_modules/@firebase/firestore') ||
              id.includes('/node_modules/firebase/firestore')
            ) {
              return 'firebase-firestore';
            }
            if (
              id.includes('/node_modules/@firebase/') ||
              id.includes('/node_modules/firebase/')
            ) {
              return 'firebase-core';
            }
            if (id.includes('/node_modules/lucide-react/')) {
              return 'icons-vendor';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // Prevent Vite 8 console forwarding from calling ws.send() when no HMR socket is active.
      forwardConsole: false,
    },
  };
});
