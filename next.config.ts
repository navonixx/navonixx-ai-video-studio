import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
const csp = ["default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: https://storage.googleapis.com", "media-src 'self' https://storage.googleapis.com", `connect-src 'self'${dev ? " ws:" : ""}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  poweredByHeader: false,
  serverExternalPackages: ["@google-cloud/firestore", "@google-cloud/storage", "google-auth-library"],
  headers: async () => [{ source: "/(.*)", headers: [{ key: "Content-Security-Policy", value: csp }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin" }, ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }])] }, { source: "/:path(login|usage|people|videos/.*|api/.*)", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }],
};
export default config;
