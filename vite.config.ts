import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import type { Plugin } from "vite";

// ── iOS chunk-load recovery ───────────────────────────────────────────────────
function chunkLoadRecoveryPlugin(): Plugin {
  return {
    name: "chunk-load-recovery",
    transformIndexHtml(html) {
      const script = `
<script>
  // Recover from stale Vite chunks (including dynamically imported CSS).
  // A page can remain open across deployments; its old hashed assets may no
  // longer exist on the new deployment. Reload once, with a cooldown, to get
  // the current index.html and its matching asset hashes.
  (function () {
    var RECOVERY_KEY = '_vite_preload_recovery_at';
    function recoverFromStaleAsset() {
      if (document.visibilityState !== 'visible') return;
      try {
        var last = Number(sessionStorage.getItem(RECOVERY_KEY) || 0);
        if (Date.now() - last < 30000) return;
        sessionStorage.setItem(RECOVERY_KEY, String(Date.now()));
      } catch (_) {
        // If sessionStorage is unavailable, still attempt one normal reload.
      }
      window.location.reload();
    }

    window.addEventListener('vite:preloadError', function (event) {
      // Vite dispatches this for failed dynamic JS/CSS preloads.
      event.preventDefault();
      recoverFromStaleAsset();
    });

    window.addEventListener('error', function (event) {
      var message = (event.message || '') + ' ' + (event.filename || '');
      if (/unable to preload css|dynamically imported|chunk|load failed|failed to fetch/i.test(message)) {
        recoverFromStaleAsset();
      }
    }, true);

    window.addEventListener('unhandledrejection', function (event) {
      var message = String((event.reason && event.reason.message) || event.reason || '');
      if (/unable to preload css|dynamically imported|chunk|load failed|failed to fetch/i.test(message)) {
        recoverFromStaleAsset();
      }
    });
  })();
</script>`;
      return html.replace('</head>', script + '\n</head>');
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  // ES-module workers: ctcWorker.ts loads onnxruntime-web with a dynamic import() from the CDN.
  worker: { format: "es" },
  plugins: [react(), chunkLoadRecoveryPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      // FIX (Vercel build failure): "@squareetlabs/capacitor-dont-kill-my-app"
      // is a native-only Capacitor plugin, intentionally NOT in package.json —
      // it's only ever relevant inside the real Android app, and
      // useBatteryOptimization.ts already lazy-loads it behind an
      // isAndroidNative() check with a try/catch specifically so a
      // missing/broken copy of it can never break the web build. The
      // `/* @vite-ignore */` comment on that dynamic import only suppresses
      // Vite's OWN dev-time warning though — Rollup's production bundler
      // still tries to statically resolve that literal specifier at build
      // time regardless, and errors out (fatally) when it can't find it.
      // Marking it external tells Rollup to leave the import() call alone
      // rather than trying to resolve/bundle it — matching what Rollup's own
      // error message recommends.
      external: ["@squareetlabs/capacitor-dont-kill-my-app"],
      output: {
        manualChunks(id) {
          // ── vendor-react: React + ReactDOM + Scheduler ONLY ──────────────
          //
          // Keep this chunk minimal. Every other chunk (recharts, d3, app
          // code) statically imports from "react"/"react-dom", so Rollup's
          // own chunk-loading graph already guarantees this chunk finishes
          // executing before any chunk that depends on it runs. We do NOT
          // need to co-locate consumers with React to get correct ordering
          // — ESM import semantics already do that for free, and forcing
          // unrelated libraries into the same chunk as React (e.g. all of
          // d3's interdependent sub-packages) can itself create circular
          // -eval-order TDZ bugs, which is exactly what was happening here.
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/react-is/") ||
            id.includes("node_modules/scheduler/")
          ) {
            return "vendor-react";
          }

          // ── recharts / d3 / victory-vendor: NO forced merge ──────────────
          //
          // d3 is ~30 interdependent sub-packages with real circular
          // imports among themselves (e.g. d3-scale <-> d3-time chains).
          // Forcing them all into one synthetic "vendor-charts" chunk
          // makes Rollup linearize that cycle into a single file, and
          // there is no valid order — some module ends up reading another
          // module's top-level binding before it has run. That's the
          // "Cannot access 'X' before initialization" crash.
          //
          // Leaving these OUT of manualChunks lets Rollup fall back to
          // its default automatic chunking, which handles circular ESM
          // dependencies correctly (it keeps genuinely-cyclic modules
          // together only when safe, and does not force unrelated
          // packages like victory-vendor into the same file).
          // Deliberately no branch here for recharts/d3/victory-vendor.

          // ── Other vendor libraries ────────────────────────────────────────
          if (
            id.includes("node_modules/livekit-client") ||
            id.includes("node_modules/@livekit")
          ) {
            return "vendor-livekit";
          }
          if (id.includes("node_modules/framer-motion")) {
            return "vendor-motion";
          }
          if (
            id.includes("node_modules/jspdf") ||
            id.includes("node_modules/xlsx")
          ) {
            return "vendor-docs";
          }
          if (id.includes("node_modules/@supabase")) {
            return "vendor-supabase";
          }
        },
      },
    },
  },
}));
