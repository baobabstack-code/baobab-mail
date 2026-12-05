import type { MetadataRoute } from "next";
import { site } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/pricing",
          "/docs",
          "/docs/swagger",
          "/domains-beta",
          "/tools/email-dns-checker",
          "/privacy",
          "/terms",
          "/status",
        ],
        disallow: ["/api/", "/admin", "/dashboard", "/reset-password", "/verify-email", "/unsubscribe/"],
      },
    ],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
