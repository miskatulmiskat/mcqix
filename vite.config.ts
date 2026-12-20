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
        // Precache the app shell + question-bank chunk only. Book pages
        // (.webp under /book/) are deliberately excluded and runtime-
        // cached on demand so the install stays light.
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,ico,webmanifest}"],
        globIgnores: ["download/**", "og-image.png"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/book\//, /^\/icons\//, /^\/download(\/|$)/],
        runtimeCaching: [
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
  build: { chunkSizeWarningLimit: 1500 },
});
