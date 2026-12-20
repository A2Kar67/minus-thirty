import type { NextConfig } from "next";

const api = (process.env.API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

const config: NextConfig = {
  // Compression would buffer the event stream that passes through the proxy.
  compress: false,
  poweredByHeader: false,
  turbopack: { root: __dirname },
  // The stream pings every 15 s; agentRules and agentUpgrade would make `next dev` write an AGENTS.md here.
  agentRules: false,
  experimental: { proxyTimeout: 120_000, agentUpgrade: false },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
};

export default config;
