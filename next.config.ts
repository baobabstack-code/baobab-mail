import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self' https://api.pesepay.com https://pesepay.com",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["pg"],
  htmlLimitedBots: /.*/,
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      {
        source: "/:path((?!api/webhooks(?:/|$)).*)",
        has: [{ type: "host", value: "mail.baobabstack.co.zw" }],
        destination: "https://baobabmail.dev/:path*",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      { source: "/pypi", destination: "/pypi/index.html" },
      { source: "/pypi/baobabmail", destination: "/pypi/baobabmail/index.html" },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
