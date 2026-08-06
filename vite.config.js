import { defineConfig } from "vite";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { resolve } from "path";

/* SmartHire AI — multi-page static site (no framework).
 *
 * base: "./"  -> relative asset paths so the exported site works when
 *                opened directly via file:// (double-click) instead of
 *                only under a web server.
 * copyScript  -> script.js is a plain (non-module) script, so Vite does
 *                not bundle it. We copy it into dist/ so the relative
 *                <script src="./script.js"> reference resolves.
 * injectEnv   -> replaces %VITE_...% placeholders in HTML with the
 *                matching env var so the non-module script can read
 *                them from window.__ENV without import.meta.env.
 */

function copyScript() {
  return {
    name: "copy-script-js",
    closeBundle() {
      const src = resolve(process.cwd(), "script.js");
      const outDir = resolve(process.cwd(), "dist");
      if (!existsSync(src)) return;
      if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
      copyFileSync(src, resolve(outDir, "script.js"));
    },
  };
}

function injectEnv() {
  const replace = (html) =>
    html
      .replace(/%VITE_SUPABASE_URL%/g, process.env.VITE_SUPABASE_URL || "")
      .replace(/%VITE_SUPABASE_ANON_KEY%/g, process.env.VITE_SUPABASE_ANON_KEY || "");

  return {
    name: "inject-env-vars",
    transformIndexHtml: { order: "post", handler: (html) => replace(html) },
    closeBundle() {
      const dist = resolve(process.cwd(), "dist");
      for (const file of ["index.html", "register.html", "candidate.html", "recruiter.html", "admin.html"]) {
        const p = resolve(dist, file);
        if (existsSync(p)) writeFileSync(p, replace(readFileSync(p, "utf8")));
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [injectEnv(), copyScript()],
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:9091",
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      input: {
        index:      "index.html",
        register:   "register.html",
        candidate:  "candidate.html",
        recruiter:  "recruiter.html",
        admin:      "admin.html"
      }
    }
  }
});
