/** @type {import('next').NextConfig} */

const apiOrigin = originOf(process.env.NEXT_PUBLIC_BASE_URL);
const gameServerOrigin = originOf(process.env.NEXT_PUBLIC_GAME_SERVER_URL);

function originOf(url) {
  try {
    return url ? new URL(url.trim()).origin : "";
  } catch {
    return "";
  }
}

// SignalR needs both the http(s) origin (negotiate) and the matching ws(s) origin.
const connectSrc = ["'self'", apiOrigin, gameServerOrigin,
  gameServerOrigin.replace(/^http/, "ws")]
  .filter(Boolean)
  .join(" ");

const isDev = process.env.NODE_ENV !== "production";

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js injects inline bootstrap scripts; dev mode additionally needs eval.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Profile pictures are user-supplied https URLs or data: images.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src ${connectSrc}${isDev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig = {
  reactStrictMode: false,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
