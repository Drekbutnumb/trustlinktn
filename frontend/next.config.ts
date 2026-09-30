import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Where the FastAPI backend listens. The web app never calls it directly:
 * every `/api/v1/*` and `/health*` request goes through the rewrites below, so
 * the browser stays on one origin (no CORS preflight) and the `tl_refresh`
 * cookie (`SameSite=Strict`, `path=/api/v1/auth`) just works, also from a phone
 * on the LAN (`pnpm dev -H 0.0.0.0`). See docs/frontend-api-map.md section 1.
 *
 * Override with `API_ORIGIN=http://<host>:<port>` in `.env.local`.
 * Use 127.0.0.1, not localhost (IPv6 stall on Windows).
 */
const API_ORIGIN = (process.env.API_ORIGIN ?? "http://127.0.0.1:8000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // The app is opened on 127.0.0.1 (not localhost, see CLAUDE.md): let the dev client (HMR,
  // error overlay, client-side 404 rendering) talk to the dev server from that origin.
  allowedDevOrigins: ["127.0.0.1"],
  // The jury demo runs on `pnpm dev`. Next's dev indicator (fixed, bottom-left) sits on top of
  // the assistant button in Arabic (end side = bottom-left) and of the first tab of the phone
  // bottom bar, and swallows their clicks. Compile and runtime errors still show without it.
  devIndicators: false,
  async rewrites() {
    return [
      // Versioned API (auth, lookups, reference data, AI, communities...).
      { source: "/api/v1/:path*", destination: `${API_ORIGIN}/api/v1/:path*` },
      // Readiness (200 or 503 while Postgres/Redis/storage start) and liveness.
      { source: "/health", destination: `${API_ORIGIN}/health` },
      { source: "/health/live", destination: `${API_ORIGIN}/health/live` },
    ];
  },
};

// Wires src/i18n/request.ts (messages + locale per request) into the build.
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
