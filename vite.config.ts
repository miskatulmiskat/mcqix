import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      // Manifest is hand-maintained in public/manifest.webmanifest.
      manifest: false,
      workbox: {
        // Cache generation bump (2026-12-20 perf/keyboard update):
        // new cacheId + skipWaiting/clientsClaim so installed users
        // pick up this build immediately instead of a stale shell.
        cacheId: "mcqix-v291",
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Precache the app shell + question-bank chunk only. Book pages
        // (.webp under /book/) are deliberately excluded and runtime-
        // cached on demand so the install stays light.
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,ico,webmanifest}"],
        globIgnores: ["download/**", "og-image.png",
          // Subject banks are 1-11 MB each: runtime-cached on first
          // fetch (offline download warms them), never precached.
          "assets/civics-*.js", "assets/geography-*.js",
          "assets/islamic-history-*.js", "assets/agriculture-*.js",
          "assets/questions-*.js"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/book\//, /^\/qimg\//, /^\/icons\//, /^\/download(\/|$)/, /^\/privacy(\/|$)/, /^\/notifications\.json$/, /^\/version\.json$/],
        runtimeCaching: [
          {
            // Hashed build assets (incl. subject bank chunks).
            urlPattern: /\/assets\/.*\.js$/,
            handler: "CacheFirst",
            options: {
              cacheName: "mcqix-assets",
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/book\/.*\.webp$/,
            handler: "CacheFirst",
            options: {
              cacheName: "mcqix-book",
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/qimg\/.*\.webp$/,
            handler: "CacheFirst",
            options: {
              cacheName: "mcqix-qimg",
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "google-fonts-stylesheets" },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-webfonts",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom", "react-dom/client"],
          query: ["@tanstack/react-query"],
        },
      },
    },
  },
});
