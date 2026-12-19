import type { NextConfig } from 'next';

const API = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Lets a phone on the same Wi-Fi open the dev site by the laptop's address and still run its buttons.
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.16.*.*', '*.local'],
  // The browser talks to this site only; the site passes /api calls on to the API (no cross-site rules to manage).
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API}/api/:path*` }];
  },
};
export default nextConfig;
