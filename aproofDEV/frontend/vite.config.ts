import path from "node:path";

import tailwindcss from "@tailwindcss/vite";

import react from "@vitejs/plugin-react";

import { defineConfig, type ProxyOptions } from "vite";

import {

  aproofApiProxyStartupLogPlugin,

  resolveLocalApiProxyTarget,

} from "./vite.proxy-target";



const target = resolveLocalApiProxyTarget();



/**

 * Some dev clients / http-proxy combinations drop or mishandle lowercase entity headers on

 * proxied POSTs; the API then sees an empty body and returns INVALID_BODY for `/sandbox/*`, etc.

 * @see https://github.com/vitejs/vite/discussions/17755

 */

const devApiProxyOpts: ProxyOptions = {

  target,

  changeOrigin: true,

  configure(proxy) {

    proxy.on("proxyReq", (proxyReq, req) => {

      const ct = req.headers["content-type"];

      if (typeof ct === "string") {

        proxyReq.setHeader("Content-Type", ct);

      }

      const cl = req.headers["content-length"];

      if (typeof cl === "string") {

        proxyReq.setHeader("Content-Length", cl);

      }

    });

  },

};



/**

 * Dev + preview: same proxy so API calls work with empty VITE_API_BASE_URL (relative URLs).

 * Prefixes must cover all browser-facing API paths (local dev always uses this proxy, not direct :3000).

 * /health, /auth, /sandbox, /subjects, /events, /proofs, /lineages, /failures, /settings (target: VITE_API_PROXY_TARGET or 127.0.0.1:APROOF_PORT, default 3000)

 */

const apiProxy: Record<string, ProxyOptions> = {

  "/auth": { ...devApiProxyOpts },

  "/subjects": { ...devApiProxyOpts },

  "/events": { ...devApiProxyOpts },

  "/proofs": { ...devApiProxyOpts },

  "/lineages": { ...devApiProxyOpts },

  "/failures": { ...devApiProxyOpts },

  "/settings": { ...devApiProxyOpts },

  "/health": { ...devApiProxyOpts },

  "/sandbox": { ...devApiProxyOpts },

  "/qvac": { ...devApiProxyOpts },

};



function figmaAssetResolver() {

  return {

    name: "figma-asset-resolver",

    resolveId(id: string) {

      if (id.startsWith("figma:asset/")) {

        const filename = id.replace("figma:asset/", "");

        return path.resolve(__dirname, "./src/assets", filename);

      }

    },

  };

}



export default defineConfig({

  plugins: [aproofApiProxyStartupLogPlugin(target), figmaAssetResolver(), react(), tailwindcss()],

  resolve: {

    alias: {

      "@": path.resolve(__dirname, "./src"),

      "@aproof/baselines": path.resolve(__dirname, "../APROOF/src/baselines"),

    },

  },

  assetsInclude: ["**/*.svg", "**/*.csv"],

  server: {

    fs: {

      allow: [path.resolve(__dirname, "..")],

    },

    /** IPv4 loopback so `http://127.0.0.1:5173` matches Windows harness + stack checks (localhost can be ::1-only). */

    host: "127.0.0.1",

    port: 5173,

    /** Avoid silently moving to 5174+ so the HMR WebSocket URL always matches the page origin. */

    strictPort: true,

    proxy: apiProxy,

  },

  preview: {

    host: "127.0.0.1",

    port: 4173,

    proxy: apiProxy,

  },

});

