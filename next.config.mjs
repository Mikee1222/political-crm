/** @type {import('next').NextConfig} */
/*
 * CRM session + portal blocking: `src/middleware.ts` (`export const config.matcher`) runs on all non-static routes.
 *
 * frame-src: TikTok embed iframes (https://www.tiktok.com/embed/v2/{id}) and Facebook.
 * frame-ancestors: who may embed *this* site; keeps clickjacking protection.
 */
const csp = [
  "img-src 'self' data: blob: http: https: https://www.tiktok.com https://*.tiktok.com https://*.tiktokcdn.com https://*.muscdn.com https://www.facebook.com https://*.fbcdn.net https://*.cdninstagram.com https://scontent*.fbcdn.net",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://connect.facebook.net https://www.tiktok.com",
  "connect-src 'self' https: http:",
  "frame-src 'self' https://www.facebook.com https://facebook.com https://*.facebook.com https://www.tiktok.com https://tiktok.com https://m.tiktok.com https://*.tiktok.com",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig = {
  reactStrictMode: false,
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "date-fns"],
    optimizeCss: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: false,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "www.karagkounis.gr",
        pathname: "/**",
      },
    ],
  },
  /** Apex + www: root path goes to citizen portal (middleware also guards non-portal routes). */
  async redirects() {
    return [
      {
        source: "/",
        destination: "/portal",
        permanent: false,
        has: [{ type: "host", value: "kkaragkounis.com" }],
      },
      {
        source: "/",
        destination: "/portal",
        permanent: false,
        has: [{ type: "host", value: "www.kkaragkounis.com" }],
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: csp,
          },
          {
            key: "theme-color",
            value: "#080D1A",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
