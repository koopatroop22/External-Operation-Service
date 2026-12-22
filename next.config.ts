import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  serverExternalPackages: ["better-sqlite3"],
  experimental: { agentUpgrade: false },
};

export default nextConfig;
