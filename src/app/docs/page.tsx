import type { Metadata } from "next";
import { site } from "@/config/site";
import DocsPageBody from "@/components/DocsPageBody";

export const metadata: Metadata = {
  title: `API Docs & SDK Reference · ${site.name}`,
  description: `Interactive REST API documentation, Resend SDK drop-in guides, webhooks, SMTP relay, and one-click unsubscribe for ${site.name}.`,
  alternates: { canonical: `${site.url}/docs` },
};

export default function DocsPage() {
  return <DocsPageBody />;
}
