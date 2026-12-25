import type { MetadataRoute } from "next";
import { site } from "@/config/site";

const PUBLIC_ALLOW = [
  "/",
  "/pricing",
  "/pricing.md",
  "/docs",
  "/docs/swagger",
  "/domains",
  "/tools/email-dns-checker",
  "/security",
  "/changelog",
  "/privacy",
  "/terms",
  "/status",
  "/llms.txt",
  "/api/openapi.json",
];

const PRIVATE_DISALLOW = ["/api/", "/admin", "/dashboard", "/reset-password", "/verify-email", "/unsubscribe/"];

const AI_SEARCH_BOTS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-Web",
  "Claude-SearchBot",
  "PerplexityBot",
  "Google-Extended",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
      ...AI_SEARCH_BOTS.map((userAgent) => ({
        userAgent,
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      })),
    ],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
