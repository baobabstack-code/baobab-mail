import type { Metadata } from "next";
import { site } from "@/config/site";
import SwaggerUiBody from "@/components/SwaggerUiBody";

export const metadata: Metadata = {
  title: `Swagger API Explorer — ${site.name}`,
  description: `Interactive OpenAPI 3.0.3 / Swagger UI documentation for every ${site.name} REST API endpoint: emails, inboxes, domains, DNS, webhooks, and domain reseller.`,
};

export default function SwaggerDocsPage() {
  return <SwaggerUiBody />;
}
