/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  async rewrites() {
    // In local dev, proxy /api and the SSE stream to the backend so the
    // browser talks same-origin (cookies + CSRF work without CORS fuss).
    const backend = process.env.BACKEND_ORIGIN || "http://localhost:8000";
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/healthz", destination: `${backend}/healthz` },
    ];
  },
};
module.exports = nextConfig;
