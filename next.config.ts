import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // read-excel-file ships its own ESM/CJS builds; keep it out of the bundler for the Node runtime.
  serverExternalPackages: ["read-excel-file"],
  async headers() {
    return [
      {
        // The API uses no cookies or credentials, so open CORS is safe and lets scripted clients call it from anywhere.
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET,POST,OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, X-Admin-Token, Authorization" },
        ],
      },
    ];
  },
};

export default nextConfig;
